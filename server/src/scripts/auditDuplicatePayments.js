/**
 * Dry-run duplicate payment / membership audit script.
 * Does NOT modify or delete any database records.
 * Usage: node server/src/scripts/auditDuplicatePayments.js
 */
import dns from 'dns';
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {}
import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Payment from '../models/Payment.js';
import User from '../models/User.js';

dotenv.config({ path: path.resolve(process.cwd(), 'server/.env'), quiet: true });
dotenv.config({ quiet: true });

async function auditDuplicates() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.MONGO_URL;
  if (!uri) {
    console.error('MONGO_URI is required to run dry-run duplicate audit.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('[DRY-RUN] Connected to MongoDB. Scanning for duplicate payment/subscription records...');

  // 1. Duplicate non-empty paymentId values
  const dupPaymentIds = await Payment.aggregate([
    { $match: { paymentId: { $type: 'string', $gt: '' } } },
    { $group: { _id: '$paymentId', count: { $sum: 1 }, orderIds: { $push: '$orderId' } } },
    { $match: { count: { $gt: 1 } } },
  ]);

  // 2. Multiple captured payments for the same (userEmail, planId)
  const dupUserPlans = await Payment.aggregate([
    { $match: { status: 'captured', itemType: 'membership' } },
    {
      $group: {
        _id: { userEmail: '$userEmail', planId: '$planId' },
        count: { $sum: 1 },
        orders: { $push: { orderId: '$orderId', invoiceNumber: '$invoiceNumber', createdAt: '$createdAt' } },
      },
    },
    { $match: { count: { $gt: 1 } } },
  ]);

  // 3. Duplicate user emails (case-insensitive)
  const dupEmails = await User.aggregate([
    { $group: { _id: { $toLower: '$email' }, count: { $sum: 1 }, ids: { $push: '$_id' } } },
    { $match: { count: { $gt: 1 } } },
  ]);

  console.log(`[DRY-RUN] Duplicate paymentIds: ${dupPaymentIds.length}`, dupPaymentIds);
  console.log(`[DRY-RUN] Multiple captured membership orders for same user+plan: ${dupUserPlans.length}`, dupUserPlans);
  console.log(`[DRY-RUN] Duplicate user emails: ${dupEmails.length}`, dupEmails);
  console.log('[DRY-RUN] No records were modified or deleted.');

  await mongoose.connection.close();
}

auditDuplicates().catch((err) => {
  console.error('Audit failed:', err.message);
  process.exit(1);
});
