import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

// Derive separate inisio_test URI from server/.env (never write to production DB)
const envPath = path.resolve(process.cwd(), 'server/.env');
const parsedEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
const rawUri = parsedEnv.MONGO_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/inisio_test';
const testMongoUri = rawUri.replace(/\/([^/?]+)(\?|$)/, '/inisio_test$2');

process.env.NODE_ENV = 'test';
process.env.ALLOW_MEMORY_FALLBACK = 'true';
process.env.MONGO_URI = testMongoUri;
process.env.JWT_SECRET = 'test_jwt_secret_for_rbac_recovery_suite_32chars';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_for_rbac_recovery_32chars';
process.env.RAZORPAY_KEY_ID = 'rzp_test_qa_dummy_key';
process.env.RAZORPAY_KEY_SECRET = 'qa_test_razorpay_secret_key_12345';
process.env.RAZORPAY_WEBHOOK_SECRET = 'qa_test_webhook_secret_12345';
process.env.RESEND_API_KEY = '';
process.env.ADMIN_EMAIL = 'qa.admin.test@gmail.com';
process.env.SUPER_ADMIN_EMAIL = 'qa.superadmin.test@gmail.com';
process.env.CA_ADMIN = 'qa.caadmin.test@gmail.com';

const { default: connectDB, isDBConnected } = await import('../src/config/db.js');
const { default: app } = await import('../src/server.js');
const { default: User } = await import('../src/models/User.js');
const { default: Lead } = await import('../src/models/Lead.js');
const { default: Project } = await import('../src/models/Project.js');
const { default: CaProfile } = await import('../src/models/CaProfile.js');
const { default: Payment } = await import('../src/models/Payment.js');
const { default: Consultation } = await import('../src/models/Consultation.js');
const { default: IntroductionRequest } = await import('../src/models/IntroductionRequest.js');
const { default: AuditLog } = await import('../src/models/AuditLog.js');
const { default: EmailTemplate } = await import('../src/models/EmailTemplate.js');
const { generateToken } = await import('../src/utils/generateToken.js');
const { generateOtp, hashOtpCode } = await import('../src/utils/otpService.js');
const { addMemoryUser, clearMemoryUsers, getMemoryUsers, hashPasswordDirect } = await import('../src/utils/memoryUserStore.js');
const { dispatchClaimInvitation } = await import('../src/utils/caProfileStore.js');
const { default: authService } = await import('../src/services/authService.js');
const { renderClaimInvitationEmail } = await import('../src/templates/claimInvitationEmail.js');
const { renderActivationConfirmationEmail } = await import('../src/templates/activationConfirmationEmail.js');
const { sendPaymentInvoiceEmail } = await import('../src/utils/emailService.js');
const { isOwnCaLead } = await import('../../client/src/utils/caLeadRules.ts');
const { evaluateMembershipTransition } = await import('../../client/src/utils/membershipTransition.ts');

let server;
let baseUrl;
let usingDb = false;
const createdEmails = [];
const createdProjectIds = [];
const createdLeadIds = [];
const createdConsultationIds = [];
const createdIntroductionIds = [];

let ipCounter = 10;
const nextTestIp = () => {
  ipCounter += 1;
  return `10.0.0.${(ipCounter % 240) + 1}`;
};

const apiFetch = async (urlPath, { method = 'GET', token = null, body = undefined, rawBody = undefined, ip = null, headers = {} } = {}) => {
  const reqHeaders = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(ip ? { 'X-Forwarded-For': ip } : {}),
    ...headers,
  };
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
    if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: reqHeaders,
    body: payload,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, headers: res.headers };
};

const createRoleUser = async (role, overrides = {}) => {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const defaultEmailByRole = {
    admin: process.env.ADMIN_EMAIL,
    superadmin: process.env.SUPER_ADMIN_EMAIL,
    ca_admin: process.env.CA_ADMIN,
  };
  const email = overrides.email || defaultEmailByRole[role] || `${role}_${unique}@example.com`;
  const plainPassword = overrides.password || 'StrongPass@123';
  createdEmails.push(email);

  let userRecord;
  if (usingDb && isDBConnected()) {
    await User.deleteMany({ email: email.toLowerCase() });
    userRecord = await User.create({
      name: overrides.name || `${role.toUpperCase()} User`,
      email,
      password: plainPassword,
      role,
      status: 'Active',
      isVerified: true,
      passwordInitialized: true,
      tokenVersion: 0,
      ...overrides,
    });
  } else {
    const hashed = await hashPasswordDirect(plainPassword);
    userRecord = addMemoryUser({
      _id: `mem_${role}_${unique}`,
      name: overrides.name || `${role.toUpperCase()} User`,
      email,
      password: hashed,
      role,
      status: 'Active',
      isVerified: true,
      passwordInitialized: true,
      tokenVersion: 0,
      refreshTokens: [],
      ...overrides,
      password: hashed,
    });
  }

  const token = generateToken({
    id: userRecord._id,
    email: userRecord.email,
    role: userRecord.role,
    tokenVersion: Number(userRecord.tokenVersion || 0),
    name: userRecord.name,
  });

  return { user: userRecord, token, email, password: plainPassword };
};

test.before(async () => {
  const conn = await connectDB().catch(() => null);
  usingDb = Boolean(conn && isDBConnected());
  console.log(`[Suite Store Mode]: ${usingDb ? 'MongoDB (inisio_test)' : 'MemoryFallback (Atlas unreachable)'}`);

  if (usingDb) {
    await User.syncIndexes().catch(() => {});
  }

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (usingDb && isDBConnected()) {
    if (createdEmails.length > 0) {
      await User.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      await Lead.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      await Project.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      await CaProfile.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      await Payment.deleteMany({ userEmail: { $in: createdEmails } }).catch(() => {});
      await AuditLog.deleteMany({ $or: [{ targetEmail: { $in: createdEmails } }, { actorEmail: { $in: createdEmails } }] }).catch(() => {});
      await Consultation.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
    }
    if (createdConsultationIds.length > 0) {
      await Consultation.deleteMany({ _id: { $in: createdConsultationIds } }).catch(() => {});
    }
    if (createdIntroductionIds.length > 0) {
      await IntroductionRequest.deleteMany({ _id: { $in: createdIntroductionIds } }).catch(() => {});
    }
    if (createdProjectIds.length > 0) {
      await Project.deleteMany({ _id: { $in: createdProjectIds } }).catch(() => {});
    }
    if (createdLeadIds.length > 0) {
      await Lead.deleteMany({ _id: { $in: createdLeadIds } }).catch(() => {});
    }
  } else {
    clearMemoryUsers();
  }

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
});

// ============================================================================
// 1. ROLE-BASED ACCESS CONTROL (UNAUTHENTICATED + CROSS-ROLE ISOLATION)
// ============================================================================

test('RBAC-1: Unauthenticated requests are blocked (401) across all Admin, CA, CA-Admin, User, and Document routes', async () => {
  const protectedEndpoints = [
    ['GET', '/api/auth/me'],
    ['PUT', '/api/auth/profile'],
    ['GET', '/api/users'],
    ['GET', '/api/users/000000000000000000000001'],
    ['PUT', '/api/users/000000000000000000000001/role'],
    ['PUT', '/api/users/000000000000000000000001/status'],
    ['DELETE', '/api/users/000000000000000000000001'],
    ['GET', '/api/ca-admin/metrics'],
    ['GET', '/api/ca-admin/leads'],
    ['GET', '/api/ca-admin/profiles'],
    ['POST', '/api/ca-admin/profiles'],
    ['POST', '/api/ca-admin/cards/scan'],
    ['POST', '/api/ca-admin/cards/check-duplicate'],
    ['GET', '/api/ca-admin/reports'],
    ['GET', '/api/ca-admin/templates'],
    ['PUT', '/api/ca-admin/templates/claim-invitation'],
    ['GET', '/api/leads'],
    ['GET', '/api/leads/000000000000000000000001'],
    ['PUT', '/api/leads/000000000000000000000001'],
    ['PUT', '/api/leads/000000000000000000000001/assignment'],
    ['DELETE', '/api/leads/000000000000000000000001'],
    ['GET', '/api/projects'],
    ['GET', '/api/projects/000000000000000000000001'],
    ['PUT', '/api/projects/000000000000000000000001'],
    ['PUT', '/api/projects/000000000000000000000001/audit'],
    ['DELETE', '/api/projects/000000000000000000000001'],
    ['GET', '/api/assessments/my-assessments'],
    ['GET', '/api/assessments/all'],
    ['GET', '/api/consultations'],
    ['GET', '/api/consultations/introductions'],
    ['GET', '/api/payments/history'],
    ['GET', '/api/documents/project/000000000000000000000001'],
    ['GET', '/api/notifications'],
    ['GET', '/api/visitors'],
  ];

  for (const [method, endpoint] of protectedEndpoints) {
    const res = await apiFetch(endpoint, { method, ip: '10.1.0.1' });
    assert.equal(res.status, 401, `Expected 401 for unauthenticated ${method} ${endpoint}, got ${res.status}`);
  }
});

