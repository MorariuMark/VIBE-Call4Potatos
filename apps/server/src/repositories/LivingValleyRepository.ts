import type { DatabaseSync } from 'node:sqlite';
import {
  CROP_CONFIGS,
  DECOR_DEFS,
  FARM_ZONES,
  MAX_VILLAGER_VISITORS,
  VILLAGER_DEFS,
  VISITOR_DURATION_SECONDS,
  applyBeautyXpBonus,
  calculateFarmBeauty,
  footprintsOverlap,
  isDecorKind,
  isPlacementInsideZone,
  levelForXp,
  type BuyDecorResponse,
  type CropId,
  type DecorKind,
  type FulfillVisitorResponse,
  type GridRotation,
  type PlacementKind,
  type PlacementRecord,
  type VillagerVisitorSnapshot,
  type ZoneId,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';

export function loadBeautyXpBonusPct(db: DatabaseSync, profileId: string): number {
  const rows = db
    .prepare('SELECT kind FROM placements WHERE profile_id = ?')
    .all(profileId) as Array<{ kind: string }>;
  return calculateFarmBeauty(rows.map((r) => ({ kind: String(r.kind) as PlacementKind }))).xpBonusPct;
}

function insertVisitorRow(
  db: DatabaseSync,
  profileId: string,
  level: number,
  nowMs: number,
  runtime: ServerRuntime,
  excludeVillagerIds: ReadonlySet<string>,
): void {
  const pool = VILLAGER_DEFS.filter((v) => !excludeVillagerIds.has(v.id));
  const choices = pool.length > 0 ? pool : VILLAGER_DEFS;
  const villager = choices[runtime.randomInt(0, choices.length)];

  const unlockedCrops = (Object.keys(CROP_CONFIGS) as CropId[]).filter(
    (cid) => CROP_CONFIGS[cid].unlockLevel <= level,
  );
  const cropId = unlockedCrops[runtime.randomInt(0, Math.max(1, unlockedCrops.length))] ?? 'wheat';
  const crop = CROP_CONFIGS[cropId];
  const quantity = runtime.randomInt(2, 5);
  const rewardBucks = Math.max(8, Math.round(crop.sellBucksPerUnit * quantity * 1.4));
  const rewardXp = Math.max(8, Math.round(crop.xpPerHarvest * 0.9));

  db.prepare(
    `INSERT INTO villager_visitors (
      id, profile_id, villager_id, item_key, quantity, reward_bucks, reward_xp, arrived_at_ms, expires_at_ms, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting')`,
  ).run(
    `vis_${runtime.randomUUID()}`,
    profileId,
    villager.id,
    `crop:${cropId}`,
    quantity,
    rewardBucks,
    rewardXp,
    nowMs,
    nowMs + VISITOR_DURATION_SECONDS * 1000,
  );
}

/**
 * Ensures up to MAX_VILLAGER_VISITORS cozy NPC visitors are waiting cleanly at the gate.
 */
export function syncAndLoadVisitors(
  db: DatabaseSync,
  profileId: string,
  level: number,
  nowMs: number,
  runtime: ServerRuntime = defaultServerRuntime,
): VillagerVisitorSnapshot[] {
  db.prepare(
    `UPDATE villager_visitors
     SET status = 'expired'
     WHERE profile_id = ? AND status = 'waiting' AND expires_at_ms <= ?`,
  ).run(profileId, nowMs);

  let activeRows = db
    .prepare(
      `SELECT id, villager_id, item_key, quantity, reward_bucks, reward_xp, arrived_at_ms, expires_at_ms
       FROM villager_visitors
       WHERE profile_id = ? AND status = 'waiting' AND expires_at_ms > ?
       ORDER BY arrived_at_ms ASC`,
    )
    .all(profileId, nowMs) as Array<{
    id: string;
    villager_id: string;
    item_key: string;
    quantity: number;
    reward_bucks: number;
    reward_xp: number;
    arrived_at_ms: number;
    expires_at_ms: number;
  }>;

  const targetInitial = Math.min(MAX_VILLAGER_VISITORS, 2);
  if (activeRows.length < targetInitial) {
    const used = new Set(activeRows.map((r) => String(r.villager_id)));
    const needed = targetInitial - activeRows.length;
    for (let i = 0; i < needed; i++) {
      insertVisitorRow(db, profileId, level, nowMs, runtime, used);
      const newest = db
        .prepare(
          `SELECT villager_id FROM villager_visitors
           WHERE profile_id = ? AND status = 'waiting'
           ORDER BY rowid DESC LIMIT 1`,
        )
        .get(profileId) as { villager_id?: string } | undefined;
      if (newest?.villager_id) used.add(String(newest.villager_id));
    }
    activeRows = db
      .prepare(
        `SELECT id, villager_id, item_key, quantity, reward_bucks, reward_xp, arrived_at_ms, expires_at_ms
         FROM villager_visitors
         WHERE profile_id = ? AND status = 'waiting' AND expires_at_ms > ?
         ORDER BY arrived_at_ms ASC`,
      )
      .all(profileId, nowMs) as typeof activeRows;
  }

  return activeRows.slice(0, MAX_VILLAGER_VISITORS).map((r) => {
    const def = VILLAGER_DEFS.find((v) => v.id === String(r.villager_id)) ?? VILLAGER_DEFS[0];
    const expiresAtMs = Number(r.expires_at_ms);
    return {
      id: String(r.id),
      villagerId: def.id,
      name: def.name,
      emoji: def.emoji,
      accentHex: def.accentHex,
      dialogue: def.greeting,
      itemKey: String(r.item_key),
      quantity: Number(r.quantity),
      rewardBucks: Number(r.reward_bucks),
      rewardXp: Number(r.reward_xp),
      arrivedAtMs: Number(r.arrived_at_ms),
      expiresAtMs,
      remainingSeconds: Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000)),
    };
  });
}

