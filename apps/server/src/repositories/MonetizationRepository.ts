import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CIRCUIT_BREAKER_MAX_RATIO,
  GOLD_PER_USD,
  OFFERWALL_PROVIDERS,
  buildOfferwallCanonicalPayload,
  calculateConvertGoldBucks,
  calculateOfferwallWaterCredit,
  evaluateCircuitBreaker,
  getMinCashoutGold,
  type AdminReviewWithdrawalResponse,
  type CircuitBreakerSnapshot,
  type ConvertGoldToBucksResponse,
  type MonetizationSnapshot,
  type OfferwallPostbackPayload,
  type OfferwallPostbackRecord,
  type OfferwallPostbackResponse,
  type OfferwallProviderId,
  type PayoutMethod,
  type PendingGoldLotSnapshot,
  type RequestWithdrawalResponse,
  type WithdrawalRecord,
  type WithdrawalStatus,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { loadAccountBinding, requireBoundAccountInTx } from './AuthRepository.js';
import { creditBackedWaterInTx, syncPendingGoldLotsInTx } from './solvency.js';

const PROVIDER_SECRET_ENV_KEYS: Record<OfferwallProviderId, string> = {
  torox: 'TOROX_SECRET',
  lootably: 'LOOTABLY_SECRET',
  timewall: 'TIMEWALL_SECRET',
  cpx_research: 'CPX_SECRET',
  bitlabs: 'BITLABS_SECRET',
};

const VALID_PAYOUT_METHODS: readonly PayoutMethod[] = [
  'crypto_faucetpay',
  'crypto_usdc_polygon',
  'paypal',
  'gift_card',
];

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function getProviderSecret(provider: OfferwallProviderId): string {
  const envName = PROVIDER_SECRET_ENV_KEYS[provider];
  const fromEnv = process.env[envName];
  if (fromEnv && fromEnv.trim().length > 0 && fromEnv !== 'placeholder') {
    return fromEnv;
  }
  return `valleyyield-dev-secret-${provider}`;
}

export function isValidOfferwallProvider(val: string): val is OfferwallProviderId {
  return OFFERWALL_PROVIDERS.some((p) => p.id === val);
}

export function isValidPayoutMethod(val: string): val is PayoutMethod {
  return VALID_PAYOUT_METHODS.includes(val as PayoutMethod);
}

