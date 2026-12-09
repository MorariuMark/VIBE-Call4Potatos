import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-7';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 7 Playtest E (Offline Summary, Harvest Wheel, Mystery Crates & Cosmetics)', () => {
  test('verifies Offline Summary, Harvest Wheel (free + ad), Mystery Crates, Wardrobe & Farm Sign on desktop and mobile', async ({
    page,
    request,
  }) => {
    ensureScreenshotDir();

    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'RetentionTester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as {
      profile: { id: string; plots: Array<{ plotId: string }> };
    };
    const profileId = created.profile.id;

    try {
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          level: 3,
          farmBucks: 1200,
          water: 10,
          wheatSeeds: 5,
        },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/tutorial/skip`);

      // Plant + water plot_1 and fast-forward maturity, then simulate 10m offline
      await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/plant`, {
        data: { cropId: 'wheat' },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/water`);
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          fastForwardSeconds: 70,
          simulateOfflineSeconds: 650,
        },
      });

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
      await page.evaluate((id) => {
        localStorage.setItem('valleyyield_profile_id', id);
      }, profileId);
      await page.reload();

      // 1. Offline Summary Modal
      await expect(page.getByTestId('offline-summary-modal')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('offline-summary-modal')).toContainText('1 ready');
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-offline-summary.png') });
      await page.getByTestId('ack-offline-summary-btn').click();
      await expect(page.getByTestId('offline-summary-modal')).toBeHidden({ timeout: 10_000 });

      // 2. Harvest Wheel (Free Spin + 5s Ad Spin)
      await page.getByTestId('open-homestead-btn').click();
      await expect(page.getByTestId('homestead-hub-modal')).toBeVisible();
      await page.getByTestId('homestead-tab-wheel').click();
      await expect(page.getByTestId('homestead-wheel-panel')).toBeVisible();

      await page.getByTestId('spin-wheel-free-btn').click();
      await expect(page.getByTestId('wheel-last-reward')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('spin-wheel-free-btn')).toBeDisabled();

      await page.getByTestId('spin-wheel-ad-btn').click();
      await expect(page.getByTestId('stub-ad-overlay')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('stub-ad-claim-btn')).toBeEnabled({ timeout: 10_000 });
      await page.getByTestId('stub-ad-claim-btn').click();
      await expect(page.getByTestId('stub-ad-overlay')).toBeHidden({ timeout: 10_000 });
      await expect(page.getByTestId('spin-wheel-ad-btn')).toContainText('(2/3)');
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-harvest-wheel.png') });

      // 3. Mystery Crates (Bucks only + visible odds + pity counter)
      await page.getByTestId('homestead-tab-crates').click();
      await expect(page.getByTestId('homestead-crates-panel')).toBeVisible();
      await page.getByTestId('open-mystery-crate-btn').click();
      await expect(page.getByTestId('crate-last-drop')).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-mystery-crates.png') });

      // 4. Farmer Cosmetics Wardrobe & Custom Farm Sign
      await page.getByTestId('homestead-tab-wardrobe').click();
      await expect(page.getByTestId('homestead-wardrobe-panel')).toBeVisible();
      await page.getByTestId('equip-hat-hat_cobalt').click();
      await expect(page.getByTestId('equip-hat-hat_cobalt')).toContainText('Equipped', {
        timeout: 10_000,
      });
      await page.getByTestId('equip-shirt-shirt_sage').click();
      await expect(page.getByTestId('equip-shirt-shirt_sage')).toContainText('Equipped', {
        timeout: 10_000,
      });
      await page.getByTestId('farm-sign-input').fill('Clover Ridge Farm');
      await page.getByTestId('save-farm-sign-btn').click();
      await expect(page.getByTestId('hud-farm-sign')).toContainText('Clover Ridge Farm', {
        timeout: 10_000,
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-wardrobe-cosmetics.png') });

      // 5. Mobile 390x844 Homestead Hub wrap & zero horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByTestId('homestead-tab-wheel').click();
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-mobile-homestead-hub.png') });
      await page.getByTestId('close-homestead-modal-btn').click();
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`);
    }
  });
});
