import crypto from 'crypto';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { getRazorpayConfig, getRazorpayInstance } from '../config/razorpay.js';
import { isDBConnected } from '../config/db.js';
import envConfig from '../config/env.js';
import {
  addMemoryPayment,
  updateMemoryPayment,
  getMemoryPayments,
  getMemoryPaymentsByUser,
  findMemoryPaymentByOrderId,
} from '../utils/memoryPaymentStore.js';
import { updateMemoryUser, findMemoryUserByEmail } from '../utils/memoryUserStore.js';
import {
  resolvePlanDefinition,
  calculatePlanPricing,
  evaluateMembershipTransition,
} from '../utils/membershipPlans.js';
import notificationService from './notificationService.js';
import { sendPaymentInvoiceEmail } from '../utils/emailService.js';

/**
 * Generate a unique sequential tax invoice number
 */
const generateInvoiceNumber = () => {
  const year = new Date().getFullYear();
  const randomSuffix = Math.floor(10000 + Math.random() * 90000);
  return `INV-INISIO-${year}-${randomSuffix}`;
};

/**
 * Create a new Razorpay order with GST separation and mandatory terms consent check
 */
export const createOrder = async ({
  amount,
  currency = 'INR',
  userEmail,
  userName = 'Promoter',
  userPhone = '',
  itemType = 'membership',
  itemId = '',
  planId = '',
  planName = 'Promoter Boost',
  billingCycle = 'quarterly',
  quantity = 1,
  consentAccepted = false,
  notes = {},
}) => {
  const cleanEmail = (userEmail || '').trim().toLowerCase();

  let baseAmount = Number(amount) || 0;
  let gstRate = 0;
  let gstAmount = 0;
  let totalPayableInr = baseAmount;
  let resolvedPlanId = planId || itemId || '';
  let resolvedPlanName = planName;
  let resolvedBillingCycle = billingCycle;
  let resolvedAudience = 'promoter';
  let resolvedQuantity = 1;
  let resolvedValidityDays = null;

  // Enforce authoritative server-side pricing and GST separation for memberships (Promoter & CA separated)
  if (itemType === 'membership') {
    if (!consentAccepted) {
      const error = new Error(
        'Please accept the Inisio Membership Terms and Conditions before proceeding to payment.'
      );
      error.statusCode = 400;
      throw error;
    }

    const pricing = calculatePlanPricing(planId || itemId || planName, { quantity });
    if (pricing.totalPayableInr <= 0) {
      const error = new Error('Selected plan is free and does not require checkout.');
      error.statusCode = 400;
      throw error;
    }

    resolvedPlanId = pricing.planId;
    resolvedPlanName = pricing.planName;
    resolvedBillingCycle = pricing.billingCycle;
    resolvedAudience = pricing.audience;
    resolvedQuantity = pricing.quantity || 1;
    resolvedValidityDays = pricing.validityDays || null;
    baseAmount = pricing.basePriceInr;
    gstRate = pricing.gstRate;
    gstAmount = pricing.gstAmountInr;
    totalPayableInr = pricing.totalPayableInr;

    // Enforce D2–D7 entitlement rules on the server before creating any order
    if (cleanEmail) {
      const existingUser = isDBConnected()
        ? await User.findOne({ email: cleanEmail })
            .select('membershipPlanId membershipTier membershipStatus membershipActivatedAt membershipExpiresAt')
            .lean()
            .catch(() => null)
        : findMemoryUserByEmail(cleanEmail);

      const targetPlan = resolvePlanDefinition(resolvedPlanId, resolvedAudience);
      const transition = evaluateMembershipTransition({ existingUser, targetPlan, now: new Date() });
      if (!transition.allowed) {
        const error = new Error(transition.reason);
        error.statusCode = 400;
        throw error;
      }
    }
  } else {
    const error = new Error('Unsupported payable item type. Only server-priced membership plans are permitted.');
    error.statusCode = 400;
    throw error;
  }

  const amountPaise = Math.round(totalPayableInr * 100);
  const receipt = `rcpt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const config = getRazorpayConfig();
  const razorpay = getRazorpayInstance();

  let razorpayOrderId = '';
  let orderData = null;

  // Detect live vs placeholder/dummy test keys cleanly
  const lowerKey = String(config.key_id || '').toLowerCase();
  const isDummyTestKey =
    !config.key_id ||
    lowerKey.includes('dummy') ||
    lowerKey.includes('placeholder') ||
    lowerKey.includes('xxxxxxxx');
  const isProd = envConfig.isProduction || process.env.NODE_ENV === 'production';

  // Reuse a recent (< 60s) uncaptured 'created' order for the same user & plan to prevent double-click duplicates
  if (cleanEmail && isDBConnected()) {
    const sixtySecondsAgo = new Date(Date.now() - 60 * 1000);
    const recentOpenOrder = await Payment.findOne({
      userEmail: cleanEmail,
      planId: resolvedPlanId,
      amountPaise,
      status: 'created',
      createdAt: { $gte: sixtySecondsAgo },
    })
      .sort({ createdAt: -1 })
      .lean()
      .catch(() => null);

    if (recentOpenOrder && recentOpenOrder.orderId) {
      return {
        orderId: recentOpenOrder.orderId,
        amount: recentOpenOrder.amountPaise,
        amountINR: recentOpenOrder.amount,
        baseAmount: recentOpenOrder.baseAmount,
        gstRate: recentOpenOrder.gstRate,
        gstAmount: recentOpenOrder.gstAmount,
        currency: recentOpenOrder.currency || 'INR',
        receipt: recentOpenOrder.receipt || '',
        keyId: config.key_id || '',
        isTestMode: config.isTestMode || isDummyTestKey,
        isSimulatedOrder: String(recentOpenOrder.orderId).startsWith('order_sim_'),
        planId: resolvedPlanId,
        planName: resolvedPlanName,
        billingCycle: resolvedBillingCycle,
        user: {
          name: userName,
          email: cleanEmail,
          phone: userPhone,
        },
      };
    }
  }

  if (razorpay && config.isConfigured && !isDummyTestKey) {
    try {
      const options = {
        amount: amountPaise,
        currency: currency.toUpperCase(),
        receipt,
        notes: {
          itemType,
          planId: resolvedPlanId,
          planName: resolvedPlanName,
          baseAmount,
          gstAmount,
          userEmail: cleanEmail,
          ...notes,
        },
        payment_capture: 1,
      };
      orderData = await razorpay.orders.create(options);
      razorpayOrderId = orderData.id;
    } catch (err) {
      console.error('Razorpay order creation failed:', err.message);
      throw err;
    }
  } else {
    if (isProd) {
      const error = new Error('Razorpay payment gateway is not configured for production transactions.');
      error.statusCode = 503;
      throw error;
    }
    razorpayOrderId = `order_sim_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  }

  const paymentRecordData = {
    orderId: razorpayOrderId,
    paymentId: '',
    signature: '',
    userEmail: cleanEmail,
    userName,
    userPhone,
    amount: totalPayableInr,
    baseAmount,
    gstRate,
    gstAmount,
    amountPaise,
    currency: currency.toUpperCase(),
    status: 'created',
    itemType,
    itemId: resolvedPlanId || itemId,
    planId: resolvedPlanId,
    planName: resolvedPlanName,
    billingCycle: resolvedBillingCycle,
    validityDays: resolvedValidityDays,
    consentAccepted: Boolean(consentAccepted),
    consentAcceptedAt: consentAccepted ? new Date() : null,
    receipt,
    notes: {
      ...notes,
      audience: resolvedAudience,
      quantity: resolvedQuantity,
      baseAmount,
      gstAmount,
      totalPayableInr,
      isTestMode: config.isTestMode || isDummyTestKey,
    },
    rawRazorpayResponse: orderData,
  };

  let savedPayment = null;

  if (isDBConnected()) {
    try {
      const user = await User.findOne({ email: cleanEmail });
      if (user) {
        paymentRecordData.userId = user._id;
      }
      savedPayment = await Payment.create(paymentRecordData);
    } catch (dbErr) {
      console.warn('DB error saving Payment, using in-memory store:', dbErr.message);
    }
  }

  if (!savedPayment) {
    savedPayment = addMemoryPayment({
      _id: `pay_mem_${Date.now()}`,
      ...paymentRecordData,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  return {
    orderId: razorpayOrderId,
    amount: amountPaise,
    amountINR: totalPayableInr,
    baseAmount,
    gstRate,
    gstAmount,
    currency: currency.toUpperCase(),
    receipt,
    keyId: config.key_id || '',
    isTestMode: config.isTestMode || isDummyTestKey,
    isSimulatedOrder: razorpayOrderId.startsWith('order_sim_'),
    planId: resolvedPlanId,
    planName: resolvedPlanName,
    billingCycle: resolvedBillingCycle,
    user: {
      name: userName,
      email: cleanEmail,
      phone: userPhone,
    },
  };
};

const timingSafeHexEqual = (a = '', b = '') => {
  const bufA = Buffer.from(String(a || '').trim().toLowerCase(), 'utf8');
  const bufB = Buffer.from(String(b || '').trim().toLowerCase(), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  try {
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
};

/**
 * Shared idempotent payment finalization + membership activation (used by verifyPayment and webhook)
 */
const finalizeCapturedPaymentAndActivateMembership = async ({
  orderId,
  paymentId,
  signature = '',
  userEmail = '',
  planId = '',
  planName = '',
  paymentMethod = 'Razorpay Gateway',
}) => {
  const now = new Date();
  let existingRecord = null;

  if (isDBConnected()) {
    existingRecord = await Payment.findOne({ orderId }).catch(() => null);
  } else {
    existingRecord = findMemoryPaymentByOrderId(orderId);
  }

  const cleanEmail = (userEmail || existingRecord?.userEmail || '').trim().toLowerCase();
  let alreadyCaptured = existingRecord?.status === 'captured' && Boolean(existingRecord?.invoiceNumber);
  const invoiceNumber = existingRecord?.invoiceNumber || generateInvoiceNumber();

  const updateFields = {
    paymentId: paymentId || existingRecord?.paymentId || '',
    signature: signature || existingRecord?.signature || '',
    status: 'captured',
    invoiceNumber,
    paymentMethod: paymentMethod || existingRecord?.paymentMethod || 'Razorpay Gateway',
    updatedAt: now,
  };

  let updatedRecord = existingRecord;
  if (!alreadyCaptured) {
    if (isDBConnected()) {
      try {
        const claimed = await Payment.findOneAndUpdate(
          { orderId, status: { $ne: 'captured' } },
          { $set: updateFields },
          { new: true }
        );
        if (claimed) {
          updatedRecord = claimed;
        } else {
          // Another concurrent request/webhook already captured this order
          const fresh = await Payment.findOne({ orderId }).catch(() => null);
          if (fresh?.status === 'captured') {
            updatedRecord = fresh;
            alreadyCaptured = true;
          }
        }
      } catch (err) {
        console.warn('DB error updating verified payment:', err.message);
      }
    }
    if (!updatedRecord || !isDBConnected()) {
      updatedRecord = updateMemoryPayment(orderId, updateFields) || updatedRecord;
    }
  }

  const resolvedPlan = resolvePlanDefinition(
    existingRecord?.planId ||
      updatedRecord?.planId ||
      planId ||
      existingRecord?.planName ||
      updatedRecord?.planName ||
      planName
  );
  let activatedAt = existingRecord?.updatedAt || now;
  let expiresAt =
    alreadyCaptured && existingRecord?.grantedExpiresAt !== undefined
      ? existingRecord.grantedExpiresAt
      : resolvedPlan.validityDays
        ? new Date(now.getTime() + resolvedPlan.validityDays * 86400000)
        : null;

  if (!alreadyCaptured && cleanEmail && resolvedPlan.id !== 'free_plan' && resolvedPlan.id !== 'ca_founding_free') {
    let existingUser = null;
    if (isDBConnected()) {
      existingUser = await User.findOne({ email: cleanEmail }).catch(() => null);
    } else {
      existingUser = findMemoryUserByEmail(cleanEmail);
    }

    const transition = evaluateMembershipTransition({ existingUser, targetPlan: resolvedPlan, now });
    activatedAt = transition.activatedAt || now;
    expiresAt = transition.expiresAt || expiresAt;

    const membershipFields = {
      membershipPlanId: resolvedPlan.id,
      membershipTier: resolvedPlan.name,
      membershipStatus: 'Active',
      membershipActivatedAt: activatedAt,
      membershipExpiresAt: expiresAt,
      autoRenew: false,
    };

    if (isDBConnected()) {
      try {
        const updateQuery = transition.historyEntry
          ? { $set: membershipFields, $push: { membershipHistory: transition.historyEntry } }
          : { $set: membershipFields };
        await User.findOneAndUpdate({ email: cleanEmail }, updateQuery);
        await Payment.updateOne({ orderId }, { $set: { grantedExpiresAt: expiresAt } }).catch(() => {});
      } catch (uErr) {
        console.warn('DB error activating user membership:', uErr.message);
      }
    }

    const prevHistory = Array.isArray(existingUser?.membershipHistory) ? existingUser.membershipHistory : [];
    updateMemoryPayment(orderId, { grantedExpiresAt: expiresAt });
    updateMemoryUser(cleanEmail, {
      ...membershipFields,
      ...(transition.historyEntry ? { membershipHistory: [...prevHistory, transition.historyEntry] } : {}),
    });

    notificationService.createNotification({
      type: 'MEMBERSHIP_ACTIVATED',
      title: `${resolvedPlan.name} Activated`,
      message: `${cleanEmail} activated ${resolvedPlan.name} (₹${updatedRecord?.amount || resolvedPlan.totalPayableInr}, Invoice ${invoiceNumber}).`,
      userEmail: cleanEmail,
    }).catch(() => {});
  }

  // Send minimalistic invoice email exactly once per captured payment (idempotent across verify + webhook)
  if (cleanEmail) {
    let shouldSendInvoiceEmail = false;
    if (isDBConnected()) {
      const emailClaim = await Payment.findOneAndUpdate(
        { orderId, status: 'captured', invoiceEmailSentAt: null },
        { $set: { invoiceEmailSentAt: new Date() } },
        { new: true }
      ).catch(() => null);
      shouldSendInvoiceEmail = Boolean(emailClaim);
    } else if (!updatedRecord?.invoiceEmailSentAt) {
      updateMemoryPayment(orderId, { invoiceEmailSentAt: new Date() });
      shouldSendInvoiceEmail = true;
    }

    if (shouldSendInvoiceEmail) {
      const finalInvoiceNo = updatedRecord?.invoiceNumber || invoiceNumber;
      const itemLabel =
        updatedRecord?.planName ||
        resolvedPlan?.name ||
        planName ||
        'Inisio Service';
      sendPaymentInvoiceEmail({
        to: cleanEmail,
        name: updatedRecord?.userName || 'Customer',
        invoiceNumber: finalInvoiceNo,
        planName: itemLabel,
        billingCycle: updatedRecord?.billingCycle || resolvedPlan?.billingCycle || '',
        baseAmount: updatedRecord?.baseAmount ?? resolvedPlan?.basePriceInr ?? 0,
        gstAmount: updatedRecord?.gstAmount ?? resolvedPlan?.gstAmountInr ?? 0,
        amount: updatedRecord?.amount ?? resolvedPlan?.totalPayableInr ?? 0,
        currency: updatedRecord?.currency || 'INR',
        paymentId: paymentId || updatedRecord?.paymentId || '',
        orderId,
        paidAt: updatedRecord?.updatedAt || now,
        expiresAt: updatedRecord?.grantedExpiresAt || expiresAt || null,
      })
        .then((res) => {
          if (res && res.success === false && isDBConnected()) {
            Payment.updateOne({ orderId }, { $set: { invoiceEmailSentAt: null } }).catch(() => {});
          }
        })
        .catch(() => {
          if (isDBConnected()) {
            Payment.updateOne({ orderId }, { $set: { invoiceEmailSentAt: null } }).catch(() => {});
          }
        });
    }
  }

  return {
    updatedRecord,
    resolvedPlan,
    cleanEmail,
    invoiceNumber,
    activatedAt,
    expiresAt,
    alreadyCaptured,
  };
};

/**
 * Verify Razorpay payment signature and activate membership ONLY after confirmed payment
 */
export const verifyPayment = async ({
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
  userEmail,
  planId,
  planName,
  paymentMethod = 'Razorpay Gateway',
  requester = null,
}) => {
  if (!razorpay_order_id) {
    const error = new Error('Razorpay Order ID is required for verification');
    error.statusCode = 400;
    throw error;
  }

  if (!razorpay_payment_id) {
    const error = new Error('Razorpay Payment ID is required for verification');
    error.statusCode = 400;
    throw error;
  }

  const config = getRazorpayConfig();
  const isProd = envConfig.isProduction || process.env.NODE_ENV === 'production';

  const existingOrder = isDBConnected()
    ? await Payment.findOne({ orderId: razorpay_order_id }).catch(() => null)
    : findMemoryPaymentByOrderId(razorpay_order_id);

  if (isProd && !existingOrder) {
    const error = new Error('Payment order record not found for verification');
    error.statusCode = 404;
    throw error;
  }

  if (existingOrder?.status === 'refunded') {
    const error = new Error('This payment has been refunded and cannot be activated.');
    error.statusCode = 400;
    throw error;
  }

  if (isDBConnected() && razorpay_payment_id) {
    const duplicatePayment = await Payment.findOne({
      paymentId: razorpay_payment_id,
      orderId: { $ne: razorpay_order_id },
      status: 'captured',
    })
      .select('_id orderId')
      .lean()
      .catch(() => null);
    if (duplicatePayment) {
      const error = new Error('This Razorpay payment ID has already been applied to another order.');
      error.statusCode = 409;
      throw error;
    }
  }

  const isPrivileged = ['admin', 'superadmin', 'admin1', 'admin2', 'admin3'].includes(requester?.role);
  if (
    requester?.email &&
    !isPrivileged &&
    existingOrder?.userEmail &&
    existingOrder.userEmail.toLowerCase() !== requester.email.toLowerCase()
  ) {
    const error = new Error('Access denied: This payment order belongs to another account');
    error.statusCode = 403;
    throw error;
  }

  const isLocalSimulatedOrder = !isProd && razorpay_order_id.startsWith('order_sim_') && config.isTestMode;
  let isSignatureValid = false;

  if (razorpay_signature && config.key_secret) {
    try {
      const expectedHmac = crypto
        .createHmac('sha256', config.key_secret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      isSignatureValid = timingSafeHexEqual(expectedHmac, razorpay_signature);
    } catch {
      isSignatureValid = false;
    }
  }

  // Only allow simulated test orders in explicit non-production test environments when key_secret is not configured cleanly or via explicit dev test signature
  if (!isSignatureValid && isLocalSimulatedOrder && !isProd && process.env.ALLOW_SIMULATED_PAYMENTS !== 'false') {
    const expectedSim = config.key_secret
      ? crypto.createHmac('sha256', config.key_secret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex')
      : '';
    if (timingSafeHexEqual(expectedSim, razorpay_signature) || String(razorpay_signature || '').startsWith('sim_sig_')) {
      isSignatureValid = true;
    }
  }

  if (!isSignatureValid) {
    const error = new Error('Invalid payment signature. Membership will not be activated.');
    error.statusCode = 400;
    throw error;
  }

  const {
    updatedRecord,
    resolvedPlan,
    cleanEmail,
    invoiceNumber,
    activatedAt,
    expiresAt,
  } = await finalizeCapturedPaymentAndActivateMembership({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature || '',
    userEmail,
    planId,
    planName,
    paymentMethod,
  });

  return {
    success: true,
    message: `${resolvedPlan.name} activated successfully!`,
    paymentId: razorpay_payment_id,
    orderId: razorpay_order_id,
    invoiceNumber,
    status: 'captured',
    planId: resolvedPlan.id,
    planName: resolvedPlan.name,
    baseAmount: updatedRecord?.baseAmount ?? resolvedPlan.basePriceInr,
    gstAmount: updatedRecord?.gstAmount ?? resolvedPlan.gstAmountInr,
    amount: updatedRecord?.amount ?? resolvedPlan.totalPayableInr,
    currency: updatedRecord?.currency || 'INR',
    activatedAt,
    expiresAt,
    receipt: updatedRecord?.receipt || '',
    userEmail: cleanEmail,
  };
};

/**
 * Retrieve transaction history for a user
 */
export const getUserPayments = async (userEmail) => {
  const cleanEmail = (userEmail || '').trim().toLowerCase();
  if (isDBConnected()) {
    try {
      const query = cleanEmail ? { userEmail: cleanEmail } : {};
      const payments = await Payment.find(query)
        .select('-rawRazorpayResponse -signature')
        .sort({ createdAt: -1 })
        .lean();
      if (payments && payments.length > 0) {
        return payments;
      }
    } catch (err) {
      console.warn('DB error in getUserPayments:', err.message);
    }
  }

  return cleanEmail ? getMemoryPaymentsByUser(cleanEmail) : getMemoryPayments();
};

/**
 * Get payment by ID or Order ID
 */
export const getPaymentDetails = async (identifier) => {
  if (!identifier) return null;
  if (isDBConnected()) {
    try {
      const payment = await Payment.findOne({
        $or: [{ orderId: identifier }, { paymentId: identifier }],
      })
        .select('-rawRazorpayResponse -signature')
        .lean();
      if (payment) return payment;
    } catch (err) {
      console.warn('DB error in getPaymentDetails:', err.message);
    }
  }

  return findMemoryPaymentByOrderId(identifier);
};

/**
 * Verify X-Razorpay-Signature against exact raw webhook payload and process payment.captured / payment.failed
 */
export const verifyAndProcessWebhook = async ({ rawBody, signature }) => {
  const config = getRazorpayConfig();
  if (!config.webhook_secret) {
    const err = new Error('Razorpay webhook secret is not configured.');
    err.statusCode = 500;
    throw err;
  }
  if (!signature) {
    const err = new Error('Missing X-Razorpay-Signature header.');
    err.statusCode = 400;
    throw err;
  }

  const rawBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}));

  const expectedSignature = crypto
    .createHmac('sha256', config.webhook_secret)
    .update(rawBuffer)
    .digest('hex');

  if (!timingSafeHexEqual(expectedSignature, signature)) {
    const err = new Error('Invalid webhook signature.');
    err.statusCode = 400;
    throw err;
  }

  let parsedBody = {};
  try {
    parsedBody = JSON.parse(rawBuffer.toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON webhook body.');
    err.statusCode = 400;
    throw err;
  }

  const event = parsedBody.event || '';
  const paymentEntity = parsedBody?.payload?.payment?.entity || null;

  if (event === 'payment.captured' && paymentEntity?.order_id) {
    await finalizeCapturedPaymentAndActivateMembership({
      orderId: paymentEntity.order_id,
      paymentId: paymentEntity.id || '',
      signature: String(signature),
      userEmail: paymentEntity.email || paymentEntity?.notes?.userEmail || '',
      planId: paymentEntity?.notes?.planId || '',
      planName: paymentEntity?.notes?.planName || '',
      paymentMethod: paymentEntity.method || 'Razorpay Webhook',
    });
  } else if (event === 'payment.authorized' && paymentEntity?.order_id) {
    const authFields = {
      status: 'attempted',
      paymentId: paymentEntity.id || '',
      updatedAt: new Date(),
    };
    if (isDBConnected()) {
      await Payment.findOneAndUpdate(
        { orderId: paymentEntity.order_id, status: 'created' },
        { $set: authFields }
      ).catch(() => {});
    } else {
      updateMemoryPayment(paymentEntity.order_id, authFields);
    }
  } else if (event === 'payment.failed' && paymentEntity?.order_id) {
    const failFields = {
      status: 'failed',
      paymentId: paymentEntity.id || '',
      errorDescription: paymentEntity.error_description || 'Payment failed',
      updatedAt: new Date(),
    };
    if (isDBConnected()) {
      await Payment.findOneAndUpdate(
        { orderId: paymentEntity.order_id, status: { $ne: 'captured' } },
        { $set: failFields }
      ).catch(() => {});
    } else {
      updateMemoryPayment(paymentEntity.order_id, failFields);
    }
  } else if ((event === 'payment.refunded' || event === 'refund.processed') && (paymentEntity?.order_id || paymentEntity?.id)) {
    const refundMatch = paymentEntity.order_id
      ? { orderId: paymentEntity.order_id }
      : { paymentId: paymentEntity.id };
    let refundedOrder = null;
    if (isDBConnected()) {
      refundedOrder = await Payment.findOneAndUpdate(
        refundMatch,
        { $set: { status: 'refunded', updatedAt: new Date() } },
        { new: true }
      ).catch(() => null);
    } else if (paymentEntity.order_id) {
      refundedOrder = updateMemoryPayment(paymentEntity.order_id, {
        status: 'refunded',
        updatedAt: new Date(),
      });
    }

    if (refundedOrder?.userEmail && refundedOrder?.planId) {
      const targetEmail = String(refundedOrder.userEmail).toLowerCase().trim();
      const refundedPlanDef = resolvePlanDefinition(refundedOrder.planId);
      const isCaPlan = refundedPlanDef?.audience === 'ca' || refundedOrder?.notes?.audience === 'ca';
      const revertFields = {
        membershipPlanId: isCaPlan ? 'ca_founding_free' : 'free_plan',
        membershipTier: isCaPlan ? 'Founding Consultant Offer (Free Plan)' : 'Free Plan',
        membershipStatus: 'Expired',
        membershipExpiresAt: null,
      };
      if (isDBConnected()) {
        await User.findOneAndUpdate(
          { email: targetEmail, membershipPlanId: refundedOrder.planId },
          {
            $set: revertFields,
          }
        ).catch(() => {});
      }
      updateMemoryUser(targetEmail, revertFields);
    }
  }

  return { status: 'ok', eventReceived: event };
};

export default {
  createOrder,
  verifyPayment,
  verifyAndProcessWebhook,
  getUserPayments,
  getPaymentDetails,
};
