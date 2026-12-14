import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

// Load server/.env first only to derive a separate inisio_test MongoDB URI (never production DB)
const envPath = path.resolve(process.cwd(), 'server/.env');
const parsedEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
const rawUri = parsedEnv.MONGO_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/inisio_test';
const testMongoUri = rawUri.replace(/\/([^/?]+)(\?|$)/, '/inisio_test$2');

process.env.NODE_ENV = 'test';
process.env.ALLOW_MEMORY_FALLBACK = 'false';
process.env.MONGO_URI = testMongoUri;
process.env.JWT_SECRET = 'test_jwt_secret_for_qa_integration_suite_32chars';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_for_qa_integration_suite_32';
process.env.RAZORPAY_KEY_ID = 'rzp_test_qa_dummy_key';
process.env.RAZORPAY_KEY_SECRET = 'qa_test_razorpay_secret_key_12345';
process.env.RAZORPAY_WEBHOOK_SECRET = 'qa_test_webhook_secret_12345';
process.env.RESEND_API_KEY = '';

const { default: connectDB, isDBConnected } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/User.js');
const { default: Payment } = await import('../src/models/Payment.js');
const { generateToken } = await import('../src/utils/generateToken.js');
const { createOrder, getPaymentDetails } = await import('../src/services/razorpayService.js');
const { checkUserAssessmentQuota } = await import('../src/utils/assessmentQuota.js');
const { changeUserRole, changeUserStatus } = await import('../src/services/userService.js');

let server;
let baseUrl;
const createdEmails = [];

const signRazorpay = (orderId, paymentId) =>
  crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

const signWebhook = (rawBody) =>
  crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

const createTestUser = async (overrides = {}) => {
  const email = overrides.email || `qa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}@example.com`;
  createdEmails.push(email);
  return User.create({
    name: 'QA Test User',
    email,
    password: 'StrongPassword@123',
    role: 'user',
    status: 'Active',
    isVerified: true,
    tokenVersion: 0,
    ...overrides,
  });
};

test.before(async () => {
  const conn = await connectDB();
  assert.ok(conn && isDBConnected(), 'MongoDB inisio_test connection must be active (ALLOW_MEMORY_FALLBACK=false)');
  await Payment.syncIndexes();
  await User.syncIndexes();

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdEmails.length > 0 && isDBConnected()) {
    await Payment.deleteMany({ userEmail: { $in: createdEmails } });
    await User.deleteMany({ email: { $in: createdEmails } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
});

test('1. verify-signature: valid activates plan, invalid grants nothing, replay is idempotent [MongoDB]', async () => {
  const user = await createTestUser();
  const token = generateToken({ id: user._id, email: user.email, role: 'user', tokenVersion: 0 });
  const order = await createOrder({ itemType: 'membership', planId: 'promoter_boost', userEmail: user.email, consentAccepted: true });

  const badRes = await fetch(`${baseUrl}/api/payments/verify-signature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      razorpay_order_id: order.orderId,
      razorpay_payment_id: `pay_bad_${Date.now()}`,
      razorpay_signature: 'invalid_hex_signature',
      userEmail: user.email,
      planId: 'promoter_boost',
    }),
  });
  assert.equal(badRes.status, 400);
  const afterBad = await User.findById(user._id).lean();
  assert.notEqual(afterBad.membershipStatus, 'Active');

  const payId = `pay_ok_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const validSig = signRazorpay(order.orderId, payId);
  const okRes = await fetch(`${baseUrl}/api/payments/verify-signature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      razorpay_order_id: order.orderId,
      razorpay_payment_id: payId,
      razorpay_signature: validSig,
      userEmail: user.email,
      planId: 'promoter_boost',
    }),
  });
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  const invoice1 = okBody.data.invoiceNumber;
  assert.ok(invoice1.startsWith('INV-INISIO-'));

  const afterOk = await User.findById(user._id).lean();
  assert.equal(afterOk.membershipPlanId, 'promoter_boost');
  assert.equal(afterOk.membershipStatus, 'Active');

  const replayRes = await fetch(`${baseUrl}/api/payments/verify-signature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      razorpay_order_id: order.orderId,
      razorpay_payment_id: payId,
      razorpay_signature: validSig,
      userEmail: user.email,
      planId: 'promoter_boost',
    }),
  });
  assert.equal(replayRes.status, 200);
  const replayBody = await replayRes.json();
  assert.equal(replayBody.data.invoiceNumber, invoice1);
});

