import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';

describe('API input hardening (P0.3)', () => {
  it('returns HTTP 400 on invalid payloads across all mutating endpoints', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: false });
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'HardeningFarm' },
      });
      expect(createRes.statusCode).toBe(200);
      const profileId = createRes.json().profile.id as string;

      const invalidCases: Array<{
        label: string;
        method: 'POST' | 'PATCH';
        url: string;
        payload: Record<string, unknown>;
      }> = [
        // Profiles
        { label: 'create profile empty name', method: 'POST', url: '/api/profiles', payload: { name: '   ' } },
        { label: 'create profile numeric name', method: 'POST', url: '/api/profiles', payload: { name: 123 } },
        // Seeds buy
        { label: 'buy seeds invalid crop', method: 'POST', url: `/api/profiles/${profileId}/seeds/buy`, payload: { cropId: 'unicorn', quantity: 1 } },
        { label: 'buy seeds negative qty', method: 'POST', url: `/api/profiles/${profileId}/seeds/buy`, payload: { cropId: 'wheat', quantity: -1 } },
        { label: 'buy seeds zero qty', method: 'POST', url: `/api/profiles/${profileId}/seeds/buy`, payload: { cropId: 'wheat', quantity: 0 } },
        { label: 'buy seeds huge qty', method: 'POST', url: `/api/profiles/${profileId}/seeds/buy`, payload: { cropId: 'wheat', quantity: 1e9 } },
        { label: 'buy seeds string qty', method: 'POST', url: `/api/profiles/${profileId}/seeds/buy`, payload: { cropId: 'wheat', quantity: '5' } },
        // Plant
        { label: 'plant invalid crop', method: 'POST', url: `/api/profiles/${profileId}/plots/plot_1/plant`, payload: { cropId: 'bad' } },
        { label: 'plant missing crop', method: 'POST', url: `/api/profiles/${profileId}/plots/plot_1/plant`, payload: {} },
        // Auto-farm
        { label: 'auto-farm bad mode', method: 'PATCH', url: `/api/profiles/${profileId}/auto-farm`, payload: { autoPlantMode: 'hack' } },
        { label: 'auto-farm bad crop', method: 'PATCH', url: `/api/profiles/${profileId}/auto-farm`, payload: { autoPlantCropId: 'nope' } },
        { label: 'auto-farm non-bool', method: 'PATCH', url: `/api/profiles/${profileId}/auto-farm`, payload: { autoHarvest: 'yes' } },
        // Sell crop
        { label: 'sell negative qty', method: 'POST', url: `/api/profiles/${profileId}/inventory/sell`, payload: { cropId: 'wheat', quantity: -1, currency: 'bucks' } },
        { label: 'sell huge qty', method: 'POST', url: `/api/profiles/${profileId}/inventory/sell`, payload: { cropId: 'wheat', quantity: 1e9, currency: 'bucks' } },
        { label: 'sell invalid currency', method: 'POST', url: `/api/profiles/${profileId}/inventory/sell`, payload: { cropId: 'wheat', quantity: 1, currency: 'gems' } },
        { label: 'sell invalid crop', method: 'POST', url: `/api/profiles/${profileId}/inventory/sell`, payload: { cropId: 'bad', quantity: 1, currency: 'bucks' } },
        // Convert seeds
        { label: 'convert seeds 0 batches', method: 'POST', url: `/api/profiles/${profileId}/inventory/convert-seeds`, payload: { cropId: 'wheat', batches: 0 } },
        { label: 'convert seeds huge batches', method: 'POST', url: `/api/profiles/${profileId}/inventory/convert-seeds`, payload: { cropId: 'wheat', batches: 1e9 } },
        { label: 'convert seeds bad crop', method: 'POST', url: `/api/profiles/${profileId}/inventory/convert-seeds`, payload: { cropId: 'bad', batches: 1 } },
        // Unlock zone (previously returned 200)
        { label: 'unlock zone missing', method: 'POST', url: `/api/profiles/${profileId}/zones/unlock`, payload: {} },
        { label: 'unlock zone invalid', method: 'POST', url: `/api/profiles/${profileId}/zones/unlock`, payload: { zoneId: 'mars' } },
        // Plots buy
        { label: 'buy plot bad coords', method: 'POST', url: `/api/profiles/${profileId}/plots/buy`, payload: { gridX: 9999, gridZ: 0 } },
        { label: 'buy plot partial coords', method: 'POST', url: `/api/profiles/${profileId}/plots/buy`, payload: { gridX: 1 } },
        // Sprinklers buy & fill
        { label: 'buy sprinkler negative initialWater', method: 'POST', url: `/api/profiles/${profileId}/sprinklers/buy`, payload: { initialWater: -1 } },
        { label: 'buy sprinkler huge initialWater', method: 'POST', url: `/api/profiles/${profileId}/sprinklers/buy`, payload: { initialWater: 1e9 } },
        { label: 'fill sprinkler 0', method: 'POST', url: `/api/profiles/${profileId}/sprinklers/sprinkler_1/fill`, payload: { amount: 0 } },
        { label: 'fill sprinkler negative', method: 'POST', url: `/api/profiles/${profileId}/sprinklers/sprinkler_1/fill`, payload: { amount: -2 } },
        { label: 'fill sprinkler huge', method: 'POST', url: `/api/profiles/${profileId}/sprinklers/sprinkler_1/fill`, payload: { amount: 1e9 } },
        // Layout
        { label: 'layout empty', method: 'POST', url: `/api/profiles/${profileId}/layout`, payload: { placements: [] } },
        { label: 'layout bad rotation', method: 'POST', url: `/api/profiles/${profileId}/layout`, payload: { placements: [{ id: 'plot_1', gridX: 0, gridZ: 0, rotation: 45 }] } },
        // Minigames
        { label: 'minigame start missing', method: 'POST', url: `/api/profiles/${profileId}/minigames/start`, payload: {} },
        { label: 'minigame complete empty roundId', method: 'POST', url: `/api/profiles/${profileId}/minigames/well/complete`, payload: { roundId: '' } },
        { label: 'minigame complete negative score', method: 'POST', url: `/api/profiles/${profileId}/minigames/well/complete`, payload: { roundId: 'abc', score: -1 } },
        // Boat crate (previously returned 200)
        { label: 'boat crate negative', method: 'POST', url: `/api/profiles/${profileId}/boat/crates/-1/load`, payload: {} },
        { label: 'boat crate non-numeric', method: 'POST', url: `/api/profiles/${profileId}/boat/crates/abc/load`, payload: {} },
        { label: 'boat crate out-of-range', method: 'POST', url: `/api/profiles/${profileId}/boat/crates/999/load`, payload: {} },
        // Orders deliver
        { label: 'order deliver empty itemKey', method: 'POST', url: `/api/profiles/${profileId}/orders/order_1/deliver`, payload: { itemKey: '' } },
        // Forge tool upgrade
        { label: 'forge upgrade missing toolKind', method: 'POST', url: `/api/profiles/${profileId}/forge/upgrade-tool`, payload: {} },
        { label: 'forge upgrade bad toolKind', method: 'POST', url: `/api/profiles/${profileId}/forge/upgrade-tool`, payload: { toolKind: 'laser' } },
        // Orchard plant
        { label: 'orchard plant missing treeKind', method: 'POST', url: `/api/profiles/${profileId}/orchard/plant`, payload: {} },
        { label: 'orchard plant invalid treeKind', method: 'POST', url: `/api/profiles/${profileId}/orchard/plant`, payload: { treeKind: 'palm' } },
        // Ads & 2x
        { label: 'ads start missing purpose', method: 'POST', url: `/api/profiles/${profileId}/ads/start`, payload: {} },
        { label: 'ads start invalid purpose', method: 'POST', url: `/api/profiles/${profileId}/ads/start`, payload: { purpose: 'free_money' } },
        { label: 'ads start minigame_2x missing roundId', method: 'POST', url: `/api/profiles/${profileId}/ads/start`, payload: { purpose: 'minigame_2x' } },
        { label: 'ads claim-2x empty adToken', method: 'POST', url: `/api/profiles/${profileId}/ads/claim-2x`, payload: { roundId: 'r1', adToken: '' } },
        { label: 'rainstorm activate missing adToken', method: 'POST', url: `/api/profiles/${profileId}/rainstorm/activate`, payload: {} },
        { label: 'rainstorm activate empty adToken', method: 'POST', url: `/api/profiles/${profileId}/rainstorm/activate`, payload: { adToken: '' } },
        { label: 'decor buy missing decorKind', method: 'POST', url: `/api/profiles/${profileId}/decor/buy`, payload: {} },
        { label: 'decor buy invalid decorKind', method: 'POST', url: `/api/profiles/${profileId}/decor/buy`, payload: { decorKind: 'solid_gold_statue' } },
        { label: 'stand list invalid slotIndex', method: 'POST', url: `/api/profiles/${profileId}/stand/list`, payload: { slotIndex: 9, itemKey: 'crop:wheat', quantity: 1, pricePerUnitBucks: 5 } },
        { label: 'stand list invalid price', method: 'POST', url: `/api/profiles/${profileId}/stand/list`, payload: { slotIndex: 0, itemKey: 'crop:wheat', quantity: 1, pricePerUnitBucks: 9999 } },
        { label: 'wheel spin missing mode', method: 'POST', url: `/api/profiles/${profileId}/wheel/spin`, payload: {} },
        { label: 'wheel spin invalid mode', method: 'POST', url: `/api/profiles/${profileId}/wheel/spin`, payload: { mode: 'unlimited' } },
        { label: 'wheel spin ad missing token', method: 'POST', url: `/api/profiles/${profileId}/wheel/spin`, payload: { mode: 'ad' } },
        { label: 'cosmetics equip empty body', method: 'POST', url: `/api/profiles/${profileId}/cosmetics/equip`, payload: {} },
        { label: 'cosmetics equip unknown hat', method: 'POST', url: `/api/profiles/${profileId}/cosmetics/equip`, payload: { hatId: 'hat_ufo' } },
        { label: 'cosmetics equip unknown shirt', method: 'POST', url: `/api/profiles/${profileId}/cosmetics/equip`, payload: { shirtId: 'shirt_ufo' } },
        { label: 'offerwall webhook bad provider', method: 'POST', url: `/api/webhooks/offerwall/unknown_wall`, payload: { profileId, transactionId: 'tx1', revenueUsd: 1, timestampMs: Date.now(), signature: 'a'.repeat(64) } },
        { label: 'offerwall webhook missing signature', method: 'POST', url: `/api/webhooks/offerwall/torox`, payload: { profileId, transactionId: 'tx1', revenueUsd: 1, timestampMs: Date.now() } },
        { label: 'account bind bad email', method: 'POST', url: `/api/profiles/${profileId}/account/bind`, payload: { email: 'not-an-email', password: 'password123' } },
        { label: 'account bind short password', method: 'POST', url: `/api/profiles/${profileId}/account/bind`, payload: { email: 'farmer@example.com', password: '123' } },
        { label: 'auth login missing body', method: 'POST', url: `/api/auth/login`, payload: {} },
        { label: 'convert gold invalid source', method: 'POST', url: `/api/profiles/${profileId}/gold/convert-to-bucks`, payload: { amountGold: 10, source: 'stolen' } },
        { label: 'withdrawal invalid method', method: 'POST', url: `/api/profiles/${profileId}/withdrawals`, payload: { method: 'cash_envelope', destination: 'user@example.com', amountGold: 1000 } },
        { label: 'withdrawal below minimum', method: 'POST', url: `/api/profiles/${profileId}/withdrawals`, payload: { method: 'paypal', destination: 'user@example.com', amountGold: 1000 } },
        { label: 'fishing timingScore out of range', method: 'POST', url: `/api/profiles/${profileId}/fishing/cast`, payload: { timingScore: 150 } },
        { label: 'seasonal claim bad tierIndex', method: 'POST', url: `/api/profiles/${profileId}/seasonal/claim`, payload: { tierIndex: 9 } },
      ];

      for (const c of invalidCases) {
        const res = await app.inject({
          method: c.method,
          url: c.url,
          payload: c.payload,
        });
        expect(res.statusCode, `${c.label} returned ${res.statusCode}: ${res.body}`).toBe(400);
        const json = res.json() as { error?: unknown; message?: unknown };
        expect(typeof json.error, `${c.label} missing error code`).toBe('string');
      }
    } finally {
      await app.close();
    }
  });
});
