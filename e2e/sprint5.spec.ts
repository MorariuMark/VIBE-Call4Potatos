import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-5';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 5 Playtest (Full 6-Game Well Hub, Stub AdProvider, Minigame Meta & 20x Rainstorm)', () => {
  test('verifies 6/6 Well mini-games, Featured/First Play bonuses, 5s Stub Ad 20x Rainstorm growth acceleration & mobile UX', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'Sprint5Tester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as {
      profile: { id: string };
    };
    const profileId = created.profile.id;

    try {
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          water: 10,
          wheatSeeds: 5,
          farmBucks: 500,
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
      await expect(page.getByTestId('open-well-btn')).toBeVisible({ timeout: 20_000 });

      // 1. Open Well Hub & verify 6/6 playable tiles + S5.5 meta badges
      await page.getByTestId('open-well-btn').click();
      await expect(page.getByTestId('well-minigame-modal')).toBeVisible();
      for (const gameId of [
        'rain_catcher',
        'well_pump',
        'crow_scare',
        'whack_a_mole',
        'farm_memory',
        'crop_crush',
      ]) {
        await expect(page.getByTestId(`well-thumb-${gameId}`)).toBeVisible();
      }
      await expect(page.getByTestId('well-geo-tier')).toContainText('TIER1');
      await expect(page.getByTestId('well-first-play-bonus')).toBeVisible();
      await expect(page.locator('[data-testid^="well-featured-badge-"]')).toBeVisible();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-well-hub-6-games.png') });

      // 2. Launch Rain Catcher (without finishing round so no cooldown is triggered)
      await page.getByTestId('well-thumb-rain_catcher').click();
      await expect(page.getByTestId('rain-catcher-game')).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-rain-catcher.png') });
      await page.getByTestId('rain-catcher-game').getByRole('button', { name: /Back/i }).click();

      // 3. Launch Well Pump Rhythm & perform a tap
      await page.getByTestId('well-thumb-well_pump').click();
      await expect(page.getByTestId('well-pump-game')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('well-pump-tap-btn').click();
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-well-pump.png') });
      await page.getByTestId('well-pump-game').getByRole('button', { name: /Back/i }).click();

      // 4. Activate 20x Rainstorm via 5s Stub Ad
      await page.getByTestId('activate-rainstorm-btn').click();
      await expect(page.getByTestId('stub-ad-overlay')).toBeVisible();
      const claimBtn = page.getByTestId('stub-ad-claim-btn');
      await expect(claimBtn).toBeEnabled({ timeout: 10_000 });
      await claimBtn.click();
      await expect(page.getByTestId('stub-ad-overlay')).toBeHidden({ timeout: 5_000 });
      await page.getByTestId('close-well-modal-btn').click();

      await expect(page.getByTestId('rainstorm-hud-timer')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('rainstorm-hud-timer')).toContainText('20× RAINSTORM');

      // Plant + water Wheat (60s -> matures in 3s real under 20x!)
      const plantRes = await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/plant`, {
        data: { cropId: 'wheat' },
      });
      expect(plantRes.ok()).toBe(true);
      const waterRes = await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/water`);
      expect(waterRes.ok()).toBe(true);

      await page.waitForTimeout(3500);
      const profRes = await request.get(`${API_BASE}/profiles/${profileId}`);
      expect(profRes.ok()).toBe(true);
      const profJson = (await profRes.json()) as {
        profile: { plots: Array<{ plotId: string; stage: string }> };
      };
      expect(profJson.profile.plots.find((p) => p.plotId === 'plot_1')?.stage).toBe('mature');

      await page.reload();
      await expect(page.getByTestId('hud-ready-chip')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-rainstorm-active.png') });

      // 5. Mobile 390x844 Well Hub viewport check
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await expect(page.getByTestId('open-well-btn')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('open-well-btn').click();
      await expect(page.getByTestId('activate-rainstorm-btn')).toBeVisible();
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowPx).toBeLessThanOrEqual(1);
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-mobile-well-hub.png') });
      await page.getByTestId('close-well-modal-btn').click();

      expect(consoleErrors).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`).catch(() => {});
    }
  });
});
