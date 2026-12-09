import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures.js';

const SCREENSHOT_DIR =
  'C:/Users/morar/.gemini/antigravity/brain/815d98e9-be34-43bc-b8ed-26a714eaf48e/scratch/playtests/sprint-8';
const API_BASE = 'http://127.0.0.1:3011/api';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

test.describe('Sprint 8 Playtest F (Monetization, Account Binding, Cashout Queue & Circuit Breaker)', () => {
  test('verifies local account binding, Offerwall simulator, 1.25x HG->Bucks, Cashout submission, Admin Queue approval & mobile layout', async ({
    page,
    request,
  }) => {
    ensureScreenshotDir();

    const createRes = await request.post(`${API_BASE}/profiles`, {
      data: { name: 'MonetizeTester' },
    });
    expect(createRes.ok()).toBe(true);
    const created = (await createRes.json()) as { profile: { id: string } };
    const profileId = created.profile.id;
    const uniqueEmail = `e2e-${Date.now()}-${Math.floor(Math.random() * 10000)}@valley.local`;

    try {
      await request.patch(`${API_BASE}/dev/profiles/${profileId}`, {
        data: {
          level: 3,
          harvestGold: 1200,
          farmBucks: 100,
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
      await expect(page.getByTestId('open-vault-btn')).toBeVisible({ timeout: 20_000 });

      // 1. Open Vault -> Account Binding (scrypt)
      await page.getByTestId('open-vault-btn').click();
      await expect(page.getByTestId('vault-modal')).toBeVisible();
      await expect(page.getByTestId('vault-account-panel')).toBeVisible();
      await page.getByTestId('bind-email-input').fill(uniqueEmail);
      await page.getByTestId('bind-password-input').fill('StrongPass123!');
      await page.getByTestId('bind-account-btn').click();
      await expect(page.getByTestId('account-bound-badge')).toContainText(uniqueEmail, {
        timeout: 10_000,
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-account-binding.png') });

      // 2. Offerwall Simulator ($2.00 total revenue -> +440 Backed W)
      await page.getByTestId('vault-tab-offerwalls').click();
      await page.getByTestId('sim-offer-torox-100').click();
      await expect(page.getByTestId('vault-modal')).toContainText('Torox Offerwall Milestone', {
        timeout: 10_000,
      });
      await page.getByTestId('sim-offer-lootably-100').click();
      await expect(page.getByTestId('vault-modal')).toContainText('Lootably Milestone', {
        timeout: 10_000,
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-offerwall-sim.png') });

      // 3. Cashout Queue + 1.25x Reinvestment + Circuit Breaker
      await page.getByTestId('vault-tab-cashout').click();
      await expect(page.getByTestId('vault-cashout-panel')).toBeVisible();
      await expect(page.getByTestId('circuit-breaker-status')).toContainText('HEALTHY');

      await page.getByTestId('convert-gold-bucks-btn').click();
      await expect(page.getByTestId('vault-available-gold')).toContainText('1100.00 HG', {
        timeout: 10_000,
      });

      await page.getByTestId('withdrawal-destination-input').fill('FP-E2E-WALLET');
      await page.getByTestId('withdrawal-amount-input').fill('1000');
      await page.getByTestId('submit-withdrawal-btn').click();
      const firstWithdrawalRow = page.locator('[data-testid^="withdrawal-row-"]').first();
      await expect(firstWithdrawalRow).toBeVisible({ timeout: 10_000 });
      await expect(firstWithdrawalRow).toContainText('pending_review');
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-cashout-queue.png') });

      // 4. Dev Admin Withdrawal Queue Approve
      await page.getByTestId('vault-tab-admin').click();
      await expect(page.getByTestId('vault-admin-panel')).toBeVisible();
      const approveBtn = page.locator('[data-testid^="admin-approve-"]').first();
      await expect(approveBtn).toBeVisible({ timeout: 10_000 });
      await approveBtn.click();
      await expect(page.getByTestId('vault-admin-panel')).toContainText('approved', {
        timeout: 10_000,
      });
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-admin-review.png') });

      // 5. Mobile 390x844 Vault Modal Wrap Check
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByTestId('vault-tab-cashout').click();
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-mobile-vault.png') });
      await page.getByTestId('close-vault-modal-btn').click();
    } finally {
      await request.delete(`${API_BASE}/profiles/${profileId}`);
    }
  });
});
