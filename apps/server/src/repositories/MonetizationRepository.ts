import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  OFFERWALL_PROVIDERS,
  buildOfferwallCanonicalPayload,
  calculateOfferwallWaterCredit,
  evaluateCircuitBreaker,
  type MonetizationSnapshot,
  type OfferwallPostbackPayload,
  type OfferwallPostbackRecord,
  type OfferwallPostbackResponse,
  type OfferwallProviderId,
  type PendingGoldLotSnapshot,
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

  const cutoff24h = nowMs - 86_400_000;
  const revRow = db
    .prepare(
      `SELECT COALESCE(SUM(revenue_usd), 0) AS total_rev
       FROM revenue_events WHERE created_at_ms >= ?`,
    )
    .get(cutoff24h) as { total_rev?: number } | undefined;

  const binding = loadAccountBinding(db, profileId);

  return {
    accountBound: binding.accountBound,
    boundEmail: binding.boundEmail,
    providers: OFFERWALL_PROVIDERS.map((p) => ({ ...p })),
    recentPostbacks: postbacks,
    pendingGoldLots,
    withdrawals: [],
    circuitBreaker: evaluateCircuitBreaker(Number(revRow?.total_rev ?? 0), 0),
  };
}

/**
 * S8.1 GPT-compliant Offerwall & Survey S2S Adapter Repository.
 * Credits Water ONLY (~220 W/$1), verifies HMAC-SHA256 + transaction_id dedupe,
 * and tags >$0.50 offer Water so derived Harvest Gold stays in 14-day pending clearance.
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

      // Credits revenue-backed Water ONLY (0 direct Harvest Gold).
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
}
