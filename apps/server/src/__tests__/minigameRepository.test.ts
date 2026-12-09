import {
  GEO_RPM_WATER_CAPS,
  MINIGAME_COOLDOWN_SECONDS,
  MINIGAME_DAILY_CAP,
  getDailyFeaturedMinigameId,
} from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { StubAdProvider } from '../repositories/AdProvider.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { MinigameRepository } from '../repositories/MinigameRepository.js';

describe('MinigameRepository security and solvency enforcement', () => {
  it('enforces start/complete round tokens, min duration, score clamps, and ledger updates', async () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db);
      const minigameRepo = new MinigameRepository(db, farmRepo);
      const t0 = Date.UTC(2026, 0, 10, 12, 0, 0);
      const profile = farmRepo.createProfile('MinigameTester', t0);
      const startWater = profile.water;

      const started = minigameRepo.startRound(profile.id, 'crow_scare', t0);
      expect(started.roundId).toBeTruthy();
      expect(started.minDurationSeconds).toBe(5);

      // Reject too-fast completion (< 5s)
      expect(() => minigameRepo.completeRound(profile.id, started.roundId, 20, t0 + 2000)).toThrow(
        DomainError,
      );

      // Valid completion after min duration
      const completed = minigameRepo.completeRound(profile.id, started.roundId, 15, t0 + 6000);
      expect(completed.waterGained).toBe(0.7);
      expect(completed.baseBucks).toBe(10);
      expect(completed.firstPlayBonusBucks).toBe(15);
      expect(completed.bucksGained).toBe(
        10 + completed.firstPlayBonusBucks + completed.featuredBonusBucks,
      );
      expect(completed.personalBest).toBe(15);
      expect(completed.isNewBest).toBe(true);
      expect(completed.profile.water).toBe(startWater + 0.7);
      expect(completed.profile.minigameRoundsToday).toBe(1);
      expect(completed.profile.nextMinigameAvailableAtMs).toBe(
        t0 + 6000 + MINIGAME_COOLDOWN_SECONDS * 1000,
      );

      // Replay same roundId fails with 409
      try {
        minigameRepo.completeRound(profile.id, started.roundId, 15, t0 + 100_000);
        expect.fail('Expected replay rejection');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).statusCode).toBe(409);
      }
    } finally {
      db.close();
    }
  });

  it('rejects unknown/disabled games, negative/NaN scores, and clamps huge scores', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db);
      const minigameRepo = new MinigameRepository(db, farmRepo);
      const t0 = Date.UTC(2026, 0, 10, 12, 0, 0);
      const profile = farmRepo.createProfile('ScoreTester', t0);

      expect(() => minigameRepo.startRound(profile.id, 'bucket_splash', t0)).toThrow(DomainError);
      expect(() => minigameRepo.startRound(profile.id, 'nonexistent', t0)).toThrow(DomainError);

      // Verify S5.1 / S5.2 newly enabled minigames start cleanly
      const rcStart = minigameRepo.startRound(profile.id, 'rain_catcher', t0);
      expect(rcStart.gameId).toBe('rain_catcher');
      const wpStart = minigameRepo.startRound(profile.id, 'well_pump', t0);
      expect(wpStart.gameId).toBe('well_pump');

      const round = minigameRepo.startRound(profile.id, 'farm_memory', t0);
      expect(() => minigameRepo.completeRound(profile.id, round.roundId, -5, t0 + 10_000)).toThrow(
        DomainError,
      );
      expect(() =>
        minigameRepo.completeRound(profile.id, round.roundId, Number.NaN, t0 + 10_000),
      ).toThrow(DomainError);

      const huge = minigameRepo.completeRound(profile.id, round.roundId, 9999, t0 + 10_000);
      expect(huge.waterGained).toBe(0.75);
      expect(huge.waterGained).toBeLessThanOrEqual(0.8);
      expect(huge.baseBucks).toBe(12);
      expect(huge.personalBest).toBe(40);
    } finally {
      db.close();
    }
  });

  it('enforces cooldown and blocks parallel-tab pre-started round bypass', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db);
      const minigameRepo = new MinigameRepository(db, farmRepo);
      const t0 = Date.UTC(2026, 0, 10, 12, 0, 0);
      const profile = farmRepo.createProfile('CooldownTester', t0);

      // Start two rounds before completing either (simulating two open tabs)
      const r1 = minigameRepo.startRound(profile.id, 'crow_scare', t0);
      const r2 = minigameRepo.startRound(profile.id, 'whack_a_mole', t0 + 100);

      minigameRepo.completeRound(profile.id, r1.roundId, 10, t0 + 10_000);

      // Starting another during 45s cooldown fails with 429
      try {
        minigameRepo.startRound(profile.id, 'crow_scare', t0 + 20_000);
        expect.fail('Expected cooldown rejection');
      } catch (err) {
        expect((err as DomainError).statusCode).toBe(429);
        expect((err as DomainError).code).toBe('MINIGAME_COOLDOWN_ACTIVE');
      }

      // Completing pre-started r2 during cooldown also fails with 429
      try {
        minigameRepo.completeRound(profile.id, r2.roundId, 10, t0 + 25_000);
        expect.fail('Expected cooldown rejection on pre-started round');
      } catch (err) {
        expect((err as DomainError).statusCode).toBe(429);
      }

      // Succeeds once cooldown has elapsed
      const after = minigameRepo.completeRound(
        profile.id,
        r2.roundId,
        10,
        t0 + 10_000 + MINIGAME_COOLDOWN_SECONDS * 1000,
      );
      expect(after.profile.minigameRoundsToday).toBe(2);
    } finally {
      db.close();
    }
  });

  it('enforces 15/day UTC cap and resets on UTC midnight rollover', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db);
      const minigameRepo = new MinigameRepository(db, farmRepo);
      let now = Date.UTC(2026, 0, 10, 1, 0, 0);
      const profile = farmRepo.createProfile('CapTester', now);

      for (let i = 0; i < MINIGAME_DAILY_CAP; i++) {
        const s = minigameRepo.startRound(profile.id, 'crow_scare', now);
        now += 10_000;
        minigameRepo.completeRound(profile.id, s.roundId, 5, now);
        now += MINIGAME_COOLDOWN_SECONDS * 1000;
      }

      // 16th round same UTC day fails
      try {
        minigameRepo.startRound(profile.id, 'crow_scare', now);
        expect.fail('Expected daily cap rejection');
      } catch (err) {
        expect((err as DomainError).statusCode).toBe(429);
        expect((err as DomainError).code).toBe('MINIGAME_DAILY_CAP_REACHED');
      }

      // Next UTC day resets cap
      const nextUtcDay = Date.UTC(2026, 0, 11, 0, 5, 0);
      const snapNextDay = farmRepo.getProfileSnapshot(profile.id, nextUtcDay);
      expect(snapNextDay.minigameRoundsToday).toBe(0);
      const nextRound = minigameRepo.startRound(profile.id, 'crow_scare', nextUtcDay);
      expect(nextRound.roundId).toBeTruthy();
    } finally {
      db.close();
    }
  });

  it('exposes /minigames/start and rejects unauthenticated/invalid /well/complete over HTTP', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: false });
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'HttpMinigame' },
      });
      const profileId = createRes.json().profile.id as string;

      const badStart = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/minigames/start`,
        payload: { gameId: 'bucket_splash' },
      });
      expect(badStart.statusCode).toBe(400);

      const missingRound = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/minigames/well/complete`,
        payload: { gameId: 'crow_scare', score: 40 },
      });
      expect(missingRound.statusCode).toBe(400);

      const goodStart = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/minigames/start`,
        payload: { gameId: 'crow_scare' },
      });
      expect(goodStart.statusCode).toBe(200);
      expect(goodStart.json().roundId).toBeTruthy();

      // Immediate completion rejected as too fast
      const tooFast = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/minigames/well/complete`,
        payload: { roundId: goodStart.json().roundId, score: 20 },
      });
      expect(tooFast.statusCode).toBe(400);
      expect(tooFast.json().error).toBe('MINIGAME_TOO_FAST');
    } finally {
      await app.close();
    }
  });

  it('enforces Geo/RPM tier water caps, 2x video token verification, first-play & featured bonuses (S5.3/S5.5)', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const t0 = Date.UTC(2026, 2, 10, 14, 0, 0);
      const farmRepo = new FarmRepository(db);
      const minigameRepo = new MinigameRepository(db, farmRepo);
      const adProvider = new StubAdProvider(db);

      const featuredId = getDailyFeaturedMinigameId(t0);
      const nonFeaturedId = featuredId === 'crow_scare' ? 'well_pump' : 'crow_scare';

      // Tier 2 & Tier 3 caps enforced
      for (const tier of ['tier1', 'tier2', 'tier3'] as const) {
        const prof = farmRepo.createProfile(`Geo_${tier}`, t0);
        farmRepo.devPatchProfile(prof.id, { geoTier: tier }, t0);
        const r = minigameRepo.startRound(prof.id, featuredId, t0);
        const res = minigameRepo.completeRound(prof.id, r.roundId, 40, t0 + 10_000);
        expect(res.geoTier).toBe(tier);
        expect(res.waterGained).toBeLessThanOrEqual(GEO_RPM_WATER_CAPS[tier]);
        expect(res.firstPlayBonusBucks).toBe(15);
        expect(res.featuredBonusBucks).toBe(5);
        expect(res.profile.minigameMeta.personalBests[featuredId]).toBe(40);
        expect(res.profile.minigameMeta.firstPlayBonusAvailable).toBe(false);

        // 2x Ad token verification: reject immediate claim (< 5s)
        const adStart = adProvider.issueVideoToken(prof.id, 'minigame_2x', r.roundId, t0 + 11_000);
        expect(() =>
          minigameRepo.claim2xVideoBonus(prof.id, r.roundId, adStart.token, adProvider, t0 + 12_000),
        ).toThrowError(/5s minimum/);

        // Valid claim after 5s watch grants bonusWater <= tier cap and rejects replay
        const doubled = minigameRepo.claim2xVideoBonus(
          prof.id,
          r.roundId,
          adStart.token,
          adProvider,
          t0 + 17_000,
        );
        expect(doubled.bonusWaterGained).toBeCloseTo(res.waterGained, 4);
        expect(() =>
          minigameRepo.claim2xVideoBonus(prof.id, r.roundId, adStart.token, adProvider, t0 + 18_000),
        ).toThrowError(/already claimed/i);

        // Second round same day skips first-play bonus & skips featured bonus on non-featured game
        const r2 = minigameRepo.startRound(prof.id, nonFeaturedId, t0 + 80_000);
        const res2 = minigameRepo.completeRound(prof.id, r2.roundId, 20, t0 + 90_000);
        expect(res2.firstPlayBonusBucks).toBe(0);
        expect(res2.featuredBonusBucks).toBe(0);
      }
    } finally {
      db.close();
    }
  });
});
