import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { test, expect, Page, FrameLocator } from '@playwright/test';
import { getSeedMeta, loginViaHomeModal } from './helpers';

async function waitForRazorpayFrame(page: Page): Promise<FrameLocator> {
  const iframeLocator = page.locator('iframe[src*="razorpay"]').first();
  await expect(iframeLocator).toBeVisible({ timeout: 25_000 });
  return page.frameLocator('iframe[src*="razorpay"]').first();
}

async function dismissRazorpayModal(page: Page) {
  const frame = await waitForRazorpayFrame(page);
  await frame.locator('body').waitFor({ state: 'visible', timeout: 15_000 });
  // Wait for checkout header/controls to finish rendering inside iframe
  await page.waitForTimeout(1500);
  const closeCandidates = [
    frame.locator('[data-testid="header-close"]'),
    frame.locator('button[aria-label*="Close" i]'),
    frame.locator('[aria-label*="Close" i]'),
    frame.locator('button[title*="Close" i]'),
    frame.locator('#modal-close'),
    frame.locator('button.close'),
  ];

  let clicked = false;
  for (const btn of closeCandidates) {
    if ((await btn.count()) > 0 && (await btn.first().isVisible().catch(() => false))) {
      await btn.first().click({ force: true });
      clicked = true;
      break;
    }
  }
  if (!clicked) {
    const btns = await frame.locator('button, [role="button"]').evaluateAll((els) =>
      els.map((e) => ({
        tag: e.tagName,
        text: (e.textContent || '').trim().slice(0, 40),
        aria: e.getAttribute('aria-label'),
        testid: e.getAttribute('data-testid'),
        cls: e.getAttribute('class')?.slice(0, 50),
      }))
    );
    console.log('RAZORPAY_IFRAME_BUTTONS:', JSON.stringify(btns.slice(0, 20)));
    await page.keyboard.press('Escape');
  }

  // Razorpay Checkout v2 shows "Are you sure you want to exit?" -> "Yes, exit"
  const yesExit = frame.getByText(/Yes,\s*exit/i).first();
  await yesExit.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
  if (await yesExit.isVisible().catch(() => false)) {
    await yesExit.click();
  }
}

async function submitRazorpayCardPayment(
  page: Page,
  cardNumber: string,
  outcome: 'success' | 'failure'
) {
  const frame = await waitForRazorpayFrame(page);

  const cardsTab = frame.getByText(/^Cards?$/i).first();
  await cardsTab.waitFor({ state: 'visible', timeout: 15_000 });
  await cardsTab.click();

  const cardInputSelector = 'input[name="card[number]"], input[placeholder*="Card Number" i], input[autocomplete="cc-number"], input[inputmode="numeric"]';
  const cardInput = frame.locator(cardInputSelector).first();
  await expect(cardInput).toBeVisible({ timeout: 15_000 });
  await cardInput.fill(cardNumber);

  const expiryInput = frame
    .locator('input[name="card[expiry]"], input[placeholder*="MM" i], input[autocomplete="cc-exp"]')
    .first();
  await expiryInput.fill('12/29');

  const cvvInput = frame
    .locator('input[name="card[cvv]"], input[placeholder*="CVV" i], input[autocomplete="cc-csc"]')
    .first();
  await cvvInput.fill('123');

  const holderInput = frame
    .locator('input[name="card[name]"], input[placeholder*="Card Holder" i], input[placeholder*="Name on card" i]')
    .first();
  if ((await holderInput.count()) > 0 && (await holderInput.isVisible().catch(() => false))) {
    await holderInput.fill('CA Alpha One');
  }

  // Listen for possible Razorpay test ACS popup window
  const popupPromise = page.waitForEvent('popup', { timeout: 12_000 }).catch(() => null);

  const payBtn = frame.getByRole('button', { name: /^(Continue|Pay Now|Pay ₹)/i }).first();
  await payBtn.waitFor({ state: 'visible', timeout: 10_000 });
  await page.waitForTimeout(300);
  await payBtn.click();

  // Handle "Save your card for future payments?" ("Maybe later") prompt inside Razorpay frame if shown
  const maybeLaterBtn = frame.getByText(/Maybe later|Skip saving card|Pay without saving/i).first();
  if (await maybeLaterBtn.waitFor({ state: 'visible', timeout: 4_000 }).then(() => true).catch(() => false)) {
    await maybeLaterBtn.click();
  }

  const popup = await popupPromise;
  if (popup) {
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    const actionBtn = popup.getByRole('button', {
      name: outcome === 'success' ? /Success/i : /Failure|Fail/i,
    }).first();
    if (await actionBtn.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false)) {
      await actionBtn.click();
    }
  } else {
    // Some Razorpay test flows render Success/Failure inside the iframe itself
    const inFrameAction = frame.getByRole('button', {
      name: outcome === 'success' ? /^Success$/i : /^Failure$/i,
    }).first();
    if (await inFrameAction.waitFor({ state: 'visible', timeout: 4_000 }).then(() => true).catch(() => false)) {
      await inFrameAction.click();
    }
  }
}

async function ensureRazorpayClosed(page: Page) {
  const rzpFrameEl = page.locator('iframe[src*="razorpay"]').first();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (!(await rzpFrameEl.isVisible().catch(() => false))) return;
    await dismissRazorpayModal(page).catch(() => {});
    const hidden = await rzpFrameEl.waitFor({ state: 'hidden', timeout: 5_000 }).then(() => true).catch(() => false);
    if (hidden) return;
  }
}

