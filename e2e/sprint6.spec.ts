import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-6';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 6 Playtest D (Living Valley: Decor, Visitors, Stand, Events & Atmosphere)', () => {
  test('verifies Decor Beauty + Scarecrow, Villager Visitors, Roadside Stand, World Events (Zero Free Fiat) & Night/Lock-to-Day on desktop and mobile', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'LivingValleyTester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as {
      profile: {
        id: string;
        water: number;
        backedWaterBalance: number;
        visitors: Array<{ id: string }>;
      };
    };
    const profileId = created.profile.id;

    try {
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          level: 3,
          farmBucks: 1200,
          wood: 50,
          water: 10,
          shedTier: 3,
          crops: { wheat: 8, potato: 8 },
          triggerWorldEvent: 'traveling_merchant',
        },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/tutorial/skip`);

      // Buy Traveling Merchant Stone Crate via API so Stone is available for Stone Lantern decor
      const merchSnap = (await (await request.get(`${API_BASE}/profiles/${profileId}`)).json()) as {
        profile: { worldEvent: { id: string } };
      };
      const buyMerchRes = await request.post(
        `${API_BASE}/profiles/${profileId}/events/${merchSnap.profile.worldEvent.id}/merchant/buy`,
        { data: { offerId: 'merchant_stone_crate' } },
      );
      expect(buyMerchRes.ok()).toBe(true);

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
      await page.evaluate((id) => {
        localStorage.setItem('valleyyield_profile_id', id);
      }, profileId);
      await page.reload();
      await expect(page.getByTestId('open-farm-modal-btn')).toBeVisible({ timeout: 20_000 });

      // 1. Decor Shop & Farm Beauty + Scarecrow
      await page.getByTestId('open-farm-modal-btn').click();
      await expect(page.getByTestId('farm-modal')).toBeVisible();
      await page.getByTestId('farm-tab-decor').click();
      await page.getByTestId('buy-decor-decor_stone_lantern').click();
      await page.getByTestId('buy-decor-decor_scarecrow').click();
      await expect(page.getByTestId('farm-beauty-summary')).toContainText('11 (+2%');
      await expect(page.getByTestId('farm-beauty-summary')).toContainText('Scarecrows active: 1');
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-decor-beauty.png') });
      await page.getByTestId('close-farm-modal-btn').click();

      // 2. Villager Visitors at Homestead Gate
      await page.getByTestId('open-visitors-btn').click();
      await expect(page.getByTestId('villagers-modal')).toBeVisible();
      const firstFulfill = page.locator('[data-testid^="fulfill-visitor-"]').first();
      await expect(firstFulfill).toBeEnabled({ timeout: 10_000 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-villager-visitors.png') });
      await firstFulfill.click();
      await page.waitForTimeout(250);
      await page.getByTestId('close-villagers-modal-btn').click();

      // 3. Roadside Stand 4 slots + Fast-forward buyer + Collect Bucks
      await page.getByTestId('open-market-btn').click();
      await expect(page.getByTestId('market-modal')).toBeVisible();
      await page.getByTestId('market-tab-stand').click();
      await page.getByTestId('stand-list-slot-0').click();
      await expect(page.getByTestId('stand-cancel-0')).toBeVisible({ timeout: 10_000 });

      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 380 },
      });
      await page.reload();
      await page.getByTestId('open-market-btn').click();
      await page.getByTestId('market-tab-stand').click();
      await expect(page.getByTestId('stand-collect-0')).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-roadside-stand.png') });
      await page.getByTestId('stand-collect-0').click();
      await expect(page.getByTestId('stand-list-slot-0')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('close-market-modal-btn').click();

      // 4. Diegetic World Events (Rain Cloud Zero Free Fiat & Crow Raid Scarecrow Repel)
      const beforeRc = (await (await request.get(`${API_BASE}/profiles/${profileId}`)).json()) as {
        profile: { water: number; backedWaterBalance: number };
      };
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { triggerWorldEvent: 'rain_cloud' },
      });
      await page.reload();
      await expect(page.getByTestId('world-event-banner')).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('claim-world-event-btn').click();
      await expect(page.getByTestId('world-event-banner')).toBeHidden({ timeout: 10_000 });

      const afterRc = (await (await request.get(`${API_BASE}/profiles/${profileId}`)).json()) as {
        profile: { water: number; backedWaterBalance: number };
      };
      expect(afterRc.profile.water).toBeCloseTo(beforeRc.profile.water + 0.5, 2);
      expect(afterRc.profile.backedWaterBalance).toBeCloseTo(
        beforeRc.profile.backedWaterBalance,
        4,
      );

      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { triggerWorldEvent: 'crow_raid' },
      });
      await page.reload();
      await expect(page.getByTestId('world-event-banner')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('claim-world-event-btn')).toContainText('Scarecrow');
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-world-events.png') });
      await page.getByTestId('claim-world-event-btn').click();

      // 5. Real-time Day/Night Atmosphere + Lock to Day toggle
      await page.getByTestId('toggle-ctrl-btn').click();
      await page.getByTestId('time-mode-night').click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-night-atmosphere.png') });
      await page.getByTestId('lock-to-day-toggle').click();
      await expect(page.getByTestId('time-mode-day')).toHaveClass(/active/);

      // 6. Mobile 390x844 Living Valley Viewport Check
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { triggerWorldEvent: 'rain_cloud' },
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await expect(page.getByTestId('world-event-banner')).toBeVisible({ timeout: 20_000 });
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowPx).toBeLessThanOrEqual(1);
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-mobile-living-valley.png') });

      expect(consoleErrors).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`).catch(() => {});
    }
  });
});
