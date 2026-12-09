import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  GEO_VIDEO_REVENUE_USD,
  MAX_GOLD_PER_WATER,
  PENDING_GOLD_CLEARANCE_SECONDS,
  applyGoldMintCap,
  type GeoRpmTier,
} from '@valleyyield/shared';
import type { ServerRuntime } from '../runtime.js';
import { DomainError } from './FarmRepository.js';

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

interface SolvencyRow {
  water: number;
  backed_water_balance: number;
  backed_water_spent: number;
  pending_backed_water: number;
  pending_gold_budget_water: number;
  farm_bucks: number;
  harvest_gold: number;
  pending_gold: number;
  gold_minted_total: number;
}

function getSolvencyRow(db: DatabaseSync, profileId: string): SolvencyRow {
  const row = db
    .prepare(
      `SELECT water, backed_water_balance, backed_water_spent,
              pending_backed_water, pending_gold_budget_water,
              farm_bucks, harvest_gold, pending_gold, gold_minted_total
       FROM profiles WHERE id = ?`,
    )
    .get(profileId) as SolvencyRow | undefined;
  if (!row) {
    throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
  }
  return row;
}

/**
 * Spends player water inside an active BEGIN IMMEDIATE transaction.
 * Draws first from backed_water_balance into backed_water_spent so ad/minigame-backed
 * water enables Harvest Gold minting while free water never increases backed_water_spent.
 */
export function spendWaterInTx(
  db: DatabaseSync,
  profileId: string,
  amount: number,
  nowMs: number,
): { nextWater: number; backedUsed: number } {
  const cleanAmount = round4(amount);
  const row = getSolvencyRow(db, profileId);
  const currentWater = Number(row.water);
  if (currentWater + 1e-9 < cleanAmount) {
    throw new DomainError(400, 'INSUFFICIENT_WATER', `Need ${cleanAmount} Water`);
  }

  const nextWater = Math.max(0, round4(currentWater - cleanAmount));
  const currentBackedBal = Math.max(0, Number(row.backed_water_balance));
  const backedUsed = round4(Math.min(cleanAmount, currentBackedBal));
  const nextBackedBal = Math.max(0, round4(currentBackedBal - backedUsed));
  const nextBackedSpent = round4(Number(row.backed_water_spent) + backedUsed);
  const currentPendingWater = Math.max(0, Number(row.pending_backed_water ?? 0));
  const pendingWaterUsed = round4(Math.min(backedUsed, currentPendingWater));
  const nextPendingWater = Math.max(0, Math.min(nextBackedBal, round4(currentPendingWater - pendingWaterUsed)));
  const nextPendingBudget = round4(Number(row.pending_gold_budget_water ?? 0) + pendingWaterUsed);

  db.prepare(
    `UPDATE profiles
     SET water = ?, backed_water_balance = ?, backed_water_spent = ?,
         pending_backed_water = ?, pending_gold_budget_water = ?, updated_at_ms = ?
     WHERE id = ?`,
  ).run(
    nextWater,
    nextBackedBal,
    nextBackedSpent,
    nextPendingWater,
    nextPendingBudget,
    nowMs,
    profileId,
  );

  return { nextWater, backedUsed };
}

/**
 * Transfers water from player balance into a sprinkler while tracking how much of that
 * water is revenue-backed (held in sprinklers.backed_water_stored until watered onto crops).
 */
