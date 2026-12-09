import type { DatabaseSync } from 'node:sqlite';
import {
  ANIMAL_PEN_DEFS,
  ITEM_DEFS,
  calculateShedCapacity,
  calculateShedUsed,
  findCompletionRealMs,
  levelForXp,
  type AnimalPenKind,
  type AnimalPenSnapshot,
  type AnimalPenStatus,
  type BoostWindow,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { loadBoostWindows } from './RainstormRepository.js';
import { spendWaterInTx } from './solvency.js';

function evaluatePenStatus(
  rawStatus: string,
  fedAtMs: number | null,
  readyAtMs: number | null,
  dormantAtMs: number | null,
  nowMs: number,
  boostWindows: readonly BoostWindow[] = [],
): {
  status: AnimalPenStatus;
  remainingSeconds: number;
  effectiveReadyAtMs: number | null;
  effectiveDormantAtMs: number | null;
} {
  if (rawStatus !== 'producing' || readyAtMs === null) {
    return {
      status: 'idle',
      remainingSeconds: 0,
      effectiveReadyAtMs: null,
      effectiveDormantAtMs: null,
    };
  }
  const effectiveReadyAtMs =
    fedAtMs !== null && boostWindows.length > 0
      ? findCompletionRealMs(fedAtMs, Math.max(0, readyAtMs - fedAtMs), boostWindows)
      : readyAtMs;
  const effectiveDormantAtMs =
    dormantAtMs !== null
      ? effectiveReadyAtMs + Math.max(0, dormantAtMs - readyAtMs)
      : null;

  if (effectiveDormantAtMs !== null && nowMs >= effectiveDormantAtMs) {
    return {
      status: 'dormant',
      remainingSeconds: 0,
      effectiveReadyAtMs,
      effectiveDormantAtMs,
    };
  }
  if (nowMs >= effectiveReadyAtMs) {
    return {
      status: 'ready',
      remainingSeconds: 0,
      effectiveReadyAtMs,
      effectiveDormantAtMs,
    };
  }
  return {
    status: 'producing',
    remainingSeconds: Math.max(1, Math.ceil((effectiveReadyAtMs - nowMs) / 1000)),
    effectiveReadyAtMs,
    effectiveDormantAtMs,
  };
}

export function loadAnimalPensSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
  boostWindows: readonly BoostWindow[] = [],
): AnimalPenSnapshot[] {
  const rows = db
    .prepare('SELECT * FROM animal_pens WHERE profile_id = ?')
    .all(profileId) as Array<{
    pen_kind: string;
    animal_count: number;
    status: string;
    fed_at_ms: number | null;
    ready_at_ms: number | null;
    dormant_at_ms: number | null;
  }>;
  const byKind = new Map(rows.map((r) => [String(r.pen_kind), r]));

  return (Object.keys(ANIMAL_PEN_DEFS) as AnimalPenKind[]).map((kind) => {
    const def = ANIMAL_PEN_DEFS[kind];
    const row = byKind.get(kind);
    if (!row) {
      return {
        kind,
        built: false,
        animalCount: 0,
        maxAnimals: def.maxAnimals,
        status: 'idle',
        fedAtMs: null,
        readyAtMs: null,
        dormantAtMs: null,
        remainingSeconds: 0,
      };
    }
    const readyAtMs = row.ready_at_ms !== null ? Number(row.ready_at_ms) : null;
    const dormantAtMs = row.dormant_at_ms !== null ? Number(row.dormant_at_ms) : null;
    const fedAtMs = row.fed_at_ms !== null ? Number(row.fed_at_ms) : null;
    const evalState = evaluatePenStatus(
      String(row.status),
      fedAtMs,
      readyAtMs,
      dormantAtMs,
      nowMs,
      boostWindows,
    );
    return {
      kind,
      built: true,
      animalCount: Number(row.animal_count),
      maxAnimals: def.maxAnimals,
      status: evalState.status,
      fedAtMs,
      readyAtMs: evalState.effectiveReadyAtMs,
      dormantAtMs: evalState.effectiveDormantAtMs,
      remainingSeconds: evalState.remainingSeconds,
    };
  });
}

/**
 * Manages Repaired-Barn Animal Pens (Chicken Coop, Pig Pen, Sheep Pasture, Cow Stall),
 * animal feeding/watering, product collection, and no-permadeath Recovery Tonic revival.
 */
