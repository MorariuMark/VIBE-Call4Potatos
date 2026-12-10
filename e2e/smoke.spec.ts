import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/phase-0';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Phase 0 Smoke & Bug Sweep', () => {
  test('golden path: plant, water, dev fast-forward, reload, harvest, and sell for Farm Bucks', async ({
    page,
    request,
    consoleErrors,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('canvas')).toBeVisible();

    // Fetch active profile id from backend
    const listRes = await request.get('http://127.0.0.1:3011/api/profiles');
    expect(listRes.ok()).toBe(true);
    const { profiles } = (await listRes.json()) as {
      profiles: Array<{ id: string; farmBucks: number }>;
    };
    const profileId = profiles[0].id;

    // Plant and water wheat on plot_1 via server API, then reload to confirm persistence
    const plantRes = await request.post(`http://127.0.0.1:3011/api/profiles/${profileId}/plots/plot_1/plant`, {
      data: { cropId: 'wheat' },
    });
    expect(plantRes.ok()).toBe(true);

    const waterRes = await request.post(`http://127.0.0.1:3011/api/profiles/${profileId}/plots/plot_1/water`);
    expect(waterRes.ok()).toBe(true);

    // Fast-forward 360s via dev endpoint so Wheat (300s) matures
    const ffRes = await request.patch(`http://127.0.0.1:3011/api/dev/profiles/${profileId}`, {
      data: { fastForwardSeconds: 360 },
    });
    expect(ffRes.ok()).toBe(true);

    await page.reload();
    await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });

    // Harvest mature plot_1 and sell harvested wheat via API, then verify HUD reflects persisted Bucks
    const harvestRes = await request.post(
      `http://127.0.0.1:3011/api/profiles/${profileId}/plots/plot_1/harvest`,
    );
    expect(harvestRes.ok()).toBe(true);
    const harvestedData = (await harvestRes.json()) as {
      harvested: { cropId: string; quantity: number };
      profile: { farmBucks: number };
    };
    expect(harvestedData.harvested.cropId).toBe('wheat');
    expect(harvestedData.harvested.quantity).toBeGreaterThanOrEqual(2);

    const sellRes = await request.post(`http://127.0.0.1:3011/api/profiles/${profileId}/inventory/sell`, {
      data: {
        cropId: 'wheat',
        quantity: harvestedData.harvested.quantity,
        currency: 'bucks',
      },
    });
    expect(sellRes.ok()).toBe(true);
    const soldData = (await sellRes.json()) as { profile: { farmBucks: number } };
    expect(soldData.profile.farmBucks).toBeGreaterThan(20);

    await page.reload();
    await expect(page.getByTestId('hud-bucks')).toHaveText(`${soldData.profile.farmBucks} B`);
    expect(consoleErrors).toEqual([]);
  });

  test('minigame exploit fix, rapid-click / modal sweep, insufficient funds, and desktop+mobile views', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
    const titlePlayBtn = page.getByTestId('title-play-btn');
    if (await titlePlayBtn.isVisible().catch(() => false)) {
      await titlePlayBtn.click();
    }

    const listRes = await request.get('http://127.0.0.1:3011/api/profiles');
    const { profiles } = (await listRes.json()) as { profiles: Array<{ id: string }> };
    const profileId = profiles[0].id;

    // Direct API exploit attempt without roundId must return 400
    const exploitRes = await request.post(
      `http://127.0.0.1:3011/api/profiles/${profileId}/minigames/well/complete`,
      { data: { gameId: 'rain_catcher', score: 40 } },
    );
    expect(exploitRes.status()).toBe(400);

    // Open & close Well modal 5x cleanly
    for (let i = 0; i < 5; i++) {
      await page.getByTestId('open-well-btn').click();
      await expect(page.getByTestId('well-minigame-modal')).toBeVisible();
      await expect(page.getByTestId('well-cap-status')).toContainText('0 / 15 Today');
      await expect(page.getByTestId('well-thumb-rain_catcher')).toBeEnabled();
      await expect(page.getByTestId('well-thumb-well_pump')).toBeEnabled();
      if (i < 4) {
        await page.getByTestId('close-well-modal-btn').click();
        await expect(page.getByTestId('well-minigame-modal')).toBeHidden();
      }
    }
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-well-modal.png') });
    await page.getByTestId('close-well-modal-btn').click();

    // Insufficient resources check on Farm Shop (buy plot costs 50 B, starter only has ~28-36 B after 1 wheat)
    await page.getByTestId('open-shop-btn').click();
    await expect(page.getByTestId('farm-modal')).toBeVisible();
    await page.getByTestId('farm-tab-shed').click();
    await expect(page.getByTestId('upgrade-shed-btn')).toBeDisabled();
    await page.getByTestId('close-farm-modal-btn').click();

    // Rapid double-click on Edit Mode toggle doesn't throw or break state
    await page.getByTestId('toggle-edit-mode-btn').dblclick();
    await page.waitForTimeout(200);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-hud.png') });

    // Mobile viewport check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await expect(page.getByTestId('hud-topbar')).toBeVisible();
    await expect(page.getByTestId('hud-hotbar')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-hud.png') });

    await page.getByTestId('open-well-btn').click();
    await expect(page.getByTestId('well-minigame-modal')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-well-modal.png') });
    await page.getByTestId('close-well-modal-btn').click();

    expect(consoleErrors).toEqual([]);
  });
});
