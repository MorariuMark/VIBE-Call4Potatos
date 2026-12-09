import type {
  CircuitBreakerSnapshot,
  GeoRpmTier,
  OfferwallProviderDef,
  OfferwallProviderId,
  PayoutMethod,
} from './types.js';

export const OFFERWALL_WATER_PER_USD = 220;
export const OFFERWALL_BONUS_BUCKS_PER_USD = 40;
export const OFFERWALL_PENDING_THRESHOLD_USD = 0.5;
export const PENDING_GOLD_CLEARANCE_SECONDS = 14 * 86_400; // 14 days
export const GOLD_PER_USD = 1000;
export const MIN_CASHOUT_GOLD_CRYPTO = 1000; // $1.00
export const MIN_CASHOUT_GOLD_FIAT = 5000; // $5.00
export const GOLD_TO_BUCKS_REINVEST_MULTIPLIER = 1.25;
export const CIRCUIT_BREAKER_MAX_RATIO = 0.6;

export const GEO_VIDEO_REVENUE_USD: Record<GeoRpmTier, number> = {
  tier1: 0.0035,
  tier2: 0.0018,
  tier3: 0.0008,
};

export const OFFERWALL_PROVIDERS: readonly OfferwallProviderDef[] = [
  {
    id: 'torox',
    name: 'Torox Offerwall',
    category: 'offerwall',
    waterPerUsd: OFFERWALL_WATER_PER_USD,
    bonusBucksPerUsd: OFFERWALL_BONUS_BUCKS_PER_USD,
    description: 'High-payout mobile game milestones & app trials (Water-only S2S credits).',
  },
  {
    id: 'lootably',
    name: 'Lootably',
    category: 'offerwall',
    waterPerUsd: OFFERWALL_WATER_PER_USD,
    bonusBucksPerUsd: OFFERWALL_BONUS_BUCKS_PER_USD,
    description: 'CPA partner offers & video tasks crediting Backed Water directly.',
  },
  {
    id: 'timewall',
    name: 'TimeWall',
    category: 'microtasks',
    waterPerUsd: OFFERWALL_WATER_PER_USD,
    bonusBucksPerUsd: OFFERWALL_BONUS_BUCKS_PER_USD,
    description: 'Micro-tasks & click offers with instant Water credits.',
  },
  {
    id: 'cpx_research',
    name: 'CPX Research',
    category: 'survey',
    waterPerUsd: OFFERWALL_WATER_PER_USD,
    bonusBucksPerUsd: OFFERWALL_BONUS_BUCKS_PER_USD,
    description: 'Market research surveys rewarding Backed Water & Bonus Bucks.',
  },
  {
    id: 'bitlabs',
    name: 'BitLabs',
    category: 'survey',
    waterPerUsd: OFFERWALL_WATER_PER_USD,
    bonusBucksPerUsd: OFFERWALL_BONUS_BUCKS_PER_USD,
    description: 'Curated surveys & game offers with strict S2S signature verification.',
  },
];

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function calculateOfferwallWaterCredit(revenueUsd: number): {
  waterCredited: number;
  bucksBonus: number;
  isPendingEligible: boolean;
} {
  const cleanUsd = Math.max(0, round4(revenueUsd));
  return {
    waterCredited: round4(cleanUsd * OFFERWALL_WATER_PER_USD),
    bucksBonus: Math.floor(cleanUsd * OFFERWALL_BONUS_BUCKS_PER_USD),
    isPendingEligible: cleanUsd > OFFERWALL_PENDING_THRESHOLD_USD,
  };
}

export function buildOfferwallCanonicalPayload(
  provider: OfferwallProviderId,
  profileId: string,
  transactionId: string,
  revenueUsd: number,
  timestampMs: number,
): string {
  return `${provider}:${profileId}:${transactionId}:${revenueUsd.toFixed(4)}:${Math.floor(timestampMs)}`;
}

export function getMinCashoutGold(method: PayoutMethod): number {
  if (method === 'crypto_faucetpay' || method === 'crypto_usdc_polygon') {
    return MIN_CASHOUT_GOLD_CRYPTO;
  }
  return MIN_CASHOUT_GOLD_FIAT;
}

export function calculateConvertGoldBucks(amountGold: number): number {
  return Math.max(1, Math.round(Math.max(0, amountGold) * GOLD_TO_BUCKS_REINVEST_MULTIPLIER));
}

export function evaluateCircuitBreaker(
  revenue24hUsd: number,
  withdrawals24hUsd: number,
): CircuitBreakerSnapshot {
  const rev = Math.max(0, round4(revenue24hUsd));
  const wdr = Math.max(0, round4(withdrawals24hUsd));
  const maxWithdrawals24hUsd = round4(rev * CIRCUIT_BREAKER_MAX_RATIO);
  const utilizationPct =
    maxWithdrawals24hUsd > 0 ? Math.round((wdr / maxWithdrawals24hUsd) * 1000) / 10 : wdr > 0 ? 100 : 0;
  const paused = wdr > maxWithdrawals24hUsd + 1e-9;

  return {
    revenue24hUsd: rev,
    withdrawals24hUsd: wdr,
    maxWithdrawals24hUsd,
    utilizationPct,
    paused,
    thresholdRatio: CIRCUIT_BREAKER_MAX_RATIO,
  };
}
