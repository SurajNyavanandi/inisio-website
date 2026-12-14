import { test, expect } from '@playwright/test';
import { getSeedMeta, loginViaHomeModal } from './helpers';

test('auth: wrong password and unknown email show same message; CA login, logout, and neutral forgot password', async ({ page }) => {
  const { ca1Email } = getSeedMeta();
  const ca1Password = process.env.E2E_CA1_PASSWORD || '';

  // 1. Wrong password for registered CA
  await loginViaHomeModal(page, ca1Email, 'WrongPass@999');
  const wrongPwError = page.getByTestId('auth-error');
  await expect(wrongPwError).toBeVisible();
  const wrongPwMsg = (await wrongPwError.innerText()).trim();

  // 2. Unknown email
  await page.getByPlaceholder('name@company.com').fill('does.not.exist@inisio.test');
  await page.getByPlaceholder('••••••••').fill('SomePass@123');
  await page.getByRole('button', { name: 'Sign In to Dashboard' }).click();
  const unknownError = page.getByTestId('auth-error');
  await expect(unknownError).toBeVisible();
  const unknownMsg = (await unknownError.innerText()).trim();
  expect(wrongPwMsg).toBe(unknownMsg);

  // 3. Valid CA login -> lands on /ca-dashboard
  await page.getByPlaceholder('name@company.com').fill(ca1Email);
  await page.getByPlaceholder('••••••••').fill(ca1Password);
  await page.getByRole('button', { name: 'Sign In to Dashboard' }).click();
  await expect(page).toHaveURL(/\/ca-dashboard/);
  await expect(page.locator('aside').getByRole('button', { name: /Own Leads/i })).toBeVisible();

  // 4. Logout works cleanly
  await page.locator('aside').getByRole('button', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#navbar-login-btn')).toBeVisible();
  const remainingToken = await page.evaluate(() => localStorage.getItem('inisio_auth_token'));
  expect(remainingToken).toBeNull();

  // 5. Forgot password gives same neutral message for registered and unregistered emails
  await page.locator('#navbar-login-btn').click();
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByPlaceholder('promoter@company.com').fill(ca1Email);
  await page.getByRole('button', { name: 'Send Reset Password Link & Code' }).click();
  const regSuccess = page.getByTestId('auth-success');
  await expect(regSuccess).toBeVisible();
  const regMsg = (await regSuccess.innerText()).trim();

  // Re-open forgot-password cleanly for unregistered email
  await page.getByRole('button', { name: /Back to Sign In/i }).click();
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByPlaceholder('promoter@company.com').fill('unregistered.person@inisio.test');
  await page.getByRole('button', { name: 'Send Reset Password Link & Code' }).click();
  const unregSuccess = page.getByTestId('auth-success');
  await expect(unregSuccess).toBeVisible();
  const unregMsg = (await unregSuccess.innerText()).trim();

  expect(regMsg).toBe(unregMsg);
  expect(regMsg).not.toContain(ca1Email);
});