/**
 * Manages Living Valley features starting with Decor Shop, Farm Beauty score, and Scarecrows.
 */
export class LivingValleyRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  buyDecor(
    profileId: string,
    decorKind: DecorKind,
    requestedGridX?: number,
    requestedGridZ?: number,
    nowMs = this.runtime.now(),
  ): BuyDecorResponse {
    if (!isDecorKind(decorKind)) {
      throw new DomainError(400, 'INVALID_DECOR', `Unknown decor item: ${String(decorKind)}`);
    }
    const def = DECOR_DEFS[decorKind];
    const placementId = `decor_${decorKind.slice(6)}_${this.runtime.randomUUID()}`;

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, level, farm_bucks, wood FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; level: number; farm_bucks: number; wood: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      if (Number(p.level) < def.unlockLevel) {
        throw new DomainError(
          400,
          'LEVEL_LOCKED',
          `${def.name} unlocks at Level ${def.unlockLevel}`,
        );
      }
      if (Number(p.farm_bucks) < def.costBucks) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${def.costBucks} Farm Bucks`);
      }
      if (Number(p.wood) < def.costWood) {
        throw new DomainError(400, 'INSUFFICIENT_WOOD', `Need ${def.costWood} Wood`);
      }

      if (def.costStone > 0) {
        const stoneRow = this.db
          .prepare("SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = 'mat:stone'")
          .get(profileId) as { quantity: number } | undefined;
        const ownedStone = Number(stoneRow?.quantity ?? 0);
        if (ownedStone < def.costStone) {
          throw new DomainError(
            400,
            'INSUFFICIENT_INPUTS',
            `Need ${def.costStone} Quarry Stone (have ${ownedStone})`,
          );
        }
      }

      const unlockedZoneIds = this.db
        .prepare('SELECT zone_id FROM unlocked_zones WHERE profile_id = ?')
        .all(profileId)
        .map((r) => String(r.zone_id) as ZoneId);
      const unlockedZones = unlockedZoneIds
        .map((zid) => FARM_ZONES[zid])
        .filter((z): z is NonNullable<typeof z> => Boolean(z));

      const currentPlacements: PlacementRecord[] = this.db
        .prepare(
          `SELECT id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
           FROM placements WHERE profile_id = ?`,
        )
        .all(profileId)
        .map((r) => ({
          id: String(r.id),
          kind: String(r.kind) as PlacementKind,
          gridX: Number(r.grid_x),
          gridZ: Number(r.grid_z),
          footprintW: Number(r.footprint_w),
          footprintD: Number(r.footprint_d),
          rotation: Number(r.rotation) as GridRotation,
          zoneId: r.zone_id ? (String(r.zone_id) as ZoneId) : undefined,
          movable: Boolean(r.movable),
        }));

      const tryTile = (gx: number, gz: number): PlacementRecord | null => {
        const candidate: PlacementRecord = {
          id: placementId,
          kind: decorKind,
          gridX: gx,
          gridZ: gz,
          footprintW: 1,
          footprintD: 1,
          rotation: 0,
          movable: true,
        };
        const zone = unlockedZones.find((z) => isPlacementInsideZone(candidate, z));
        if (!zone) return null;
        if (currentPlacements.some((other) => footprintsOverlap(candidate, other))) {
          return null;
        }
        return { ...candidate, zoneId: zone.id };
      };

      let placed: PlacementRecord | null = null;
      if (
        typeof requestedGridX === 'number' &&
        Number.isInteger(requestedGridX) &&
        typeof requestedGridZ === 'number' &&
        Number.isInteger(requestedGridZ)
      ) {
        placed = tryTile(requestedGridX, requestedGridZ);
        if (!placed) {
          throw new DomainError(
            409,
            'INVALID_PLACEMENT',
            'Target tile is out of unlocked bounds or occupied',
          );
        }
      } else {
        outer: for (const z of unlockedZones) {
          for (let gz = z.minZ; gz <= z.maxZ; gz++) {
            for (let gx = z.minX; gx <= z.maxX; gx++) {
              const hit = tryTile(gx, gz);
              if (hit) {
                placed = hit;
                break outer;
              }
            }
          }
        }
      }

      if (!placed) {
        throw new DomainError(
          409,
          'NO_OPEN_TILES',
          'No free 1×1 tile in your unlocked farm zones. Expand a zone or free space in Edit Mode.',
        );
      }

      if (def.costStone > 0) {
        this.db
          .prepare(
            "UPDATE inventory_items SET quantity = quantity - ? WHERE profile_id = ? AND item_key = 'mat:stone'",
          )
          .run(def.costStone, profileId);
        this.db
          .prepare(
            "DELETE FROM inventory_items WHERE profile_id = ? AND item_key = 'mat:stone' AND quantity <= 0",
          )
          .run(profileId);
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET farm_bucks = farm_bucks - ?, wood = wood - ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(def.costBucks, def.costWood, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO placements (
            id, profile_id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
          ) VALUES (?, ?, ?, ?, ?, 1, 1, 0, ?, 1)`,
        )
        .run(placed.id, profileId, decorKind, placed.gridX, placed.gridZ, placed.zoneId ?? null);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'buy_decor', 0, ?, 0, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -def.costBucks,
          -def.costWood,
          JSON.stringify({
            decorKind,
            placementId: placed.id,
            gridX: placed.gridX,
            gridZ: placed.gridZ,
            costStone: def.costStone,
            beautyPoints: def.beautyPoints,
          }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      placementId,
      decorKind,
    };
  }

  fulfillVisitor(
    profileId: string,
    visitorId: string,
    nowMs = this.runtime.now(),
  ): FulfillVisitorResponse {
    let rewardBucks = 0;
    let rewardXp = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, xp, farm_bucks FROM profiles WHERE id = ?')
        .get(profileId) as { id: string; xp: number; farm_bucks: number } | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const vis = this.db
        .prepare(
          `SELECT id, villager_id, item_key, quantity, reward_bucks, reward_xp, expires_at_ms, status
           FROM villager_visitors
           WHERE id = ? AND profile_id = ?`,
        )
        .get(visitorId, profileId) as
        | {
            id: string;
            villager_id: string;
            item_key: string;
            quantity: number;
            reward_bucks: number;
            reward_xp: number;
            expires_at_ms: number;
            status: string;
          }
        | undefined;

      if (!vis) throw new DomainError(404, 'VISITOR_NOT_FOUND', 'Visitor not found');
      if (vis.status !== 'waiting' || nowMs >= Number(vis.expires_at_ms)) {
        throw new DomainError(409, 'VISITOR_UNAVAILABLE', 'Visitor has already left');
      }

      const itemKey = String(vis.item_key);
      const qty = Number(vis.quantity);
      const invRow = this.db
        .prepare('SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = ?')
        .get(profileId, itemKey) as { quantity: number } | undefined;
      const owned = Number(invRow?.quantity ?? 0);
      if (owned < qty) {
        throw new DomainError(400, 'INSUFFICIENT_CROPS', `Need ${qty} items (have ${owned})`);
      }

      this.db
        .prepare('UPDATE inventory_items SET quantity = quantity - ? WHERE profile_id = ? AND item_key = ?')
        .run(qty, profileId, itemKey);
      this.db
        .prepare('DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ? AND quantity <= 0')
        .run(profileId, itemKey);

      const beautyPct = loadBeautyXpBonusPct(this.db, profileId);
      rewardBucks = Number(vis.reward_bucks);
      rewardXp = applyBeautyXpBonus(Number(vis.reward_xp), beautyPct);
      const nextXp = Number(p.xp) + rewardXp;
      const nextLevel = levelForXp(nextXp);

      this.db
        .prepare(
          `UPDATE villager_visitors SET status = 'fulfilled' WHERE id = ? AND profile_id = ?`,
        )
        .run(visitorId, profileId);

      this.db
        .prepare(
          `UPDATE profiles
           SET farm_bucks = farm_bucks + ?, xp = ?, level = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(rewardBucks, nextXp, nextLevel, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'visitor_fulfill', 0, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          rewardBucks,
          JSON.stringify({ visitorId, villagerId: vis.villager_id, itemKey, qty, rewardXp }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      rewardBucks,
      rewardXp,
    };
  }

  dismissVisitor(profileId: string, visitorId: string, nowMs = this.runtime.now()): void {
    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const vis = this.db
        .prepare("SELECT id, status FROM villager_visitors WHERE id = ? AND profile_id = ?")
        .get(visitorId, profileId) as { id: string; status: string } | undefined;
      if (!vis) throw new DomainError(404, 'VISITOR_NOT_FOUND', 'Visitor not found');
      if (vis.status !== 'waiting') {
        throw new DomainError(409, 'VISITOR_UNAVAILABLE', 'Visitor has already left');
      }

      this.db
        .prepare("UPDATE villager_visitors SET status = 'dismissed' WHERE id = ? AND profile_id = ?")
        .run(visitorId, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'visitor_dismiss', 0, 0, 0, 0, ?, ?)`,
        )
        .run(this.runtime.randomUUID(), profileId, JSON.stringify({ visitorId }), nowMs);
    });
  }
}
