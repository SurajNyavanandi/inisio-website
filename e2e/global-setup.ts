import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {}

dotenv.config({ path: path.resolve(process.cwd(), '.env.e2e'), override: true });

export default async function globalSetup() {
  const mongoUri = (process.env.MONGO_URI || '').trim();
  if (!mongoUri || !/\/inisio_e2e(\?|$)/.test(mongoUri)) {
    throw new Error('Refusing E2E setup: MONGO_URI must explicitly target the isolated inisio_e2e database.');
  }

  const requiredPasswords = [
    'E2E_CA1_PASSWORD',
    'E2E_CA2_PASSWORD',
    'E2E_ADMIN_PASSWORD',
    'E2E_SUPERADMIN_PASSWORD',
    'E2E_CA_ADMIN_PASSWORD',
    'E2E_CA_CLAIM_PASSWORD',
  ];
  for (const key of requiredPasswords) {
    if (!process.env[key]) {
      throw new Error(`Missing required E2E environment variable: ${key}`);
    }
  }

  const { default: User } = await import('../server/src/models/User.js');
  const { default: CaProfile } = await import('../server/src/models/CaProfile.js');
  const { default: Lead } = await import('../server/src/models/Lead.js');
  const { default: Project } = await import('../server/src/models/Project.js');
  const { default: DocumentModel } = await import('../server/src/models/Document.js');

  await mongoose.connect(mongoUri);
  try {
    await mongoose.connection.dropDatabase();
    await Promise.all([
      User.syncIndexes(),
      CaProfile.syncIndexes(),
      Lead.syncIndexes(),
      Project.syncIndexes(),
      DocumentModel.syncIndexes(),
    ]);

    const ca1Email = (process.env.E2E_CA1_EMAIL || 'e2e.ca1@inisio.test').toLowerCase().trim();
    const ca2Email = (process.env.E2E_CA2_EMAIL || 'e2e.ca2@inisio.test').toLowerCase().trim();
    const adminEmail = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
    const superAdminEmail = (process.env.SUPER_ADMIN_EMAIL || '').toLowerCase().trim();
    const caAdminEmail = (process.env.CA_ADMIN || '').toLowerCase().trim();
    const invitedEmail = (process.env.E2E_CA_CLAIM_EMAIL || 'e2e.invitedca@inisio.test').toLowerCase().trim();
    const claimToken = process.env.E2E_CA_CLAIM_TOKEN || 'clm_e2e_known_claim_token_2026';

    const ca1 = await User.create({
      name: 'CA Alpha One',
      email: ca1Email,
      password: process.env.E2E_CA1_PASSWORD,
      role: 'ca',
      company: 'Alpha CA Practice',
      phone: '9876500001',
      status: 'Active',
      isVerified: true,
      passwordInitialized: true,
      tokenVersion: 0,
      membershipPlanId: 'ca_founding_free',
      membershipTier: 'Founding CA Offer (Free Plan)',
      membershipStatus: 'Free Plan',
    });

    const ca2 = await User.create({
      name: 'CA Beta Two',
      email: ca2Email,
      password: process.env.E2E_CA2_PASSWORD,
      role: 'ca',
      company: 'Beta CA Practice',
      phone: '9876500002',
      status: 'Active',
      isVerified: true,
      passwordInitialized: true,
      tokenVersion: 0,
      membershipPlanId: 'ca_city_6m',
      membershipTier: 'CA Growth — 6 Months',
      membershipStatus: 'Active',
      membershipActivatedAt: new Date(),
      membershipExpiresAt: new Date(Date.now() + 180 * 86400000),
    });

    await User.create({
      name: 'E2E CA Admin',
      email: caAdminEmail,
      password: process.env.E2E_CA_ADMIN_PASSWORD,
      role: 'ca_admin',
      company: 'Inisio CA Network Administration',
      phone: '9876500010',
      status: 'Active',
      isVerified: true,
      passwordInitialized: true,
      tokenVersion: 0,
    });

    await User.create({
      name: 'E2E Admin',
      email: adminEmail,
      password: process.env.E2E_ADMIN_PASSWORD,
      role: 'admin',
      company: 'Inisio HQ Operations',
      phone: '9876500011',
      status: 'Active',
      isVerified: true,
      passwordInitialized: true,
      tokenVersion: 0,
    });

    await User.create({
      name: 'E2E SuperAdmin',
      email: superAdminEmail,
      password: process.env.E2E_SUPERADMIN_PASSWORD,
      role: 'superadmin',
      company: 'Inisio Executive Board',
      phone: '9876500012',
      status: 'Active',
      isVerified: true,
      passwordInitialized: true,
      tokenVersion: 0,
    });

    const invitedProfile = await CaProfile.create({
      name: 'CA Invited Partner',
      email: invitedEmail,
      phone: '9876500003',
      firmName: 'Invited & Co Chartered Accountants',
      membershipNumber: 'ICAI512345',
      city: 'Pune',
      state: 'Maharashtra',
      sourceTag: 'WOFA-2026',
      status: 'invited',
      claimToken,
      claimExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const ca1OwnLead = await Lead.create({
      userId: ca1._id,
      assignedCA: ca1Email,
      source: 'CA Practice',
      fullName: 'Vikram Solar Promoter',
      mobile: '9876511101',
      email: 'vikram.solar@example.com',
      projectName: 'CA1 Solar Mandate',
      industry: 'Solar Energy',
      location: 'Pune, Maharashtra',
      totalCostCr: 15,
      loanRequiredCr: 10,
      status: 'In Appraisal',
      assessmentCompleted: false,
      documentsUploaded: false,
    });

    await Lead.create({
      userId: ca1._id,
      source: 'Callback Request',
      fullName: 'Callback Promoter One',
      mobile: '9876511102',
      email: 'callback.promo@example.com',
      projectName: 'E2E Callback Lead',
      industry: 'Textiles',
      location: 'Delhi NCR',
      totalCostCr: 8,
      loanRequiredCr: 5,
      status: 'New',
    });

    await Lead.create({
      userId: ca1._id,
      source: 'Web Application',
      fullName: 'Application Promoter One',
      mobile: '9876511103',
      email: 'application.promo@example.com',
      projectName: 'E2E Application Lead',
      industry: 'Cold Chain & Logistics',
      location: 'Mumbai, Maharashtra',
      totalCostCr: 12,
      loanRequiredCr: 8,
      status: 'New',
    });

    const ca2Lead = await Lead.create({
      userId: ca2._id,
      assignedCA: ca2Email,
      source: 'CA Practice',
      fullName: 'Confidential Beta Client',
      mobile: '9876522201',
      email: 'beta.client@example.com',
      projectName: 'CA2 Confidential Lead',
      industry: 'EV Charging',
      location: 'Bengaluru, Karnataka',
      totalCostCr: 20,
      loanRequiredCr: 14,
      status: 'In Appraisal',
    });

    const ca2Project = await Project.create({
      userId: ca2._id,
      assignedCA: ca2Email,
      promoterName: 'Confidential Beta Client',
      projectName: 'CA2 Confidential Project',
      industry: 'EV Charging',
      location: 'Bengaluru, Karnataka',
      capexCr: 20,
      loanCr: 14,
      email: 'beta.client@example.com',
      mobile: '9876522201',
      status: 'Pending Audit',
    });

    const ca2Doc = await DocumentModel.create({
      leadId: ca2Lead._id,
      projectId: ca2Project._id,
      userId: ca2._id,
      category: 'Financial Model',
      originalName: 'ca2-secret.pdf',
      filename: 'ca2-secret.pdf',
      storageName: 'ca2-secret.pdf',
      storageProvider: 'local',
      mimeType: 'application/pdf',
      size: 1024,
    });

    fs.writeFileSync(
      path.resolve(process.cwd(), 'e2e/.seed-meta.json'),
      JSON.stringify(
        {
          ca1Id: String(ca1._id),
          ca1Email,
          ca2Id: String(ca2._id),
          ca2Email,
          ca1LeadId: String(ca1OwnLead._id),
          ca2LeadId: String(ca2Lead._id),
          ca2ProjectId: String(ca2Project._id),
          ca2DocId: String(ca2Doc._id),
          invitedProfileId: String(invitedProfile._id),
          invitedEmail,
          adminEmail,
          superAdminEmail,
          caAdminEmail,
        },
        null,
        2
      )
    );
  } finally {
    await mongoose.disconnect();
  }
}