test('2. webhook payment.captured: valid activates once, replay is idempotent, invalid returns 400 [MongoDB]', async () => {
  const user = await createTestUser();
  const order = await createOrder({ itemType: 'membership', planId: 'promoter_plus', userEmail: user.email, consentAccepted: true });
  const payId = `pay_wh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const payload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: payId,
          order_id: order.orderId,
          email: user.email,
          method: 'upi',
          notes: { planId: 'promoter_plus', planName: 'Promoter Plus', userEmail: user.email },
        },
      },
    },
  });

  const badWh = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'bad_sig' },
    body: payload,
  });
  assert.equal(badWh.status, 400);
  assert.notEqual((await User.findById(user._id).lean()).membershipStatus, 'Active');

  const validWhSig = signWebhook(payload);
  const okWh = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': validWhSig },
    body: payload,
  });
  assert.equal(okWh.status, 200);
  const u1 = await User.findById(user._id).lean();
  assert.equal(u1.membershipPlanId, 'promoter_plus');

  const replayWh = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': validWhSig },
    body: payload,
  });
  assert.equal(replayWh.status, 200);
  const u2 = await User.findById(user._id).lean();
  assert.equal(new Date(u2.membershipExpiresAt).getTime(), new Date(u1.membershipExpiresAt).getTime());
});

test('3. webhook payment.refunded: marks refunded, reverts plan, replay is idempotent [MongoDB]', async () => {
  const user = await createTestUser();
  const order = await createOrder({ itemType: 'membership', planId: 'promoter_plus', userEmail: user.email, consentAccepted: true });
  const payId = `pay_ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const capPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: payId, order_id: order.orderId, email: user.email, notes: { planId: 'promoter_plus', userEmail: user.email } } } },
  });
  await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(capPayload) },
    body: capPayload,
  });

  const refundPayload = JSON.stringify({
    event: 'payment.refunded',
    payload: { payment: { entity: { id: payId, order_id: order.orderId, email: user.email } } },
  });
  const refSig = signWebhook(refundPayload);
  const r1 = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': refSig },
    body: refundPayload,
  });
  assert.equal(r1.status, 200);
  assert.equal((await getPaymentDetails(order.orderId))?.status, 'refunded');
  const uAfter = await User.findById(user._id).lean();
  assert.equal(uAfter.membershipStatus, 'Expired');
  assert.equal(uAfter.membershipPlanId, 'free_plan');

  const r2 = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': refSig },
    body: refundPayload,
  });
  assert.equal(r2.status, 200);
  assert.equal((await User.findById(user._id).lean()).membershipStatus, 'Expired');
});

test('4. active-plan stickiness & upgrade: blocks duplicate, updates single user row on upgrade [MongoDB]', async () => {
  const user = await createTestUser({
    membershipPlanId: 'promoter_boost',
    membershipTier: 'Promoter Boost',
    membershipStatus: 'Active',
    membershipExpiresAt: new Date(Date.now() + 86400000 * 60),
  });

  await assert.rejects(
    () => createOrder({ itemType: 'membership', planId: 'promoter_boost', userEmail: user.email, consentAccepted: true }),
    /already active/i
  );

  const upgradeOrder = await createOrder({ itemType: 'membership', planId: 'promoter_plus', userEmail: user.email, consentAccepted: true });
  const payId = `pay_upg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const capPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: payId, order_id: upgradeOrder.orderId, email: user.email, notes: { planId: 'promoter_plus', userEmail: user.email } } } },
  });
  await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(capPayload) },
    body: capPayload,
  });

  const matchingUsers = await User.find({ email: user.email }).lean();
  assert.equal(matchingUsers.length, 1);
  assert.equal(matchingUsers[0].membershipPlanId, 'promoter_plus');
});

test('5. expiry & IST timezone boundary: membershipExpiresAt stored UTC, expired removes paid quota [MongoDB]', async () => {
  const istBoundaryPast = new Date('2026-12-01T18:29:59.000Z'); // 2026-12-01 23:59:59 IST
  const user = await createTestUser({
    membershipPlanId: 'promoter_plus',
    membershipTier: 'Promoter Plus',
    membershipStatus: 'Active',
    membershipExpiresAt: istBoundaryPast,
  });
  const quota = await checkUserAssessmentQuota({ user, email: user.email });
  assert.equal(quota.hasPaidMembership, false);
  assert.equal(quota.statusLabel, 'Expired');
});

test('6. suspended user with valid JWT gets 403 on next request [MongoDB]', async () => {
  const user = await createTestUser();
  const token = generateToken({ id: user._id, email: user.email, role: 'user', tokenVersion: 0 });
  await changeUserStatus(user._id, 'Suspended');

  const res = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 403);
});

test('7. role change bumps tokenVersion and old token is rejected (401) [MongoDB]', async () => {
  const user = await createTestUser({ role: 'ca' });
  const oldToken = generateToken({ id: user._id, email: user.email, role: 'ca', tokenVersion: 0 });
  await changeUserRole(user._id, 'user');

  const res = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${oldToken}` } });
  assert.equal(res.status, 401);
});

