import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthLoginResponse, BindAccountResponse } from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAndValidateEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 128 || !EMAIL_REGEX.test(email)) {
    throw new DomainError(400, 'INVALID_EMAIL', 'Provide a valid email address.');
  }
  return email;
}

export function validatePassword(raw: string): string {
  if (typeof raw !== 'string' || raw.length < 8 || raw.length > 128) {
    throw new DomainError(400, 'INVALID_PASSWORD', 'Password must be 8 to 128 characters long.');
  }
  return raw;
}

export function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

export function loadAccountBinding(
  db: DatabaseSync,
  profileId: string,
): { accountBound: boolean; boundEmail: string | null } {
  const row = db
    .prepare('SELECT email FROM profile_accounts WHERE profile_id = ?')
    .get(profileId) as { email?: string } | undefined;
  if (!row?.email) {
    return { accountBound: false, boundEmail: null };
  }
  return { accountBound: true, boundEmail: String(row.email) };
}

export function requireBoundAccountInTx(db: DatabaseSync, profileId: string): string {
  const row = db
    .prepare('SELECT email FROM profile_accounts WHERE profile_id = ?')
    .get(profileId) as { email?: string } | undefined;
  if (!row?.email) {
    throw new DomainError(
      403,
      'ACCOUNT_BINDING_REQUIRED',
      'Bind a local email & password account in Vault -> Account before claiming offerwall credits or cashing out.',
    );
  }
  return String(row.email);
}

/**
 * S8.2 Local Guest-to-Account Binding using Node crypto.scryptSync.
 */
export class AuthRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  bindAccount(
    profileId: string,
    rawEmail: string,
    rawPassword: string,
    nowMs = this.runtime.now(),
  ): BindAccountResponse {
    const email = normalizeAndValidateEmail(rawEmail);
    const password = validatePassword(rawPassword);
    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashPasswordScrypt(password, saltHex);

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const existingProfile = this.db
        .prepare('SELECT email FROM profile_accounts WHERE profile_id = ?')
        .get(profileId) as { email?: string } | undefined;
      if (existingProfile) {
        throw new DomainError(
          409,
          'PROFILE_ALREADY_BOUND',
          `This farm is already bound to ${existingProfile.email}.`,
        );
      }

      const existingEmail = this.db
        .prepare('SELECT profile_id FROM profile_accounts WHERE email = ?')
        .get(email) as { profile_id?: string } | undefined;
      if (existingEmail) {
        throw new DomainError(409, 'EMAIL_ALREADY_IN_USE', 'That email is already bound to another farm.');
      }

      this.db
        .prepare(
          `INSERT INTO profile_accounts (profile_id, email, password_hash, password_salt, bound_at_ms)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(profileId, email, hashHex, saltHex, nowMs);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'account_bind', 0, 0, 0, 0, ?, ?)`,
        )
        .run(this.runtime.randomUUID(), profileId, JSON.stringify({ email }), nowMs);
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      email,
    };
  }

  verifyLogin(rawEmail: string, rawPassword: string): AuthLoginResponse {
    const email = normalizeAndValidateEmail(rawEmail);
    const password = validatePassword(rawPassword);

    const row = this.db
      .prepare(
        `SELECT profile_id, email, password_hash, password_salt, bound_at_ms
         FROM profile_accounts WHERE email = ?`,
      )
      .get(email) as
      | {
          profile_id?: string;
          email?: string;
          password_hash?: string;
          password_salt?: string;
          bound_at_ms?: number;
        }
      | undefined;

    if (!row?.profile_id || !row.password_hash || !row.password_salt) {
      throw new DomainError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const candidate = hashPasswordScrypt(password, String(row.password_salt));
    const expectedBuf = Buffer.from(String(row.password_hash), 'hex');
    const actualBuf = Buffer.from(candidate, 'hex');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      throw new DomainError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    return {
      profileId: String(row.profile_id),
      email: String(row.email),
      boundAtMs: Number(row.bound_at_ms),
    };
  }
}
