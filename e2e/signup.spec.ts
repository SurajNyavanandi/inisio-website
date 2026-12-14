import { test, expect } from '@playwright/test';

test('signup: CA option is absent from the signup role list', async ({ page }) => {
  await page.goto('/');
  await page.locator('#navbar-login-btn').click();
  await page.getByRole('button', { name: 'Create Account' }).click();

  await page.getByRole('combobox').filter({ hasText: 'Project Promoter / Business' }).click();

  await expect(page.getByRole('option', { name: 'Project Promoter / Business Owner' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'DPR Consultant' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'ProSync Team Partner' })).toBeVisible();
  await expect(page.getByRole('option', { name: /Chartered Accountant/i })).toHaveCount(0);
});