test('8. access control: user A cannot read user B payment record (403) [MongoDB]', async () => {
  const userA = await createTestUser();
  const userB = await createTestUser();
  const orderB = await createOrder({ itemType: 'membership', planId: 'promoter_boost', userEmail: userB.email, consentAccepted: true });
  const tokenA = generateToken({ id: userA._id, email: userA.email, role: 'user', tokenVersion: 0 });

  const res = await fetch(`${baseUrl}/api/payments/${orderB.orderId}`, { headers: { Authorization: `Bearer ${tokenA}` } });
  assert.equal(res.status, 403);
});

test('9. create-order: server computes amount and ignores client-sent amount [MongoDB]', async () => {
  const user = await createTestUser();
  const token = generateToken({ id: user._id, email: user.email, role: 'user', tokenVersion: 0 });
  const res = await fetch(`${baseUrl}/api/payments/create-order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      amount: 1, // Tampered amount
      currency: 'INR',
      itemType: 'membership',
      planId: 'promoter_boost',
      consentAccepted: true,
    }),
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.data.amount, 300000);
  assert.equal(body.data.amountINR, 3000);
});

test('10. double-click protection: two create-order calls within 60s return same order [MongoDB]', async () => {
  const user = await createTestUser();
  const o1 = await createOrder({ itemType: 'membership', planId: 'promoter_boost', userEmail: user.email, consentAccepted: true });
  const o2 = await createOrder({ itemType: 'membership', planId: 'promoter_boost', userEmail: user.email, consentAccepted: true });
  assert.equal(o1.orderId, o2.orderId);
  const count = await Payment.countDocuments({ userEmail: user.email, planId: 'promoter_boost', status: 'created' });
  assert.equal(count, 1);
});

test('11. webhook before verify-signature & invoice email sent exactly once [MongoDB]', async () => {
  const user = await createTestUser();
  const token = generateToken({ id: user._id, email: user.email, role: 'user', tokenVersion: 0 });
  const order = await createOrder({ itemType: 'membership', planId: 'promoter_boost', userEmail: user.email, consentAccepted: true });
  const payId = `pay_race_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const whPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: payId, order_id: order.orderId, email: user.email, notes: { planId: 'promoter_boost', userEmail: user.email } } } },
  });
  const whRes = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(whPayload) },
    body: whPayload,
  });
  assert.equal(whRes.status, 200);

  const p1 = await Payment.findOne({ orderId: order.orderId }).lean();
  assert.ok(p1.invoiceEmailSentAt, 'invoiceEmailSentAt should be recorded on webhook capture');
  const firstEmailSentAt = new Date(p1.invoiceEmailSentAt).getTime();

  // Later frontend verify-signature arrives
  const verRes = await fetch(`${baseUrl}/api/payments/verify-signature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      razorpay_order_id: order.orderId,
      razorpay_payment_id: payId,
      razorpay_signature: signRazorpay(order.orderId, payId),
      userEmail: user.email,
      planId: 'promoter_boost',
    }),
  });
  assert.equal(verRes.status, 200);
  const p2 = await Payment.findOne({ orderId: order.orderId }).lean();
  assert.equal(new Date(p2.invoiceEmailSentAt).getTime(), firstEmailSentAt);
});

test('12. cancel / failed payment at checkout: no plan granted, no invoice email sent [MongoDB]', async () => {
  const user = await createTestUser();
  const order = await createOrder({ itemType: 'membership', planId: 'promoter_boost', userEmail: user.email, consentAccepted: true });

  // Simulate payment failure webhook (e.g. card 4000000000000002 / failure@razorpay)
  const failPayload = JSON.stringify({
    event: 'payment.failed',
    payload: {
      payment: {
        entity: {
          id: `pay_fail_${Date.now()}`,
          order_id: order.orderId,
          email: user.email,
          error_description: 'Card declined in test mode',
        },
      },
    },
  });
  const failRes = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(failPayload) },
    body: failPayload,
  });
  assert.equal(failRes.status, 200);

  const p = await Payment.findOne({ orderId: order.orderId }).lean();
  assert.equal(p.status, 'failed');
  assert.equal(p.invoiceEmailSentAt, null);

  const u = await User.findById(user._id).lean();
  assert.equal(u.membershipStatus, 'Free Plan');
  assert.equal(u.membershipPlanId, 'free_plan');
});

test('13. D3 Boost -> Plus marks old Boost Superseded in membershipHistory & starts Plus today [MongoDB]', async () => {
  const oldExpiry = new Date(Date.now() + 45 * 86400000);
  const user = await createTestUser({
    membershipPlanId: 'promoter_boost',
    membershipTier: 'Promoter Boost',
    membershipStatus: 'Active',
    membershipActivatedAt: new Date(Date.now() - 45 * 86400000),
    membershipExpiresAt: oldExpiry,
  });

  const upgradeOrder = await createOrder({ itemType: 'membership', planId: 'promoter_plus', userEmail: user.email, consentAccepted: true });
  const whPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: `pay_d3_${Date.now()}`, order_id: upgradeOrder.orderId, email: user.email, notes: { planId: 'promoter_plus', userEmail: user.email } } } },
  });
  const whRes = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(whPayload) },
    body: whPayload,
  });
  assert.equal(whRes.status, 200);

  const updated = await User.findById(user._id).lean();
  assert.equal(updated.membershipPlanId, 'promoter_plus');
  assert.equal(updated.membershipHistory.length, 1);
  assert.equal(updated.membershipHistory[0].planId, 'promoter_boost');
  assert.equal(updated.membershipHistory[0].status, 'Superseded');
});

test('14. D2 CA 3m (40 days left) -> CA 6m adds 180 days to existing expiry & stores grantedExpiresAt [MongoDB]', async () => {
  const oldExpiry = new Date(Date.now() + 40 * 86400000);
  const user = await createTestUser({
    role: 'ca',
    membershipPlanId: 'ca_city_3m',
    membershipTier: 'CA Growth — 3 Months',
    membershipStatus: 'Active',
    membershipActivatedAt: new Date(Date.now() - 50 * 86400000),
    membershipExpiresAt: oldExpiry,
  });

  const order = await createOrder({ itemType: 'membership', planId: 'ca_city_6m', userEmail: user.email, consentAccepted: true });
  assert.equal(order.amount, 1499900);

  const whPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: `pay_d2_${Date.now()}`, order_id: order.orderId, email: user.email, notes: { planId: 'ca_city_6m', userEmail: user.email } } } },
  });
  await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(whPayload) },
    body: whPayload,
  });

  const updated = await User.findById(user._id).lean();
  assert.equal(updated.membershipPlanId, 'ca_city_6m');
  assert.equal(new Date(updated.membershipExpiresAt).getTime(), oldExpiry.getTime() + 180 * 86400000);

  const payment = await Payment.findOne({ orderId: order.orderId }).lean();
  assert.equal(payment.amountPaise, 1499900);
  assert.equal(new Date(payment.grantedExpiresAt).getTime(), oldExpiry.getTime() + 180 * 86400000);
});

test('15. D4 & D5 & D6: CA 6m->3m blocked, CA State->City 12m blocked, CA 6m->6m blocked, 2-day expiry renewal allowed [MongoDB]', async () => {
  const ca6m = await createTestUser({
    role: 'ca',
    membershipPlanId: 'ca_city_6m',
    membershipTier: 'CA Growth — 6 Months',
    membershipStatus: 'Active',
    membershipExpiresAt: new Date(Date.now() + 100 * 86400000),
  });
  await assert.rejects(() => createOrder({ itemType: 'membership', planId: 'ca_city_3m', userEmail: ca6m.email, consentAccepted: true }), /access for longer/i);
  await assert.rejects(() => createOrder({ itemType: 'membership', planId: 'ca_city_6m', userEmail: ca6m.email, consentAccepted: true }), /already active/i);

  const caState = await createTestUser({
    role: 'ca',
    membershipPlanId: 'ca_state_annual',
    membershipTier: 'CA Priority — State Annual',
    membershipStatus: 'Active',
    membershipExpiresAt: new Date(Date.now() + 200 * 86400000),
  });
  await assert.rejects(() => createOrder({ itemType: 'membership', planId: 'ca_city_12m', userEmail: caState.email, consentAccepted: true }), /higher-tier access/i);

  const caExpiring2d = await createTestUser({
    role: 'ca',
    membershipPlanId: 'ca_city_6m',
    membershipTier: 'CA Growth — 6 Months',
    membershipStatus: 'Active',
    membershipExpiresAt: new Date(Date.now() + 2 * 86400000),
  });
  const renewOrder = await createOrder({ itemType: 'membership', planId: 'ca_city_6m', userEmail: caExpiring2d.email, consentAccepted: true });
  assert.ok(renewOrder.orderId);
});

test('16. CA-02: Non-membership create-order with client amount returns 400; membership uses server pricing [MongoDB]', async () => {
  const user = await createTestUser();
  const token = generateToken({ id: user._id, email: user.email, role: 'user', tokenVersion: 0 });

  const nonMemberRes = await fetch(`${baseUrl}/api/payments/create-order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      amount: 1,
      currency: 'INR',
      itemType: 'consultation',
      consentAccepted: true,
    }),
  });
  assert.equal(nonMemberRes.status, 400);

  const memberRes = await fetch(`${baseUrl}/api/payments/create-order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      amount: 1,
      currency: 'INR',
      itemType: 'membership',
      planId: 'ca_city_3m',
      consentAccepted: true,
    }),
  });
  assert.equal(memberRes.status, 201);
  const memberBody = await memberRes.json();
  assert.equal(memberBody.data.amount, 999900);
});

test('17. CA-07: CA refund restores ca_founding_free & clears membershipExpiresAt; replay returns stored grantedExpiresAt; promoter refund reverts to free_plan [MongoDB]', async () => {
  // 1. CA purchase -> verify -> replay returns exact grantedExpiresAt -> refund restores ca_founding_free & clears expiry
  const caUser = await createTestUser({
    role: 'ca',
    membershipPlanId: 'ca_founding_free',
    membershipTier: 'Founding CA Offer (Free Plan)',
  });
  const caToken = generateToken({ id: caUser._id, email: caUser.email, role: 'ca', tokenVersion: 0 });
  const caOrder = await createOrder({ itemType: 'membership', planId: 'ca_city_6m', userEmail: caUser.email, consentAccepted: true });
  const caPayId = `pay_ca7_${Date.now()}`;
  const caSig = signRazorpay(caOrder.orderId, caPayId);

  const verify1 = await fetch(`${baseUrl}/api/payments/verify-signature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${caToken}` },
    body: JSON.stringify({ razorpay_order_id: caOrder.orderId, razorpay_payment_id: caPayId, razorpay_signature: caSig }),
  });
  assert.equal(verify1.status, 200);
  const v1Body = await verify1.json();
  const storedPayment = await Payment.findOne({ orderId: caOrder.orderId }).lean();
  assert.ok(storedPayment.grantedExpiresAt);
  assert.equal(new Date(v1Body.data.expiresAt).getTime(), new Date(storedPayment.grantedExpiresAt).getTime());

  // Shift updatedAt/clock expectation conceptually: replay must still return exact storedPayment.grantedExpiresAt
  await new Promise((r) => setTimeout(r, 30));
  const verifyReplay = await fetch(`${baseUrl}/api/payments/verify-signature`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${caToken}` },
    body: JSON.stringify({ razorpay_order_id: caOrder.orderId, razorpay_payment_id: caPayId, razorpay_signature: caSig }),
  });
  assert.equal(verifyReplay.status, 200);
  const replayBody = await verifyReplay.json();
  assert.equal(new Date(replayBody.data.expiresAt).getTime(), new Date(storedPayment.grantedExpiresAt).getTime());

  // CA refund restores ca_founding_free and clears membershipExpiresAt
  const caRefundPayload = JSON.stringify({
    event: 'payment.refunded',
    payload: { payment: { entity: { id: caPayId, order_id: caOrder.orderId, email: caUser.email } } },
  });
  const caRefRes = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(caRefundPayload) },
    body: caRefundPayload,
  });
  assert.equal(caRefRes.status, 200);
  const caAfterRefund = await User.findById(caUser._id).lean();
  assert.equal(caAfterRefund.membershipPlanId, 'ca_founding_free');
  assert.equal(caAfterRefund.membershipStatus, 'Expired');
  assert.equal(caAfterRefund.membershipExpiresAt, null);

  // 2. Non-CA (promoter) refund still reverts to free_plan and clears membershipExpiresAt
  const promoUser = await createTestUser({ role: 'user' });
  const promoOrder = await createOrder({ itemType: 'membership', planId: 'promoter_plus', userEmail: promoUser.email, consentAccepted: true });
  const promoPayId = `pay_pr7_${Date.now()}`;
  const promoCapPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: promoPayId, order_id: promoOrder.orderId, email: promoUser.email, notes: { planId: 'promoter_plus', userEmail: promoUser.email } } } },
  });
  await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(promoCapPayload) },
    body: promoCapPayload,
  });
  const promoRefPayload = JSON.stringify({
    event: 'payment.refunded',
    payload: { payment: { entity: { id: promoPayId, order_id: promoOrder.orderId, email: promoUser.email } } },
  });
  await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(promoRefPayload) },
    body: promoRefPayload,
  });
  const promoAfter = await User.findById(promoUser._id).lean();
  assert.equal(promoAfter.membershipPlanId, 'free_plan');
  assert.equal(promoAfter.membershipStatus, 'Expired');
  assert.equal(promoAfter.membershipExpiresAt, null);
});

