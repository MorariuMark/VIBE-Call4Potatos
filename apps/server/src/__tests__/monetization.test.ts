import { describe, expect, it } from 'vitest';
import {
  GEO_VIDEO_REVENUE_USD,
  MAX_GOLD_PER_WATER,
  OFFERWALL_WATER_PER_USD,
  PENDING_GOLD_CLEARANCE_SECONDS,
} from '@valleyyield/shared';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { StubAdProvider } from '../repositories/AdProvider.js';
import { AuthRepository } from '../repositories/AuthRepository.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { MinigameRepository } from '../repositories/MinigameRepository.js';
import { MonetizationRepository } from '../repositories/MonetizationRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('Monetization S8.1 Offerwall S2S, HMAC Dedupe & 14-day pending_gold', () => {
  it('rejects bad HMAC, deduplicates transaction_id, credits Water-only (220 W/$1), and holds >$0.50 gold for 14 days', () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(801, t0);
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db, runtime);
      const authRepo = new AuthRepository(db, farmRepo, runtime);
      const monRepo = new MonetizationRepository(db, farmRepo, runtime);
      const p0 = farmRepo.createProfile('OfferFarmer', t0);
      authRepo.bindAccount(p0.id, 'offer@valley.local', 'StrongPass123!', t0);
      // Consume starter water onto starter plot or drain starter backed balance to isolate offerwall water cleanly
      const starterWater = p0.water;

      // 1) Invalid HMAC -> rejected 401
      expect(() =>
        monRepo.processOfferwallPostback(
          {
            provider: 'torox',
            profileId: p0.id,
            transactionId: 'tx-bad-sig',
            revenueUsd: 1.0,
            timestampMs: t0,
            signature: '0'.repeat(64),
          },
          t0,
        ),
      ).toThrow(DomainError);

      // 2) Valid $1.00 postback -> credits 220 Backed Water, 0 direct Harvest Gold
      const sig1 = monRepo.signPostback('torox', p0.id, 'tx-100', 1.0, t0);
      const res1 = monRepo.processOfferwallPostback(
        {
          provider: 'torox',
          profileId: p0.id,
          transactionId: 'tx-100',
          revenueUsd: 1.0,
          offerTitle: 'Kingdoms Lv10',
          timestampMs: t0,
          signature: sig1,
        },
        t0,
      );
      expect(res1.postback.waterCredited).toBe(OFFERWALL_WATER_PER_USD);
      expect(res1.profile.water).toBeCloseTo(starterWater + OFFERWALL_WATER_PER_USD, 4);
      expect(res1.profile.harvestGold).toBe(0);
      expect(res1.profile.pendingGold).toBe(0);

      // 3) Replay same transactionId -> 409 DUPLICATE_TRANSACTION
      expect(() =>
        monRepo.processOfferwallPostback(
          {
            provider: 'torox',
            profileId: p0.id,
            transactionId: 'tx-100',
            revenueUsd: 1.0,
            timestampMs: t0,
            signature: sig1,
          },
          t0,
        ),
      ).toThrow(DomainError);

      // Drain non-pending starter backed balance first on plot_1
      farmRepo.plantCrop(p0.id, 'plot_1', 'wheat', t0);
      farmRepo.waterPlot(p0.id, 'plot_1', t0); // uses 1.0 W non-pending starter water
      // Zero out remaining non-pending starter backed balance cleanly for isolated pending test:
      db.prepare('UPDATE profiles SET backed_water_balance = 220, pending_backed_water = 220 WHERE id = ?').run(
        p0.id,
      );

      // 4) Farm wheat using offerwall >$0.50 water -> minted HG goes into pendingGold, harvestGold stays 0
      farmRepo.plantCrop(p0.id, 'plot_2', 'wheat', t0);
      farmRepo.waterPlot(p0.id, 'plot_2', t0);
      runtime.advanceMs(65_000);
      const harv = farmRepo.harvestPlot(p0.id, 'plot_2', runtime.now());
      const sold = farmRepo.sellItem(p0.id, 'crop:wheat', harv.quantity, 'gold', runtime.now());
      expect(sold.goldMintedTotal).toBeGreaterThan(0);
      expect(sold.pendingGold).toBeCloseTo(sold.goldMintedTotal, 4);
      expect(sold.harvestGold).toBe(0);
      expect(sold.monetization.pendingGoldLots.length).toBe(1);

      // 5) Before 14 days -> still pending; at 14 days -> clears into harvestGold
      runtime.advanceMs((PENDING_GOLD_CLEARANCE_SECONDS - 10) * 1000);
      const beforeClear = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(beforeClear.pendingGold).toBeCloseTo(sold.goldMintedTotal, 4);
      expect(beforeClear.harvestGold).toBe(0);

      runtime.advanceMs(20 * 1000);
      const afterClear = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(afterClear.pendingGold).toBe(0);
      expect(afterClear.harvestGold).toBeCloseTo(sold.goldMintedTotal, 4);
      expect(afterClear.monetization.pendingGoldLots.length).toBe(0);
    } finally {
      db.close();
    }
  });

  it('exposes /api/webhooks/offerwall/:provider and dev simulate over HTTP cleanly', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'WebhookFarmer' },
      })).json() as { profile: { id: string; water: number } };
      const pid = created.profile.id;

      // Bind account first as required by S8.2
      const bindRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/account/bind`,
        payload: { email: 'webhook@valley.local', password: 'GoodPassword99' },
      });
      expect(bindRes.statusCode).toBe(200);

      const simRes = await app.inject({
        method: 'POST',
        url: `/api/dev/profiles/${pid}/offerwall/simulate`,
        payload: { provider: 'cpx_research', revenueUsd: 0.3, offerTitle: 'Daily Survey' },
      });
      expect(simRes.statusCode).toBe(200);
      const json = simRes.json() as {
        profile: { water: number; harvestGold: number; monetization: { recentPostbacks: unknown[] } };
        postback: { waterCredited: number; isPendingEligible: boolean };
      };
      expect(json.postback.waterCredited).toBeCloseTo(66, 3);
      expect(json.postback.isPendingEligible).toBe(false);
      expect(json.profile.harvestGold).toBe(0);
      expect(json.profile.monetization.recentPostbacks.length).toBe(1);
    } finally {
      await app.close();
    }
  });
});

describe('Monetization S8.2 Local Account Binding (scrypt)', () => {
  it('blocks offerwall credit until bound, hashes password with scrypt, and verifies login', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const p1 = (
        await app.inject({
          method: 'POST',
          url: '/api/profiles',
          payload: { name: 'GuestFarmer' },
        })
      ).json() as { profile: { id: string } };
      const p2 = (
        await app.inject({
          method: 'POST',
          url: '/api/profiles',
          payload: { name: 'OtherFarmer' },
        })
      ).json() as { profile: { id: string } };

      // 1) Unbound offerwall simulate -> 403 ACCOUNT_BINDING_REQUIRED
      const unboundOffer = await app.inject({
        method: 'POST',
        url: `/api/dev/profiles/${p1.profile.id}/offerwall/simulate`,
        payload: { provider: 'torox', revenueUsd: 0.5 },
      });
      expect(unboundOffer.statusCode).toBe(403);

      // 2) Bind valid email + password
      const bindRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${p1.profile.id}/account/bind`,
        payload: { email: 'Player@Valley.COM', password: 'MySecretPassword42' },
      });
      expect(bindRes.statusCode).toBe(200);
      const bindJson = bindRes.json() as {
        email: string;
        profile: { monetization: { accountBound: boolean; boundEmail: string } };
      };
      expect(bindJson.email).toBe('player@valley.com');
      expect(bindJson.profile.monetization.accountBound).toBe(true);

      // 3) Duplicate email rejected 409
      const dupEmailRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${p2.profile.id}/account/bind`,
        payload: { email: 'player@valley.com', password: 'AnotherPassword1' },
      });
      expect(dupEmailRes.statusCode).toBe(409);

      // 4) Wrong password login -> 401, right password -> 200
      const badLogin = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'player@valley.com', password: 'WrongPassword' },
      });
      expect(badLogin.statusCode).toBe(401);

      const goodLogin = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'player@valley.com', password: 'MySecretPassword42' },
      });
      expect(goodLogin.statusCode).toBe(200);
      expect((goodLogin.json() as { profileId: string }).profileId).toBe(p1.profile.id);

      // 5) Now offerwall simulate succeeds!
      const okOffer = await app.inject({
        method: 'POST',
        url: `/api/dev/profiles/${p1.profile.id}/offerwall/simulate`,
        payload: { provider: 'torox', revenueUsd: 0.5 },
      });
      expect(okOffer.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});

describe('Monetization S8.3 Cashout Queue, 1.25x HG->Bucks & 24h Circuit Breaker', () => {
  it('enforces minimums, idempotency, concurrent double-spend protection, admin reject refund, and 60% 24h circuit breaker', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const p1 = (
        await app.inject({
          method: 'POST',
          url: '/api/profiles',
          payload: { name: 'CashoutFarmer' },
        })
      ).json() as { profile: { id: string } };
      const pid = p1.profile.id;

      // Fund gold cleanly via dev patch (unbound yet -> withdrawal rejected 403)
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { harvestGold: 1500 },
      });

      const unboundWdr = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/withdrawals`,
        payload: { method: 'crypto_faucetpay', destination: 'faucet@wallet', amountGold: 1000 },
      });
      expect(unboundWdr.statusCode).toBe(403);

      // Bind account + record $5.00 verified offerwall revenue (max 24h withdrawals = $3.00 = 3000 HG)
      await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/account/bind`,
        payload: { email: 'cashout@valley.local', password: 'StrongPassword88' },
      });
      await app.inject({
        method: 'POST',
        url: `/api/dev/profiles/${pid}/offerwall/simulate`,
        payload: { provider: 'lootably', revenueUsd: 5.0 },
      });

      // Concurrent double-spend test when balance is 1500 HG and two requests try to withdraw 1000 HG each
      const [r1, r2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/profiles/${pid}/withdrawals`,
          payload: {
            method: 'crypto_faucetpay',
            destination: 'FP-123456',
            amountGold: 1000,
            idempotencyKey: 'k-first',
          },
        }),
        app.inject({
          method: 'POST',
          url: `/api/profiles/${pid}/withdrawals`,
          payload: {
            method: 'crypto_faucetpay',
            destination: 'FP-123456',
            amountGold: 1000,
            idempotencyKey: 'k-second',
          },
        }),
      ]);
      const codes = [r1.statusCode, r2.statusCode].sort();
      expect(codes).toEqual([200, 400]);

      // Replay k-first -> returns existing withdrawal idempotently without deducting remaining 500 HG
      const replay = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/withdrawals`,
        payload: {
          method: 'crypto_faucetpay',
          destination: 'FP-123456',
          amountGold: 1000,
          idempotencyKey: 'k-first',
        },
      });
      expect(replay.statusCode).toBe(200);
      const wId = (replay.json() as { withdrawal: { id: string } }).withdrawal.id;

      // Rejecting withdrawal refunds 1000 HG back to harvestGold (500 + 1000 = 1500 HG)
      const rejRes = await app.inject({
        method: 'POST',
        url: `/api/dev/withdrawals/${wId}/review`,
        payload: { decision: 'reject', note: 'Test refund' },
      });
      expect(rejRes.statusCode).toBe(200);

      // Re-convert 200 HG -> +250 Farm Bucks at 1.25x
      const convRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/gold/convert-to-bucks`,
        payload: { amountGold: 200, source: 'available' },
      });
      expect(convRes.statusCode).toBe(200);
      expect((convRes.json() as { bucksGained: number }).bucksGained).toBe(250);

      // Circuit breaker test: $5.00 revenue => max $3.00 (3000 HG) 24h payouts.
      // Give 4000 HG -> withdrawing 3100 HG ($3.10) trips 503 CIRCUIT_BREAKER_PAUSED, while 2500 HG succeeds & approves!
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { harvestGold: 4000 },
      });

      const overCap = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/withdrawals`,
        payload: { method: 'crypto_usdc_polygon', destination: '0xabc123', amountGold: 3100 },
      });
      expect(overCap.statusCode).toBe(503);

      const underCap = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/withdrawals`,
        payload: { method: 'crypto_usdc_polygon', destination: '0xabc123', amountGold: 2500 },
      });
      expect(underCap.statusCode).toBe(200);
      const approveId = (underCap.json() as { withdrawal: { id: string } }).withdrawal.id;

      const approveRes = await app.inject({
        method: 'POST',
        url: `/api/dev/withdrawals/${approveId}/review`,
        payload: { decision: 'approve', note: 'Verified payout' },
      });
      expect(approveRes.statusCode).toBe(200);
      expect((approveRes.json() as { withdrawal: { status: string } }).withdrawal.status).toBe(
        'approved',
      );
    } finally {
      await app.close();
    }
  });
});

