import type { DatabaseSync } from 'node:sqlite';
import {
  BUILDING_DEFS,
  ITEM_DEFS,
  calculateShedCapacity,
  calculateShedUsed,
  findCompletionRealMs,
  findRecipeDef,
  levelForXp,
  type BoostWindow,
  type BuildingKind,
  type BuildingSnapshot,
  type ProductionJobSnapshot,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { loadBoostWindows } from './RainstormRepository.js';

interface RawProductionJobRow {
  id: string;
  building_kind: string;
  recipe_id: string;
  started_at_ms: number;
  completes_at_ms: number;
}

function evaluateBuildingQueueJobs(
  rows: readonly RawProductionJobRow[],
  nowMs: number,
  boostWindows: readonly BoostWindow[],
): ProductionJobSnapshot[] {
  let prevRawCompletesAtMs: number | null = null;
  let prevEffectiveCompleteMs: number | null = null;
  const snapshots: ProductionJobSnapshot[] = [];

  for (const row of rows) {
    const recipe = findRecipeDef(String(row.recipe_id));
    if (!recipe) continue;
    const rawStartMs = Number(row.started_at_ms);
    const rawCompletesMs = Number(row.completes_at_ms);
    const durationMs = Math.max(0, rawCompletesMs - rawStartMs);

    const startedAtMs: number =
      prevRawCompletesAtMs !== null &&
      prevEffectiveCompleteMs !== null &&
      rawStartMs <= prevRawCompletesAtMs
        ? Math.min(rawStartMs, prevEffectiveCompleteMs)
        : rawStartMs;

    const completesAtMs: number =
      boostWindows.length > 0
        ? findCompletionRealMs(startedAtMs, durationMs, boostWindows)
        : rawCompletesMs;

    prevRawCompletesAtMs = rawCompletesMs;
    prevEffectiveCompleteMs = completesAtMs;

    const status =
      nowMs >= completesAtMs ? 'ready' : nowMs >= startedAtMs ? 'in_progress' : 'queued';
    const remainingSeconds = Math.max(0, Math.ceil((completesAtMs - nowMs) / 1000));
    snapshots.push({
      id: String(row.id),
      buildingKind: String(row.building_kind) as BuildingKind,
      recipeId: recipe.id,
      outputItemKey: recipe.outputItemKey,
      outputQty: recipe.outputQty,
      startedAtMs,
      completesAtMs,
      status,
      remainingSeconds,
    });
  }

  return snapshots;
}

export function loadBuildingsSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
  boostWindows: readonly BoostWindow[] = [],
): BuildingSnapshot[] {
  const builtRows = db
    .prepare('SELECT building_kind, queue_slots FROM production_buildings WHERE profile_id = ?')
    .all(profileId) as Array<{ building_kind: string; queue_slots: number }>;
  const builtByKind = new Map(builtRows.map((r) => [String(r.building_kind), Number(r.queue_slots)]));

  const jobRows = db
    .prepare(
      `SELECT id, building_kind, recipe_id, started_at_ms, completes_at_ms
       FROM production_jobs
       WHERE profile_id = ? AND collected_at_ms IS NULL
       ORDER BY started_at_ms ASC, completes_at_ms ASC`,
    )
    .all(profileId) as unknown as RawProductionJobRow[];

  const rawByKind = new Map<string, RawProductionJobRow[]>();
  for (const row of jobRows) {
    const kind = String(row.building_kind);
    const list = rawByKind.get(kind) ?? [];
    list.push(row);
    rawByKind.set(kind, list);
  }

  return (Object.keys(BUILDING_DEFS) as BuildingKind[]).map((kind) => {
    const slots = builtByKind.get(kind);
    const rowsForKind = rawByKind.get(kind) ?? [];
    return {
      kind,
      built: slots !== undefined,
      queueSlots: slots ?? BUILDING_DEFS[kind].baseQueueSlots,
      jobs: evaluateBuildingQueueJobs(rowsForKind, nowMs, boostWindows),
    };
  });
}