test('RBAC-2: Role isolation across user, ca, ca_admin, dpr, prosync, superadmin, and admin', async () => {
  const userA = await createRoleUser('user');
  const caUser = await createRoleUser('ca');
  const caAdminUser = await createRoleUser('ca_admin');
  const dprUser = await createRoleUser('dpr_consultant');
  const prosyncUser = await createRoleUser('prosync');
  const superAdmin = await createRoleUser('superadmin');
  const adminUser = await createRoleUser('admin');

  // Regular promoter (`user`) blocked from Admin, CA Admin, CA Assessments, Consultations, Visitors
  for (const ep of ['/api/users', '/api/ca-admin/metrics', '/api/ca-admin/profiles', '/api/assessments/all', '/api/consultations', '/api/visitors']) {
    const r = await apiFetch(ep, { token: userA.token });
    assert.equal(r.status, 403, `Expected 403 for user on ${ep}, got ${r.status}`);
  }

  // CA (`ca`) allowed on assessments/consultations, blocked on users, ca-admin, visitors, admin mutations
  assert.equal((await apiFetch('/api/assessments/all', { token: caUser.token })).status, 200);
  assert.equal((await apiFetch('/api/consultations', { token: caUser.token })).status, 200);
  for (const ep of ['/api/users', '/api/ca-admin/metrics', '/api/ca-admin/profiles', '/api/visitors']) {
    const r = await apiFetch(ep, { token: caUser.token });
    assert.equal(r.status, 403, `Expected 403 for ca on ${ep}, got ${r.status}`);
  }
  assert.equal(
    (await apiFetch('/api/blogs', { method: 'POST', token: caUser.token, body: { title: 'Test Blog' } })).status,
    403
  );

  // CA Admin (`ca_admin`) allowed on /api/ca-admin/*, blocked on /api/users & /api/visitors & admin deletes
  for (const ep of ['/api/ca-admin/metrics', '/api/ca-admin/profiles', '/api/ca-admin/leads', '/api/ca-admin/reports', '/api/ca-admin/templates']) {
    const r = await apiFetch(ep, { token: caAdminUser.token });
    assert.equal(r.status, 200, `Expected 200 for ca_admin on ${ep}, got ${r.status}`);
  }
  assert.equal((await apiFetch('/api/users', { token: caAdminUser.token })).status, 403);
  assert.equal((await apiFetch('/api/visitors', { token: caAdminUser.token })).status, 403);
  assert.equal((await apiFetch('/api/leads/000000000000000000000001', { method: 'DELETE', token: caAdminUser.token })).status, 403);

  // DPR & Prosync blocked from /api/users & /api/ca-admin/*
  for (const actor of [dprUser, prosyncUser]) {
    assert.equal((await apiFetch('/api/users', { token: actor.token })).status, 403);
    assert.equal((await apiFetch('/api/ca-admin/metrics', { token: actor.token })).status, 403);
  }

  // Superadmin strictly Read-Only: 200 on GET, 403 on ALL write methods across modules
  for (const ep of ['/api/users', '/api/ca-admin/metrics', '/api/ca-admin/profiles', '/api/leads', '/api/projects', '/api/visitors']) {
    const r = await apiFetch(ep, { token: superAdmin.token });
    assert.equal(r.status, 200, `Expected 200 for superadmin GET ${ep}, got ${r.status}`);
  }
  const superAdminWriteChecks = [
    ['PUT', `/api/users/${userA.user._id}/role`, { role: 'ca' }],
    ['PUT', `/api/users/${userA.user._id}/status`, { status: 'Suspended' }],
    ['DELETE', `/api/users/${userA.user._id}`, undefined],
    ['POST', '/api/ca-admin/profiles', { name: 'Test CA', email: 'ca_x@example.com' }],
    ['PUT', '/api/ca-admin/templates/claim-invitation', { subject: 'S', html: '<p>Hello</p>' }],
    ['PUT', '/api/leads/000000000000000000000001/assignment', { assignedCA: 'ca@example.com' }],
    ['DELETE', '/api/leads/000000000000000000000001', undefined],
    ['PUT', '/api/projects/000000000000000000000001', { status: 'Approved' }],
    ['POST', '/api/blogs', { title: 'Forbidden Blog' }],
    ['POST', '/api/faqs', { question: 'Forbidden FAQ?' }],
  ];
  for (const [method, ep, body] of superAdminWriteChecks) {
    const r = await apiFetch(ep, { method, token: superAdmin.token, body });
    assert.equal(r.status, 403, `Expected 403 for superadmin ${method} ${ep}, got ${r.status}`);
  }

  // Operations Admin (`admin`) can read /api/users & /api/ca-admin/metrics
  assert.equal((await apiFetch('/api/users', { token: adminUser.token })).status, 200);
  assert.equal((await apiFetch('/api/ca-admin/metrics', { token: adminUser.token })).status, 200);

  // Allowlist check: non-allowlisted email claiming `admin` or `ca_admin` role in DB must be rejected (403)
  const rogueAdmin = await createRoleUser('admin', { email: `rogue_admin_${Date.now()}@example.com` });
  assert.equal((await apiFetch('/api/users', { token: rogueAdmin.token })).status, 403);
  const rogueCaAdmin = await createRoleUser('ca_admin', { email: `rogue_caadmin_${Date.now()}@example.com` });
  assert.equal((await apiFetch('/api/ca-admin/metrics', { token: rogueCaAdmin.token })).status, 403);
});

// ============================================================================
// 2. PASSWORD RECOVERY FLOW (TRIGGER, OTP/LINK, LOCKOUT, EXPIRY, RESET, LOGIN)
// ============================================================================

test('RECOVERY-1: Trigger forgot-password, reject wrong/expired OTPs, validate OTP, reset password, revoke old tokens, login with new password', async () => {
  const ip = nextTestIp();
  const account = await createRoleUser('user', { password: 'InitialPassword@1' });

  // 1. Invalid & non-existent emails rejected properly
  const badEmailRes = await apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    ip,
    body: { email: 'not-an-email' },
  });
  assert.equal(badEmailRes.status, 400);

  const missingAccRes = await apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    ip,
    body: { email: 'nobody_missing_999@example.com' },
  });
  assert.equal(missingAccRes.status, 200);
  assert.equal(missingAccRes.json?.data?.expiresIn, '15 minutes');

  // 2. Valid forgot-password triggers reset OTP + link generation (15 min expiry, identical response to avoid enumeration)
  const forgotRes = await apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    ip,
    body: { email: account.email },
  });
  assert.equal(forgotRes.status, 200);
  assert.equal(forgotRes.json?.data?.expiresIn, '15 minutes');
  assert.deepEqual(forgotRes.json?.data, missingAccRes.json?.data);

  // Verify OTP stored is hashed (not plaintext 6-digit string) and set an observable known OTP digest for API verification
  const freshOtp = generateOtp();
  const freshHash = hashOtpCode(freshOtp);
  assert.equal(freshOtp.length, 6);
  assert.match(freshHash, /^[a-f0-9]{64}$/);

  if (usingDb && isDBConnected()) {
    const dbUser = await User.findById(account.user._id);
    assert.ok(dbUser.resetPasswordOtp && dbUser.resetPasswordOtp.length === 64, 'Expected hashed OTP in MongoDB');
    assert.ok(dbUser.resetPasswordExpires > new Date(), 'Expected future expiry timestamp');
    dbUser.resetPasswordOtp = freshHash;
    dbUser.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    dbUser.otpAttempts = 0;
    await dbUser.save();
  } else {
    const memUser = getMemoryUsers().find((u) => u.email.toLowerCase() === account.email.toLowerCase());
    assert.ok(memUser.resetPasswordOtp && memUser.resetPasswordOtp.length === 64, 'Expected hashed OTP in memory store');
    memUser.resetPasswordOtp = freshHash;
    memUser.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    memUser.otpAttempts = 0;
  }

  // 3. Verified-account bypass regression check & wrong OTP rejection
  const verifyEmailBypassRes = await apiFetch('/api/auth/verify-email', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp: '000000' },
  });
  assert.equal(verifyEmailBypassRes.status, 400);
  assert.equal(verifyEmailBypassRes.json?.data?.token, undefined);

  const wrongOtpRes = await apiFetch('/api/auth/verify-otp', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp: '000000' },
  });
  assert.equal(wrongOtpRes.status, 400);

  // 4. Correct OTP validates successfully
  const verifyOtpRes = await apiFetch('/api/auth/verify-otp', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp: freshOtp },
  });
  assert.equal(verifyOtpRes.status, 200);
  assert.equal(verifyOtpRes.json?.data?.verified, true);

  // 5. Weak new password rejected (400)
  const weakResetRes = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp: freshOtp, newPassword: 'weak' },
  });
  assert.equal(weakResetRes.status, 400);

  // 6. Strong password updates successfully, rotates tokenVersion, returns fresh token
  const newPassword = 'UpdatedStrongPass@99';
  const resetRes = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp: freshOtp, newPassword },
  });
  assert.equal(resetRes.status, 200);
  assert.ok(resetRes.json?.data?.token, 'Expected new JWT token after password reset');

  // 7. Replaying the same OTP fails (OTP cleared after use)
  const replayOtpRes = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp: freshOtp, newPassword: 'AnotherStrongPass@1' },
  });
  assert.equal(replayOtpRes.status, 400);

  // 8. Old JWT from before password reset is invalidated (401 tokenVersion mismatch)
  const staleJwtRes = await apiFetch('/api/auth/me', { token: account.token });
  assert.equal(staleJwtRes.status, 401);

  // 9. New JWT works
  const freshJwtRes = await apiFetch('/api/auth/me', { token: resetRes.json.data.token });
  assert.equal(freshJwtRes.status, 200);

  // 10. Old password fails login (401); new password succeeds (200)
  const oldLoginRes = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, password: account.password },
  });
  assert.equal(oldLoginRes.status, 401);

  const newLoginRes = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, password: newPassword },
  });
  assert.equal(newLoginRes.status, 200);
  assert.ok(newLoginRes.json?.data?.token);
});

test('RECOVERY-2: Expired OTP rejected (400) and 5 wrong attempts invalidate OTP with 429', async () => {
  const account = await createRoleUser('ca');
  const otp = generateOtp();
  const otpHash = hashOtpCode(otp);

  // Expired OTP check
  if (usingDb && isDBConnected()) {
    await User.findByIdAndUpdate(account.user._id, {
      resetPasswordOtp: otpHash,
      resetPasswordExpires: new Date(Date.now() - 60 * 1000),
      otpAttempts: 0,
    });
  } else {
    const memUser = getMemoryUsers().find((u) => u.email.toLowerCase() === account.email.toLowerCase());
    memUser.resetPasswordOtp = otpHash;
    memUser.resetPasswordExpires = new Date(Date.now() - 60 * 1000);
    memUser.otpAttempts = 0;
  }

  const expiredRes = await apiFetch('/api/auth/verify-otp', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp },
  });
  assert.equal(expiredRes.status, 400);
  assert.match(expiredRes.json?.message || '', /expired/i);

  // 5 wrong OTP attempts -> 429 lockout & invalidation
  if (usingDb && isDBConnected()) {
    await User.findByIdAndUpdate(account.user._id, {
      resetPasswordOtp: otpHash,
      resetPasswordExpires: new Date(Date.now() + 15 * 60 * 1000),
      otpAttempts: 0,
    });
  } else {
    const memUser = getMemoryUsers().find((u) => u.email.toLowerCase() === account.email.toLowerCase());
    memUser.resetPasswordOtp = otpHash;
    memUser.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    memUser.otpAttempts = 0;
  }

  for (let i = 1; i <= 4; i += 1) {
    const attempt = await apiFetch('/api/auth/verify-otp', {
      method: 'POST',
      ip: nextTestIp(),
      body: { email: account.email, otp: '111111' },
    });
    assert.equal(attempt.status, 400);
  }
  const fifthAttempt = await apiFetch('/api/auth/verify-otp', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp: '111111' },
  });
  assert.equal(fifthAttempt.status, 429);

  // Even correct OTP now fails because code was invalidated
  const postLockoutValid = await apiFetch('/api/auth/verify-otp', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: account.email, otp },
  });
  assert.equal(postLockoutValid.status, 400);
});

// ============================================================================
// 3. BOUNDARY & STRESS TESTING ACROSS ALL DASHBOARDS (MALFORMED & EXTREME INPUTS)
// ============================================================================

