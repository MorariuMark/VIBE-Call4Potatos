import type { DatabaseSync } from 'node:sqlite';
import {
  ORCHARD_MAX_TREES,
  ORCHARD_TREE_DEFS,
  calculateShedCapacity,
  calculateShedUsed,
  evaluateOrchardTreeState,
  levelForXp,
  type BoostWindow,
  type HarvestOrchardResponse,
  type OrchardTreeKind,
  type OrchardTreeSnapshot,
  type PlantOrchardResponse,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { emitGameEventInTx } from './QuestRepository.js';
import { loadBoostWindows } from './RainstormRepository.js';
import { spendWaterInTx } from './solvency.js';

/**
 * Loads live perennial orchard tree snapshots for a profile.
 */
export function loadOrchardTreesSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
  boostWindows: readonly BoostWindow[] = [],
): OrchardTreeSnapshot[] {
  const rows = db
    .prepare(
      `SELECT id, slot_index, tree_kind, status, watered_at_ms, ready_at_ms
       FROM orchard_trees
       WHERE profile_id = ?
       ORDER BY slot_index ASC`,
    )
    .all(profileId) as Array<{
    id: string;
    slot_index: number;
    tree_kind: string;
    status: string;
    watered_at_ms: number | null;
    ready_at_ms: number | null;
  }>;

  return rows.map((r) => {
    const readyAtMs = r.ready_at_ms !== null && r.ready_at_ms !== undefined ? Number(r.ready_at_ms) : null;
    const wateredAtMs =
      r.watered_at_ms !== null && r.watered_at_ms !== undefined ? Number(r.watered_at_ms) : null;
    const evalState = evaluateOrchardTreeState(
      String(r.status),
      readyAtMs,
      nowMs,
      wateredAtMs,
      boostWindows,
    );
    return {
      id: String(r.id),
      slotIndex: Number(r.slot_index),
      kind: String(r.tree_kind) as OrchardTreeKind,
      status: evalState.status,
      wateredAtMs,
      readyAtMs,
      remainingSeconds: evalState.remainingSeconds,
    };
  });
}

/**
 * Handles planting, watering, and perennial harvesting of West Orchard Apple & Cherry trees.
 */
