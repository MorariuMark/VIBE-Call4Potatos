import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-2';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 2 Playtest B (Solvency, Rain Barrel, Quests, Tutorial & Homestead Hub)', () => {
  test('walks tutorial steps, Rain Barrel free water, Daily Streak, Achievements & Almanac with zero console errors', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'Sprint2Tester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as {
      profile: { id: string; backedWaterBalance: number };
    };
    const profileId = created.profile.id;
    expect(created.profile.backedWaterBalance).toBeCloseTo(6.0, 4);

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });

      await page.evaluate((id) => {
        localStorage.setItem('valleyyield_profile_id', id);
      }, profileId);
      await page.reload();
      await expect(page.getByTestId('tutorial-banner')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('quest-hud-tracker')).toBeVisible();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-tutorial-hud.png') });

      // 1. Rain Barrel free water: fast-forward 1500s, open modal, collect via UI
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 1500 },
      });
      await page.reload();
      await expect(page.getByTestId('open-rain-barrel-btn')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('open-rain-barrel-btn').click();
      await expect(page.getByTestId('rain-barrel-modal')).toBeVisible();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-rain-barrel.png') });

      await page.getByTestId('collect-rain-barrel-btn').click();
      await expect(page.getByTestId('hud-water')).toHaveText(/7\.[23] W/, { timeout: 10_000 });
      await page.getByTestId('close-rain-barrel-btn').click();

      // Verify backedWaterBalance remained strictly 6.0 (free water is non-backed!)
      const checkSnap = await request.get(`${API_BASE}/profiles/${profileId}`);
      expect((await checkSnap.json()).profile.backedWaterBalance).toBeCloseTo(6.0, 4);

      // 2. Tutorial chain: plant (tut_01) -> claim -> water (tut_02) -> claim -> harvest (tut_03) -> reload -> skip
      await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/plant`, {
        data: { cropId: 'wheat' },
      });
      await page.reload();
      await expect(page.getByTestId('tutorial-claim-btn')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('tutorial-claim-btn').click();
      await expect(page.getByTestId('tutorial-banner')).toContainText('STEP 2/10');

      await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/water`);
      await page.reload();
      await expect(page.getByTestId('tutorial-claim-btn')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('tutorial-claim-btn').click();
      await expect(page.getByTestId('tutorial-banner')).toContainText('STEP 3/10');

      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 70 },
      });
      await page.reload();
      await expect(page.getByTestId('batch-harvest-btn')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('batch-harvest-btn').click();
      await expect(page.getByTestId('tutorial-claim-btn')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('tutorial-claim-btn').click();
      await expect(page.getByTestId('tutorial-banner')).toContainText('STEP 4/10');

      // Reload confirms tutorial step persisted, then skip hides it cleanly
      await page.reload();
      await expect(page.getByTestId('tutorial-banner')).toContainText('STEP 4/10', {
        timeout: 20_000,
      });
      await page.getByTestId('tutorial-skip-btn').click();
      await expect(page.getByTestId('tutorial-banner')).toBeHidden();

      // 3. Open Homestead Hub -> claim Day 1 Login Streak -> inspect Achievements, Almanac & Stats
      await page.getByTestId('open-homestead-btn').click();
      await expect(page.getByTestId('homestead-hub-modal')).toBeVisible();
      await expect(page.getByTestId('claim-daily-streak-btn')).toBeEnabled();
      await page.getByTestId('claim-daily-streak-btn').click();
      await expect(page.getByTestId('claim-daily-streak-btn')).toBeDisabled({ timeout: 10_000 });
      // Claiming Day 1 (+10 XP) crosses 40 XP and triggers LV 2 celebration cleanly above Hub
      await expect(page.getByTestId('level-up-modal')).toBeVisible({ timeout: 5_000 });
      await page.getByTestId('level-up-close-btn').click();
      await expect(page.getByTestId('level-up-modal')).toBeHidden();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-hub-daily.png') });

      await page.getByTestId('homestead-tab-achievements').click();
      await expect(page.getByTestId('ach-card-ach_plant_10')).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-hub-achievements.png') });

      await page.getByTestId('homestead-tab-almanac').click();
      await expect(page.getByTestId('almanac-crop-wheat')).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'desktop-hub-almanac.png') });

      await page.getByTestId('homestead-tab-stats').click();
      await page.getByTestId('close-homestead-modal-btn').click();

      // 4. Mobile 390x844 layout & Homestead Hub checks (zero clipped TopBar buttons)
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(350);
      await expect(page.getByTestId('hud-topbar')).toBeVisible();
      await expect(page.getByTestId('hud-hotbar')).toBeVisible();
      const editBox = await page.getByTestId('toggle-edit-mode-btn').boundingBox();
      const hubBox = await page.getByTestId('open-homestead-btn').boundingBox();
      expect(editBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect(hubBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-hud.png') });

      await page.getByTestId('open-homestead-btn').click();
      await expect(page.getByTestId('homestead-hub-modal')).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'mobile-hub.png') });
      await page.getByTestId('close-homestead-modal-btn').click();

      expect(consoleErrors).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`);
    }
  });
});
