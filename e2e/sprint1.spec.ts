import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-1';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 1 Playtest A (Game Feel, Batching, Level-Up & Persistence)', () => {
  test('full Sprint 1 loop across desktop (1440x900) and mobile (390x844) with zero console errors', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    // 1. Create an isolated starter profile and verify 3 starter plots (plot_1..plot_3)
    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'Sprint1Tester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as {
      profile: {
        id: string;
        farmBucks: number;
        plots: Array<{ plotId: string }>;
      };
    };
    const profileId = created.profile.id;
    expect(created.profile.plots.map((p) => p.plotId)).toEqual(['plot_1', 'plot_2', 'plot_3']);

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });

      await page.evaluate((id) => {
        localStorage.setItem('valleyyield_profile_id', id);
        localStorage.removeItem('valleyyield:audio_settings');
        localStorage.removeItem('valleyyield:ui_settings');
      }, profileId);
      await page.reload();
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('hud-xp-bar')).toBeVisible();
      await expect(page.locator('canvas')).toBeVisible();
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-main.png') });

      // 2. Batch plant + water Wheat across all 3 starter plots, fast-forward 70s (60s growth!)
      const batchPlantRes = await request.post(`${API_BASE}/profiles/${profileId}/plots/batch`, {
        data: {
          actions: [
            { plotId: 'plot_1', action: 'plant', cropId: 'wheat' },
            { plotId: 'plot_2', action: 'plant', cropId: 'wheat' },
            { plotId: 'plot_3', action: 'plant', cropId: 'wheat' },
            { plotId: 'plot_1', action: 'water' },
            { plotId: 'plot_2', action: 'water' },
            { plotId: 'plot_3', action: 'water' },
          ],
        },
      });
      expect(batchPlantRes.ok()).toBe(true);
      const batchPlantJson = (await batchPlantRes.json()) as { succeededCount: number };
      expect(batchPlantJson.succeededCount).toBe(6);

      const ff1 = await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 70 },
      });
      expect(ff1.ok()).toBe(true);

      // Reload -> verify "3 Ready" chip & batch-harvest button
      await page.reload();
      await expect(page.getByTestId('hud-ready-chip')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('hud-ready-chip')).toContainText('3 Ready');
      await expect(page.getByTestId('batch-harvest-btn')).toBeVisible();
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-ready-plots.png') });

      // Click Harvest All via UI
      await page.getByTestId('batch-harvest-btn').click();
      await expect(page.getByTestId('hud-ready-chip')).toBeHidden({ timeout: 10_000 });

      // 3. Open Market -> Sell Wheat -> verify Farm Bucks increase & persists across reload
      await page.getByTestId('open-market-btn').click();
      await expect(page.getByTestId('market-modal')).toBeVisible();
      await page.getByTestId('market-tab-sell').click();
      await expect(page.getByTestId('market-sell-row-wheat')).toBeVisible();
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-market.png') });

      await page.getByTestId('market-sell-wheat-bucks-all').click();
      await expect(page.getByTestId('market-sell-empty')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('close-market-modal-btn').click();

      const bucksAfterSellText = (await page.getByTestId('hud-bucks').textContent()) ?? '';
      const bucksAfterSell = Number.parseInt(bucksAfterSellText, 10);
      expect(bucksAfterSell).toBeGreaterThan(20);

      await page.reload();
      await expect(page.getByTestId('hud-bucks')).toHaveText(`${bucksAfterSell} B`, {
        timeout: 20_000,
      });

      // 4. Replant 3 Wheat, fast-forward 70s, and batch harvest via UI to trigger Level 2 LevelUpModal
      const buySeedsRes = await request.post(`${API_BASE}/profiles/${profileId}/seeds/buy`, {
        data: { cropId: 'wheat', quantity: 3 },
      });
      expect(buySeedsRes.ok()).toBe(true);

      const batch2 = await request.post(`${API_BASE}/profiles/${profileId}/plots/batch`, {
        data: {
          actions: [
            { plotId: 'plot_1', action: 'plant', cropId: 'wheat' },
            { plotId: 'plot_2', action: 'plant', cropId: 'wheat' },
            { plotId: 'plot_3', action: 'plant', cropId: 'wheat' },
            { plotId: 'plot_1', action: 'water' },
            { plotId: 'plot_2', action: 'water' },
            { plotId: 'plot_3', action: 'water' },
          ],
        },
      });
      expect(batch2.ok()).toBe(true);
      const ff2 = await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 70 },
      });
      expect(ff2.ok()).toBe(true);

      await page.reload();
      await expect(page.getByTestId('batch-harvest-btn')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('batch-harvest-btn').click();

      await expect(page.getByTestId('level-up-modal')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('level-up-modal')).toContainText('LV 2');
      await expect(page.getByTestId('level-up-modal')).toContainText('Tomato');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-level-up.png') });
      await page.getByTestId('level-up-close-btn').click();
      await expect(page.getByTestId('level-up-modal')).toBeHidden();

      // 5. Toggle audio mute & visual filter in Graphics Drawer and verify persistence across reload
      await page.getByTestId('toggle-ctrl-btn').click();
      await expect(page.getByTestId('ctrl-body')).toBeVisible();
      await page.getByTestId('audio-mute-toggle').click();
      await page.getByTestId('filter-outlines').click();
      await expect(page.getByTestId('audio-mute-toggle')).toContainText('Muted');
      await expect(page.getByTestId('filter-outlines')).not.toHaveClass(/\bactive\b/);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-graphics-drawer.png') });

      await page.reload();
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('toggle-ctrl-btn').click();
      await expect(page.getByTestId('audio-mute-toggle')).toContainText('Muted');
      await expect(page.getByTestId('filter-outlines')).not.toHaveClass(/\bactive\b/);
      await page.getByTestId('toggle-ctrl-btn').click();

      // 6. Mobile viewport (390x844) layout & modal checks (all TopBar chips inside viewport)
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(350);
      await expect(page.getByTestId('hud-topbar')).toBeVisible();
      await expect(page.getByTestId('hud-hotbar')).toBeVisible();
      const editBox = await page.getByTestId('toggle-edit-mode-btn').boundingBox();
      const marketBox = await page.getByTestId('open-market-btn').boundingBox();
      expect(editBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect(marketBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-main.png') });

      await page.getByTestId('open-market-btn').click();
      await expect(page.getByTestId('market-modal')).toBeVisible();
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-market.png') });
      await page.getByTestId('close-market-modal-btn').click();

      await page.getByTestId('toggle-ctrl-btn').click();
      await expect(page.getByTestId('ctrl-body')).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-graphics-drawer.png') });
      await page.getByTestId('toggle-ctrl-btn').click();

      expect(consoleErrors).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`);
    }
  });
});