export class OrchardRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  plantTree(
    profileId: string,
    treeKind: OrchardTreeKind,
    nowMs = this.runtime.now(),
  ): PlantOrchardResponse {
    const def = ORCHARD_TREE_DEFS[treeKind];
    if (!def) {
      throw new DomainError(400, 'INVALID_TREE_KIND', `Unknown orchard tree: ${String(treeKind)}`);
    }

    const treeId = this.runtime.randomUUID();

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, level, farm_bucks, wood FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; level: number; farm_bucks: number; wood: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const zoneRow = this.db
        .prepare('SELECT zone_id FROM unlocked_zones WHERE profile_id = ? AND zone_id = ?')
        .get(profileId, def.requiresZone);
      if (!zoneRow) {
        throw new DomainError(
          403,
          'ZONE_LOCKED',
          'Unlock West Orchard Terrace first before planting fruit trees',
        );
      }

      if (Number(p.level) < def.unlockLevel) {
        throw new DomainError(
          400,
          'LEVEL_LOCKED',
          `${def.name} unlocks at Level ${def.unlockLevel}`,
        );
      }

      const existing = this.db
        .prepare('SELECT slot_index FROM orchard_trees WHERE profile_id = ? ORDER BY slot_index ASC')
        .all(profileId) as Array<{ slot_index: number }>;
      if (existing.length >= ORCHARD_MAX_TREES) {
        throw new DomainError(
          409,
          'ORCHARD_FULL',
          `West Orchard holds at most ${ORCHARD_MAX_TREES} perennial trees`,
        );
      }

      if (Number(p.farm_bucks) < def.plantCostBucks) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${def.plantCostBucks} Farm Bucks`);
      }
      if (Number(p.wood) < def.plantCostWood) {
        throw new DomainError(400, 'INSUFFICIENT_WOOD', `Need ${def.plantCostWood} Wood`);
      }

      const takenSlots = new Set(existing.map((r) => Number(r.slot_index)));
      let slotIndex = 0;
      while (takenSlots.has(slotIndex) && slotIndex < ORCHARD_MAX_TREES) {
        slotIndex += 1;
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET farm_bucks = farm_bucks - ?, wood = wood - ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(def.plantCostBucks, def.plantCostWood, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO orchard_trees (
            id, profile_id, slot_index, tree_kind, status, watered_at_ms, ready_at_ms, planted_at_ms
          ) VALUES (?, ?, ?, ?, 'dry', NULL, NULL, ?)`,
        )
        .run(treeId, profileId, slotIndex, treeKind, nowMs);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'plant_orchard_tree', 0, ?, 0, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -def.plantCostBucks,
          -def.plantCostWood,
          JSON.stringify({ treeId, treeKind, slotIndex }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      treeId,
    };
  }

  waterTree(profileId: string, treeId: string, nowMs = this.runtime.now()): { profile: ReturnType<FarmRepository['getProfileSnapshot']> } {
    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const tree = this.db
        .prepare(
          'SELECT id, tree_kind, status, watered_at_ms, ready_at_ms FROM orchard_trees WHERE profile_id = ? AND id = ?',
        )
        .get(profileId, treeId) as
        | { id: string; tree_kind: string; status: string; watered_at_ms: number | null; ready_at_ms: number | null }
        | undefined;
      if (!tree) throw new DomainError(404, 'TREE_NOT_FOUND', 'Orchard tree not found');

      const def = ORCHARD_TREE_DEFS[tree.tree_kind as OrchardTreeKind];
      const boostWindows = loadBoostWindows(this.db, profileId);
      const evalState = evaluateOrchardTreeState(
        String(tree.status),
        tree.ready_at_ms !== null ? Number(tree.ready_at_ms) : null,
        nowMs,
        tree.watered_at_ms !== null ? Number(tree.watered_at_ms) : null,
        boostWindows,
      );
      if (evalState.status !== 'dry') {
        throw new DomainError(
          409,
          'ORCHARD_NOT_DRY',
          `${def.name} is already ${evalState.status}`,
        );
      }

      const { backedUsed } = spendWaterInTx(this.db, profileId, def.waterCost, nowMs);
      const readyAtMs = nowMs + def.growthSeconds * 1000;
      this.db
        .prepare(
          `UPDATE orchard_trees
           SET status = 'growing', watered_at_ms = ?, ready_at_ms = ?
           WHERE profile_id = ? AND id = ?`,
        )
        .run(nowMs, readyAtMs, profileId, treeId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'water_orchard_tree', ?, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -def.waterCost,
          JSON.stringify({ treeId, treeKind: def.kind, backedUsed }),
          nowMs,
        );
    });

    return { profile: this.farmRepo.getProfileSnapshot(profileId, nowMs) };
  }

  harvestTree(
    profileId: string,
    treeId: string,
    nowMs = this.runtime.now(),
  ): HarvestOrchardResponse {
    let fruitItemKey = '';
    let quantity = 0;
    let xpGained = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, xp, wood, shed_tier, barn_repaired FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; xp: number; wood: number; shed_tier: number; barn_repaired: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const tree = this.db
        .prepare(
          'SELECT id, tree_kind, status, watered_at_ms, ready_at_ms FROM orchard_trees WHERE profile_id = ? AND id = ?',
        )
        .get(profileId, treeId) as
        | { id: string; tree_kind: string; status: string; watered_at_ms: number | null; ready_at_ms: number | null }
        | undefined;
      if (!tree) throw new DomainError(404, 'TREE_NOT_FOUND', 'Orchard tree not found');

      const def = ORCHARD_TREE_DEFS[tree.tree_kind as OrchardTreeKind];
      const boostWindows = loadBoostWindows(this.db, profileId);
      const evalState = evaluateOrchardTreeState(
        String(tree.status),
        tree.ready_at_ms !== null ? Number(tree.ready_at_ms) : null,
        nowMs,
        tree.watered_at_ms !== null ? Number(tree.watered_at_ms) : null,
        boostWindows,
      );
      if (evalState.status !== 'ready') {
        throw new DomainError(
          409,
          'ORCHARD_NOT_READY',
          `${def.name} is ${evalState.status}, not ready to harvest`,
        );
      }

      const inventory = this.loadInventory(profileId);
      const shedUsed = calculateShedUsed(Number(p.wood), inventory);
      const shedCap = calculateShedCapacity(Number(p.shed_tier), Boolean(p.barn_repaired));
      quantity = def.yieldQty;
      if (shedUsed + quantity > shedCap) {
        throw new DomainError(
          409,
          'SHED_FULL',
          `Shed full (${shedUsed}/${shedCap}). Sell items or upgrade Shed.`,
        );
      }

      fruitItemKey = def.fruitItemKey;
      xpGained = def.xpPerHarvest;
      const nextXp = Number(p.xp) + xpGained;
      const nextLevel = levelForXp(nextXp);

      this.db
        .prepare(
          `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
           ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity`,
        )
        .run(profileId, fruitItemKey, quantity);

      // Perennial: reset permanently planted tree back to 'dry' for endless regrow cycles
      this.db
        .prepare(
          `UPDATE orchard_trees
           SET status = 'dry', watered_at_ms = NULL, ready_at_ms = NULL
           WHERE profile_id = ? AND id = ?`,
        )
        .run(profileId, treeId);

      this.db
        .prepare('UPDATE profiles SET xp = ?, level = ?, updated_at_ms = ? WHERE id = ?')
        .run(nextXp, nextLevel, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'harvest_orchard_tree', 0, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          JSON.stringify({ treeId, treeKind: def.kind, fruitItemKey, quantity, xpGained }),
          nowMs,
        );
      emitGameEventInTx(this.db, profileId, 'harvest_crop', 1, nowMs);
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      fruitItemKey,
      quantity,
      xpGained,
    };
  }

  private loadInventory(profileId: string): Record<string, number> {
    const inv: Record<string, number> = {};
    const rows = this.db
      .prepare('SELECT item_key, quantity FROM inventory_items WHERE profile_id = ? AND quantity > 0')
      .all(profileId);
    for (const r of rows) {
      inv[String(r.item_key)] = Number(r.quantity);
    }
    return inv;
  }
}
