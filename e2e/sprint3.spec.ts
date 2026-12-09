import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-3';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 3 Playtest C (Quarry, Sawmill, Feed Mill, Forge, Animal Coop & Orders)', () => {
  test('walks Quarry -> Sawmill -> Feed Mill -> Forge Tool Upgrade -> Chicken Coop -> Market & Orders with zero console errors', async ({
    page,
    request,
    consoleErrors,
  }) => {
    ensureScreenshotDir();

    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'Sprint3Tester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as {
      profile: { id: string };
    };
    const profileId = created.profile.id;

    try {
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          level: 4,
          farmBucks: 2500,
          wood: 120,
          water: 30,
          shedTier: 4,
          barnRepaired: true,
          crops: { wheat: 30, potato: 30, tomato: 20 },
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
      await expect(page.getByTestId('open-craft-btn')).toBeVisible({ timeout: 20_000 });

      // 1. Open Craft Hub -> Quarry -> Mine Quarry
      await page.getByTestId('open-craft-btn').click();
      await expect(page.getByTestId('production-modal')).toBeVisible();
      await page.getByTestId('tab-quarry').click();
      await page.getByTestId('mine-quarry-btn').click();
      await expect(page.getByTestId('mine-quarry-btn')).toBeDisabled({ timeout: 10_000 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-quarry.png') });

      // Mine via fast-forward + API until Stone >= 12 (8 for Iron Axe + 4 for Coop)
      for (let i = 0; i < 6; i++) {
        const snapRes = await request.get(`${API_BASE}/profiles/${profileId}`);
        const stone = ((await snapRes.json()).profile.inventory['mat:stone'] as number | undefined) ?? 0;
        if (stone >= 12) break;
        await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
          data: { fastForwardSeconds: 200 },
        });
        await request.post(`${API_BASE}/profiles/${profileId}/quarry/mine`);
      }
      await page.reload();
      await page.getByTestId('open-craft-btn').click();
      await expect(page.getByTestId('production-modal')).toBeVisible();

      // 2. Stations: Build Sawmill & craft Planks (>= 10), then Build Feed Mill & craft Chicken Feed
      await page.getByTestId('tab-stations').click();
      await page.getByTestId('select-station-sawmill').click();
      await page.getByTestId('build-building-sawmill').click();
      await expect(page.getByTestId('craft-recipe-rec_oak_plank')).toBeEnabled({ timeout: 10_000 });

      // Craft 5 batches (2 slots at a time) -> 10 Planks
      for (let batch = 0; batch < 3; batch++) {
        const countNow = batch < 2 ? 2 : 1;
        for (let j = 0; j < countNow; j++) {
          await expect(page.getByTestId('craft-recipe-rec_oak_plank')).toBeEnabled({ timeout: 10_000 });
          await page.getByTestId('craft-recipe-rec_oak_plank').click();
        }
        await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
          data: { fastForwardSeconds: 180 },
        });
        await page.reload();
        await page.getByTestId('open-craft-btn').click();
        await page.getByTestId('tab-stations').click();
        await page.getByTestId('select-station-sawmill').click();
        const collectBtns = page.locator('[data-testid^="collect-job-"]');
        let remaining = await collectBtns.count();
        while (remaining > 0) {
          await expect(collectBtns.first()).toBeEnabled({ timeout: 10_000 });
          await collectBtns.first().click();
          await expect(collectBtns).toHaveCount(remaining - 1, { timeout: 10_000 });
          remaining = await collectBtns.count();
        }
      }

      await page.getByTestId('select-station-feed_mill').click();
      await page.getByTestId('build-building-feed_mill').click();
      await expect(page.getByTestId('craft-recipe-rec_chicken_feed')).toBeEnabled({ timeout: 10_000 });
      await page.getByTestId('craft-recipe-rec_chicken_feed').click();
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 120 },
      });
      await page.reload();
      await page.getByTestId('open-craft-btn').click();
      await page.getByTestId('tab-stations').click();
      await page.getByTestId('select-station-feed_mill').click();
      const feedCollect = page.locator('[data-testid^="collect-job-"]').first();
      await expect(feedCollect).toBeEnabled({ timeout: 10_000 });
      await feedCollect.click();
      await expect(page.getByText(/Collected 3× Chicken Feed/i)).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-production-stations.png') });

      // 3. Forge Tool Upgrade: Upgrade Forest Axe to Tier 2 Iron
      await page.getByTestId('tab-forge').click();
      await expect(page.getByTestId('upgrade-tool-axe')).toBeEnabled({ timeout: 10_000 });
      await page.getByTestId('upgrade-tool-axe').click();
      await expect(page.getByTestId('tool-card-axe')).toContainText('TIER 2', { timeout: 10_000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-forge-upgrade.png') });
      await page.getByTestId('close-production-btn').click();

      // 4. Animal Barn: Build Chicken Coop -> Feed -> Fast-Forward -> Collect Eggs
      await page.getByTestId('open-animals-btn').click();
      await expect(page.getByTestId('animal-barn-modal')).toBeVisible();
      await expect(page.getByTestId('build-pen-chicken_coop')).toBeEnabled({ timeout: 10_000 });
      await page.getByTestId('build-pen-chicken_coop').click();
      await expect(page.getByTestId('feed-pen-chicken_coop')).toBeEnabled({ timeout: 10_000 });
      await page.getByTestId('feed-pen-chicken_coop').click();

      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: { fastForwardSeconds: 240 },
      });
      await page.reload();
      await page.getByTestId('open-animals-btn').click();
      await expect(page.getByTestId('collect-pen-chicken_coop')).toBeEnabled({ timeout: 10_000 });
      await page.getByTestId('collect-pen-chicken_coop').click();
      await expect(page.getByTestId('feed-pen-chicken_coop')).toBeVisible({ timeout: 10_000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-animal-barn.png') });
      await page.getByTestId('close-animals-btn').click();

      // 5. Market Sell Eggs & Order Board Hot Streak Badge
      await page.getByTestId('open-market-btn').click();
      await expect(page.getByTestId('market-modal')).toBeVisible();
      await page.getByTestId('market-tab-sell').click();
      await expect(page.getByTestId('market-sell-row-animal_egg')).toBeVisible();
      await page.getByTestId('market-sell-animal_egg-bucks-1').click();
      await page.waitForTimeout(150);
      await page.getByTestId('close-market-modal-btn').click();

      await page.getByTestId('open-orders-btn').click();
      await expect(page.getByTestId('order-board-modal')).toBeVisible();
      await expect(page.getByTestId('order-hot-streak-badge')).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-orders-streak.png') });
      await page.getByTestId('close-order-board-btn').click();

      // 6. Mobile 390x844 layout & Animal modal checks
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await expect(page.getByTestId('open-craft-btn')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-mobile-hud.png') });

      for (const tid of ['open-craft-btn', 'open-animals-btn', 'toggle-edit-mode-btn']) {
        const box = await page.getByTestId(tid).boundingBox();
        expect(box, `Missing boundingBox for ${tid}`).not.toBeNull();
        expect(box!.x, `${tid} left edge outside viewport`).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width, `${tid} right edge outside viewport`).toBeLessThanOrEqual(390);
      }

      await page.getByTestId('open-animals-btn').click();
      await expect(page.getByTestId('animal-barn-modal')).toBeVisible();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-mobile-animals.png') });
      await page.getByTestId('close-animals-btn').click();

      expect(consoleErrors).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`).catch(() => {});
    }
  });
});
