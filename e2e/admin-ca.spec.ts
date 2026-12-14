import { test, expect } from '@playwright/test';
import { getSeedMeta, loginViaPortalPage } from './helpers';

test('admin-ca: admin suspends and reactivates a CA; superadmin has no write controls', async ({ page }) => {
  const { ca1Email, adminEmail, superAdminEmail } = getSeedMeta();
  const adminPassword = process.env.E2E_ADMIN_PASSWORD || '';
  const superAdminPassword = process.env.E2E_SUPERADMIN_PASSWORD || '';

  // 1. Admin logs in at /admin-dashboard -> CA Management -> Suspend & Reactivate ca1
  const adminLoginPromise = page.waitForResponse(
    (res) => res.url().includes('/api/auth/admin-login') && res.request().method() === 'POST'
  );
  await loginViaPortalPage(page, '/admin-dashboard', adminEmail, adminPassword);
  const adminLoginRes = await adminLoginPromise;
  expect(adminLoginRes.status()).toBe(200);
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto('/admin-dashboard');
  await expect(page.locator('aside').getByRole('button', { name: 'CA Management' })).toBeVisible();
  await page.locator('aside').getByRole('button', { name: 'CA Management' }).click();

  const ca1Row = page.locator('tr', { hasText: ca1Email }).first();
  await expect(ca1Row).toBeVisible();

  const suspendResPromise = page.waitForResponse(
    (res) => res.url().includes('/api/users/') && res.url().includes('/status') && res.request().method() === 'PUT'
  );
  await ca1Row.getByRole('button', { name: 'Suspend' }).click();
  const suspendRes = await suspendResPromise;
  expect(suspendRes.status()).toBe(200);
  await expect(ca1Row.getByText('Suspended')).toBeVisible();
  await expect(ca1Row.getByRole('button', { name: 'Reactivate' })).toBeVisible();

  const reactivateResPromise = page.waitForResponse(
    (res) => res.url().includes('/api/users/') && res.url().includes('/status') && res.request().method() === 'PUT'
  );
  await ca1Row.getByRole('button', { name: 'Reactivate' }).click();
  const reactivateRes = await reactivateResPromise;
  expect(reactivateRes.status()).toBe(200);
  await expect(ca1Row.getByText('Active')).toBeVisible();
  await expect(ca1Row.getByRole('button', { name: 'Suspend' })).toBeVisible();

  // Sign out Admin
  await page.locator('aside').getByRole('button', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/\/$/);

  // 2. SuperAdmin logs in at /admin-dashboard -> verify zero write controls
  const superLoginPromise = page.waitForResponse(
    (res) => res.url().includes('/api/auth/admin-login') && res.request().method() === 'POST'
  );
  await loginViaPortalPage(page, '/admin-dashboard', superAdminEmail, superAdminPassword);
  const superLoginRes = await superLoginPromise;
  expect(superLoginRes.status()).toBe(200);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin-dashboard');
  await expect(page.getByText('View-Only (Super Admin)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New Project' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);

  await page.locator('aside').getByRole('button', { name: 'CA Management' }).click();
  const superCa1Row = page.locator('tr', { hasText: ca1Email }).first();
  await expect(superCa1Row).toBeVisible();
  await expect(superCa1Row.getByRole('button', { name: 'Payments' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Suspend' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reactivate' })).toHaveCount(0);
  await expect(page.getByLabel(`Change role for ${ca1Email}`)).toHaveCount(0);
  await expect(page.locator('select[aria-label^="Assign CA for "]')).toHaveCount(0);
});