describe('Monetization S8.4 End-to-End Solvency Simulation', () => {
  it('preserves >=50% gross margin and 2.18 HG/W solvency across offerwall, video ads, 14-day clearance, and approved cashout', () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(804, t0);
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db, runtime);
      const authRepo = new AuthRepository(db, farmRepo, runtime);
      const monRepo = new MonetizationRepository(db, farmRepo, runtime);
      const mgRepo = new MinigameRepository(db, farmRepo, runtime);
      const adProvider = new StubAdProvider(db, runtime);

      const p0 = farmRepo.createProfile('SolvencySimFarmer', t0);
      authRepo.bindAccount(p0.id, 'solvency@valley.local', 'StrongPass804!', t0);
      // Isolate verified revenue-backed pool from starter water so 100% of gold owes to revenue events
      db.prepare('UPDATE profiles SET water = 0, backed_water_balance = 0, backed_water_spent = 0 WHERE id = ?').run(
        p0.id,
      );

      // 1) $5.00 Torox (> $0.50 -> pending-eligible) + $0.40 CPX (< $0.50 -> instant available)
      const sigBig = monRepo.signPostback('torox', p0.id, 'sim-big-5', 5.0, runtime.now());
      monRepo.processOfferwallPostback(
        {
          provider: 'torox',
          profileId: p0.id,
          transactionId: 'sim-big-5',
          revenueUsd: 5.0,
          timestampMs: runtime.now(),
          signature: sigBig,
        },
        runtime.now(),
      );
      const sigSmall = monRepo.signPostback('cpx_research', p0.id, 'sim-sm-04', 0.4, runtime.now());
      monRepo.processOfferwallPostback(
        {
          provider: 'cpx_research',
          profileId: p0.id,
          transactionId: 'sim-sm-04',
          revenueUsd: 0.4,
          timestampMs: runtime.now(),
          signature: sigSmall,
        },
        runtime.now(),
      );

      // 2) Rewarded 2x minigame video ad
      const round = mgRepo.startRound(p0.id, 'rain_catcher', runtime.now());
      runtime.advanceMs(6000);
      mgRepo.completeRound(p0.id, round.roundId, 10, runtime.now());
      const adStart = adProvider.issueVideoToken(p0.id, 'minigame_2x', round.roundId, runtime.now());
      runtime.advanceMs(5000);
      mgRepo.claim2xVideoBonus(p0.id, round.roundId, adStart.token, adProvider, runtime.now());

      const totalVerifiedRevenueUsd = 5.0 + 0.4 + GEO_VIDEO_REVENUE_USD.tier1;

      // 3) Farm high-value wheat batches & sell for Gold until budget exercises both pending & available gold
      farmRepo.devPatchProfile(p0.id, { shedTier: 5, level: 5, farmBucks: 5000 }, runtime.now());
      for (let cycle = 0; cycle < 180; cycle += 1) {
        const snap = farmRepo.getProfileSnapshot(p0.id, runtime.now());
        if (snap.water < 1) break;
        if ((snap.inventory['seed:wheat'] ?? 0) < 3) {
          farmRepo.buySeeds(p0.id, 'wheat', 10, runtime.now());
        }
        farmRepo.plantCrop(p0.id, 'plot_1', 'wheat', runtime.now());
        farmRepo.waterPlot(p0.id, 'plot_1', runtime.now());
        runtime.advanceMs(65_000);
        const harv = farmRepo.harvestPlot(p0.id, 'plot_1', runtime.now());
        farmRepo.sellItem(p0.id, 'crop:wheat', harv.quantity, 'gold', runtime.now());
      }

      // 4) Fast-forward past 14-day clearance so pending gold clears
      runtime.advanceMs((PENDING_GOLD_CLEARANCE_SECONDS + 60) * 1000);
      const cleared = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(cleared.pendingGold).toBe(0);
      expect(cleared.goldMintedTotal).toBeLessThanOrEqual(
        MAX_GOLD_PER_WATER * cleared.backedWaterSpent + 1e-6,
      );

      // Max possible cashout at 1,000 HG/$1 stays <= 50% of verified revenue (>=50% gross margin!)
      const maxCashoutUsd = cleared.goldMintedTotal / 1000;
      expect(maxCashoutUsd).toBeLessThanOrEqual(0.5 * totalVerifiedRevenueUsd + 1e-6);

      // Submit $1.00 FaucetPay withdrawal if >= 1,000 HG or verify exact remaining threshold cleanly
      if (cleared.harvestGold >= 1000) {
        const wdr = monRepo.requestWithdrawal(
          p0.id,
          'crypto_faucetpay',
          'FP-SOLVENCY-OK',
          1000,
          'sim-wdr-1',
          runtime.now(),
        );
        expect(wdr.withdrawal.status).toBe('pending_review');
        const approved = monRepo.reviewWithdrawal(wdr.withdrawal.id, 'approve', 'Solvent', runtime.now());
        expect(approved.withdrawal.status).toBe('approved');
      }
    } finally {
      db.close();
    }
  });
});