test('BOUNDARY-1: Malformed JSON, extreme pagination, regex/ReDoS queries, and invalid IDs never cause 500s', async () => {
  const admin = await createRoleUser('admin');
  const caAdmin = await createRoleUser('ca_admin');

  // 1. Malformed JSON returns 400 (never 500)
  const badJsonRes = await apiFetch('/api/assessments/quick-calc', {
    method: 'POST',
    rawBody: '{"industry": "Solar", "broken": ',
  });
  assert.equal(badJsonRes.status, 400);
  assert.equal(badJsonRes.json?.code, 400);
  assert.equal(badJsonRes.json?.errorCode, 'INVALID_JSON');

  // 2. Extreme / NaN pagination query params across dashboards
  for (const endpoint of [
    '/api/users?page=abc&limit=xyz',
    '/api/users?page=-999&limit=-50',
    '/api/users?page=99999999&limit=999999',
    '/api/projects?page=NaN&limit=invalid',
    '/api/leads?page=-10&limit=999999',
  ]) {
    const res = await apiFetch(endpoint, { token: admin.token });
    assert.equal(res.status, 200, `Pagination extreme input failed on ${endpoint} (${res.status})`);
  }

  // 3. Unescaped regex / ReDoS payloads in CA Admin search & sourceTag filters
  const redosQuery = encodeURIComponent('((((a+)+)+)+)[invalid(');
  const caSearchRes = await apiFetch(`/api/ca-admin/profiles?search=${redosQuery}&sourceTag=${redosQuery}`, {
    token: caAdmin.token,
  });
  assert.equal(caSearchRes.status, 200);

  // 4. Malformed resource IDs return clean 404 (not 500 CastError)
  for (const endpoint of [
    '/api/users/not-a-valid-objectid-$$$',
    '/api/leads/not-a-valid-objectid-$$$',
    '/api/projects/not-a-valid-objectid-$$$',
  ]) {
    const res = await apiFetch(endpoint, { token: admin.token });
    assert.ok(res.status === 400 || res.status === 404, `Expected 400/404 for malformed ID on ${endpoint}, got ${res.status}`);
  }
});

test('BOUNDARY-2: Extreme numbers, wrong types, oversized strings, and NoSQL/prototype injection rejected cleanly across dashboards', async () => {
  const admin = await createRoleUser('admin');
  const ca = await createRoleUser('ca');
  const caAdmin = await createRoleUser('ca_admin');
  const promoter = await createRoleUser('user');
  const hugeString = 'X'.repeat(5000);

  // Assessment Quick-Calc & Evaluate extreme / wrong-type inputs
  const quickBadIndustry = await apiFetch('/api/assessments/quick-calc', {
    method: 'POST',
    body: { industry: 123456, projectCostCr: 10 },
  });
  assert.equal(quickBadIndustry.status, 400);

  const quickNegativeCost = await apiFetch('/api/assessments/quick-calc', {
    method: 'POST',
    body: { industry: 'Solar', projectCostCr: -500 },
  });
  assert.equal(quickNegativeCost.status, 400);

  const evalExtremeCost = await apiFetch('/api/assessments/evaluate', {
    method: 'POST',
    token: promoter.token,
    body: { industry: 'Manufacturing', projectCostCr: 1e12 },
  });
  assert.equal(evalExtremeCost.status, 400);

  // User Admin Dashboard: invalid role, invalid status
  const badRoleRes = await apiFetch(`/api/users/${promoter.user._id}/role`, {
    method: 'PUT',
    token: admin.token,
    body: { role: 'root_superuser_hack' },
  });
  assert.equal(badRoleRes.status, 400);

  const badStatusRes = await apiFetch(`/api/users/${promoter.user._id}/status`, {
    method: 'PUT',
    token: admin.token,
    body: { status: 'DeletedForever' },
  });
  assert.equal(badStatusRes.status, 400);

  // CA Admin Dashboard: malformed profile, invalid template, oversized OCR scan, invalid duplicate check
  const badCaProfile = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: { name: hugeString, email: 'bad-email' },
  });
  assert.equal(badCaProfile.status, 400);

  const badTemplate = await apiFetch('/api/ca-admin/templates/claim-invitation', {
    method: 'PUT',
    token: caAdmin.token,
    body: { subject: 'A', html: '' },
  });
  assert.equal(badTemplate.status, 400);

  const badDupCheck = await apiFetch('/api/ca-admin/cards/check-duplicate', {
    method: 'POST',
    token: caAdmin.token,
    body: { unknownKey: 'inject', email: hugeString },
  });
  assert.equal(badDupCheck.status, 400);

  // Project & Lead Dashboard: negative capex/dscr, oversized strings, NoSQL operator keys
  const badProjectUpdate = await apiFetch('/api/projects/000000000000000000000001', {
    method: 'PUT',
    token: admin.token,
    body: { capexCr: -10, $set: { isFunded: true } },
  });
  assert.equal(badProjectUpdate.status, 400);

  const badAudit = await apiFetch('/api/projects/000000000000000000000001/audit', {
    method: 'PUT',
    token: ca.token,
    body: { dscr: 999999, caReviewNotes: hugeString },
  });
  assert.equal(badAudit.status, 400);

  const badLeadUpdate = await apiFetch('/api/leads/000000000000000000000001', {
    method: 'PUT',
    token: admin.token,
    body: { projectName: hugeString, loanCr: -50 },
  });
  assert.equal(badLeadUpdate.status, 400);

  // Journey Dashboard: invalid milestone action & out-of-range weight
  const badJourney = await apiFetch('/api/leads/000000000000000000000001/journey', {
    method: 'PUT',
    token: admin.token,
    body: { action: 'drop_all_milestones', weight: 999 },
  });
  assert.equal(badJourney.status, 400);

  // Contact form: XSS / oversized message / missing required fields
  const badContact = await apiFetch('/api/contact', {
    method: 'POST',
    body: { name: 'Test', email: 'test@example.com', phone: '9876543210', message: hugeString },
  });
  assert.equal(badContact.status, 400);
});

test('STRESS-1: Concurrent burst of 30 mixed dashboard & malformed requests produces zero 500s', async () => {
  const admin = await createRoleUser('admin');
  const caAdmin = await createRoleUser('ca_admin');
  const ca = await createRoleUser('ca');

  const requests = [];
  for (let i = 0; i < 30; i += 1) {
    const mode = i % 5;
    if (mode === 0) {
      requests.push(apiFetch('/api/users?page=1&limit=20', { token: admin.token, ip: nextTestIp() }));
    } else if (mode === 1) {
      requests.push(apiFetch('/api/ca-admin/metrics', { token: caAdmin.token, ip: nextTestIp() }));
    } else if (mode === 2) {
      requests.push(apiFetch('/api/assessments/all', { token: ca.token, ip: nextTestIp() }));
    } else if (mode === 3) {
      requests.push(
        apiFetch('/api/assessments/quick-calc', {
          method: 'POST',
          ip: nextTestIp(),
          body: { industry: 'Solar', projectCostCr: -100 * (i + 1) },
        })
      );
    } else {
      requests.push(
        apiFetch('/api/assessments/quick-calc', {
          method: 'POST',
          ip: nextTestIp(),
          body: { industry: 'Manufacturing', projectCostCr: 25 + i, equityPercent: 30 },
        })
      );
    }
  }

  const results = await Promise.all(requests);
  assert.equal(results.length, 30);
  for (const res of results) {
    assert.ok(res.status < 500, `Server returned ${res.status} during concurrent stress burst: ${JSON.stringify(res.json)}`);
  }
});

// ============================================================================
// 4. CA ONBOARDING, ADMIN/CA-ADMIN PASSWORD RESET & PAID USER INVOICE TEMPLATES
// ============================================================================

test('CA-ONBOARD-1: CA Admin creates pending profile, duplicate check detects it, claim invite -> verify -> activate (single-use) -> CA login & audit', async () => {
  const caAdmin = await createRoleUser('ca_admin');
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const caEmail = `ca_onboard_${unique}@example.com`;
  createdEmails.push(caEmail);

  // 1. Create pending CA profile
  const createProfRes = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      name: 'CA Arvind Sharma',
      email: caEmail,
      phone: '9876501234',
      firmName: 'Sharma & Co Chartered Accountants',
      membershipNumber: `FCA${unique.slice(0, 6)}`,
      city: 'Hyderabad',
      state: 'Telangana',
      sourceTag: 'WOFA-2026',
    },
  });
  assert.equal(createProfRes.status, 201);
  const profileId = createProfRes.json?.data?._id;
  assert.ok(profileId);

  // 2. Duplicate check detects existing email
  const dupRes = await apiFetch('/api/ca-admin/cards/check-duplicate', {
    method: 'POST',
    token: caAdmin.token,
    body: { email: caEmail },
  });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.json?.data?.duplicate, true);

  // 3. Dispatch claim invitation
  const inviteRes = await apiFetch(`/api/ca-admin/profiles/${profileId}/claim-invitation`, {
    method: 'POST',
    token: caAdmin.token,
  });
  assert.equal(inviteRes.status, 200);
  const claimToken = inviteRes.json?.data?.claimToken;
  assert.ok(claimToken);

  // 4. Verify claim token
  const verifyRes = await apiFetch(`/api/ca-admin/verify-claim?token=${encodeURIComponent(claimToken)}`);
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.json?.data?.profile?.email, caEmail);

  // 5. Weak password rejected by activateCaSchema
  const weakActRes = await apiFetch('/api/ca-admin/activate-profile', {
    method: 'POST',
    ip: nextTestIp(),
    body: { token: claimToken, password: 'weak' },
  });
  assert.equal(weakActRes.status, 400);

  // 6. Strong password activates profile
  const caPassword = 'CaStrongPass@2026';
  const actRes = await apiFetch('/api/ca-admin/activate-profile', {
    method: 'POST',
    ip: nextTestIp(),
    body: { token: claimToken, password: caPassword, name: 'CA Arvind Sharma', city: 'Hyderabad' },
  });
  assert.equal(actRes.status, 200);
  assert.equal(actRes.json?.data?.profile?.status, 'activated');

  // 7. Replaying same claim token fails (single-use claim link)
  const replayClaimRes = await apiFetch(`/api/ca-admin/verify-claim?token=${encodeURIComponent(claimToken)}`);
  assert.ok(replayClaimRes.status === 404 || replayClaimRes.status === 410);

  // 8. Activated CA logs in via /api/auth/login and performs project CMA audit update
  const caLoginRes = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: caEmail, password: caPassword },
  });
  assert.equal(caLoginRes.status, 200);
  const caToken = caLoginRes.json?.data?.token;
  assert.equal(caLoginRes.json?.data?.role, 'ca');
  assert.ok(caToken);

  const projRes = await apiFetch('/api/projects', {
    method: 'POST',
    token: caToken,
    body: {
      promoterName: 'Greenfield Agro',
      projectName: 'Solar Cold Storage Unit',
      industry: 'Food Processing & Cold Chain',
      capexCr: 15,
      loanCr: 10,
      email: caEmail,
      assignedCA: caEmail,
    },
  });
  assert.equal(projRes.status, 201);
  const projectId = projRes.json?.data?._id;
  if (projectId) createdProjectIds.push(projectId);

  const auditRes = await apiFetch(`/api/projects/${projectId}/audit`, {
    method: 'PUT',
    token: caToken,
    body: { status: 'CA Approved', caReviewNotes: 'DSCR verified at 1.48x', dscr: 1.48 },
  });
  assert.equal(auditRes.status, 200);
  assert.equal(auditRes.json?.data?.status, 'CA Approved');
});

