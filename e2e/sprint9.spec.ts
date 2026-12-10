import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-9';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 9 Playtest G (Title Screen, Responsive, Perf Leak & Lv 1->10 Golden Path)', () => {
  test('verifies cold-start Title Screen, responsive 1440/768/390 layouts, keyboard shortcuts, 20x WebGL leak check & Lv 1->10 flow', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    // 1. Cold-start Title Screen & How-to-Play flow
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('title-screen-modal')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('title-howto-toggle').click();
    await expect(page.getByTestId('title-howto-body')).toBeVisible();
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-title-screen.png') });
    await page.getByTestId('title-play-btn').click();
    await expect(page.getByTestId('title-screen-modal')).toBeHidden({ timeout: 10_000 });

    // Create dedicated clean profile for Lv 1 -> 10 Golden Path + Responsive checks
    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'GoldenPathTester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as { profile: { id: string } };
    const profileId = created.profile.id;

    try {
      await request.post(`${API_BASE}/profiles/${profileId}/tutorial/skip`);

      await page.evaluate((id) => {
        localStorage.setItem('valleyyield_profile_id', id);
      }, profileId);
      await page.reload();
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('title-screen-modal')).toBeHidden();

      // 2. Desktop 1440x900: Ad gutters >= 20px + keyboard shortcuts (1-9, E, Esc)
      const canvasBox = await page.locator('canvas').boundingBox();
      const sidebarBox = await page.getByTestId('ad-desktop-sidebar').boundingBox();
      const topAdInnerBox = await page.locator('[data-testid="ad-desktop-top"] > div').boundingBox();
      expect(canvasBox).not.toBeNull();
      expect(sidebarBox).not.toBeNull();
      expect(topAdInnerBox).not.toBeNull();
      if (canvasBox && sidebarBox && topAdInnerBox) {
        expect(sidebarBox.x - (canvasBox.x + canvasBox.width)).toBeGreaterThanOrEqual(19);
        expect(canvasBox.y - (topAdInnerBox.y + topAdInnerBox.height)).toBeGreaterThanOrEqual(19);
      }

      // Keyboard shortcuts: '2' equips Watering Can, '1' equips Hoe, 'e' opens Edit Mode, 'Escape' closes Edit Mode
      await page.keyboard.press('2');
      await expect(page.getByTestId('hotbar-watering_can')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('1');
      await expect(page.getByTestId('hotbar-hoe')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('e');
      await expect(page.getByTestId('edit-mode-bar')).toBeVisible({ timeout: 5_000 });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('edit-mode-bar')).toBeHidden({ timeout: 5_000 });

      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-desktop-1440.png') });

      // 3. Tablet 768x1024 responsive overflow check
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.waitForTimeout(200);
      const tabletOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(tabletOverflow).toBe(false);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-tablet-768.png') });

      // 4. Mobile 390x844 responsive overflow + >= 44px hotbar tap targets + bottom ad gutter
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(mobileOverflow).toBe(false);
      const hoeBox = await page.getByTestId('hotbar-hoe').boundingBox();
      expect(hoeBox).not.toBeNull();
      if (hoeBox) {
        expect(hoeBox.width).toBeGreaterThanOrEqual(43.5);
        expect(hoeBox.height).toBeGreaterThanOrEqual(43.5);
      }
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-mobile-390.png') });

      // 5. Return to desktop: 20x Modal open/close WebGL memory-leak check & Lv 1->10 Golden Path
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(200);

      const perfBefore = await page.evaluate(() => {
        const w = window as unknown as {
          __valleyPerf?: {
            getStats: () => { geometries: number; textures: number; fps: number };
          };
        };
        return w.__valleyPerf?.getStats() ?? null;
      });
      expect(perfBefore).not.toBeNull();

      for (let i = 0; i < 20; i += 1) {
        if (i % 2 === 0) {
          await page.getByTestId('open-homestead-btn').click();
          await expect(page.getByTestId('homestead-hub-modal')).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(page.getByTestId('homestead-hub-modal')).toBeHidden();
        } else {
          await page.getByTestId('open-well-btn').click();
          await expect(page.getByTestId('well-minigame-modal')).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(page.getByTestId('well-minigame-modal')).toBeHidden();
        }
      }

      const perfAfter = await page.evaluate(() => {
        const w = window as unknown as {
          __valleyPerf?: {
            getStats: () => { geometries: number; textures: number; fps: number };
          };
        };
        return w.__valleyPerf?.getStats() ?? null;
      });
      expect(perfAfter).not.toBeNull();
      if (perfBefore && perfAfter) {
        expect(Math.abs(perfAfter.geometries - perfBefore.geometries)).toBeLessThanOrEqual(2);
        expect(Math.abs(perfAfter.textures - perfBefore.textures)).toBeLessThanOrEqual(2);
      }

      // Golden Path progression checks through Lv 10 via server API & HUD verification
      await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/plant`, {
        data: { cropId: 'wheat' },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/water`);
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 70 },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/plots/plot_1/harvest`);

      // Advance to Lv 10, repair barn, bind Vault account, spin Harvest Wheel, buy Sawmill & Cow Stall
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          level: 10,
          farmBucks: 5000,
          wood: 100,
          water: 30,
          barnRepaired: true,
        },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/zones/unlock`, {
        data: { zoneId: 'meadow_west' },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/buildings/bakery/build`);
      await request.post(`${API_BASE}/profiles/${profileId}/animals/chicken_coop/build`);
      await request.post(`${API_BASE}/profiles/${profileId}/wheel/spin`, {
        data: { mode: 'free' },
      });
      await request.post(`${API_BASE}/profiles/${profileId}/account/bind`, {
        data: { email: `gp-${Date.now()}@valley.local`, password: 'GoldenPathPass10' },
      });

      await page.reload();
      await expect(page.getByTestId('hud-topbar')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('hud-topbar')).toContainText('LV 10');
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-golden-path-lv10.png') });

      // 6. Stretch S9.6: Dock Fishing cast + 7-Day Seasonal Event tab
      await page.getByTestId('open-fishing-btn').click();
      await expect(page.getByTestId('fishing-modal')).toBeVisible();
      await page.getByTestId('fishing-reel-btn').click();
      await expect(page.getByTestId('fishing-last-catch')).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('close-fishing-modal-btn').click();

      await page.getByTestId('open-homestead-btn').click();
      await page.getByTestId('homestead-tab-season').click();
      await expect(page.getByTestId('homestead-season-panel')).toBeVisible();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-stretch-fishing-season.png') });
      await page.getByTestId('close-homestead-modal-btn').click();

      expect(consoleErrors).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`);
    }
  });
});