function computeGlobal24hCircuitBreaker(
  db: DatabaseSync,
  nowMs: number,
): CircuitBreakerSnapshot {
  const cutoff24h = nowMs - 86_400_000;
  const revRow = db
    .prepare(
      `SELECT COALESCE(SUM(revenue_usd), 0) AS total_rev
       FROM revenue_events WHERE created_at_ms >= ?`,
    )
    .get(cutoff24h) as { total_rev?: number } | undefined;

  const wdrRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount_usd), 0) AS total_wdr
       FROM withdrawals
       WHERE created_at_ms >= ? AND status != 'rejected'`,
    )
    .get(cutoff24h) as { total_wdr?: number } | undefined;

  return evaluateCircuitBreaker(
    Number(revRow?.total_rev ?? 0),
    Number(wdrRow?.total_wdr ?? 0),
  );
}

function mapWithdrawalRow(r: {
  id: string;
  profile_id: string;
  method: PayoutMethod;
  destination: string;
  amount_gold: number;
  amount_usd: number;
  status: WithdrawalStatus;
  created_at_ms: number;
  reviewed_at_ms: number | null;
  review_note: string | null;
}): WithdrawalRecord {
  return {
    id: String(r.id),
    profileId: String(r.profile_id),
    method: r.method,
    destination: String(r.destination),
    amountGold: Number(r.amount_gold),
    amountUsd: Number(r.amount_usd),
    status: r.status,
    createdAtMs: Number(r.created_at_ms),
    reviewedAtMs: r.reviewed_at_ms !== null && r.reviewed_at_ms !== undefined ? Number(r.reviewed_at_ms) : null,
    reviewNote: r.review_note !== null && r.review_note !== undefined ? String(r.review_note) : null,
  };
}

export function loadMonetizationSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
): MonetizationSnapshot {
  const dueCount = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM pending_gold_lots
       WHERE profile_id = ? AND status = 'pending' AND clears_at_ms <= ?`,
    )
    .get(profileId, nowMs) as { cnt?: number } | undefined;

  if (Number(dueCount?.cnt ?? 0) > 0) {
    runImmediateTransaction(db, () => {
      syncPendingGoldLotsInTx(db, profileId, nowMs);
    });
  }

  const postbacks = (
    db
      .prepare(
        `SELECT transaction_id, provider, offer_title, revenue_usd, water_credited,
                bucks_bonus, is_pending_eligible, created_at_ms
         FROM offerwall_postbacks
         WHERE profile_id = ?
         ORDER BY created_at_ms DESC
         LIMIT 20`,
      )
      .all(profileId) as Array<{
      transaction_id: string;
      provider: OfferwallProviderId;
      offer_title: string;
      revenue_usd: number;
      water_credited: number;
      bucks_bonus: number;
      is_pending_eligible: number;
      created_at_ms: number;
    }>
  ).map(
    (r): OfferwallPostbackRecord => ({
      transactionId: String(r.transaction_id),
      provider: r.provider,
      offerTitle: String(r.offer_title),
      revenueUsd: Number(r.revenue_usd),
      waterCredited: Number(r.water_credited),
      bucksBonus: Number(r.bucks_bonus),
      isPendingEligible: Boolean(r.is_pending_eligible),
      createdAtMs: Number(r.created_at_ms),
    }),
  );

  const pendingGoldLots = (
    db
      .prepare(
        `SELECT id, amount_gold, source_transaction_id, created_at_ms, clears_at_ms
         FROM pending_gold_lots
         WHERE profile_id = ? AND status = 'pending'
         ORDER BY clears_at_ms ASC`,
      )
      .all(profileId) as Array<{
      id: string;
      amount_gold: number;
      source_transaction_id: string | null;
      created_at_ms: number;
      clears_at_ms: number;
    }>
  ).map(
    (r): PendingGoldLotSnapshot => ({
      id: String(r.id),
      amountGold: Number(r.amount_gold),
      sourceTransactionId: r.source_transaction_id ? String(r.source_transaction_id) : null,
      createdAtMs: Number(r.created_at_ms),
      clearsAtMs: Number(r.clears_at_ms),
      remainingSeconds: Math.max(0, Math.ceil((Number(r.clears_at_ms) - nowMs) / 1000)),
    }),
  );

  const withdrawals = (
    db
      .prepare(
        `SELECT id, profile_id, method, destination, amount_gold, amount_usd,
                status, created_at_ms, reviewed_at_ms, review_note
         FROM withdrawals
         WHERE profile_id = ?
         ORDER BY created_at_ms DESC
         LIMIT 25`,
      )
      .all(profileId) as Array<{
      id: string;
      profile_id: string;
      method: PayoutMethod;
      destination: string;
      amount_gold: number;
      amount_usd: number;
      status: WithdrawalStatus;
      created_at_ms: number;
      reviewed_at_ms: number | null;
      review_note: string | null;
    }>
  ).map(mapWithdrawalRow);

  const binding = loadAccountBinding(db, profileId);

  return {
    accountBound: binding.accountBound,
    boundEmail: binding.boundEmail,
    providers: OFFERWALL_PROVIDERS.map((p) => ({ ...p })),
    recentPostbacks: postbacks,
    pendingGoldLots,
    withdrawals,
    circuitBreaker: computeGlobal24hCircuitBreaker(db, nowMs),
  };
}

/**
 * S8.1 + S8.3 GPT-compliant Offerwall S2S, HG->Bucks 1.25x Reinvestment,
 * Atomic Cashout Queue & 24h Circuit Breaker Repository.
 */