test('RECOVERY-3: Admin, SuperAdmin, and CA_Admin forgot-password -> reset -> portal login + allowlist rejection', async () => {
  const adminTargets = [
    { email: process.env.ADMIN_EMAIL, role: 'admin', loginEndpoint: '/api/auth/admin-login' },
    { email: process.env.SUPER_ADMIN_EMAIL, role: 'superadmin', loginEndpoint: '/api/auth/admin-login' },
    { email: process.env.CA_ADMIN, role: 'ca_admin', loginEndpoint: '/api/ca-admin/auth' },
  ];

  // Clean existing allowlist records in inisio_test so first-time auto-provisioning & reset are both exercised
  if (usingDb && isDBConnected()) {
    await User.deleteMany({ email: { $in: adminTargets.map((t) => t.email.toLowerCase()) } });
  }
  createdEmails.push(...adminTargets.map((t) => t.email.toLowerCase()));

  for (const target of adminTargets) {
    // 1. Trigger forgot-password (creates allowlisted uninitialized user if absent & stores OTP hash)
    const forgotRes = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      ip: nextTestIp(),
      body: { email: target.email },
    });
    assert.equal(forgotRes.status, 200, `Expected 200 forgot-password for ${target.role}`);

    const otp = generateOtp();
    const otpHash = hashOtpCode(otp);
    if (usingDb && isDBConnected()) {
      await User.updateOne(
        { email: target.email.toLowerCase() },
        { $set: { resetPasswordOtp: otpHash, resetPasswordExpires: new Date(Date.now() + 15 * 60 * 1000), otpAttempts: 0 } }
      );
    }

    // 2. Verify OTP
    const verifyRes = await apiFetch('/api/auth/verify-otp', {
      method: 'POST',
      ip: nextTestIp(),
      body: { email: target.email, otp },
    });
    assert.equal(verifyRes.status, 200, `Expected 200 verify-otp for ${target.role}`);

    // 3. Reset password
    const newPass = `AdminReset_${target.role}@2026!`;
    const resetRes = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      ip: nextTestIp(),
      body: { email: target.email, otp, newPassword: newPass },
    });
    assert.equal(resetRes.status, 200, `Expected 200 reset-password for ${target.role}`);

    // 4. Sign in via respective portal auth endpoint
    const portalLoginRes = await apiFetch(target.loginEndpoint, {
      method: 'POST',
      ip: nextTestIp(),
      body: { email: target.email, password: newPass },
    });
    assert.equal(portalLoginRes.status, 200, `Expected 200 login on ${target.loginEndpoint} for ${target.role}`);
    assert.equal(portalLoginRes.json?.data?.role, target.role);
    assert.ok(portalLoginRes.json?.data?.token);
  }

  // Non-allowlisted Gmail blocked on /api/auth/admin-login & /api/ca-admin/auth
  const unauthorizedAdminLogin = await apiFetch('/api/auth/admin-login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: 'random.unauthorized@gmail.com', password: 'StrongPassword@123' },
  });
  assert.equal(unauthorizedAdminLogin.status, 403);

  const unauthorizedCaAdminLogin = await apiFetch('/api/ca-admin/auth', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: 'random.unauthorized@gmail.com', password: 'StrongPassword@123' },
  });
  assert.equal(unauthorizedCaAdminLogin.status, 403);
});

