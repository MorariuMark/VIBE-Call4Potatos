import type { DatabaseSync } from 'node:sqlite';
import { applyGoldMintCap } from '@valleyyield/shared';
import { DomainError } from './FarmRepository.js';

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

interface SolvencyRow {
  water: number;
  backed_water_balance: number;
  backed_water_spent: number;
  farm_bucks: number;
  harvest_gold: number;
  gold_minted_total: number;
}

function getSolvencyRow(db: DatabaseSync, profileId: string): SolvencyRow {
  const row = db
    .prepare(
      `SELECT water, backed_water_balance, backed_water_spent, farm_bucks, harvest_gold, gold_minted_total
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

  db.prepare(
    `UPDATE profiles
     SET water = ?, backed_water_balance = ?, backed_water_spent = ?, updated_at_ms = ?
     WHERE id = ?`,
  ).run(nextWater, nextBackedBal, nextBackedSpent, nowMs, profileId);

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

  db.prepare(
    `UPDATE profiles
     SET water = ?, backed_water_balance = ?, updated_at_ms = ?
     WHERE id = ?`,
  ).run(nextProfileWater, nextBackedBal, nowMs, profileId);

  return { nextProfileWater, backedMoved };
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

  const nextHarvestGold = round4(Number(row.harvest_gold) + result.mintedGold);
  const nextGoldMintedTotal = round4(Number(row.gold_minted_total) + result.mintedGold);
  const nextBucks = Number(row.farm_bucks) + result.fallbackBucks;

  db.prepare(
    `UPDATE profiles
     SET harvest_gold = ?, gold_minted_total = ?, farm_bucks = ?, updated_at_ms = ?
     WHERE id = ?`,
  ).run(nextHarvestGold, nextGoldMintedTotal, nextBucks, nowMs, profileId);

  return {
    mintedGold: result.mintedGold,
    cappedGold: result.cappedGold,
    fallbackBucks: result.fallbackBucks,
    nextHarvestGold,
    nextGoldMintedTotal,
  };
}
