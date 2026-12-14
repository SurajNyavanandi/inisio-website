import { test, expect } from '@playwright/test';
import { getSeedMeta, loginViaHomeModal } from './helpers';

test('isolation: ca1 gets 403 or 404 on ca2 lead, project, and document', async ({ page }) => {
  const { ca1Email, ca2LeadId, ca2ProjectId, ca2DocId } = getSeedMeta();
  const ca1Password = process.env.E2E_CA1_PASSWORD || '';

  await loginViaHomeModal(page, ca1Email, ca1Password);
  await expect(page).toHaveURL(/\/ca-dashboard/);

  // UI check: ca2 lead must never appear in ca1's dashboard
  await page.locator('aside').getByRole('button', { name: /Own Leads/i }).click();
  await expect(page.locator('table').getByText('CA2 Confidential Lead')).toHaveCount(0);

  const ca1Token = await page.evaluate(() => localStorage.getItem('inisio_auth_token') || '');
  expect(ca1Token).toBeTruthy();

  const headers = { Authorization: `Bearer ${ca1Token}` };

  // Lead isolation
  const leadGet = await page.request.get(`/api/leads/${ca2LeadId}`, { headers });
  expect([403, 404]).toContain(leadGet.status());

  const leadProgress = await page.request.put(`/api/leads/${ca2LeadId}/progress`, {
    headers,
    data: { assessmentCompleted: true },
  });
  expect([403, 404]).toContain(leadProgress.status());

  // Project isolation
  const projectGet = await page.request.get(`/api/projects/${ca2ProjectId}`, { headers });
  expect([403, 404]).toContain(projectGet.status());

  const projectAudit = await page.request.put(`/api/projects/${ca2ProjectId}/audit`, {
    headers,
    data: { status: 'CA Approved', caReviewNotes: 'Unauthorized audit attempt' },
  });
  expect([403, 404]).toContain(projectAudit.status());

  // Document isolation (list, download, delete)
  const docList = await page.request.get(`/api/documents/project/${ca2LeadId}`, { headers });
  expect([403, 404]).toContain(docList.status());

  const docDownload = await page.request.get(`/api/documents/${ca2DocId}/download`, { headers });
  expect([403, 404]).toContain(docDownload.status());

  const docDelete = await page.request.delete(`/api/documents/${ca2DocId}`, { headers });
  expect([403, 404]).toContain(docDelete.status());
});