export function transferWaterToSprinklerInTx(
  db: DatabaseSync,
  profileId: string,
  amount: number,
  nowMs: number,
): { nextProfileWater: number; backedMoved: number } {
  const cleanAmount = round4(amount);
  const row = getSolvencyRow(db, profileId);
  const currentWater = Number(row.water);
  if (currentWater + 1e-9 < cleanAmount) {
    throw new DomainError(400, 'INSUFFICIENT_WATER', `Need ${cleanAmount} Water`);
  }

  const nextProfileWater = Math.max(0, round4(currentWater - cleanAmount));
  const currentBackedBal = Math.max(0, Number(row.backed_water_balance));
  const backedMoved = round4(Math.min(cleanAmount, currentBackedBal));
  const nextBackedBal = Math.max(0, round4(currentBackedBal - backedMoved));
  const nextPendingWater = Math.min(nextBackedBal, Math.max(0, Number(row.pending_backed_water ?? 0)));

  db.prepare(
    `UPDATE profiles
     SET water = ?, backed_water_balance = ?, pending_backed_water = ?, updated_at_ms = ?
     WHERE id = ?`,
  ).run(nextProfileWater, nextBackedBal, nextPendingWater, nowMs, profileId);

  return { nextProfileWater, backedMoved };
}

/**
 * Releases any matured pending_gold_lots (clears_at_ms <= nowMs) into available harvest_gold.
 */
export function syncPendingGoldLotsInTx(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
): number {
  const rows = db
    .prepare(
      `SELECT id, amount_gold, clears_at_ms
       FROM pending_gold_lots
       WHERE profile_id = ? AND status = 'pending'`,
    )
    .all(profileId) as Array<{ id: string; amount_gold: number; clears_at_ms: number }>;

  if (rows.length === 0) {
    return 0;
  }

  let clearedTotal = 0;
  let remainingPending = 0;
  const markCleared = db.prepare(
    `UPDATE pending_gold_lots SET status = 'cleared', cleared_at_ms = ? WHERE id = ?`,
  );

  for (const r of rows) {
    const amt = Math.max(0, round4(Number(r.amount_gold)));
    if (Number(r.clears_at_ms) <= nowMs) {
      markCleared.run(nowMs, String(r.id));
      clearedTotal = round4(clearedTotal + amt);
    } else {
      remainingPending = round4(remainingPending + amt);
    }
  }

  if (clearedTotal > 0) {
    db.prepare(
      `UPDATE profiles
       SET harvest_gold = round(harvest_gold + ?, 4),
           pending_gold = ?,
           updated_at_ms = ?
       WHERE id = ?`,
    ).run(clearedTotal, remainingPending, nowMs, profileId);
  }

  return clearedTotal;
}

/**
 * Credits revenue-backed water (Well mini-games, rewarded ads, verified offerwalls).
 */
export function creditBackedWaterInTx(
  db: DatabaseSync,
  profileId: string,
  amount: number,
  nowMs: number,
): { nextWater: number; nextBackedBalance: number } {
  const cleanAmount = Math.max(0, round4(amount));
  const row = getSolvencyRow(db, profileId);
  const nextWater = round4(Number(row.water) + cleanAmount);
  const nextBackedBalance = round4(Number(row.backed_water_balance) + cleanAmount);

  db.prepare(
    `UPDATE profiles
     SET water = ?, backed_water_balance = ?, updated_at_ms = ?
     WHERE id = ?`,
  ).run(nextWater, nextBackedBalance, nowMs, profileId);

  return { nextWater, nextBackedBalance };
}

/**
 * Credits non-backed free water (Rain Barrel, daily streaks, passing rain clouds).
 * Increases playable water without ever increasing Harvest Gold minting budget.
 */
export function creditFreeWaterInTx(
  db: DatabaseSync,
  profileId: string,
  amount: number,
  nowMs: number,
): { nextWater: number } {
  const cleanAmount = Math.max(0, round4(amount));
  const row = getSolvencyRow(db, profileId);
  const nextWater = round4(Number(row.water) + cleanAmount);

  db.prepare('UPDATE profiles SET water = ?, updated_at_ms = ? WHERE id = ?').run(
    nextWater,
    nowMs,
    profileId,
  );

  return { nextWater };
}

/**
 * Mints Harvest Gold inside an active transaction, strictly capped at 2.18 * backed_water_spent.
 * Overflow above the solvency budget automatically falls back to Farm Bucks.
 */
