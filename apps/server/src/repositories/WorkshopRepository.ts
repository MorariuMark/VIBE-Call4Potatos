import type { DatabaseSync } from 'node:sqlite';
import {
  QUARRY_CONFIG,
  TOOL_UPGRADE_TIERS,
  calculateShedCapacity,
  calculateShedUsed,
  levelForXp,
  type MineQuarryResponse,
  type ToolKind,
  type UpgradeToolResponse,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';

const TOOL_COLUMN_MAP: Record<ToolKind, 'hoe_tier' | 'can_tier' | 'axe_tier'> = {
  hoe: 'hoe_tier',
  can: 'can_tier',
  axe: 'axe_tier',
};

const TOOL_LABELS: Record<ToolKind, string> = {
  hoe: 'Harvest Hoe',
  can: 'Watering Can',
  axe: 'Forest Axe',
};

/**
 * Handles Quarry mining (Stone, Iron Ore, Gold Ore) and Forge tool upgrades
 * (Hoe, Watering Can, Forest Axe Tiers 1-3).
 */
export class WorkshopRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  mineQuarry(profileId: string, nowMs = this.runtime.now()): MineQuarryResponse {
    let stoneGained = 0;
    let ironGained = 0;
    let goldOreGained = 0;
    const xpGained = QUARRY_CONFIG.xpPerMine;

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare(
          `SELECT id, level, xp, wood, shed_tier, barn_repaired, quarry_last_mined_at_ms
           FROM profiles WHERE id = ?`,
        )
        .get(profileId) as
        | {
            id: string;
            level: number;
            xp: number;
            wood: number;
            shed_tier: number;
            barn_repaired: number;
            quarry_last_mined_at_ms: number | null;
          }
        | undefined;
      if (!p) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const level = Number(p.level);
      if (level < QUARRY_CONFIG.unlockLevel) {
        throw new DomainError(
          403,
          'QUARRY_LOCKED',
          `Quarry unlocks at Level ${QUARRY_CONFIG.unlockLevel}`,
        );
      }

      const lastMinedMs =
        p.quarry_last_mined_at_ms !== null && p.quarry_last_mined_at_ms !== undefined
          ? Number(p.quarry_last_mined_at_ms)
          : null;
      const cooldownMs = QUARRY_CONFIG.cooldownSeconds * 1000;
      if (lastMinedMs !== null && nowMs < lastMinedMs + cooldownMs) {
        const secsLeft = Math.ceil((lastMinedMs + cooldownMs - nowMs) / 1000);
        throw new DomainError(
          409,
          'QUARRY_COOLDOWN',
          `Quarry vein recharging (${secsLeft}s remaining)`,
        );
      }

      stoneGained = this.runtime.randomInt(QUARRY_CONFIG.stoneMin, QUARRY_CONFIG.stoneMax + 1);
      ironGained =
        level >= QUARRY_CONFIG.ironUnlockLevel ? this.runtime.randomInt(1, 3) : 0;
      goldOreGained =
        level >= QUARRY_CONFIG.goldUnlockLevel && this.runtime.randomInt(0, 100) < 40 ? 1 : 0;

      const inventory = this.loadInventory(profileId);
      const shedUsed = calculateShedUsed(Number(p.wood), inventory);
      const shedCap = calculateShedCapacity(Number(p.shed_tier), Boolean(p.barn_repaired));
      const totalOre = stoneGained + ironGained + goldOreGained;
      if (shedUsed + totalOre > shedCap) {
        throw new DomainError(
          409,
          'SHED_FULL',
          `Shed full (${shedUsed}/${shedCap}). Free space before mining Quarry.`,
        );
      }

      this.adjustInventory(profileId, 'mat:stone', stoneGained);
      if (ironGained > 0) {
        this.adjustInventory(profileId, 'mat:iron_ore', ironGained);
      }
      if (goldOreGained > 0) {
        this.adjustInventory(profileId, 'mat:gold_ore', goldOreGained);
      }

      const nextXp = Number(p.xp) + xpGained;
      const nextLevel = levelForXp(nextXp);
      this.db
        .prepare(
          `UPDATE profiles
           SET quarry_last_mined_at_ms = ?, xp = ?, level = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(nowMs, nextXp, nextLevel, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'mine_quarry', 0, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          JSON.stringify({ stoneGained, ironGained, goldOreGained, xpGained }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      stoneGained,
      ironGained,
      goldOreGained,
      xpGained,
    };
  }

  upgradeTool(
    profileId: string,
    toolKind: ToolKind,
    nowMs = this.runtime.now(),
  ): UpgradeToolResponse {
    if (!(toolKind in TOOL_COLUMN_MAP)) {
      throw new DomainError(400, 'INVALID_TOOL', `Unknown tool: ${String(toolKind)}`);
    }

    let newTier = 1;
    const colName = TOOL_COLUMN_MAP[toolKind];
    const label = TOOL_LABELS[toolKind];

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare(
          `SELECT id, farm_bucks, hoe_tier, can_tier, axe_tier
           FROM profiles WHERE id = ?`,
        )
        .get(profileId) as
        | {
            id: string;
            farm_bucks: number;
            hoe_tier: number;
            can_tier: number;
            axe_tier: number;
          }
        | undefined;
      if (!p) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const currentTier = Number(p[colName] ?? 1);
      const nextCfg = TOOL_UPGRADE_TIERS.find((t) => t.tier === currentTier + 1);
      if (!nextCfg) {
        throw new DomainError(409, 'TOOL_MAX_TIER', `${label} is already at maximum tier`);
      }

      if (Number(p.farm_bucks) < nextCfg.costBucks) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${nextCfg.costBucks} Farm Bucks`);
      }
      const ownedPlanks = this.getInventoryQty(profileId, 'mat:plank');
      if (ownedPlanks < nextCfg.costPlanks) {
        throw new DomainError(
          400,
          'INSUFFICIENT_PLANKS',
          `Need ${nextCfg.costPlanks} Planks (have ${ownedPlanks})`,
        );
      }
      const ownedStone = this.getInventoryQty(profileId, 'mat:stone');
      if (ownedStone < nextCfg.costStone) {
        throw new DomainError(
          400,
          'INSUFFICIENT_STONE',
          `Need ${nextCfg.costStone} Stone (have ${ownedStone})`,
        );
      }
      if (nextCfg.costIronOre > 0) {
        const ownedIron = this.getInventoryQty(profileId, 'mat:iron_ore');
        if (ownedIron < nextCfg.costIronOre) {
          throw new DomainError(
            400,
            'INSUFFICIENT_IRON',
            `Need ${nextCfg.costIronOre} Iron Ore (have ${ownedIron})`,
          );
        }
        this.adjustInventory(profileId, 'mat:iron_ore', -nextCfg.costIronOre);
      }

      if (nextCfg.costPlanks > 0) {
        this.adjustInventory(profileId, 'mat:plank', -nextCfg.costPlanks);
      }
      if (nextCfg.costStone > 0) {
        this.adjustInventory(profileId, 'mat:stone', -nextCfg.costStone);
      }

      newTier = nextCfg.tier;
      this.db
        .prepare(
          `UPDATE profiles
           SET farm_bucks = farm_bucks - ?, ${colName} = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(nextCfg.costBucks, newTier, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'upgrade_tool', 0, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -nextCfg.costBucks,
          JSON.stringify({ toolKind, newTier, tierName: nextCfg.name }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      toolKind,
      newTier,
    };
  }

  private getInventoryQty(profileId: string, itemKey: string): number {
    const row = this.db
      .prepare('SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = ?')
      .get(profileId, itemKey) as { quantity?: number } | undefined;
    return Number(row?.quantity ?? 0);
  }

  private adjustInventory(profileId: string, itemKey: string, delta: number): void {
    const current = this.getInventoryQty(profileId, itemKey);
    const next = current + delta;
    if (next <= 0) {
      this.db
        .prepare('DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ?')
        .run(profileId, itemKey);
    } else {
      this.db
        .prepare(
          `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
           ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = excluded.quantity`,
        )
        .run(profileId, itemKey, next);
    }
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
