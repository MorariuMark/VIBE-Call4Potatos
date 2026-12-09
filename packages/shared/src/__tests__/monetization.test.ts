import { describe, expect, it } from 'vitest';
import {
  CIRCUIT_BREAKER_MAX_RATIO,
  MAX_GOLD_PER_WATER,
  OFFERWALL_PROVIDERS,
  OFFERWALL_WATER_PER_USD,
  buildOfferwallCanonicalPayload,
  calculateConvertGoldBucks,
  calculateOfferwallWaterCredit,
  evaluateCircuitBreaker,
  getMinCashoutGold,
} from '../index.js';

describe('Monetization S8.1-S8.3 shared math', () => {
  it('credits 220 Backed Water per $1.00 keeping max HG ceiling <= $0.48 and flags >$0.50 as pending', () => {
    expect(OFFERWALL_PROVIDERS.length).toBe(5);

    const small = calculateOfferwallWaterCredit(0.3);
    expect(small.waterCredited).toBeCloseTo(66, 3);
    expect(small.isPendingEligible).toBe(false);

    const big = calculateOfferwallWaterCredit(1.0);
    expect(big.waterCredited).toBe(OFFERWALL_WATER_PER_USD);
    expect(big.bucksBonus).toBe(40);
    expect(big.isPendingEligible).toBe(true);
    // Max possible HG per $1 revenue = 220 * 2.18 = 479.6 HG = $0.4796 <= $0.48
    expect(big.waterCredited * MAX_GOLD_PER_WATER).toBeLessThanOrEqual(480);

    const canonical = buildOfferwallCanonicalPayload('torox', 'prof-1', 'tx-99', 1, 1700000000000);
    expect(canonical).toBe('torox:prof-1:tx-99:1.0000:1700000000000');
  });

  it('computes cashout thresholds, 1.25x reinvestment bonus, and 60% circuit breaker status', () => {
    expect(getMinCashoutGold('crypto_faucetpay')).toBe(1000);
    expect(getMinCashoutGold('paypal')).toBe(5000);
    expect(calculateConvertGoldBucks(100)).toBe(125);

    const ok = evaluateCircuitBreaker(100, 60);
    expect(ok.maxWithdrawals24hUsd).toBeCloseTo(100 * CIRCUIT_BREAKER_MAX_RATIO, 4);
    expect(ok.paused).toBe(false);

    const tripped = evaluateCircuitBreaker(100, 60.01);
    expect(tripped.paused).toBe(true);
  });
});