test('18. CA-06: Order-status endpoint exposes GST & expiry for dropped verification recovery; CaMembershipModal locks Pay button while open [MongoDB]', async () => {
  const caUser = await createTestUser({ role: 'ca' });
  const caToken = generateToken({ id: caUser._id, email: caUser.email, role: 'ca', tokenVersion: 0 });
  const order = await createOrder({ itemType: 'membership', planId: 'ca_city_3m', userEmail: caUser.email, consentAccepted: true });
  const payId = `pay_rec6_${Date.now()}`;

  const whPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: payId, order_id: order.orderId, email: caUser.email, notes: { planId: 'ca_city_3m', userEmail: caUser.email } } } },
  });
  await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(whPayload) },
    body: whPayload,
  });

  const statusRes = await fetch(`${baseUrl}/api/payments/order-status/${encodeURIComponent(order.orderId)}`, {
    headers: { Authorization: `Bearer ${caToken}` },
  });
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.data.status, 'captured');
  assert.ok(statusJson.data.gstAmount > 0);
  assert.ok(statusJson.data.grantedExpiresAt);

  const modalSrc = fs.readFileSync(path.resolve(process.cwd(), 'client/src/components/common/CaMembershipModal.tsx'), 'utf8');
  assert.ok(modalSrc.includes('if (!checkoutModalOpen)'));
  assert.ok(modalSrc.includes('api.payments.getOrderStatus'));
  assert.ok(modalSrc.includes('ondismiss'));
  assert.ok(modalSrc.includes("rzp.on('payment.failed'"));
});
