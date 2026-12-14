import { test, expect } from '@playwright/test';

test('ca-activation: claim link sets password, lands on /ca-dashboard with no second login; /#ca-login redirects to /ca-dashboard', async ({ page }) => {
  const claimToken = process.env.E2E_CA_CLAIM_TOKEN || '';
  const claimPassword = process.env.E2E_CA_CLAIM_PASSWORD || '';
  const loginCalls: string[] = [];

  page.on('request', (req) => {
    if (req.url().includes('/api/auth/login')) {
      loginCalls.push(req.url());
    }
  });

  // 1. Open claim invitation URL
  await page.goto(`/?action=activate-ca&token=${encodeURIComponent(claimToken)}`);
  await expect(page.getByRole('heading', { name: 'Claim Your CA Audit Desk' })).toBeVisible();

  await page.getByPlaceholder('Min. 8 chars (A-Z, a-z, 0-9, symbol)').fill(claimPassword);
  await page.getByPlaceholder('••••••••').fill(claimPassword);

  const activatePromise = page.waitForResponse(
    (res) => res.url().includes('/api/ca-admin/activate-profile') && res.request().method() === 'POST'
  );
  await page.getByRole('button', { name: /Confirm Details & Activate My CA Portal/i }).click();
  const activateRes = await activatePromise;
  expect(activateRes.status()).toBe(200);

  // Must redirect directly to /ca-dashboard without any second /api/auth/login call
  await expect(page).toHaveURL(/\/ca-dashboard/);
  await expect(page.locator('aside').getByRole('button', { name: /Own Leads/i })).toBeVisible();
  expect(loginCalls).toEqual([]);

  const token = await page.evaluate(() => localStorage.getItem('inisio_auth_token'));
  expect(token).toBeTruthy();

  // 2. /#ca-login redirects to /ca-dashboard
  await page.goto('/#ca-login');
  await expect(page).toHaveURL(/\/ca-dashboard/);
});