export class AnimalRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  buildPen(profileId: string, kind: AnimalPenKind, nowMs = this.runtime.now()): ProfileSnapshot {
    const def = ANIMAL_PEN_DEFS[kind];
    if (!def) throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${kind}`);

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, level, farm_bucks, wood, barn_repaired FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; level: number; farm_bucks: number; wood: number; barn_repaired: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      if (def.requiresBarnRepaired && !Boolean(p.barn_repaired)) {
        throw new DomainError(400, 'BARN_NOT_REPAIRED', 'Repair the Broken Barn first!');
      }
      if (Number(p.level) < def.unlockLevel) {
        throw new DomainError(400, 'LEVEL_LOCKED', `${def.name} unlocks at Level ${def.unlockLevel}`);
      }
      const existing = this.db
        .prepare('SELECT pen_kind FROM animal_pens WHERE profile_id = ? AND pen_kind = ?')
        .get(profileId, kind);
      if (existing) {
        throw new DomainError(409, 'PEN_ALREADY_BUILT', `${def.name} is already built`);
      }

      if (Number(p.farm_bucks) < def.buildCostBucks) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${def.buildCostBucks} Farm Bucks`);
      }
      if (Number(p.wood) < def.buildCostWood) {
        throw new DomainError(400, 'INSUFFICIENT_WOOD', `Need ${def.buildCostWood} Wood`);
      }

      const inv = (key: string) => {
        const r = this.db
          .prepare('SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = ?')
          .get(profileId, key) as { quantity: number } | undefined;
        return Number(r?.quantity ?? 0);
      };
      if (inv('mat:plank') < def.buildCostPlanks) {
        throw new DomainError(400, 'INSUFFICIENT_INPUTS', `Need ${def.buildCostPlanks} Oak Planks`);
      }
      if (inv('mat:stone') < def.buildCostStone) {
        throw new DomainError(400, 'INSUFFICIENT_INPUTS', `Need ${def.buildCostStone} Quarry Stone`);
      }

      this.db
        .prepare(
          'UPDATE profiles SET farm_bucks = farm_bucks - ?, wood = wood - ?, updated_at_ms = ? WHERE id = ?',
        )
        .run(def.buildCostBucks, def.buildCostWood, nowMs, profileId);
      for (const [k, q] of [
        ['mat:plank', def.buildCostPlanks],
        ['mat:stone', def.buildCostStone],
      ] as Array<[string, number]>) {
        if (q <= 0) continue;
        this.db
          .prepare('UPDATE inventory_items SET quantity = quantity - ? WHERE profile_id = ? AND item_key = ?')
          .run(q, profileId, k);
        this.db
          .prepare('DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ? AND quantity <= 0')
          .run(profileId, k);
      }

      this.db
        .prepare(
          `INSERT INTO animal_pens (profile_id, pen_kind, animal_count, status, fed_at_ms, ready_at_ms, dormant_at_ms)
           VALUES (?, ?, ?, 'idle', NULL, NULL, NULL)`,
        )
        .run(profileId, kind, def.initialAnimals);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'build_pen', 0, ?, 0, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -def.buildCostBucks,
          -def.buildCostWood,
          JSON.stringify({ penKind: kind, initialAnimals: def.initialAnimals }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }

  buyAnimal(profileId: string, kind: AnimalPenKind, nowMs = this.runtime.now()): ProfileSnapshot {
    const def = ANIMAL_PEN_DEFS[kind];
    if (!def) throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${kind}`);

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT farm_bucks FROM profiles WHERE id = ?')
        .get(profileId) as { farm_bucks: number } | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const pen = this.db
        .prepare('SELECT animal_count FROM animal_pens WHERE profile_id = ? AND pen_kind = ?')
        .get(profileId, kind) as { animal_count: number } | undefined;
      if (!pen) throw new DomainError(404, 'PEN_NOT_BUILT', `Build ${def.name} first`);
      if (Number(pen.animal_count) >= def.maxAnimals) {
        throw new DomainError(409, 'PEN_FULL', `${def.name} is already full (${def.maxAnimals}/${def.maxAnimals})`);
      }
      if (Number(p.farm_bucks) < def.extraAnimalCostBucks) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${def.extraAnimalCostBucks} Farm Bucks`);
      }

      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks - ?, updated_at_ms = ? WHERE id = ?')
        .run(def.extraAnimalCostBucks, nowMs, profileId);
      this.db
        .prepare('UPDATE animal_pens SET animal_count = animal_count + 1 WHERE profile_id = ? AND pen_kind = ?')
        .run(profileId, kind);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'buy_animal', 0, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -def.extraAnimalCostBucks,
          JSON.stringify({ penKind: kind, newCount: Number(pen.animal_count) + 1 }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }

  feedPen(profileId: string, kind: AnimalPenKind, nowMs = this.runtime.now()): ProfileSnapshot {
    const def = ANIMAL_PEN_DEFS[kind];
    if (!def) throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${kind}`);

    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const pen = this.db
        .prepare('SELECT * FROM animal_pens WHERE profile_id = ? AND pen_kind = ?')
        .get(profileId, kind) as
        | { status: string; fed_at_ms: number | null; ready_at_ms: number | null; dormant_at_ms: number | null }
        | undefined;
      if (!pen) throw new DomainError(404, 'PEN_NOT_BUILT', `Build ${def.name} first`);

      const boostWindows = loadBoostWindows(this.db, profileId);
      const state = evaluatePenStatus(
        String(pen.status),
        pen.fed_at_ms !== null ? Number(pen.fed_at_ms) : null,
        pen.ready_at_ms !== null ? Number(pen.ready_at_ms) : null,
        pen.dormant_at_ms !== null ? Number(pen.dormant_at_ms) : null,
        nowMs,
        boostWindows,
      );
      if (state.status !== 'idle') {
        throw new DomainError(
          409,
          state.status === 'dormant' ? 'PEN_DORMANT' : 'PEN_NOT_IDLE',
          state.status === 'dormant'
            ? `${def.name} is dormant — use Recovery Tonic first`
            : `${def.name} is already ${state.status}`,
        );
      }

      const feedRow = this.db
        .prepare('SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = ?')
        .get(profileId, def.feedItemKey) as { quantity: number } | undefined;
      if (Number(feedRow?.quantity ?? 0) < 1) {
        const feedName = ITEM_DEFS[def.feedItemKey]?.name ?? def.feedItemKey;
        throw new DomainError(400, 'INSUFFICIENT_INPUTS', `Need 1 ${feedName}`);
      }

      const { backedUsed } = spendWaterInTx(this.db, profileId, def.waterCost, nowMs);

      this.db
        .prepare('UPDATE inventory_items SET quantity = quantity - 1 WHERE profile_id = ? AND item_key = ?')
        .run(profileId, def.feedItemKey);
      this.db
        .prepare('DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ? AND quantity <= 0')
        .run(profileId, def.feedItemKey);

      const readyAtMs = nowMs + def.cycleSeconds * 1000;
      const dormantAtMs = readyAtMs + def.dormantGraceSeconds * 1000;
      this.db
        .prepare(
          `UPDATE animal_pens
           SET status = 'producing', fed_at_ms = ?, ready_at_ms = ?, dormant_at_ms = ?
           WHERE profile_id = ? AND pen_kind = ?`,
        )
        .run(nowMs, readyAtMs, dormantAtMs, profileId, kind);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'feed_pen', ?, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -def.waterCost,
          JSON.stringify({ penKind: kind, feedItemKey: def.feedItemKey, backedUsed }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }

  collectPen(
    profileId: string,
    kind: AnimalPenKind,
    nowMs = this.runtime.now(),
  ): { profile: ProfileSnapshot; productItemKey: string; quantity: number; xpGained: number } {
    const def = ANIMAL_PEN_DEFS[kind];
    if (!def) throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${kind}`);

    let quantity = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, xp, wood, shed_tier, barn_repaired FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; xp: number; wood: number; shed_tier: number; barn_repaired: number }
        | undefined;
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const pen = this.db
        .prepare('SELECT * FROM animal_pens WHERE profile_id = ? AND pen_kind = ?')
        .get(profileId, kind) as
        | {
            animal_count: number;
            status: string;
            fed_at_ms: number | null;
            ready_at_ms: number | null;
            dormant_at_ms: number | null;
          }
        | undefined;
      if (!pen) throw new DomainError(404, 'PEN_NOT_BUILT', `Build ${def.name} first`);

      const boostWindows = loadBoostWindows(this.db, profileId);
      const state = evaluatePenStatus(
        String(pen.status),
        pen.fed_at_ms !== null ? Number(pen.fed_at_ms) : null,
        pen.ready_at_ms !== null ? Number(pen.ready_at_ms) : null,
        pen.dormant_at_ms !== null ? Number(pen.dormant_at_ms) : null,
        nowMs,
        boostWindows,
      );
      if (state.status === 'dormant') {
        throw new DomainError(
          409,
          'PEN_DORMANT',
          `${def.name} went dormant! Craft & apply Recovery Tonic to revive.`,
        );
      }
      if (state.status === 'idle') {
        throw new DomainError(409, 'PEN_NOT_FED', `Feed & water ${def.name} first`);
      }
      if (state.status !== 'ready') {
        throw new DomainError(
          409,
          'PEN_NOT_READY',
          `${def.name} ready in ${state.remainingSeconds}s`,
        );
      }

      quantity = Number(pen.animal_count);
      const invRows = this.db
        .prepare('SELECT item_key, quantity FROM inventory_items WHERE profile_id = ?')
        .all(profileId) as Array<{ item_key: string; quantity: number }>;
      const invMap: Record<string, number> = {};
      for (const r of invRows) invMap[String(r.item_key)] = Number(r.quantity);

      const shedUsed = calculateShedUsed(Number(p.wood), invMap);
      const shedCap = calculateShedCapacity(Number(p.shed_tier), Boolean(p.barn_repaired));
      if (shedUsed + quantity > shedCap) {
        throw new DomainError(
          409,
          'SHED_FULL',
          `Shed full (${shedUsed}/${shedCap}). Sell items or upgrade Shed.`,
        );
      }

      this.db
        .prepare(
          `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
           ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = inventory_items.quantity + excluded.quantity`,
        )
        .run(profileId, def.productItemKey, quantity);

      this.db
        .prepare(
          `UPDATE animal_pens
           SET status = 'idle', fed_at_ms = NULL, ready_at_ms = NULL, dormant_at_ms = NULL
           WHERE profile_id = ? AND pen_kind = ?`,
        )
        .run(profileId, kind);

      const nextXp = Number(p.xp) + def.xpPerCollect;
      const nextLevel = levelForXp(nextXp);
      this.db
        .prepare('UPDATE profiles SET xp = ?, level = ?, updated_at_ms = ? WHERE id = ?')
        .run(nextXp, nextLevel, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'collect_pen', 0, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          JSON.stringify({ penKind: kind, productItemKey: def.productItemKey, quantity, xpGained: def.xpPerCollect }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      productItemKey: def.productItemKey,
      quantity,
      xpGained: def.xpPerCollect,
    };
  }

  revivePen(profileId: string, kind: AnimalPenKind, nowMs = this.runtime.now()): ProfileSnapshot {
    const def = ANIMAL_PEN_DEFS[kind];
    if (!def) throw new DomainError(400, 'INVALID_PEN', `Unknown animal pen: ${kind}`);

    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const pen = this.db
        .prepare('SELECT * FROM animal_pens WHERE profile_id = ? AND pen_kind = ?')
        .get(profileId, kind) as
        | { status: string; fed_at_ms: number | null; ready_at_ms: number | null; dormant_at_ms: number | null }
        | undefined;
      if (!pen) throw new DomainError(404, 'PEN_NOT_BUILT', `Build ${def.name} first`);

      const boostWindows = loadBoostWindows(this.db, profileId);
      const state = evaluatePenStatus(
        String(pen.status),
        pen.fed_at_ms !== null ? Number(pen.fed_at_ms) : null,
        pen.ready_at_ms !== null ? Number(pen.ready_at_ms) : null,
        pen.dormant_at_ms !== null ? Number(pen.dormant_at_ms) : null,
        nowMs,
        boostWindows,
      );
      if (state.status !== 'dormant') {
        throw new DomainError(409, 'PEN_NOT_DORMANT', `${def.name} is healthy and does not need revival`);
      }

      const tonic = this.db
        .prepare("SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = 'feed:recovery_tonic'")
        .get(profileId) as { quantity: number } | undefined;
      if (Number(tonic?.quantity ?? 0) < 1) {
        throw new DomainError(400, 'INSUFFICIENT_INPUTS', 'Need 1 Recovery Tonic from Feed Mill');
      }

      this.db
        .prepare("UPDATE inventory_items SET quantity = quantity - 1 WHERE profile_id = ? AND item_key = 'feed:recovery_tonic'")
        .run(profileId);
      this.db
        .prepare("DELETE FROM inventory_items WHERE profile_id = ? AND item_key = 'feed:recovery_tonic' AND quantity <= 0")
        .run(profileId);

      this.db
        .prepare(
          `UPDATE animal_pens
           SET status = 'idle', fed_at_ms = NULL, ready_at_ms = NULL, dormant_at_ms = NULL
           WHERE profile_id = ? AND pen_kind = ?`,
        )
        .run(profileId, kind);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'revive_pen', 0, 0, 0, 0, ?, ?)`,
        )
        .run(this.runtime.randomUUID(), profileId, JSON.stringify({ penKind: kind }), nowMs);
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }
}