test('payments: Razorpay TEST checkout dismiss, failure card, success card, and test-mode refund revert', async ({ page }) => {
  test.setTimeout(120_000);
  const { ca1Email } = getSeedMeta();
  const ca1Password = process.env.E2E_CA1_PASSWORD || '';

  await loginViaHomeModal(page, ca1Email, ca1Password);
  await expect(page).toHaveURL(/\/ca-dashboard/);

  // Navigate to Membership Upgrade and select CA Growth — 3 Months
  await page.locator('aside').getByRole('button', { name: /Membership Upgrade/i }).click();
  await page.getByTestId('ca-plan-btn-ca_city_3m').click();

  await expect(page.getByRole('heading', { name: /Confirm Plan: 3 Months Plan/i })).toBeVisible();
  await page.getByRole('dialog').locator('input[type="checkbox"]').check();

  // 1. Dismiss Razorpay modal -> Pay button re-enables, cancel toast shown, no plan change
  await page.getByTestId('ca-checkout-proceed-btn').click();
  await expect(page.getByTestId('ca-checkout-proceed-btn')).toBeDisabled();
  await dismissRazorpayModal(page);

  await expect(page.getByTestId('ca-checkout-proceed-btn')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByText('Payment cancelled. No charges were made.', { exact: true })).toBeVisible();

  // 2. Failure card 4000 0000 0000 0002 -> error shown, no plan change, no PAID invoice (retry up to 3x for Razorpay iframe)
  let failureObserved = false;
  for (let attempt = 1; attempt <= 3 && !failureObserved; attempt += 1) {
    await ensureRazorpayClosed(page);
    await page.getByTestId('ca-checkout-proceed-btn').click();
    await submitRazorpayCardPayment(page, '4000 0000 0000 0002', 'failure');
    failureObserved = await page
      .getByTestId('ca-checkout-error')
      .waitFor({ state: 'visible', timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
  }
  expect(failureObserved).toBe(true);
  await ensureRazorpayClosed(page);
  await expect(page.getByTestId('ca-checkout-proceed-btn')).toBeEnabled();

  const ca1Token = await page.evaluate(() => localStorage.getItem('inisio_auth_token') || '');
  const histAfterFail = await page.request.get('/api/payments/history', {
    headers: { Authorization: `Bearer ${ca1Token}` },
  });
  expect(histAfterFail.status()).toBe(200);
  const failHistJson = await histAfterFail.json();
  const paidAfterFail = (failHistJson?.data || []).filter((p: any) => p.status === 'captured');
  expect(paidAfterFail).toHaveLength(0);

  // 3. Success card (Razorpay Domestic Visa test card 4100 2800 0000 1007; note 4111... is blocked on this account as International) -> plan activates, persists after reload, invoice shown
  const verifyPromise = page.waitForResponse(
    (res) => res.url().includes('/api/payments/verify-signature') && res.request().method() === 'POST',
    { timeout: 35_000 }
  );
  await page.getByTestId('ca-checkout-proceed-btn').click();
  await submitRazorpayCardPayment(page, '4100 2800 0000 1007', 'success');

  const verifyRes = await verifyPromise;
  expect(verifyRes.status()).toBe(200);
  const verifyJson = await verifyRes.json();
  const capturedPaymentId: string = verifyJson?.data?.paymentId || '';
  const capturedOrderId: string = verifyJson?.data?.orderId || '';
  expect(capturedPaymentId).toMatch(/^pay_/);

  await expect(page.getByText('CA Membership Activated')).toBeVisible();
  await page.getByRole('button', { name: /View \/ Download Tax Invoice/i }).click();
  await expect(page.getByText('PAID', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close invoice' }).click();
  await page.getByRole('button', { name: 'Return to CA Dashboard' }).click();

  // Reload and verify active plan & invoice persist
  await page.reload();
  await expect(page).toHaveURL(/\/ca-dashboard/);
  await page.locator('aside').getByRole('button', { name: /Membership Upgrade/i }).click();
  await expect(page.getByTestId('ca-plan-btn-ca_city_3m')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'View Invoice' }).first()).toBeVisible();

  // 4. Refund via Razorpay TEST refund API -> process payment.refunded webhook -> CA reverts to ca_founding_free
  const rzp = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID || '',
    key_secret: process.env.RAZORPAY_KEY_SECRET || '',
  });
  const refundRes = await rzp.payments.refund(capturedPaymentId, {
    notes: { reason: 'E2E test refund' },
  });
  expect(refundRes.id).toMatch(/^rfnd_/);

  const webhookPayload = JSON.stringify({
    event: 'payment.refunded',
    payload: {
      payment: {
        entity: {
          id: capturedPaymentId,
          order_id: capturedOrderId,
          email: ca1Email,
          status: 'refunded',
          amount_refunded: refundRes.amount,
        },
      },
      refund: {
        entity: refundRes,
      },
    },
  });
  const webhookSig = crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || '')
    .update(webhookPayload)
    .digest('hex');

  const webhookRes = await page.request.post('/api/payments/webhook', {
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': webhookSig,
    },
    data: webhookPayload,
  });
  expect(webhookRes.status()).toBe(200);

  await page.reload();
  await page.locator('aside').getByRole('button', { name: /Membership Upgrade/i }).click();
  await expect(page.getByTestId('ca-plan-btn-ca_city_3m')).toBeEnabled();
});
