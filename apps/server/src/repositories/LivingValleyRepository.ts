import type { DatabaseSync } from 'node:sqlite';
import {
  DECOR_DEFS,
  FARM_ZONES,
  calculateFarmBeauty,
  footprintsOverlap,
  isDecorKind,
  isPlacementInsideZone,
  type BuyDecorResponse,
  type DecorKind,
  type GridRotation,
  type PlacementKind,
  type PlacementRecord,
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
}
