import type { DatabaseSync } from 'node:sqlite';
import {
  CROP_CONFIGS,
  DECOR_DEFS,
  FARM_ZONES,
  ITEM_DEFS,
  MAX_VILLAGER_VISITORS,
  ROADSIDE_MAX_SLOTS,
  VILLAGER_DEFS,
  VISITOR_DURATION_SECONDS,
  applyBeautyXpBonus,
  calculateFarmBeauty,
  calculateShedCapacity,
  calculateShedUsed,
  calculateStandPriceBounds,
  calculateStandSaleSeconds,
  footprintsOverlap,
  isDecorKind,
  isPlacementInsideZone,
  levelForXp,
  type BuyDecorResponse,
  type CollectStandResponse,
  type CropId,
  type DecorKind,
  type FulfillVisitorResponse,
  type GridRotation,
  type PlacementKind,
  type PlacementRecord,
  type ProfileSnapshot,
  type RoadsideListingSnapshot,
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

export function loadRoadsideStandSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
): RoadsideListingSnapshot[] {
  const rows = db
    .prepare(
      `SELECT slot_index, item_key, quantity, price_per_unit_bucks, listed_at_ms, sells_at_ms
       FROM roadside_listings
       WHERE profile_id = ?
       ORDER BY slot_index ASC`,
    )
    .all(profileId) as Array<{
    slot_index: number;
    item_key: string;
    quantity: number;
    price_per_unit_bucks: number;
    listed_at_ms: number;
    sells_at_ms: number;
  }>;

  return rows.map((r) => {
    const qty = Number(r.quantity);
    const price = Number(r.price_per_unit_bucks);
    const sellsAtMs = Number(r.sells_at_ms);
    const sold = nowMs >= sellsAtMs;
    return {
      slotIndex: Number(r.slot_index),
      itemKey: String(r.item_key),
      quantity: qty,
      pricePerUnitBucks: price,
      totalBucks: qty * price,
      listedAtMs: Number(r.listed_at_ms),
      sellsAtMs,
      status: sold ? 'sold' : 'listed',
      remainingSeconds: sold ? 0 : Math.max(1, Math.ceil((sellsAtMs - nowMs) / 1000)),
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

  listStandItem(
    profileId: string,
    slotIndex: number,
    itemKey: string,
    quantity: number,
    pricePerUnitBucks: number,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= ROADSIDE_MAX_SLOTS) {
      throw new DomainError(400, 'INVALID_STAND_SLOT', `Slot must be 0..${ROADSIDE_MAX_SLOTS - 1}`);
    }
    const def = ITEM_DEFS[itemKey];
    if (!def || !def.sellable || def.sellBucksPerUnit <= 0) {
      throw new DomainError(400, 'INVALID_ITEM', `Item cannot be listed on Roadside Stand: ${itemKey}`);
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new DomainError(400, 'INVALID_QUANTITY', 'Quantity must be between 1 and 99');
    }
    const bounds = calculateStandPriceBounds(def.sellBucksPerUnit);
    if (
      !Number.isInteger(pricePerUnitBucks) ||
      pricePerUnitBucks < bounds.min ||
      pricePerUnitBucks > bounds.max
    ) {
      throw new DomainError(
        400,
        'INVALID_PRICE',
        `Price must be ${bounds.min}–${bounds.max} Farm Bucks for ${def.name}`,
      );
    }

    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const existingSlot = this.db
        .prepare('SELECT slot_index FROM roadside_listings WHERE profile_id = ? AND slot_index = ?')
        .get(profileId, slotIndex);
      if (existingSlot) {
        throw new DomainError(409, 'STAND_SLOT_OCCUPIED', `Stand slot #${slotIndex + 1} is already occupied`);
      }

      const invRow = this.db
        .prepare('SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = ?')
        .get(profileId, itemKey) as { quantity: number } | undefined;
      const owned = Number(invRow?.quantity ?? 0);
      if (owned < quantity) {
        throw new DomainError(400, 'INSUFFICIENT_CROPS', `Need ${quantity} ${def.name} (have ${owned})`);
      }

      this.db
        .prepare('UPDATE inventory_items SET quantity = quantity - ? WHERE profile_id = ? AND item_key = ?')
        .run(quantity, profileId, itemKey);
      this.db
        .prepare('DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ? AND quantity <= 0')
        .run(profileId, itemKey);

      const saleSec = calculateStandSaleSeconds(pricePerUnitBucks, def.sellBucksPerUnit);
      const sellsAtMs = nowMs + saleSec * 1000;

      this.db
        .prepare(
          `INSERT INTO roadside_listings (
            profile_id, slot_index, item_key, quantity, price_per_unit_bucks, listed_at_ms, sells_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(profileId, slotIndex, itemKey, quantity, pricePerUnitBucks, nowMs, sellsAtMs);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'stand_list', 0, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          JSON.stringify({ slotIndex, itemKey, quantity, pricePerUnitBucks, saleSec }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }

  collectStandSlot(
    profileId: string,
    slotIndex: number,
    nowMs = this.runtime.now(),
  ): CollectStandResponse {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= ROADSIDE_MAX_SLOTS) {
      throw new DomainError(400, 'INVALID_STAND_SLOT', `Slot must be 0..${ROADSIDE_MAX_SLOTS - 1}`);
    }
    let bucksGained = 0;
    let itemKey = '';
    let quantity = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const row = this.db
        .prepare(
          `SELECT item_key, quantity, price_per_unit_bucks, sells_at_ms
           FROM roadside_listings WHERE profile_id = ? AND slot_index = ?`,
        )
        .get(profileId, slotIndex) as
        | {
            item_key: string;
            quantity: number;
            price_per_unit_bucks: number;
            sells_at_ms: number;
          }
        | undefined;
      if (!row) {
        throw new DomainError(404, 'STAND_SLOT_EMPTY', 'Nothing listed in that Roadside Stand slot');
      }
      if (nowMs < Number(row.sells_at_ms)) {
        const rem = Math.max(1, Math.ceil((Number(row.sells_at_ms) - nowMs) / 1000));
        throw new DomainError(409, 'STAND_NOT_SOLD', `Still waiting for a traveler (${rem}s left)`);
      }

      itemKey = String(row.item_key);
      quantity = Number(row.quantity);
      bucksGained = quantity * Number(row.price_per_unit_bucks);

      this.db
        .prepare('DELETE FROM roadside_listings WHERE profile_id = ? AND slot_index = ?')
        .run(profileId, slotIndex);
      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
        .run(bucksGained, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'stand_collect', 0, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          bucksGained,
          JSON.stringify({ slotIndex, itemKey, quantity }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      bucksGained,
      itemKey,
      quantity,
    };
  }

  cancelStandSlot(
    profileId: string,
    slotIndex: number,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= ROADSIDE_MAX_SLOTS) {
      throw new DomainError(400, 'INVALID_STAND_SLOT', `Slot must be 0..${ROADSIDE_MAX_SLOTS - 1}`);
    }

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, wood, shed_tier, barn_repaired FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; wood: number; shed_tier: number; barn_repaired: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const row = this.db
        .prepare(
          `SELECT item_key, quantity FROM roadside_listings WHERE profile_id = ? AND slot_index = ?`,
        )
        .get(profileId, slotIndex) as { item_key: string; quantity: number } | undefined;
      if (!row) {
        throw new DomainError(404, 'STAND_SLOT_EMPTY', 'Nothing listed in that Roadside Stand slot');
      }

      const itemKey = String(row.item_key);
      const qty = Number(row.quantity);
      const slotsPer = ITEM_DEFS[itemKey]?.shedSlotsPerUnit ?? 1;
      const invRows = this.db
        .prepare('SELECT item_key, quantity FROM inventory_items WHERE profile_id = ?')
        .all(profileId) as Array<{ item_key: string; quantity: number }>;
      const invMap: Record<string, number> = {};
      for (const r of invRows) invMap[String(r.item_key)] = Number(r.quantity);

      const used = calculateShedUsed(Number(p.wood), invMap);
      const cap = calculateShedCapacity(Number(p.shed_tier), Boolean(p.barn_repaired));
      if (used + qty * slotsPer > cap) {
        throw new DomainError(409, 'SHED_FULL', `Shed full (${used}/${cap}) — cannot return items`);
      }

      this.db
        .prepare('DELETE FROM roadside_listings WHERE profile_id = ? AND slot_index = ?')
        .run(profileId, slotIndex);
      this.db
        .prepare(
          `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
           ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = inventory_items.quantity + excluded.quantity`,
        )
        .run(profileId, itemKey, qty);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'stand_cancel', 0, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          JSON.stringify({ slotIndex, itemKey, quantity: qty }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }
}