export class MonetizationRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  signPostback(
    provider: OfferwallProviderId,
    profileId: string,
    transactionId: string,
    revenueUsd: number,
    timestampMs: number,
  ): string {
    const canonical = buildOfferwallCanonicalPayload(
      provider,
      profileId,
      transactionId,
      revenueUsd,
      timestampMs,
    );
    return crypto
      .createHmac('sha256', getProviderSecret(provider))
      .update(canonical)
      .digest('hex');
  }

  verifyPostbackSignature(payload: OfferwallPostbackPayload): boolean {
    if (!/^[a-f0-9]{64}$/i.test(payload.signature)) {
      return false;
    }
    const expected = this.signPostback(
      payload.provider,
      payload.profileId,
      payload.transactionId,
      payload.revenueUsd,
      payload.timestampMs,
    );
    const actualBuf = Buffer.from(payload.signature.toLowerCase(), 'utf8');
    const expectedBuf = Buffer.from(expected.toLowerCase(), 'utf8');
    if (actualBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }

  processOfferwallPostback(
    payload: OfferwallPostbackPayload,
    nowMs = this.runtime.now(),
  ): OfferwallPostbackResponse {
    if (!isValidOfferwallProvider(payload.provider)) {
      throw new DomainError(400, 'INVALID_PROVIDER', `Unknown offerwall provider: ${payload.provider}`);
    }
    if (!Number.isFinite(payload.revenueUsd) || payload.revenueUsd <= 0 || payload.revenueUsd > 500) {
      throw new DomainError(400, 'INVALID_REVENUE_USD', 'revenueUsd must be between 0 and 500');
    }
    if (!this.verifyPostbackSignature(payload)) {
      throw new DomainError(401, 'INVALID_POSTBACK_SIGNATURE', 'HMAC signature verification failed');
    }

    const credit = calculateOfferwallWaterCredit(payload.revenueUsd);
    const cleanTitle = (payload.offerTitle ?? `${payload.provider} Offer`).trim().slice(0, 80);
    let record: OfferwallPostbackRecord | null = null;

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id FROM profiles WHERE id = ?')
        .get(payload.profileId) as { id?: string } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      requireBoundAccountInTx(this.db, payload.profileId);

      const existingTx = this.db
        .prepare('SELECT transaction_id FROM offerwall_postbacks WHERE transaction_id = ?')
        .get(payload.transactionId);
      if (existingTx) {
        throw new DomainError(
          409,
          'DUPLICATE_TRANSACTION',
          `Transaction ${payload.transactionId} was already processed.`,
        );
      }

      creditBackedWaterInTx(this.db, payload.profileId, credit.waterCredited, nowMs);

      if (credit.bucksBonus > 0) {
        this.db
          .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
          .run(credit.bucksBonus, nowMs, payload.profileId);
      }

      if (credit.isPendingEligible) {
        this.db
          .prepare(
            `UPDATE profiles
             SET pending_backed_water = round(pending_backed_water + ?, 4), updated_at_ms = ?
             WHERE id = ?`,
          )
          .run(credit.waterCredited, nowMs, payload.profileId);
      }

      this.db
        .prepare(
          `INSERT INTO offerwall_postbacks (
            transaction_id, profile_id, provider, offer_title, revenue_usd,
            water_credited, bucks_bonus, is_pending_eligible, created_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          payload.transactionId,
          payload.profileId,
          payload.provider,
          cleanTitle,
          payload.revenueUsd,
          credit.waterCredited,
          credit.bucksBonus,
          credit.isPendingEligible ? 1 : 0,
          nowMs,
        );

      this.db
        .prepare(
          `INSERT INTO revenue_events (id, profile_id, source, provider, revenue_usd, created_at_ms)
           VALUES (?, ?, 'offerwall', ?, ?, ?)`,
        )
        .run(this.runtime.randomUUID(), payload.profileId, payload.provider, payload.revenueUsd, nowMs);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'offerwall_credit', ?, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          payload.profileId,
          credit.waterCredited,
          credit.bucksBonus,
          JSON.stringify({
            provider: payload.provider,
            transactionId: payload.transactionId,
            revenueUsd: payload.revenueUsd,
            isPendingEligible: credit.isPendingEligible,
          }),
          nowMs,
        );

      record = {
        transactionId: payload.transactionId,
        provider: payload.provider,
        offerTitle: cleanTitle,
        revenueUsd: payload.revenueUsd,
        waterCredited: credit.waterCredited,
        bucksBonus: credit.bucksBonus,
        isPendingEligible: credit.isPendingEligible,
        createdAtMs: nowMs,
      };
    });

    if (!record) {
      throw new DomainError(500, 'POSTBACK_ERROR', 'Failed to record offerwall postback');
    }

    return {
      profile: this.farmRepo.getProfileSnapshot(payload.profileId, nowMs),
      postback: record,
    };
  }

  simulateDevOfferwallPostback(
    profileId: string,
    provider: OfferwallProviderId,
    revenueUsd: number,
    offerTitle?: string,
    nowMs = this.runtime.now(),
  ): OfferwallPostbackResponse {
    const transactionId = `sim_${provider}_${this.runtime.randomUUID()}`;
    const signature = this.signPostback(provider, profileId, transactionId, revenueUsd, nowMs);
    return this.processOfferwallPostback(
      {
        provider,
        profileId,
        transactionId,
        revenueUsd,
        offerTitle,
        timestampMs: nowMs,
        signature,
      },
      nowMs,
    );
  }

  convertGoldToBucks(
    profileId: string,
    amountGold: number,
    source: 'available' | 'pending' = 'available',
    nowMs = this.runtime.now(),
  ): ConvertGoldToBucksResponse {
    const cleanGold = round4(amountGold);
    if (!Number.isFinite(cleanGold) || cleanGold <= 0) {
      throw new DomainError(400, 'INVALID_GOLD_AMOUNT', 'amountGold must be > 0');
    }
    if (source !== 'available' && source !== 'pending') {
      throw new DomainError(400, 'INVALID_CONVERT_SOURCE', 'source must be available or pending');
    }

    let bucksGained = 0;

    runImmediateTransaction(this.db, () => {
      syncPendingGoldLotsInTx(this.db, profileId, nowMs);
      const row = this.db
        .prepare('SELECT id, harvest_gold, pending_gold FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string; harvest_gold?: number; pending_gold?: number } | undefined;
      if (!row) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      bucksGained = calculateConvertGoldBucks(cleanGold);

      if (source === 'available') {
        const avail = Number(row.harvest_gold ?? 0);
        if (avail + 1e-9 < cleanGold) {
          throw new DomainError(400, 'INSUFFICIENT_GOLD', `Need ${cleanGold} Harvest Gold`);
        }
        const nextAvail = Math.max(0, round4(avail - cleanGold));
        this.db
          .prepare(
            `UPDATE profiles
             SET harvest_gold = ?, farm_bucks = farm_bucks + ?, updated_at_ms = ?
             WHERE id = ?`,
          )
          .run(nextAvail, bucksGained, nowMs, profileId);
      } else {
        const pending = Number(row.pending_gold ?? 0);
        if (pending + 1e-9 < cleanGold) {
          throw new DomainError(400, 'INSUFFICIENT_PENDING_GOLD', `Need ${cleanGold} Pending Gold`);
        }
        let rem = cleanGold;
        const lots = this.db
          .prepare(
            `SELECT id, amount_gold FROM pending_gold_lots
             WHERE profile_id = ? AND status = 'pending'
             ORDER BY clears_at_ms ASC`,
          )
          .all(profileId) as Array<{ id: string; amount_gold: number }>;

        for (const lot of lots) {
          if (rem <= 1e-9) break;
          const lotAmt = Number(lot.amount_gold);
          if (lotAmt <= rem + 1e-9) {
            this.db
              .prepare(`UPDATE pending_gold_lots SET amount_gold = 0, status = 'converted', cleared_at_ms = ? WHERE id = ?`)
              .run(nowMs, lot.id);
            rem = Math.max(0, round4(rem - lotAmt));
          } else {
            this.db
              .prepare(`UPDATE pending_gold_lots SET amount_gold = ? WHERE id = ?`)
              .run(round4(lotAmt - rem), lot.id);
            rem = 0;
          }
        }

        const nextPending = Math.max(0, round4(pending - cleanGold));
        this.db
          .prepare(
            `UPDATE profiles
             SET pending_gold = ?, farm_bucks = farm_bucks + ?, updated_at_ms = ?
             WHERE id = ?`,
          )
          .run(nextPending, bucksGained, nowMs, profileId);
      }

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'gold_to_bucks', 0, ?, ?, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          bucksGained,
          -cleanGold,
          JSON.stringify({ source, multiplier: 1.25 }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      goldConverted: cleanGold,
      bucksGained,
    };
  }

  requestWithdrawal(
    profileId: string,
    method: PayoutMethod,
    destination: string,
    amountGold: number,
    idempotencyKey?: string,
    nowMs = this.runtime.now(),
  ): RequestWithdrawalResponse {
    if (!isValidPayoutMethod(method)) {
      throw new DomainError(400, 'INVALID_PAYOUT_METHOD', `Unsupported payout method: ${String(method)}`);
    }
    const cleanDest = destination.trim();
    if (cleanDest.length < 3 || cleanDest.length > 160) {
      throw new DomainError(400, 'INVALID_DESTINATION', 'Provide a valid payout address or email.');
    }
    const cleanGold = round4(amountGold);
    const minGold = getMinCashoutGold(method);
    if (!Number.isFinite(cleanGold) || cleanGold < minGold) {
      throw new DomainError(
        400,
        'BELOW_CASHOUT_MINIMUM',
        `Minimum withdrawal for ${method} is ${minGold} HG ($${(minGold / GOLD_PER_USD).toFixed(2)}).`,
      );
    }

    const amountUsd = round4(cleanGold / GOLD_PER_USD);
    const cleanKey = idempotencyKey && idempotencyKey.trim().length > 0 ? idempotencyKey.trim() : undefined;
    let record: WithdrawalRecord | null = null;

    runImmediateTransaction(this.db, () => {
      const profileRow = this.db
        .prepare('SELECT id, harvest_gold FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string; harvest_gold?: number } | undefined;
      if (!profileRow) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      requireBoundAccountInTx(this.db, profileId);

      if (cleanKey) {
        const dup = this.db
          .prepare(
            `SELECT id, profile_id, method, destination, amount_gold, amount_usd,
                    status, created_at_ms, reviewed_at_ms, review_note
             FROM withdrawals WHERE idempotency_key = ?`,
          )
          .get(cleanKey) as Parameters<typeof mapWithdrawalRow>[0] | undefined;
        if (dup) {
          if (String(dup.profile_id) !== profileId) {
            throw new DomainError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key belongs to another profile.');
          }
          record = mapWithdrawalRow(dup);
          return;
        }
      }

      syncPendingGoldLotsInTx(this.db, profileId, nowMs);
      const refreshed = this.db
        .prepare('SELECT harvest_gold FROM profiles WHERE id = ?')
        .get(profileId) as { harvest_gold: number };
      const availableGold = Number(refreshed.harvest_gold ?? 0);
      if (availableGold + 1e-9 < cleanGold) {
        throw new DomainError(
          400,
          'INSUFFICIENT_GOLD',
          `Need ${cleanGold} available Harvest Gold (pending gold cannot be withdrawn until clearance).`,
        );
      }

      // 24h Global Circuit Breaker check inside transaction
      const cb = computeGlobal24hCircuitBreaker(this.db, nowMs);
      if (cb.withdrawals24hUsd + amountUsd > cb.revenue24hUsd * CIRCUIT_BREAKER_MAX_RATIO + 1e-9) {
        throw new DomainError(
          503,
          'CIRCUIT_BREAKER_PAUSED',
          'Global 24h withdrawal circuit breaker triggered (>60% of 24h verified revenue). Payouts paused cleanly.',
        );
      }

      const nextAvail = Math.max(0, round4(availableGold - cleanGold));
      this.db
        .prepare('UPDATE profiles SET harvest_gold = ?, updated_at_ms = ? WHERE id = ?')
        .run(nextAvail, nowMs, profileId);

      const wId = this.runtime.randomUUID();
      this.db
        .prepare(
          `INSERT INTO withdrawals (
            id, profile_id, method, destination, amount_gold, amount_usd,
            status, review_note, created_at_ms, reviewed_at_ms, idempotency_key
          ) VALUES (?, ?, ?, ?, ?, ?, 'pending_review', NULL, ?, NULL, ?)`,
        )
        .run(wId, profileId, method, cleanDest, cleanGold, amountUsd, nowMs, cleanKey ?? null);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'withdrawal_request', 0, 0, ?, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -cleanGold,
          JSON.stringify({ withdrawalId: wId, method, amountUsd }),
          nowMs,
        );

      record = {
        id: wId,
        profileId,
        method,
        destination: cleanDest,
        amountGold: cleanGold,
        amountUsd,
        status: 'pending_review',
        createdAtMs: nowMs,
        reviewedAtMs: null,
        reviewNote: null,
      };
    });

    if (!record) {
      throw new DomainError(500, 'WITHDRAWAL_ERROR', 'Failed to create withdrawal request');
    }

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      withdrawal: record,
    };
  }

  listWithdrawalsForAdmin(
    statusFilter?: WithdrawalStatus,
    nowMs = this.runtime.now(),
  ): { withdrawals: WithdrawalRecord[]; circuitBreaker: CircuitBreakerSnapshot } {
    const rows = statusFilter
      ? (this.db
          .prepare(
            `SELECT id, profile_id, method, destination, amount_gold, amount_usd,
                    status, created_at_ms, reviewed_at_ms, review_note
             FROM withdrawals WHERE status = ? ORDER BY created_at_ms DESC LIMIT 50`,
          )
          .all(statusFilter) as Array<Parameters<typeof mapWithdrawalRow>[0]>)
      : (this.db
          .prepare(
            `SELECT id, profile_id, method, destination, amount_gold, amount_usd,
                    status, created_at_ms, reviewed_at_ms, review_note
             FROM withdrawals ORDER BY created_at_ms DESC LIMIT 50`,
          )
          .all() as Array<Parameters<typeof mapWithdrawalRow>[0]>);

    return {
      withdrawals: rows.map(mapWithdrawalRow),
      circuitBreaker: computeGlobal24hCircuitBreaker(this.db, nowMs),
    };
  }

  reviewWithdrawal(
    withdrawalId: string,
    decision: 'approve' | 'reject',
    note?: string,
    nowMs = this.runtime.now(),
  ): AdminReviewWithdrawalResponse {
    if (decision !== 'approve' && decision !== 'reject') {
      throw new DomainError(400, 'INVALID_DECISION', 'decision must be approve or reject');
    }

    const cleanNote = note ? note.trim().slice(0, 160) : null;
    let updated: WithdrawalRecord | null = null;

    runImmediateTransaction(this.db, () => {
      const existing = this.db
        .prepare(
          `SELECT id, profile_id, method, destination, amount_gold, amount_usd,
                  status, created_at_ms, reviewed_at_ms, review_note
           FROM withdrawals WHERE id = ?`,
        )
        .get(withdrawalId) as Parameters<typeof mapWithdrawalRow>[0] | undefined;

      if (!existing) {
        throw new DomainError(404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal request not found');
      }
      if (existing.status !== 'pending_review') {
        throw new DomainError(
          409,
          'ALREADY_REVIEWED',
          `Withdrawal is already ${existing.status}.`,
        );
      }

      if (decision === 'approve') {
        const cb = computeGlobal24hCircuitBreaker(this.db, nowMs);
        if (cb.paused) {
          throw new DomainError(
            503,
            'CIRCUIT_BREAKER_PAUSED',
            'Cannot approve while 24h Circuit Breaker is paused (>60% of 24h revenue).',
          );
        }
        this.db
          .prepare(
            `UPDATE withdrawals SET status = 'approved', reviewed_at_ms = ?, review_note = ? WHERE id = ?`,
          )
          .run(nowMs, cleanNote, withdrawalId);
        updated = {
          ...mapWithdrawalRow(existing),
          status: 'approved',
          reviewedAtMs: nowMs,
          reviewNote: cleanNote,
        };
      } else {
        this.db
          .prepare(
            `UPDATE withdrawals SET status = 'rejected', reviewed_at_ms = ?, review_note = ? WHERE id = ?`,
          )
          .run(nowMs, cleanNote, withdrawalId);
        this.db
          .prepare(
            `UPDATE profiles SET harvest_gold = round(harvest_gold + ?, 4), updated_at_ms = ? WHERE id = ?`,
          )
          .run(Number(existing.amount_gold), nowMs, String(existing.profile_id));
        this.db
          .prepare(
            `INSERT INTO ledger_events (
              id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
            ) VALUES (?, ?, 'withdrawal_refund', 0, 0, ?, 0, ?, ?)`,
          )
          .run(
            this.runtime.randomUUID(),
            String(existing.profile_id),
            Number(existing.amount_gold),
            JSON.stringify({ withdrawalId, note: cleanNote }),
            nowMs,
          );
        updated = {
          ...mapWithdrawalRow(existing),
          status: 'rejected',
          reviewedAtMs: nowMs,
          reviewNote: cleanNote,
        };
      }
    });

    if (!updated) {
      throw new DomainError(500, 'REVIEW_ERROR', 'Failed to review withdrawal');
    }

    return {
      withdrawal: updated,
      circuitBreaker: computeGlobal24hCircuitBreaker(this.db, nowMs),
    };
  }
}
