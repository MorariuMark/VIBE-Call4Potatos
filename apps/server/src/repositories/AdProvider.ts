import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { AD_MIN_WATCH_SECONDS, type AdPurpose, type StartAdResponse } from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError } from './FarmRepository.js';

export interface AdProvider {
  readonly providerId: string;
  issueVideoToken(
    profileId: string,
    purpose: AdPurpose,
    roundId?: string,
    nowMs?: number,
  ): StartAdResponse;
  verifyAndConsumeTokenInTx(
    profileId: string,
    token: string,
    expectedPurpose: AdPurpose,
    expectedRoundId: string | undefined,
    nowMs: number,
  ): void;
}

const DEFAULT_AD_SECRET = 'valleyyield-local-gpt-stub-secret';

/**
 * Local GPT-compliant video AdProvider stub (zero Google SDKs).
 * Issues HMAC-signed single-use video view tokens requiring AD_MIN_WATCH_SECONDS (5s)
 * elapsed before granting 2× post-game backed water or Rainstorm activation.
 */
export class StubAdProvider implements AdProvider {
  readonly providerId = 'stub_gpt_video';
  private readonly secret: string;

  constructor(
    private readonly db: DatabaseSync,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
    secret = process.env.AD_TOKEN_SECRET ?? DEFAULT_AD_SECRET,
  ) {
    this.secret = secret;
  }

  private sign(token: string, profileId: string, purpose: AdPurpose, issuedAtMs: number): string {
    return crypto
      .createHmac('sha256', this.secret)
      .update(`${token}:${profileId}:${purpose}:${issuedAtMs}`)
      .digest('hex');
  }

  issueVideoToken(
    profileId: string,
    purpose: AdPurpose,
    roundId?: string,
    nowMs = this.runtime.now(),
  ): StartAdResponse {
    if (purpose !== 'minigame_2x' && purpose !== 'rainstorm_boost' && purpose !== 'wheel_spin') {
      throw new DomainError(400, 'INVALID_AD_PURPOSE', `Unsupported ad purpose: ${String(purpose)}`);
    }
    if (purpose === 'minigame_2x' && (!roundId || roundId.trim().length === 0)) {
      throw new DomainError(400, 'INVALID_ROUND_ID', 'roundId is required for minigame_2x ad');
    }

    const token = this.runtime.randomUUID();
    const signature = this.sign(token, profileId, purpose, nowMs);

    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      this.db
        .prepare(
          `INSERT INTO ad_video_tokens (
            token, profile_id, purpose, round_id, signature, issued_at_ms, min_watch_seconds, consumed_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
        )
        .run(
          token,
          profileId,
          purpose,
          roundId ?? null,
          signature,
          nowMs,
          AD_MIN_WATCH_SECONDS,
        );
    });

    return {
      token,
      purpose,
      provider: this.providerId,
      watchSeconds: AD_MIN_WATCH_SECONDS,
      issuedAtMs: nowMs,
    };
  }

  verifyAndConsumeTokenInTx(
    profileId: string,
    token: string,
    expectedPurpose: AdPurpose,
    expectedRoundId: string | undefined,
    nowMs: number,
  ): void {
    const cleanToken = typeof token === 'string' ? token.trim() : '';
    if (!cleanToken) {
      throw new DomainError(400, 'INVALID_AD_TOKEN', 'Verified adToken is required');
    }

    const row = this.db
      .prepare('SELECT * FROM ad_video_tokens WHERE token = ? AND profile_id = ?')
      .get(cleanToken, profileId) as
      | {
          token: string;
          profile_id: string;
          purpose: string;
          round_id: string | null;
          signature: string;
          issued_at_ms: number;
          min_watch_seconds: number;
          consumed_at_ms: number | null;
        }
      | undefined;

    if (!row || row.purpose !== expectedPurpose) {
      throw new DomainError(400, 'INVALID_AD_TOKEN', 'Ad verification token is invalid or mismatched');
    }

    const expectedSig = this.sign(
      String(row.token),
      String(row.profile_id),
      expectedPurpose,
      Number(row.issued_at_ms),
    );
    const sigBuf = Buffer.from(String(row.signature), 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new DomainError(400, 'INVALID_AD_SIGNATURE', 'Ad token signature verification failed');
    }

    if (row.consumed_at_ms !== null) {
      throw new DomainError(409, 'AD_TOKEN_ALREADY_USED', 'Ad token has already been redeemed');
    }

    if (
      expectedPurpose === 'minigame_2x' &&
      expectedRoundId !== undefined &&
      String(row.round_id ?? '') !== expectedRoundId
    ) {
      throw new DomainError(400, 'AD_ROUND_MISMATCH', 'Ad token belongs to a different mini-game round');
    }

    const elapsedSec = (nowMs - Number(row.issued_at_ms)) / 1000;
    if (elapsedSec < Number(row.min_watch_seconds)) {
      throw new DomainError(
        400,
        'AD_WATCH_INCOMPLETE',
        `Finish watching video ad (${Number(row.min_watch_seconds)}s minimum)`,
      );
    }

    this.db
      .prepare('UPDATE ad_video_tokens SET consumed_at_ms = ? WHERE token = ?')
      .run(nowMs, cleanToken);
  }
}
