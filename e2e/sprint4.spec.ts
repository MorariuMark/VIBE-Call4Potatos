import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-4';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 4 Playtest (Lv 15+ Crops & West Orchard Perennial Fruit Trees)', () => {
  test('verifies Lv 15 crops, West Orchard plant/water/harvest perennial regrow, Market sell & mobile HUD with zero console errors', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'Sprint4Tester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as {
      profile: { id: string };
    };
    const profileId = created.profile.id;

    try {
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          level: 15,
          farmBucks: 4000,
          wood: 250,
          water: 40,
          shedTier: 4,
          barnRepaired: true,
        },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/tutorial/skip`);

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });

      await page.evaluate((id) => {
        localStorage.setItem('valleyyield_profile_id', id);
      }, profileId);
      await page.reload();
      await expect(page.getByTestId('open-market-btn')).toBeVisible({ timeout: 20_000 });

      // 1. Open Market and verify all 4 new S4.1 crops are visible & unlocked
      await page.getByTestId('open-market-btn').click();
      await expect(page.getByTestId('market-modal')).toBeVisible();
      for (const cropId of ['strawberry', 'sugarcane', 'cotton', 'sunflower']) {
        await expect(page.getByTestId(`market-buy-row-${cropId}`)).toBeVisible();
      }
      await page.getByTestId('market-buy-row-sunflower').scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-market-lv15-crops.png') });
      await page.getByTestId('close-market-modal-btn').click();

      // 2. Unlock West Orchard Terrace -> Plant Apple Tree -> Water -> Fast-Forward -> Harvest (remains planted as dry!)
      const unlockRes = await request.post(`${API_BASE}/profiles/${profileId}/zones/unlock`, {
        data: { zoneId: 'west_orchard' },
      });
      expect(unlockRes.ok()).toBe(true);
      await page.reload();
      await expect(page.getByTestId('open-farm-modal-btn')).toBeVisible({ timeout: 20_000 });

      await page.getByTestId('open-farm-modal-btn').click();
      await expect(page.getByTestId('farm-modal')).toBeVisible();
      await page.getByTestId('farm-tab-orchard').click();
      await expect(page.getByTestId('plant-orchard-apple')).toBeEnabled({ timeout: 10_000 });
      await page.getByTestId('plant-orchard-apple').click();

      const waterBtn = page.locator('[data-testid^="water-orchard-"]').first();
      await expect(waterBtn).toBeEnabled({ timeout: 10_000 });
      await waterBtn.click();
      await expect(waterBtn).toBeHidden({ timeout: 10_000 });

      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 3700 },
      });
      await page.reload();
      await page.getByTestId('open-farm-modal-btn').click();
      await page.getByTestId('farm-tab-orchard').click();

      const harvestBtn = page.locator('[data-testid^="harvest-orchard-"]').first();
      await expect(harvestBtn).toBeEnabled({ timeout: 10_000 });
      await harvestBtn.click();
      await expect(page.getByText(/Harvested 3× Crisp Apple/i)).toBeVisible({ timeout: 10_000 });
      // Perennial: tree stays planted and returns immediately to 'dry' state with Water button!
      await expect(page.locator('[data-testid^="water-orchard-"]').first()).toBeVisible({
        timeout: 10_000,
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-orchard-perennial.png') });
      await page.getByTestId('close-farm-modal-btn').click();

      // 3. Sell Crisp Apples on Market Sell tab
      await page.getByTestId('open-market-btn').click();
      await page.getByTestId('market-tab-sell').click();
      await expect(page.getByTestId('market-sell-row-fruit_apple')).toBeVisible();
      await page.getByTestId('market-sell-fruit_apple-bucks-1').click();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-orchard-market-sell.png') });
      await page.getByTestId('close-market-modal-btn').click();

      // 4. Mobile 390x844 Orchard Tab layout check
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await expect(page.getByTestId('open-farm-modal-btn')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('open-farm-modal-btn').click();
      await page.getByTestId('farm-tab-orchard').click();
      await expect(page.getByTestId('plant-orchard-cherry')).toBeVisible();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-mobile-orchard.png') });
      await page.getByTestId('close-farm-modal-btn').click();

      expect(consoleErrors).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`).catch(() => {});
    }
  });
});