test('INVOICE-1: Email templates escape XSS + render all placeholders, and paid Promoter & CA invoices appear in payment history', async () => {
  // 1. Claim Invitation & Activation Confirmation templates escape XSS & substitute placeholders
  const claimRendered = renderClaimInvitationEmail({
    name: '<script>alert(1)</script> CA Meera',
    firmName: 'Meera & Co <Associates>',
    email: 'meera@example.com',
    claimUrl: 'https://inisio.in/?action=activate-ca&token=clm_123',
    expiryDays: 7,
    sourceTag: 'WOFA-2026',
  });
  assert.ok(!claimRendered.html.includes('<script>'));
  assert.ok(claimRendered.html.includes('&lt;script&gt;'));
  assert.ok(claimRendered.html.includes('https://inisio.in/?action=activate-ca&amp;token=clm_123') || claimRendered.html.includes('clm_123'));

  const activationRendered = renderActivationConfirmationEmail({
    name: 'CA Meera',
    firmName: 'Meera & Co',
    email: 'meera@example.com',
    loginUrl: 'https://inisio.in/#ca-login',
    sourceTag: 'WOFA-2026',
  });
  assert.ok(activationRendered.html.includes('CA Meera'));
  assert.ok(activationRendered.html.includes('https://inisio.in/#ca-login'));

  // 2. Payment Invoice email template executes cleanly and escapes XSS payloads
  const invMail = await sendPaymentInvoiceEmail({
    to: 'paid.promoter@example.com',
    name: '<img src=x onerror=alert(1)> Rajesh',
    invoiceNumber: 'INV-INISIO-2026-99001',
    planName: 'Promoter Plus',
    billingCycle: '12 Months',
    baseAmount: 8473.73,
    gstAmount: 1525.27,
    amount: 9999,
    currency: 'INR',
    paymentId: 'pay_test_99001',
    orderId: 'order_test_99001',
    expiresAt: new Date(Date.now() + 365 * 86400000),
  });
  assert.ok(invMail && invMail.success === true && invMail.isDev === true);

  // 3. Paid Promoter & Paid CA both retrieve stored Tax Invoices via GET /api/payments/history
  const promoter = await createRoleUser('user');
  const caUser = await createRoleUser('ca');

  const signRzp = (orderId, paymentId) =>
    crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

  for (const [actor, planId] of [
    [promoter, 'promoter_plus'],
    [caUser, 'ca_city_6m'],
  ]) {
    const orderRes = await apiFetch('/api/payments/create-order', {
      method: 'POST',
      token: actor.token,
      ip: nextTestIp(),
      body: { amount: 1, itemType: 'membership', planId, consentAccepted: true },
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.json?.data?.orderId;
    const paymentId = `pay_inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const verifyRes = await apiFetch('/api/payments/verify-signature', {
      method: 'POST',
      token: actor.token,
      ip: nextTestIp(),
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signRzp(orderId, paymentId),
        planId,
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.match(verifyRes.json?.data?.invoiceNumber || '', /^INV-INISIO-/);

    const historyRes = await apiFetch('/api/payments/history', { token: actor.token });
    assert.equal(historyRes.status, 200);
    const list = historyRes.json?.data || [];
    assert.equal(list.length, 1);
    assert.equal(list[0].invoiceNumber, verifyRes.json.data.invoiceNumber);
    assert.equal(list[0].status, 'captured');
    assert.ok(list[0].grantedExpiresAt, 'Expected stored expiry timestamp on Payment invoice record');
  }
});

test('CA-ADMIN-OPS-1: OCR scan, templates update, nearest consultants, CA consultation status, and Admin CA assignment/role/suspension', async () => {
  const admin = await createRoleUser('admin');
  const caAdmin = await createRoleUser('ca_admin');
  const caUser = await createRoleUser('ca');
  const promoter = await createRoleUser('user');

  // 1. CA Admin card OCR scan
  const ocrRes = await apiFetch('/api/ca-admin/cards/scan', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      rawText: 'CA Vikram Nair\nNair & Associates Chartered Accountants\nFCA 055123\nv@nairca.in\n+91 9845012345\nBengaluru',
    },
  });
  assert.equal(ocrRes.status, 200);
  assert.ok(ocrRes.json?.data);

  // 2. CA Admin updates both templates and gets persisted subject back
  const tplRes = await apiFetch('/api/ca-admin/templates/claim-invitation', {
    method: 'PUT',
    token: caAdmin.token,
    body: {
      subject: 'Claim Your Chartered Accountant Profile on Inisio ({{sourceTag}})',
      html: '<div><p>Hello {{name}} from {{firmName}} ({{sourceTag}})</p><a href="{{claimUrl}}">Activate</a></div>',
    },
  });
  assert.equal(tplRes.status, 200);

  // 3. Nearest consultants returns structured fields (city, state, servicesOffered)
  const nearestRes = await apiFetch('/api/ca-admin/consultants/nearest?projectLocation=Hyderabad');
  assert.equal(nearestRes.status, 200);
  assert.ok(Array.isArray(nearestRes.json?.data?.consultants));
  if (nearestRes.json.data.consultants.length > 0) {
    const first = nearestRes.json.data.consultants[0];
    assert.ok(first.city !== undefined && Array.isArray(first.servicesOffered));
  }

  // 4. Promoter creates consultation; CA updates consultation status; Promoter is blocked from status update (403)
  const consCreateRes = await apiFetch('/api/consultations', {
    method: 'POST',
    body: {
      fullName: 'Rohan Mehta',
      phone: '9845012346',
      email: promoter.email,
      companyName: 'Mehta Solar Pvt Ltd',
      industry: 'Renewable Energy',
      projectCostCr: 12,
    },
  });
  assert.equal(consCreateRes.status, 201);
  const consId = consCreateRes.json?.data?._id;
  if (consId) createdConsultationIds.push(consId);

  const userConsUpdate = await apiFetch(`/api/consultations/${consId}/status`, {
    method: 'PUT',
    token: promoter.token,
    body: { status: 'scheduled' },
  });
  assert.equal(userConsUpdate.status, 403);

  const caConsUpdateUnassigned = await apiFetch(`/api/consultations/${consId}/status`, {
    method: 'PUT',
    token: caUser.token,
    body: { status: 'confirmed', feedback: 'Unassigned CA should be blocked by IDOR check' },
  });
  assert.equal(caConsUpdateUnassigned.status, 403);

  const adminConsUpdate = await apiFetch(`/api/consultations/${consId}/status`, {
    method: 'PUT',
    token: admin.token,
    body: { status: 'confirmed', feedback: 'Admin confirmed consultation' },
  });
  assert.equal(adminConsUpdate.status, 200);

  // 5. Admin creates lead, assigns CA, updates progress as CA, and suspends/reactivates CA account
  const leadCreateRes = await apiFetch('/api/leads', {
    method: 'POST',
    token: promoter.token,
    body: {
      fullName: 'Rohan Mehta',
      email: promoter.email,
      mobile: '9845012347',
      projectName: 'Mehta Cold Chain',
      industry: 'Food Processing & Cold Chain',
    },
  });
  assert.equal(leadCreateRes.status, 201);
  const leadId = leadCreateRes.json?.data?._id;
  if (leadId) createdLeadIds.push(leadId);

  const assignRes = await apiFetch(`/api/leads/${leadId}/assignment`, {
    method: 'PUT',
    token: admin.token,
    body: { assignedCA: caUser.email },
  });
  assert.equal(assignRes.status, 200);
  assert.equal(assignRes.json?.data?.assignedCA, caUser.email);

  const caProgressRes = await apiFetch(`/api/leads/${leadId}/progress`, {
    method: 'PUT',
    token: caUser.token,
    body: { assessmentCompleted: true, documentsUploaded: true },
  });
  assert.equal(caProgressRes.status, 200);

  // Admin promotes promoter -> ca, then suspends -> old CA token rejected (403/401)
  const roleRes = await apiFetch(`/api/users/${promoter.user._id}/role`, {
    method: 'PUT',
    token: admin.token,
    body: { role: 'ca' },
  });
  assert.equal(roleRes.status, 200);
  assert.equal(roleRes.json?.data?.role, 'ca');

  const suspendRes = await apiFetch(`/api/users/${caUser.user._id}/status`, {
    method: 'PUT',
    token: admin.token,
    body: { status: 'Suspended' },
  });
  assert.equal(suspendRes.status, 200);

  const blockedSuspendedCa = await apiFetch('/api/auth/me', { token: caUser.token });
  assert.ok(blockedSuspendedCa.status === 401 || blockedSuspendedCa.status === 403);
});

test('BATCH-1-CA-01: Two CAs cannot access each other leads, projects, or documents, nor generic "CA Mehta" leads', async () => {
  const admin = await createRoleUser('admin');
  const caA = await createRoleUser('ca', { name: 'CA Alpha' });
  const caB = await createRoleUser('ca', { name: 'CA Beta' });
  const promoter = await createRoleUser('user');

  // Create lead assigned to CA B, plus lead assigned to display label "CA Mehta"
  const leadBRes = await apiFetch('/api/leads', {
    method: 'POST',
    token: promoter.token,
    body: {
      fullName: 'Beta Promoter',
      email: promoter.email,
      mobile: '9845012351',
      projectName: 'Beta Solar Plant',
      industry: 'Renewable Energy',
    },
  });
  assert.equal(leadBRes.status, 201);
  const leadBId = leadBRes.json?.data?._id;
  if (leadBId) createdLeadIds.push(leadBId);

  const assignBRes = await apiFetch(`/api/leads/${leadBId}/assignment`, {
    method: 'PUT',
    token: admin.token,
    body: { assignedCA: caB.email },
  });
  assert.equal(assignBRes.status, 200);

  const leadMehtaRes = await apiFetch('/api/leads', {
    method: 'POST',
    token: admin.token,
    body: {
      fullName: 'Mehta Group Promoter',
      email: `mehta_${Date.now()}@example.com`,
      mobile: '9845012352',
      projectName: 'Mehta Ethanol Unit',
      industry: 'Chemical Manufacturing',
      assignedCA: 'CA Mehta',
    },
  });
  assert.equal(leadMehtaRes.status, 201);
  const leadMehtaId = leadMehtaRes.json?.data?._id;
  if (leadMehtaId) createdLeadIds.push(leadMehtaId);

  // Create project assigned to CA B
  const projBRes = await apiFetch('/api/projects', {
    method: 'POST',
    token: admin.token,
    body: {
      promoterName: 'Beta Project Promoter',
      projectName: 'Beta Cold Storage',
      industry: 'Cold Chain',
      capexCr: 15,
      loanCr: 10,
      email: `proj_${Date.now()}@example.com`,
      assignedCA: caB.email,
    },
  });
  assert.equal(projBRes.status, 201);
  const projBId = projBRes.json?.data?._id;
  if (projBId) createdProjectIds.push(projBId);

  // CA B can list & see leadB & projB; CA A cannot see leadB, leadMehta, or projB
  const caALeads = await apiFetch('/api/leads', { token: caA.token });
  assert.equal(caALeads.status, 200);
  const caALeadIds = (caALeads.json?.data || []).map((l) => String(l._id));
  assert.ok(!caALeadIds.includes(String(leadBId)), 'CA A must not see CA B lead');
  assert.ok(!caALeadIds.includes(String(leadMehtaId)), 'CA A must not see generic "CA Mehta" lead');

  const caBLeads = await apiFetch('/api/leads', { token: caB.token });
  assert.equal(caBLeads.status, 200);
  assert.ok((caBLeads.json?.data || []).some((l) => String(l._id) === String(leadBId)), 'CA B must see assigned lead');

  assert.equal((await apiFetch(`/api/leads/${leadBId}`, { token: caA.token })).status, 403);
  assert.equal((await apiFetch(`/api/leads/${leadMehtaId}`, { token: caA.token })).status, 403);

  const caAProjects = await apiFetch('/api/projects', { token: caA.token });
  assert.equal(caAProjects.status, 200);
  assert.ok(!(caAProjects.json?.data || []).some((p) => String(p._id) === String(projBId)));
  assert.equal((await apiFetch(`/api/projects/${projBId}`, { token: caA.token })).status, 403);
  assert.equal(
    (await apiFetch(`/api/projects/${projBId}/audit`, { method: 'PUT', token: caA.token, body: { status: 'Approved' } })).status,
    403
  );

  // Upload a valid PDF document to CA B's lead (as CA B), verify CA A is blocked on list, upload, download, and delete
  const minimalPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'utf8');
  const makeUploadForm = (targetLeadId) => {
    const fd = new FormData();
    fd.append('leadId', String(targetLeadId));
    fd.append('category', 'Financial Model');
    fd.append('file', new Blob([minimalPdf], { type: 'application/pdf' }), 'cma_report.pdf');
    return fd;
  };

  const uploadB = await fetch(`${baseUrl}/api/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${caB.token}` },
    body: makeUploadForm(leadBId),
  });
  const uploadBJson = await uploadB.json();
  assert.equal(uploadB.status, 201, `Expected 201 uploading to assigned lead, got ${uploadB.status}: ${JSON.stringify(uploadBJson)}`);
  const docId = uploadBJson?.data?._id;
  assert.ok(docId);

  assert.equal((await apiFetch(`/api/documents/project/${leadBId}`, { token: caA.token })).status, 403);
  assert.equal((await apiFetch(`/api/documents/${docId}/download`, { token: caA.token })).status, 403);
  assert.equal((await apiFetch(`/api/documents/${docId}`, { method: 'DELETE', token: caA.token })).status, 403);

  const uploadByCaA = await fetch(`${baseUrl}/api/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${caA.token}` },
    body: makeUploadForm(leadBId),
  });
  assert.equal(uploadByCaA.status, 403);

  const uploadMehtaByCaA = await fetch(`${baseUrl}/api/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${caA.token}` },
    body: makeUploadForm(leadMehtaId),
  });
  assert.equal(uploadMehtaByCaA.status, 403);

  // Cleanup GridFS document as admin
  assert.equal((await apiFetch(`/api/documents/${docId}`, { method: 'DELETE', token: admin.token })).status, 200);
});

test('BATCH-1-CA-02: Unauthenticated POST /api/payments/create-order and /verify-signature return 401', async () => {
  const unauthOrder = await apiFetch('/api/payments/create-order', {
    method: 'POST',
    ip: nextTestIp(),
    body: {
      amount: 9999,
      currency: 'INR',
      userEmail: 'ca@example.com',
      itemType: 'membership',
      planId: 'ca_city_3m',
      consentAccepted: true,
    },
  });
  assert.equal(unauthOrder.status, 401);

  const unauthVerify = await apiFetch('/api/payments/verify-signature', {
    method: 'POST',
    ip: nextTestIp(),
    body: {
      razorpay_order_id: 'order_unauth_123',
      razorpay_payment_id: 'pay_unauth_123',
      razorpay_signature: 'deadbeef',
    },
  });
  assert.equal(unauthVerify.status, 401);
});

// ============================================================================
// BATCH 2 REGRESSION TESTS (CA-04, CA-08, CA-09)
// ============================================================================

test('BATCH-2-CA-04: Introduction status update enforces consultant ownership (403 for wrong CA) & accepts tracking fields', async () => {
  const caAssigned = await createRoleUser('ca', { name: 'CA Assigned' });
  const caOther = await createRoleUser('ca', { name: 'CA Other' });
  const promoter = await createRoleUser('user', { name: 'Promoter Intro' });

  const introDoc = await IntroductionRequest.create({
    userId: promoter.user._id,
    userEmail: promoter.email,
    promoterName: 'Promoter Intro',
    projectName: 'Intro Solar Plant',
    consultantName: 'CA Assigned',
    consultantEmail: caAssigned.email,
    serviceCategory: 'CMA & Financial Analysis',
    status: 'Submitted',
  });
  createdIntroductionIds.push(introDoc._id);

  // Another CA cannot update status/tracking fields on CA Assigned's introduction -> 403
  const forbiddenUpdate = await apiFetch(`/api/consultations/introductions/${introDoc._id}/status`, {
    method: 'PUT',
    token: caOther.token,
    body: { status: 'Contacted', callCenterStatus: 'Hijacked' },
  });
  assert.equal(forbiddenUpdate.status, 403);

  // Assigned CA can update status, callCenterStatus, and whatsappSharedToConsultant -> 200
  const validUpdate = await apiFetch(`/api/consultations/introductions/${introDoc._id}/status`, {
    method: 'PUT',
    token: caAssigned.token,
    body: {
      status: 'Discussion',
      callCenterStatus: 'Call connected at 4 PM IST',
      whatsappSharedToConsultant: true,
    },
  });
  assert.equal(validUpdate.status, 200);
  assert.equal(validUpdate.json?.data?.status, 'Discussion');
  assert.equal(validUpdate.json?.data?.callCenterStatus, 'Call connected at 4 PM IST');
  assert.equal(validUpdate.json?.data?.whatsappSharedToConsultant, true);
});

test('BATCH-2-CA-08: CA profile validation rejects missing phone (400), rejects duplicate ICAI (409), and escapes regex metacharacters', async () => {
  const caAdmin = await createRoleUser('ca_admin');
  const unique = `${Date.now().toString().slice(-6)}`;
  const caEmail1 = `ca_icai1_${unique}@example.com`;
  const caEmail2 = `ca_icai2_${unique}@example.com`;
  createdEmails.push(caEmail1, caEmail2);

  // 1. Missing phone returns 400
  const missingPhoneRes = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      name: 'CA Missing Phone',
      email: caEmail1,
      membershipNumber: `FCA${unique}`,
    },
  });
  assert.equal(missingPhoneRes.status, 400);

  // 2. Malformed ICAI membership number returns 400
  const badIcaiRes = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      name: 'CA Bad ICAI',
      email: caEmail1,
      phone: '9876511223',
      membershipNumber: '<script>!!bad</script>',
    },
  });
  assert.equal(badIcaiRes.status, 400);

  // 3. Valid CA profile created -> 201
  const membershipNo = `FCA-${unique}`;
  const validRes = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      name: 'CA Valid ICAI',
      email: caEmail1,
      phone: '9876511223',
      membershipNumber: membershipNo,
      city: 'Hyderabad',
    },
  });
  assert.equal(validRes.status, 201);

  // 4. Duplicate ICAI membershipNumber (different email & phone) rejected -> 409
  const dupIcaiRes = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      name: 'CA Dup ICAI',
      email: caEmail2,
      phone: '9876511224',
      membershipNumber: membershipNo.toLowerCase(),
      city: 'Pune',
    },
  });
  assert.equal(dupIcaiRes.status, 409);

  // 5. Regex metacharacters in check-duplicate do not break MongoDB $regex query -> 200
  const regexMetaRes = await apiFetch('/api/ca-admin/cards/check-duplicate', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      email: 'nobody.*[+?@example.com',
      phone: '98765.*[+?^$',
      membershipNumber: 'FCA.*[123]($)+?',
    },
  });
  assert.equal(regexMetaRes.status, 200);
  assert.equal(regexMetaRes.json?.data?.duplicate, false);
});

test('BATCH-2-CA-09: Long TLD emails accepted; admin & suspended accounts blocked from activation; tokenVersion bumps on role/password update', async () => {
  const caAdmin = await createRoleUser('ca_admin');
  const admin = await createRoleUser('admin');
  const unique = `${Date.now().toString().slice(-6)}`;

  // 1. Long TLD email (.consulting) is accepted & activated
  const consultingEmail = `advisor_${unique}@apex.consulting`;
  createdEmails.push(consultingEmail);
  const longTldProf = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: {
      name: 'CA Consulting TLD',
      email: consultingEmail,
      phone: '9876533445',
      firmName: 'Apex Consulting Advisors',
      city: 'Bengaluru',
    },
  });
  assert.equal(longTldProf.status, 201);
  const longTldToken = longTldProf.json?.data?.claimToken;
  assert.ok(longTldToken);

  const actConsulting = await apiFetch('/api/ca-admin/activate-profile', {
    method: 'POST',
    ip: nextTestIp(),
    body: { token: longTldToken, password: 'CaLongTld@2026' },
  });
  assert.equal(actConsulting.status, 200);
  assert.equal(actConsulting.json?.data?.profile?.email, consultingEmail);

  // 2. Allowlisted Admin email cannot be overwritten via CA activation -> 403
  const adminClaimToken = `clm_admin_${crypto.randomBytes(8).toString('hex')}`;
  await CaProfile.create({
    name: 'Spoof Admin Profile',
    email: admin.email,
    phone: '9876544556',
    status: 'pending',
    claimToken: adminClaimToken,
    claimExpiresAt: new Date(Date.now() + 86400000),
  });
  const blockAdminAct = await apiFetch('/api/ca-admin/activate-profile', {
    method: 'POST',
    ip: nextTestIp(),
    body: { token: adminClaimToken, password: 'AttemptOverwrite@2026' },
  });
  assert.equal(blockAdminAct.status, 403);
  const adminAfter = await User.findOne({ email: admin.email.toLowerCase() });
  assert.equal(adminAfter?.role, 'admin');

  // 3. Suspended non-CA user cannot be overwritten via CA activation -> 403
  const suspendedEmail = `suspended_${unique}@example.com`;
  await createRoleUser('user', { email: suspendedEmail, status: 'Suspended' });
  const suspendedClaimToken = `clm_susp_${crypto.randomBytes(8).toString('hex')}`;
  await CaProfile.create({
    name: 'Suspended Promoter Spoof',
    email: suspendedEmail,
    phone: '9876555667',
    status: 'pending',
    claimToken: suspendedClaimToken,
    claimExpiresAt: new Date(Date.now() + 86400000),
  });
  const blockSuspAct = await apiFetch('/api/ca-admin/activate-profile', {
    method: 'POST',
    ip: nextTestIp(),
    body: { token: suspendedClaimToken, password: 'AttemptOverwrite@2026' },
  });
  assert.equal(blockSuspAct.status, 403);
  const suspAfter = await User.findOne({ email: suspendedEmail.toLowerCase() });
  assert.equal(suspAfter?.role, 'user');
  assert.equal(suspAfter?.status, 'Suspended');

  // 4. Active user transitioning role/password during CA activation bumps tokenVersion & invalidates old JWT
  const upgradeEmail = `upgrade_${unique}@example.com`;
  const existingUser = await createRoleUser('user', { email: upgradeEmail, tokenVersion: 2 });
  const beforeMe = await apiFetch('/api/auth/me', { token: existingUser.token });
  assert.equal(beforeMe.status, 200);

  const upgClaimToken = `clm_upg_${crypto.randomBytes(8).toString('hex')}`;
  await CaProfile.create({
    name: 'Promoter To CA',
    email: upgradeEmail,
    phone: '9876566778',
    status: 'pending',
    claimToken: upgClaimToken,
    claimExpiresAt: new Date(Date.now() + 86400000),
  });
  const actUpg = await apiFetch('/api/ca-admin/activate-profile', {
    method: 'POST',
    ip: nextTestIp(),
    body: { token: upgClaimToken, password: 'UpgradedCa@2026' },
  });
  assert.equal(actUpg.status, 200);

  const upgradedDbUser = await User.findOne({ email: upgradeEmail.toLowerCase() });
  assert.equal(upgradedDbUser?.role, 'ca');
  assert.equal(upgradedDbUser?.tokenVersion, 3);

  const staleMe = await apiFetch('/api/auth/me', { token: existingUser.token });
  assert.equal(staleMe.status, 401);
});

// ============================================================================
// STEP B REGRESSION TESTS (CA-10..CA-16, ADM-01..ADM-07)
// ============================================================================

const extractRefreshCookie = (headers) => {
  const setCookie = headers?.get?.('set-cookie') || '';
  const m = setCookie.match(/inisio_refresh_token=([^;]+)/);
  return m ? m[1] : '';
};

test('STEP-B-CA-10: Login and forgot-password return identical status and body for registered vs unregistered emails', async () => {
  const registered = await createRoleUser('ca', { password: 'CaLoginPass@2026' });
  const unregEmail = `unregistered_${Date.now()}@example.com`;

  const loginRegWrong = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: registered.email, password: 'WrongPassword@1' },
  });
  const loginUnreg = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: unregEmail, password: 'WrongPassword@1' },
  });
  assert.equal(loginRegWrong.status, 401);
  assert.equal(loginUnreg.status, 401);
  assert.equal(loginRegWrong.json?.message, loginUnreg.json?.message);

  const forgotReg = await apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: registered.email },
  });
  const forgotUnreg = await apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: unregEmail },
  });
  assert.equal(forgotReg.status, 200);
  assert.equal(forgotUnreg.status, 200);
  assert.deepEqual(
    { ...forgotReg.json, timestamp: undefined },
    { ...forgotUnreg.json, timestamp: undefined }
  );
});

test('STEP-B-CA-11: Single logout keeps other device valid, logout-all revokes all, change-password verifies current & reset blocks reuse', async () => {
  const initialPw = 'CaDevicePass@2026';
  const ca = await createRoleUser('ca', { password: initialPw });

  // Two concurrent sessions (device A and device B)
  const sessA = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: ca.email, password: initialPw },
  });
  const sessB = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: ca.email, password: initialPw },
  });
  assert.equal(sessA.status, 200);
  assert.equal(sessB.status, 200);
  const cookieA = extractRefreshCookie(sessA.headers);
  const cookieB = extractRefreshCookie(sessB.headers);
  assert.ok(cookieA && cookieB && cookieA !== cookieB);

  // Logout device A only
  const logoutA = await apiFetch('/api/auth/logout', {
    method: 'POST',
    token: sessA.json.data.token,
    headers: { Cookie: `inisio_refresh_token=${cookieA}` },
  });
  assert.equal(logoutA.status, 200);

  // Device B access & refresh stay valid (200) after Device A single-device logout
  const meB = await apiFetch('/api/auth/me', { token: sessB.json.data.token });
  assert.equal(meB.status, 200);
  const refreshB = await apiFetch('/api/auth/refresh', {
    method: 'POST',
    ip: nextTestIp(),
    headers: { Cookie: `inisio_refresh_token=${cookieB}` },
  });
  assert.equal(refreshB.status, 200);
  const rotatedTokenB = refreshB.json.data.token;

  // change-password rejects wrong current password (401), rejects reuse (400), succeeds & bumps tokenVersion
  const wrongCurrent = await apiFetch('/api/auth/change-password', {
    method: 'PUT',
    token: rotatedTokenB,
    body: { currentPassword: 'WrongCurrent@1', newPassword: 'CaNewPass@2027' },
  });
  assert.equal(wrongCurrent.status, 401);

  const reuseCurrent = await apiFetch('/api/auth/change-password', {
    method: 'PUT',
    token: rotatedTokenB,
    body: { currentPassword: initialPw, newPassword: initialPw },
  });
  assert.equal(reuseCurrent.status, 400);

  const updatedPw = 'CaRotatedPass@2027';
  const changed = await apiFetch('/api/auth/change-password', {
    method: 'PUT',
    token: rotatedTokenB,
    body: { currentPassword: initialPw, newPassword: updatedPw },
  });
  assert.equal(changed.status, 200);
  assert.equal((await apiFetch('/api/auth/me', { token: rotatedTokenB })).status, 401);

  // Device A revoked refresh token is also rejected (401)
  const refreshA = await apiFetch('/api/auth/refresh', {
    method: 'POST',
    ip: nextTestIp(),
    headers: { Cookie: `inisio_refresh_token=${cookieA}` },
  });
  assert.equal(refreshA.status, 401);

  // Re-login with updated password, then confirm resetPassword blocks reuse & logout-all revokes session
  const relogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: ca.email, password: updatedPw },
  });
  assert.equal(relogin.status, 200);
  const freshToken = relogin.json.data.token;

  const otp = generateOtp();
  if (usingDb && isDBConnected()) {
    await User.updateOne(
      { email: ca.email.toLowerCase() },
      { $set: { resetPasswordOtp: hashOtpCode(otp), resetPasswordExpires: new Date(Date.now() + 600000), otpAttempts: 0 } }
    );
  }
  const reuseReset = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: ca.email, otp, newPassword: updatedPw },
  });
  assert.equal(reuseReset.status, 400);

  assert.equal((await apiFetch('/api/auth/logout-all', { method: 'POST', token: freshToken })).status, 200);
  assert.equal((await apiFetch('/api/auth/me', { token: freshToken })).status, 401);
});

test('STEP-B-ADM-04: Suspended ca_admin gets 403 and successful login updates lastLogin & loginCount', async () => {
  const caAdminEmail = process.env.CA_ADMIN;
  const adminPw = 'CaAdminPass@2026';
  await createRoleUser('ca_admin', { email: caAdminEmail, password: adminPw, status: 'Active', loginCount: 0 });

  const okRes = await apiFetch('/api/ca-admin/auth', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: caAdminEmail, password: adminPw },
  });
  assert.equal(okRes.status, 200);

  const afterOk = await User.findOne({ email: caAdminEmail.toLowerCase() });
  assert.ok(afterOk?.lastLogin?.timestamp);
  assert.equal(afterOk?.loginCount, 1);

  await User.updateOne({ email: caAdminEmail.toLowerCase() }, { $set: { status: 'Suspended' } });
  const suspRes = await apiFetch('/api/ca-admin/auth', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: caAdminEmail, password: adminPw },
  });
  assert.equal(suspRes.status, 403);
});

test('STEP-B-ADM-06: Nearest consultants endpoint strips email and phone for anonymous callers', async () => {
  await createRoleUser('ca', { name: 'CA Directory Public Test', city: 'Mumbai' });
  const anonRes = await apiFetch('/api/ca-admin/consultants/nearest?city=Mumbai');
  assert.equal(anonRes.status, 200);
  const allShown = [...(anonRes.json?.data?.consultants || [])];
  if (anonRes.json?.data?.featuredPartner) allShown.push(anonRes.json.data.featuredPartner);
  assert.ok(allShown.length > 0);
  for (const item of allShown) {
    assert.equal(item.email, undefined);
    assert.equal(item.phone, undefined);
  }
});

test('STEP-B-CA-12-CA-13-CA-16: Activation returns token directly, renders /ca-dashboard link, profile ignores password, & UI checks', async () => {
  const caAdmin = await createRoleUser('ca_admin');
  const unique = `${Date.now().toString().slice(-6)}`;
  const email = `ca_act_tok_${unique}@example.com`;
  createdEmails.push(email);

  const profRes = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: { name: 'CA Token Direct', email, phone: '9876599881', city: 'Chennai' },
  });
  assert.equal(profRes.status, 201);
  const claimToken = profRes.json.data.claimToken;

  const actRes = await apiFetch('/api/ca-admin/activate-profile', {
    method: 'POST',
    ip: nextTestIp(),
    body: { token: claimToken, password: 'CaDirectToken@2026' },
  });
  assert.equal(actRes.status, 200);
  assert.ok(actRes.json?.data?.token, 'Expected activation response to contain access token');
  assert.ok(extractRefreshCookie(actRes.headers), 'Expected refresh cookie from activation response');
  assert.equal((await apiFetch('/api/auth/me', { token: actRes.json.data.token })).status, 200);

  // CA-12 source check: CaActivationModal makes no second /auth/login call
  const activationModalSrc = fs.readFileSync(path.resolve(process.cwd(), 'client/src/components/common/CaActivationModal.tsx'), 'utf8');
  assert.ok(!activationModalSrc.includes('api.auth.login'), 'CaActivationModal must not call api.auth.login after activation');

  // CA-13: Activation confirmation email links to /ca-dashboard
  const renderedEmail = renderActivationConfirmationEmail({
    name: 'CA Token Direct',
    firmName: 'Direct Associates',
    email,
    loginUrl: 'https://inisio.in/ca-dashboard',
    sourceTag: 'WOFA-2026',
  });
  assert.ok(renderedEmail.html.includes('/ca-dashboard') && renderedEmail.text.includes('/ca-dashboard'));
  const caStoreSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/src/utils/caProfileStore.js'), 'utf8');
  assert.ok(caStoreSrc.includes('/ca-dashboard') && !caStoreSrc.includes('/#ca-login'));

  // CA-16: updateProfile rejects password field (400) & service updateUserProfile does not change password
  const profPwRes = await apiFetch('/api/auth/profile', {
    method: 'PUT',
    token: actRes.json.data.token,
    body: { name: 'CA Updated Name', password: 'SneakyPassword@123' },
  });
  assert.equal(profPwRes.status, 400);
  const caDb = await User.findOne({ email: email.toLowerCase() }).select('+password');
  const prevHash = caDb.password;
  await authService.updateUserProfile(caDb._id, { name: 'CA Safe Name', password: 'SneakyPassword@123' });
  const caDbAfter = await User.findOne({ email: email.toLowerCase() }).select('+password');
  assert.equal(caDbAfter.password, prevHash);

  const caDashSrc = fs.readFileSync(path.resolve(process.cwd(), 'client/src/pages/CaDashboardPage.tsx'), 'utf8');
  assert.ok(!caDashSrc.includes('vikram.singhania@inisio-advisory.in'));
});

test('STEP-B-CA-14-CA-15: ownLeads excludes Callback/Application sources & evaluateMembershipTransition enforces D2-D7 rules', () => {
  assert.equal(isOwnCaLead({ source: 'Callback', assignedCA: '' }, 'me@ca.in'), false);
  assert.equal(isOwnCaLead({ source: 'Application', assignedCA: '' }, 'me@ca.in'), false);
  assert.equal(isOwnCaLead({ source: 'Inbound Web', assignedCA: 'other@ca.in' }, 'me@ca.in'), false);
  assert.equal(isOwnCaLead({ source: 'Own Practice Referral', assignedCA: '' }, 'me@ca.in'), true);
  assert.equal(isOwnCaLead({ source: 'Website', assignedCA: 'me@ca.in' }, 'me@ca.in'), true);

  const now = new Date('2026-06-01T00:00:00Z');
  const in30Days = new Date(now.getTime() + 30 * 86400000);
  const in5Days = new Date(now.getTime() + 5 * 86400000);

  // Same active plan > 7 days left -> blocked
  const sameBlocked = evaluateMembershipTransition({
    existingUser: { membershipPlanId: 'ca_city_6m', membershipStatus: 'Active', membershipExpiresAt: in30Days },
    targetPlan: 'ca_city_6m',
    now,
  });
  assert.equal(sameBlocked.allowed, false);

  // Shorter duration same tier -> blocked
  const shorterBlocked = evaluateMembershipTransition({
    existingUser: { membershipPlanId: 'ca_city_6m', membershipStatus: 'Active', membershipExpiresAt: in30Days },
    targetPlan: 'ca_city_3m',
    now,
  });
  assert.equal(shorterBlocked.allowed, false);

  // Lower tier -> blocked
  const lowerBlocked = evaluateMembershipTransition({
    existingUser: { membershipPlanId: 'ca_state_annual', membershipStatus: 'Active', membershipExpiresAt: in30Days },
    targetPlan: 'ca_city_12m',
    now,
  });
  assert.equal(lowerBlocked.allowed, false);

  // Renewal within 7-day window -> allowed & extend
  const renewAllowed = evaluateMembershipTransition({
    existingUser: { membershipPlanId: 'ca_city_6m', membershipStatus: 'Expiring Soon', membershipExpiresAt: in5Days },
    targetPlan: 'ca_city_6m',
    now,
  });
  assert.equal(renewAllowed.allowed, true);
  assert.equal(renewAllowed.mode, 'extend');
});

test('STEP-B-ADM-01-02-03-05-07: CA admin CRUD, pagination, AuditLog, template DB persistence, real metrics, & user filters/unlink', async () => {
  const admin = await createRoleUser('admin');
  const superadmin = await createRoleUser('superadmin');
  const caAdmin = await createRoleUser('ca_admin');
  const unique = `${Date.now().toString().slice(-6)}`;

  // ADM-01: Superadmin cannot suspend/change role/assign lead; Admin can suspend CA
  const targetCa = await createRoleUser('ca', { name: `CA Managed ${unique}` });
  assert.equal(
    (await apiFetch(`/api/users/${targetCa.user._id}/status`, { method: 'PUT', token: superadmin.token, body: { status: 'Suspended' } })).status,
    403
  );
  const adminSuspend = await apiFetch(`/api/users/${targetCa.user._id}/status`, {
    method: 'PUT',
    token: admin.token,
    body: { status: 'Suspended' },
  });
  assert.equal(adminSuspend.status, 200);
  const caMgmtSrc = fs.readFileSync(path.resolve(process.cwd(), 'client/src/components/common/AdminCaManagementView.tsx'), 'utf8');
  assert.ok(caMgmtSrc.includes('!isReadOnly'));

  // ADM-07: listUsersWithCounts filters by role, status, search & returns total count
  const filteredUsers = await apiFetch(`/api/users?role=ca&status=Suspended&search=${encodeURIComponent(unique)}`, {
    token: admin.token,
  });
  assert.equal(filteredUsers.status, 200);
  assert.ok(Number(filteredUsers.json?.data?.total) >= 1);
  assert.ok(filteredUsers.json?.data?.users?.some((u) => u.email === targetCa.email));

  // ADM-02: paginated profiles + PUT /api/ca-admin/profiles/:id + AuditLog + reject/revoke
  const pEmail1 = `capag1_${unique}@example.com`;
  const pEmail2 = `capag2_${unique}@example.com`;
  createdEmails.push(pEmail1, pEmail2);

  const p1 = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: { name: 'CA Pag One', email: pEmail1, phone: '9876577001', sourceTag: `TAG_${unique}` },
  });
  const p2 = await apiFetch('/api/ca-admin/profiles', {
    method: 'POST',
    token: caAdmin.token,
    body: { name: 'CA Pag Two', email: pEmail2, phone: '9876577002', sourceTag: `TAG_${unique}` },
  });
  assert.equal(p1.status, 201);
  assert.equal(p2.status, 201);

  const page1Res = await apiFetch(`/api/ca-admin/profiles?sourceTag=${encodeURIComponent(`TAG_${unique}`)}&page=1&limit=1`, {
    token: caAdmin.token,
  });
  assert.equal(page1Res.status, 200);
  assert.equal(page1Res.json?.data?.total, 2);
  assert.equal(page1Res.json?.data?.profiles?.length, 1);

  const p1Id = p1.json.data._id;
  const editRes = await apiFetch(`/api/ca-admin/profiles/${p1Id}`, {
    method: 'PUT',
    token: caAdmin.token,
    body: { city: 'Ahmedabad', status: 'rejected' },
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.json?.data?.status, 'rejected');

  const auditEntry = await AuditLog.findOne({ targetId: String(p1Id), action: 'CA_PROFILE_STATUS_CHANGED' }).lean();
  assert.ok(auditEntry, 'Expected AuditLog entry for CA profile edit/status change');
  assert.equal(auditEntry.actorEmail, caAdmin.email.toLowerCase());
  assert.equal(auditEntry.diff?.status?.before, 'pending');
  assert.equal(auditEntry.diff?.status?.after, 'rejected');

  // ADM-03: 409 on activated profile + failed send does not mark invited + template DB persistence
  await apiFetch('/api/ca-admin/templates/claim-invitation', {
    method: 'PUT',
    token: caAdmin.token,
    body: { subject: `Persisted Invite {{sourceTag}}`, html: '<p>Hello {{name}} {{claimUrl}}</p>' },
  });
  const tplDoc = await EmailTemplate.findOne({ key: 'claim-invitation' }).lean();
  assert.ok(tplDoc && tplDoc.subject.includes('Persisted Invite'));
  await EmailTemplate.deleteOne({ key: 'claim-invitation' }).catch(() => {});

  await assert.rejects(
    () =>
      dispatchClaimInvitation(p2.json.data._id, 'http://127.0.0.1:5000', {
        sendEmailFn: async () => ({ success: false, error: 'Simulated SMTP down' }),
      }),
    /Simulated SMTP down/
  );
  const p2AfterFail = await CaProfile.findById(p2.json.data._id);
  assert.equal(p2AfterFail?.status, 'pending');

  // Activate p2 then verify 409 on subsequent claim dispatch
  await CaProfile.updateOne({ _id: p2.json.data._id }, { $set: { status: 'activated' } });
  const alreadyActInvite = await apiFetch(`/api/ca-admin/profiles/${p2.json.data._id}/claim-invitation`, {
    method: 'POST',
    token: caAdmin.token,
  });
  assert.equal(alreadyActInvite.status, 409);

  // ADM-07: Deleting CA user unlinks & revokes matching CaProfile
  const delCaProf = await CaProfile.create({
    name: targetCa.user.name,
    email: targetCa.email,
    phone: '9876588991',
    status: 'activated',
    userId: targetCa.user._id,
  });
  const delUserRes = await apiFetch(`/api/users/${targetCa.user._id}`, { method: 'DELETE', token: admin.token });
  assert.equal(delUserRes.status, 200);
  const unlinkedProf = await CaProfile.findById(delCaProf._id);
  assert.equal(unlinkedProf?.userId, null);
  assert.equal(unlinkedProf?.status, 'revoked');

  // ADM-05: Real metrics (no dummy DPR users, no hardcoded 100%, and accurate CA payment stats)
  const payOrderId = `order_adm05_${unique}`;
  await Payment.create({
    orderId: payOrderId,
    paymentId: `pay_adm05_${unique}`,
    userEmail: pEmail1,
    amount: 9999,
    baseAmount: 8473.73,
    gstRate: 0.18,
    gstAmount: 1525.27,
    amountPaise: 999900,
    currency: 'INR',
    status: 'captured',
    itemType: 'membership',
    planId: 'ca_city_3m',
    planName: 'CA Growth — 3 Months',
  });
  const metricsRes = await apiFetch('/api/ca-admin/metrics', { token: caAdmin.token });
  assert.equal(metricsRes.status, 200);
  const dprEmails = (metricsRes.json?.data?.consultantMetrics || []).map((c) => c.email);
  assert.ok(!dprEmails.includes('consultant.dpr@inisio.com'), 'Hardcoded dummy DPR user must be removed');
  assert.ok((metricsRes.json?.data?.caPaymentStats?.capturedCount || 0) >= 1);
  assert.ok((metricsRes.json?.data?.caPaymentStats?.totalRevenueInr || 0) >= 9999);

  const adminDashSrc = fs.readFileSync(path.resolve(process.cwd(), 'client/src/pages/AdminDashboardPage.tsx'), 'utf8');
  assert.ok(!adminDashSrc.includes("'100%'"), 'AdminDashboardPage must compute real underwriting success %, not hardcoded 100%');
});

test('CA-05-REMOVE: Public CA self-signup rejected on /api/auth/register and registerUser; removed from AuthModal options', async () => {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const caAttemptEmail = `ca_self_block_${unique}@example.com`;
  const promoterEmail = `promoter_ok_${unique}@example.com`;
  createdEmails.push(caAttemptEmail, promoterEmail);

  // 1. Public HTTP /api/auth/register rejects role='ca' with 400 and persists nothing
  const regCaRes = await apiFetch('/api/auth/register', {
    method: 'POST',
    ip: nextTestIp(),
    body: {
      name: 'Blocked CA Applicant',
      email: caAttemptEmail,
      password: 'StrongPassword@123',
      phone: '9876543210',
      company: 'Blocked Firm',
      role: 'ca',
    },
  });
  assert.equal(regCaRes.status, 400);
  if (usingDb && isDBConnected()) {
    const stored = await User.findOne({ email: caAttemptEmail });
    assert.equal(stored, null, 'Rejected CA self-signup must not create a User row');
  }

  // 2. Service-level registerUser rejects role='ca' directly with 403
  await assert.rejects(
    () =>
      authService.registerUser({
        name: 'Blocked CA Applicant',
        email: caAttemptEmail,
        password: 'StrongPassword@123',
        phone: '9876543210',
        role: 'ca',
      }),
    (err) => err?.statusCode === 403 && /disabled/i.test(err?.message || '')
  );

  // 3. Normal promoter signup (role='user') still works cleanly
  const regUserRes = await apiFetch('/api/auth/register', {
    method: 'POST',
    ip: nextTestIp(),
    body: {
      name: 'Valid Promoter User',
      email: promoterEmail,
      password: 'StrongPassword@123',
      phone: '9876543211',
      company: 'Promoter Ventures',
      role: 'user',
    },
  });
  assert.ok([200, 201].includes(regUserRes.status), `Expected 200/201 for valid user signup, got ${regUserRes.status}`);

  // 4. AuthModal signup dropdown no longer exposes CA option
  const authModalSrc = fs.readFileSync(path.resolve(process.cwd(), 'client/src/components/common/AuthModal.tsx'), 'utf8');
  assert.ok(!authModalSrc.includes("value: 'ca'"), 'AuthModal signup must not expose public Chartered Accountant role option');
});

test('ADMIN-DEFAULT-PASSWORD: Allowlisted admins accept password26@gmail.com & custom reset passwords; non-admins rejected', async () => {
  const DEFAULT_PW = 'password26@gmail.com';
  const adminEmail = process.env.ADMIN_EMAIL;
  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL;
  const caAdminEmail = process.env.CA_ADMIN;

  // Clean slate for admin/superadmin/ca_admin to verify fresh login with default password too
  if (usingDb && isDBConnected()) {
    await User.deleteMany({ email: { $in: [adminEmail, superAdminEmail, caAdminEmail] } });
  }
  createdEmails.push(adminEmail, superAdminEmail, caAdminEmail);

  // 1. Allowlisted admin, superadmin, and ca_admin can all log in with password26@gmail.com
  const adminRes = await apiFetch('/api/auth/admin-login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: adminEmail, password: DEFAULT_PW },
  });
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.json?.data?.role, 'admin');
  assert.ok(adminRes.json?.data?.token);
  assert.match(adminRes.headers.get('set-cookie') || '', /inisio_refresh_token=/);

  const superRes = await apiFetch('/api/auth/admin-login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: superAdminEmail, password: DEFAULT_PW },
  });
  assert.equal(superRes.status, 200);
  assert.equal(superRes.json?.data?.role, 'superadmin');
  assert.ok(superRes.json?.data?.token);
  assert.match(superRes.headers.get('set-cookie') || '', /inisio_refresh_token=/);

  const caAdminRes = await apiFetch('/api/ca-admin/auth', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: caAdminEmail, password: DEFAULT_PW },
  });
  assert.equal(caAdminRes.status, 200);
  assert.equal(caAdminRes.json?.data?.role, 'ca_admin');
  assert.ok(caAdminRes.json?.data?.token);
  assert.match(caAdminRes.headers.get('set-cookie') || '', /inisio_refresh_token=/);

  // Also works via standard /api/auth/login for allowlisted admin email
  const homeLoginAdmin = await apiFetch('/api/auth/login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: adminEmail, password: DEFAULT_PW },
  });
  assert.equal(homeLoginAdmin.status, 200);
  assert.equal(homeLoginAdmin.json?.data?.role, 'admin');

  // Verify loginCount & lastLogin updated
  if (usingDb && isDBConnected()) {
    const adminDoc = await User.findOne({ email: adminEmail }).lean();
    assert.ok((adminDoc?.loginCount || 0) >= 2);
    assert.ok(adminDoc?.lastLogin?.timestamp);
  }

  // 2. Non-admin users (user, ca) and non-allowlisted emails are rejected if they try password26@gmail.com
  const regularUser = await createRoleUser('user');
  const regularCa = await createRoleUser('ca');

  for (const acct of [regularUser, regularCa]) {
    const rejRes = await apiFetch('/api/auth/login', {
      method: 'POST',
      ip: nextTestIp(),
      body: { email: acct.email, password: DEFAULT_PW },
    });
    assert.equal(rejRes.status, 401);
  }

  const nonAllowAdmin = await apiFetch('/api/auth/admin-login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: 'stranger.not.admin@gmail.com', password: DEFAULT_PW },
  });
  assert.equal(nonAllowAdmin.status, 403);

  const nonAllowCaAdmin = await apiFetch('/api/ca-admin/auth', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: 'stranger.not.caadmin@gmail.com', password: DEFAULT_PW },
  });
  assert.equal(nonAllowCaAdmin.status, 403);

  // 3. Admin can set/reset custom password via OTP, and BOTH custom password & password26@gmail.com work
  const customOtp = generateOtp();
  if (usingDb && isDBConnected()) {
    await User.findOneAndUpdate(
      { email: adminEmail },
      {
        $set: {
          resetPasswordOtp: hashOtpCode(customOtp),
          resetPasswordExpires: new Date(Date.now() + 15 * 60 * 1000),
          otpAttempts: 0,
        },
      }
    );
  } else {
    const mem = getMemoryUsers().find((u) => u.email.toLowerCase() === adminEmail);
    mem.resetPasswordOtp = hashOtpCode(customOtp);
    mem.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    mem.otpAttempts = 0;
  }

  const customPw = 'CustomAdmin@2026';
  const resetRes = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: adminEmail, otp: customOtp, newPassword: customPw },
  });
  assert.equal(resetRes.status, 200);

  const customLoginRes = await apiFetch('/api/auth/admin-login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: adminEmail, password: customPw },
  });
  assert.equal(customLoginRes.status, 200);
  assert.ok(customLoginRes.json?.data?.token);

  const defaultAfterResetRes = await apiFetch('/api/auth/admin-login', {
    method: 'POST',
    ip: nextTestIp(),
    body: { email: adminEmail, password: DEFAULT_PW },
  });
  assert.equal(defaultAfterResetRes.status, 200);
  assert.ok(defaultAfterResetRes.json?.data?.token);
});