export function mintGoldWithCapInTx(
  db: DatabaseSync,
  profileId: string,
  requestedGold: number,
  nowMs: number,
): {
  mintedGold: number;
  cappedGold: number;
  fallbackBucks: number;
  nextHarvestGold: number;
  nextGoldMintedTotal: number;
} {
  const row = getSolvencyRow(db, profileId);
  const result = applyGoldMintCap({
    requestedGold,
    backedWaterSpent: Number(row.backed_water_spent),
    goldMintedTotal: Number(row.gold_minted_total),
  });

  const pendingBudgetWater = Math.max(0, Number(row.pending_gold_budget_water ?? 0));
  let pendingPart = 0;
  let nextPendingBudgetWater = pendingBudgetWater;
  if (result.mintedGold > 0 && pendingBudgetWater > 1e-6) {
    const maxPendingGold = round4(pendingBudgetWater * MAX_GOLD_PER_WATER);
    pendingPart = round4(Math.min(result.mintedGold, maxPendingGold));
    const waterUsed = round4(pendingPart / MAX_GOLD_PER_WATER);
    nextPendingBudgetWater = Math.max(0, round4(pendingBudgetWater - waterUsed));

    if (pendingPart > 0) {
      const latestOffer = db
        .prepare(
          `SELECT transaction_id FROM offerwall_postbacks
           WHERE profile_id = ? AND is_pending_eligible = 1
           ORDER BY created_at_ms DESC LIMIT 1`,
        )
        .get(profileId) as { transaction_id?: string } | undefined;

      db.prepare(
        `INSERT INTO pending_gold_lots (
          id, profile_id, amount_gold, source_transaction_id, status, created_at_ms, clears_at_ms, cleared_at_ms
        ) VALUES (?, ?, ?, ?, 'pending', ?, ?, NULL)`,
      ).run(
        crypto.randomUUID(),
        profileId,
        pendingPart,
        latestOffer?.transaction_id ?? null,
        nowMs,
        nowMs + PENDING_GOLD_CLEARANCE_SECONDS * 1000,
      );
    }
  }

  const availablePart = Math.max(0, round4(result.mintedGold - pendingPart));
  const nextHarvestGold = round4(Number(row.harvest_gold) + availablePart);
  const nextPendingGold = round4(Number(row.pending_gold ?? 0) + pendingPart);
  const nextGoldMintedTotal = round4(Number(row.gold_minted_total) + result.mintedGold);
  const nextBucks = Number(row.farm_bucks) + result.fallbackBucks;

  db.prepare(
    `UPDATE profiles
     SET harvest_gold = ?, pending_gold = ?, pending_gold_budget_water = ?,
         gold_minted_total = ?, farm_bucks = ?, updated_at_ms = ?
     WHERE id = ?`,
  ).run(
    nextHarvestGold,
    nextPendingGold,
    nextPendingBudgetWater,
    nextGoldMintedTotal,
    nextBucks,
    nowMs,
    profileId,
  );

  return {
    mintedGold: result.mintedGold,
    cappedGold: result.cappedGold,
    fallbackBucks: result.fallbackBucks,
    nextHarvestGold,
    nextGoldMintedTotal,
  };
}

/**
 * Records realized video ad revenue for the 24h global payout circuit breaker.
 */
export function recordVideoAdRevenueInTx(
  db: DatabaseSync,
  runtime: ServerRuntime,
  profileId: string,
  geoTier: GeoRpmTier,
  source: string,
  provider: string,
  nowMs: number,
): void {
  const revUsd = GEO_VIDEO_REVENUE_USD[geoTier] ?? GEO_VIDEO_REVENUE_USD.tier1;
  db.prepare(
    `INSERT INTO revenue_events (id, profile_id, source, provider, revenue_usd, created_at_ms)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(runtime.randomUUID(), profileId, source, provider, revUsd, nowMs);
}
