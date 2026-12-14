import fs from 'node:fs';
import path from 'node:path';
import { expect, Page } from '@playwright/test';

export interface SeedMeta {
  ca1Id: string;
  ca1Email: string;
  ca2Id: string;
  ca2Email: string;
  ca1LeadId: string;
  ca2LeadId: string;
  ca2ProjectId: string;
  ca2DocId: string;
  invitedProfileId: string;
  invitedEmail: string;
  adminEmail: string;
  superAdminEmail: string;
  caAdminEmail: string;
}

export function getSeedMeta(): SeedMeta {
  const metaPath = path.resolve(process.cwd(), 'e2e/.seed-meta.json');
  return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
}

export function getBackendUrl(): string {
  const backendPort = Number(process.env.E2E_BACKEND_PORT || 5011);
  return `http://127.0.0.1:${backendPort}`;
}

export async function loginViaHomeModal(page: Page, email: string, password: string) {
  await page.goto('/');
  await page.locator('#navbar-login-btn').click();
  await page.getByPlaceholder('name@company.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: 'Sign In to Dashboard' }).click();
}

export async function loginViaPortalPage(page: Page, routePath: string, email: string, password: string) {
  await page.goto(routePath);
  const portalEmailInput = page.getByPlaceholder(/yourname@gmail\.com|Enter your registered email/i);
  await portalEmailInput.fill(email);
  await page.getByPlaceholder('Enter your account password').fill(password);
  await page.getByRole('button', { name: /Authenticate & Access Desk/i }).click();
}

export async function expectSignedInDashboard(page: Page, expectedPathRegex: RegExp) {
  await expect(page).toHaveURL(expectedPathRegex);
}