/**
 * Manages crafting & processing buildings (Sawmill, Feed Mill, Bakery, Preserves Kitchen,
 * Loom, Dairy), queue slot upgrades, atomic job starts, and double-collect-safe pickups.
 */
export class ProductionRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  buildBuilding(
    profileId: string,
    kind: BuildingKind,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    const def = BUILDING_DEFS[kind];
    if (!def) {
      throw new DomainError(400, 'INVALID_BUILDING', `Unknown building: ${kind}`);
    }

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, level, farm_bucks, wood, barn_repaired FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; level: number; farm_bucks: number; wood: number; barn_repaired: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const existing = this.db
        .prepare('SELECT building_kind FROM production_buildings WHERE profile_id = ? AND building_kind = ?')
        .get(profileId, kind);
      if (existing) {
        throw new DomainError(409, 'BUILDING_ALREADY_BUILT', `${def.name} is already built`);
      }

      if (Number(p.level) < def.unlockLevel) {
        throw new DomainError(400, 'LEVEL_LOCKED', `${def.name} unlocks at Level ${def.unlockLevel}`);
      }
      if (def.requiresBarnRepaired && !Boolean(p.barn_repaired)) {
        throw new DomainError(
          400,
          'BARN_NOT_REPAIRED',
          `Repair the Broken Barn before building ${def.name}`,
        );
      }
      if (Number(p.farm_bucks) < def.buildCostBucks) {
        throw new DomainError(
          400,
          'INSUFFICIENT_BUCKS',
          `Need ${def.buildCostBucks} Farm Bucks`,
        );
      }
      if (Number(p.wood) < def.buildCostWood) {
        throw new DomainError(400, 'INSUFFICIENT_WOOD', `Need ${def.buildCostWood} Wood`);
      }

      this.db
        .prepare(
          'UPDATE profiles SET farm_bucks = farm_bucks - ?, wood = wood - ?, updated_at_ms = ? WHERE id = ?',
        )
        .run(def.buildCostBucks, def.buildCostWood, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO production_buildings (profile_id, building_kind, queue_slots, built_at_ms)
           VALUES (?, ?, ?, ?)`,
        )
        .run(profileId, kind, def.baseQueueSlots, nowMs);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'build_station', 0, ?, 0, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -def.buildCostBucks,
          -def.buildCostWood,
          JSON.stringify({ buildingKind: kind }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }

  upgradeQueueSlots(
    profileId: string,
    kind: BuildingKind,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    const def = BUILDING_DEFS[kind];
    if (!def) {
      throw new DomainError(400, 'INVALID_BUILDING', `Unknown building: ${kind}`);
    }

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, farm_bucks FROM profiles WHERE id = ?')
        .get(profileId) as { id: string; farm_bucks: number } | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const bRow = this.db
        .prepare(
          'SELECT queue_slots FROM production_buildings WHERE profile_id = ? AND building_kind = ?',
        )
        .get(profileId, kind) as { queue_slots: number } | undefined;
      if (!bRow) {
        throw new DomainError(404, 'BUILDING_NOT_BUILT', `Build ${def.name} first`);
      }

      const curSlots = Number(bRow.queue_slots);
      if (curSlots >= def.maxQueueSlots) {
        throw new DomainError(409, 'MAX_SLOTS_REACHED', `${def.name} already has max queue slots`);
      }
      const cost = def.slotUpgradeCostBucks[curSlots] ?? 200;
      if (Number(p.farm_bucks) < cost) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${cost} Farm Bucks`);
      }

      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks - ?, updated_at_ms = ? WHERE id = ?')
        .run(cost, nowMs, profileId);
      this.db
        .prepare(
          'UPDATE production_buildings SET queue_slots = ? WHERE profile_id = ? AND building_kind = ?',
        )
        .run(curSlots + 1, profileId, kind);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'upgrade_station_slots', 0, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -cost,
          JSON.stringify({ buildingKind: kind, newSlots: curSlots + 1 }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }

  startJob(
    profileId: string,
    kind: BuildingKind,
    recipeId: string,
    nowMs = this.runtime.now(),
  ): { profile: ProfileSnapshot; jobId: string } {
    const def = BUILDING_DEFS[kind];
    if (!def) {
      throw new DomainError(400, 'INVALID_BUILDING', `Unknown building: ${kind}`);
    }
    const recipe = findRecipeDef(recipeId);
    if (!recipe || recipe.buildingKind !== kind) {
      throw new DomainError(400, 'INVALID_RECIPE', `Invalid recipe ${recipeId} for ${kind}`);
    }

    const jobId = this.runtime.randomUUID();

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, level, wood FROM profiles WHERE id = ?')
        .get(profileId) as { id: string; level: number; wood: number } | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      if (Number(p.level) < recipe.unlockLevel) {
        throw new DomainError(400, 'LEVEL_LOCKED', `Unlocks at Level ${recipe.unlockLevel}`);
      }

      const bRow = this.db
        .prepare(
          'SELECT queue_slots FROM production_buildings WHERE profile_id = ? AND building_kind = ?',
        )
        .get(profileId, kind) as { queue_slots: number } | undefined;
      if (!bRow) {
        throw new DomainError(404, 'BUILDING_NOT_BUILT', `Build ${def.name} first`);
      }

      const activeJobs = this.db
        .prepare(
          `SELECT completes_at_ms FROM production_jobs
           WHERE profile_id = ? AND building_kind = ? AND collected_at_ms IS NULL
           ORDER BY completes_at_ms DESC`,
        )
        .all(profileId, kind) as Array<{ completes_at_ms: number }>;

      if (activeJobs.length >= Number(bRow.queue_slots)) {
        throw new DomainError(409, 'QUEUE_FULL', `${def.name} queue is full`);
      }

      // Verify and deduct inputs
      let woodDelta = 0;
      for (const inp of recipe.inputs) {
        if (inp.itemKey === 'wood') {
          if (Number(p.wood) < inp.quantity) {
            throw new DomainError(
              400,
              'INSUFFICIENT_WOOD',
              `Need ${inp.quantity} Wood`,
            );
          }
          woodDelta -= inp.quantity;
        } else {
          const row = this.db
            .prepare('SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = ?')
            .get(profileId, inp.itemKey) as { quantity: number } | undefined;
          const owned = Number(row?.quantity ?? 0);
          if (owned < inp.quantity) {
            const itemName = ITEM_DEFS[inp.itemKey]?.name ?? inp.itemKey;
            throw new DomainError(
              400,
              'INSUFFICIENT_INPUTS',
              `Need ${inp.quantity} ${itemName} (have ${owned})`,
            );
          }
        }
      }

      for (const inp of recipe.inputs) {
        if (inp.itemKey === 'wood') continue;
        this.db
          .prepare(
            `UPDATE inventory_items SET quantity = quantity - ?
             WHERE profile_id = ? AND item_key = ?`,
          )
          .run(inp.quantity, profileId, inp.itemKey);
        this.db
          .prepare(
            'DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ? AND quantity <= 0',
          )
          .run(profileId, inp.itemKey);
      }

      if (woodDelta !== 0) {
        this.db
          .prepare('UPDATE profiles SET wood = wood + ?, updated_at_ms = ? WHERE id = ?')
          .run(woodDelta, nowMs, profileId);
      } else {
        this.db.prepare('UPDATE profiles SET updated_at_ms = ? WHERE id = ?').run(nowMs, profileId);
      }

      const lastTailMs = activeJobs.length > 0 ? Number(activeJobs[0].completes_at_ms) : nowMs;
      const startedAtMs = Math.max(nowMs, lastTailMs);
      const completesAtMs = startedAtMs + recipe.craftSeconds * 1000;

      this.db
        .prepare(
          `INSERT INTO production_jobs (
            id, profile_id, building_kind, recipe_id, started_at_ms, completes_at_ms, collected_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, NULL)`,
        )
        .run(jobId, profileId, kind, recipe.id, startedAtMs, completesAtMs);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'start_production', 0, 0, 0, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          woodDelta,
          JSON.stringify({ buildingKind: kind, recipeId: recipe.id, jobId }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      jobId,
    };
  }

  collectJob(
    profileId: string,
    jobId: string,
    nowMs = this.runtime.now(),
  ): { profile: ProfileSnapshot; outputItemKey: string; quantity: number; xpGained: number } {
    let outputItemKey = '';
    let quantity = 0;
    let xpGained = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, xp, wood, shed_tier, barn_repaired FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; xp: number; wood: number; shed_tier: number; barn_repaired: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const job = this.db
        .prepare('SELECT id, building_kind, recipe_id, collected_at_ms FROM production_jobs WHERE id = ? AND profile_id = ?')
        .get(jobId, profileId) as
        | {
            id: string;
            building_kind: string;
            recipe_id: string;
            collected_at_ms: number | null;
          }
        | undefined;
      if (!job) throw new DomainError(404, 'JOB_NOT_FOUND', 'Production job not found');

      if (job.collected_at_ms !== null && job.collected_at_ms !== undefined) {
        throw new DomainError(409, 'JOB_ALREADY_COLLECTED', 'Production output already collected');
      }

      const boostWindows = loadBoostWindows(this.db, profileId);
      const kindRows = this.db
        .prepare(
          `SELECT id, building_kind, recipe_id, started_at_ms, completes_at_ms
           FROM production_jobs
           WHERE profile_id = ? AND building_kind = ? AND collected_at_ms IS NULL
           ORDER BY started_at_ms ASC, completes_at_ms ASC`,
        )
        .all(profileId, job.building_kind) as unknown as RawProductionJobRow[];
      const evaluated = evaluateBuildingQueueJobs(kindRows, nowMs, boostWindows).find(
        (j) => j.id === jobId,
      );
      if (!evaluated) {
        throw new DomainError(400, 'INVALID_RECIPE', 'Recipe missing');
      }
      if (evaluated.status !== 'ready') {
        const rem = Math.max(1, evaluated.remainingSeconds);
        throw new DomainError(409, 'JOB_NOT_READY', `Still crafting (${rem}s left)`);
      }

      const recipe = findRecipeDef(String(job.recipe_id));
      if (!recipe) throw new DomainError(400, 'INVALID_RECIPE', 'Recipe missing');

      const invRows = this.db
        .prepare('SELECT item_key, quantity FROM inventory_items WHERE profile_id = ?')
        .all(profileId) as Array<{ item_key: string; quantity: number }>;
      const invMap: Record<string, number> = {};
      for (const r of invRows) invMap[String(r.item_key)] = Number(r.quantity);

      const shedUsed = calculateShedUsed(Number(p.wood), invMap);
      const shedCap = calculateShedCapacity(Number(p.shed_tier), Boolean(p.barn_repaired));
      const slotsPer = ITEM_DEFS[recipe.outputItemKey]?.shedSlotsPerUnit ?? 1;
      if (shedUsed + recipe.outputQty * slotsPer > shedCap) {
        throw new DomainError(
          409,
          'SHED_FULL',
          `Shed full (${shedUsed}/${shedCap}). Sell items or upgrade Shed.`,
        );
      }

      outputItemKey = recipe.outputItemKey;
      quantity = recipe.outputQty;
      xpGained = recipe.xpReward;

      this.db
        .prepare('UPDATE production_jobs SET collected_at_ms = ? WHERE id = ? AND profile_id = ?')
        .run(nowMs, jobId, profileId);

      this.db
        .prepare(
          `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
           ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = inventory_items.quantity + excluded.quantity`,
        )
        .run(profileId, outputItemKey, quantity);

      const nextXp = Number(p.xp) + xpGained;
      const nextLevel = levelForXp(nextXp);
      this.db
        .prepare('UPDATE profiles SET xp = ?, level = ?, updated_at_ms = ? WHERE id = ?')
        .run(nextXp, nextLevel, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'collect_production', 0, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          JSON.stringify({ jobId, recipeId: recipe.id, outputItemKey, quantity, xpGained }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      outputItemKey,
      quantity,
      xpGained,
    };
  }
}
