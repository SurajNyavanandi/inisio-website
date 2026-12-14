import { test, expect } from '@playwright/test';
import { getSeedMeta, loginViaHomeModal } from './helpers';

test('ca-dashboard: Callback/Application leads excluded from Own Leads, workspace progress persists, empty consultant state, and plan button states', async ({ page }) => {
  const { ca1Email, ca2Email } = getSeedMeta();
  const ca1Password = process.env.E2E_CA1_PASSWORD || '';
  const ca2Password = process.env.E2E_CA2_PASSWORD || '';

  // 1. Log in as ca1
  await loginViaHomeModal(page, ca1Email, ca1Password);
  await expect(page).toHaveURL(/\/ca-dashboard/);

  // 2. Callback/Application leads are NOT in Own Leads
  await page.locator('aside').getByRole('button', { name: /Own Leads/i }).click();
  await expect(page.locator('table').getByText('CA1 Solar Mandate')).toBeVisible();
  await expect(page.locator('table').getByText('E2E Callback Lead')).toHaveCount(0);
  await expect(page.locator('table').getByText('E2E Application Lead')).toHaveCount(0);

  // 3. Lead workspace progress persists after reload
  await page.locator('aside').getByRole('button', { name: /Own Leads/i }).click();
  const ownLeadRow = page.locator('tr', { hasText: 'CA1 Solar Mandate' }).first();
  await ownLeadRow.getByRole('button', { name: 'Workspace' }).click();

  await expect(page.getByText('CA Mandate Workspace')).toBeVisible();
  const assessmentCheckbox = page.getByLabel('Assessment Completed');
  await expect(assessmentCheckbox).not.toBeChecked();
  await assessmentCheckbox.check();

  const progressSavePromise = page.waitForResponse(
    (res) => res.url().includes('/progress') && res.request().method() === 'PUT'
  );
  await page.getByRole('button', { name: 'Save Progress' }).click();
  const progressRes = await progressSavePromise;
  expect(progressRes.status()).toBe(200);

  await page.getByRole('button', { name: 'Close workspace' }).click();
  await page.reload();
  await expect(page).toHaveURL(/\/ca-dashboard/);

  await page.locator('aside').getByRole('button', { name: /Own Leads/i }).click();
  await page.locator('tr', { hasText: 'CA1 Solar Mandate' }).first().getByRole('button', { name: 'Workspace' }).click();
  await expect(page.getByLabel('Assessment Completed')).toBeChecked();
  await page.getByRole('button', { name: 'Close workspace' }).click();

  // 4. Empty consultant state
  await page.route('**/api/ca-admin/consultants/nearest*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { consultants: [], areaAvailableCount: 0, totalAvailableCount: 0 },
      }),
    });
  });
  await page.locator('aside').getByRole('button', { name: /Contact Consultant/i }).click();
  await page.getByRole('button', { name: 'Find Consultants' }).click();
  await expect(page.getByText('No consultants found for this location')).toBeVisible();
  await page.unroute('**/api/ca-admin/consultants/nearest*');

  // 5. Sign out ca1 and sign in as ca2 (active ca_city_6m) to verify plan button disabled states
  await page.locator('aside').getByRole('button', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/\/$/);

  await loginViaHomeModal(page, ca2Email, ca2Password);
  await expect(page).toHaveURL(/\/ca-dashboard/);
  await page.locator('aside').getByRole('button', { name: /Membership Upgrade/i }).click();

  await expect(page.getByTestId('ca-plan-btn-ca_city_3m')).toBeDisabled();
  await expect(page.getByTestId('ca-plan-btn-ca_city_6m')).toBeDisabled();
  await expect(page.getByTestId('ca-plan-btn-ca_city_12m')).toBeEnabled();
  await expect(page.getByTestId('ca-plan-btn-ca_state_annual')).toBeEnabled();
});
