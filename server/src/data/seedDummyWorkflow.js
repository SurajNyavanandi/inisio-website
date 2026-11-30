import mongoose from 'mongoose';
import config from '../config/env.js';
import User from '../models/User.js';
import Project from '../models/Project.js';
import Assessment from '../models/Assessment.js';
import Lead from '../models/Lead.js';
import Document from '../models/Document.js';
import Payment from '../models/Payment.js';
import Consultation from '../models/Consultation.js';
import ContactEnquiry from '../models/ContactEnquiry.js';
import ContactMessage from '../models/ContactMessage.js';
import IntroductionRequest from '../models/IntroductionRequest.js';
import CaProfile from '../models/CaProfile.js';
import Notification from '../models/Notification.js';
import { seedDatabase } from './seedDatabase.js';

const DUMMY_TAG = 'INISIO_DUMMY_SEED_V1';

const DUMMY_EMAILS = {
  user: 'dummyuser@gmail.com',
  ca: 'dummyca@gmail.com',
  dpr: 'dummydpr@gmail.com',
  prosync: 'dummyprosync@gmail.com',
  enquiry: 'dummy.enquiry@gmail.com',
  caPending: 'dummyca.pending@gmail.com',
  caInvited: 'dummyca.invited@gmail.com',
  caClaimed: 'dummyca.claimed@gmail.com',
};

const DUMMY_CLIENT_PROJECT_IDS = [
  'INISIO-DUMMY-PRJ-01',
  'INISIO-DUMMY-PRJ-02',
  'INISIO-DUMMY-PRJ-03',
  'INISIO-DUMMY-PRJ-04',
];

const DUMMY_STORAGE_NAMES = [
  'dummy-seed-doc-company-kyc.pdf',
  'dummy-seed-doc-dpr-manufacturing.pdf',
  'dummy-seed-doc-cma-solar.xlsx',
];

const DUMMY_ORDER_IDS = ['order_dummy_inisio_001', 'order_dummy_inisio_002'];

const DUMMY_CA_SOURCE_TAG = 'DUMMY-SEED-2026';

function getMongoUriFromEnv() {
  const uri = (process.env.MONGO_URI || process.env.MONGODB_URI || process.env.MONGO_URL || '').trim();
  if (!uri || (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://'))) {
    throw new Error(
      'Missing valid MONGO_URI environment variable. Pass it at runtime, e.g. MONGO_URI="mongodb+srv://..." node Backend/data/seedDummyWorkflow.js --seed'
    );
  }
  return uri;
}

async function upsertUser({ name, email, role, company, phone, password, membershipPlanId, membershipTier, membershipStatus }) {
  let user = await User.findOne({ email }).select('+password');
  if (!user) {
    user = new User({
      name,
      email,
      password,
      role,
      company,
      phone,
      isVerified: true,
      passwordInitialized: true,
      membershipPlanId: membershipPlanId || 'free_plan',
      membershipTier: membershipTier || 'Free Plan',
      membershipStatus: membershipStatus || 'Free Plan',
    });
    await user.save();
    return { user, action: 'created' };
  }

  user.name = name;
  user.role = role;
  user.company = company;
  user.phone = phone;
  user.isVerified = true;
  user.passwordInitialized = true;
  if (membershipPlanId) user.membershipPlanId = membershipPlanId;
  if (membershipTier) user.membershipTier = membershipTier;
  if (membershipStatus) user.membershipStatus = membershipStatus;
  if (!(await user.matchPassword(password))) {
    user.password = password;
  }
  await user.save();
  return { user, action: 'updated' };
}

async function cleanupDummyWorkflow() {
  const dummyUserEmails = [DUMMY_EMAILS.user, DUMMY_EMAILS.ca, DUMMY_EMAILS.dpr, DUMMY_EMAILS.prosync];

  const [
    usersRes,
    projectsRes,
    assessmentsRes,
    leadsRes,
    docsRes,
    paymentsRes,
    consultsRes,
    enquiriesRes,
    messagesRes,
    introsRes,
    caProfilesRes,
    notifsRes,
  ] = await Promise.all([
    User.deleteMany({ email: { $in: dummyUserEmails } }),
    Project.deleteMany({
      $or: [
        { clientProjectId: { $in: DUMMY_CLIENT_PROJECT_IDS } },
        { email: { $in: [DUMMY_EMAILS.user, DUMMY_EMAILS.ca] } },
      ],
    }),
    Assessment.deleteMany({
      $or: [
        { clientProjectId: { $in: DUMMY_CLIENT_PROJECT_IDS } },
        { email: DUMMY_EMAILS.user },
      ],
    }),
    Lead.deleteMany({
      $or: [
        { clientProjectId: { $in: DUMMY_CLIENT_PROJECT_IDS } },
        { email: { $in: [DUMMY_EMAILS.user, DUMMY_EMAILS.ca] } },
      ],
    }),
    Document.deleteMany({ storageName: { $in: DUMMY_STORAGE_NAMES } }),
    Payment.deleteMany({ orderId: { $in: DUMMY_ORDER_IDS } }),
    Consultation.deleteMany({ email: { $in: [DUMMY_EMAILS.user, DUMMY_EMAILS.enquiry] } }),
    ContactEnquiry.deleteMany({ email: { $in: [DUMMY_EMAILS.user, DUMMY_EMAILS.enquiry] } }),
    ContactMessage.deleteMany({ email: { $in: [DUMMY_EMAILS.user, DUMMY_EMAILS.enquiry] } }),
    IntroductionRequest.deleteMany({
      $or: [
        { userEmail: DUMMY_EMAILS.user },
        { consultantEmail: DUMMY_EMAILS.ca },
        { projectId: { $in: DUMMY_CLIENT_PROJECT_IDS } },
      ],
    }),
    CaProfile.deleteMany({
      $or: [
        { sourceTag: DUMMY_CA_SOURCE_TAG },
        { email: { $in: [DUMMY_EMAILS.ca, DUMMY_EMAILS.caPending, DUMMY_EMAILS.caInvited, DUMMY_EMAILS.caClaimed] } },
      ],
    }),
    Notification.deleteMany({
      $or: [
        { 'metadata.dummySeedTag': DUMMY_TAG },
        { userEmail: { $in: dummyUserEmails } },
      ],
    }),
  ]);

  console.log('🧹 Dummy workflow cleanup summary:');
  console.log({
    usersDeleted: usersRes.deletedCount,
    projectsDeleted: projectsRes.deletedCount,
    assessmentsDeleted: assessmentsRes.deletedCount,
    leadsDeleted: leadsRes.deletedCount,
    documentsDeleted: docsRes.deletedCount,
    paymentsDeleted: paymentsRes.deletedCount,
    consultationsDeleted: consultsRes.deletedCount,
    contactEnquiriesDeleted: enquiriesRes.deletedCount,
    contactMessagesDeleted: messagesRes.deletedCount,
    introductionRequestsDeleted: introsRes.deletedCount,
    caProfilesDeleted: caProfilesRes.deletedCount,
    notificationsDeleted: notifsRes.deletedCount,
  });
}

async function seedDummyWorkflow() {
  const testPassword = (process.env.DUMMY_TEST_PASSWORD || '').trim();
  if (!testPassword || testPassword.length < 8) {
    throw new Error(
      'Missing DUMMY_TEST_PASSWORD env var (min 8 chars). Pass it at runtime, e.g. DUMMY_TEST_PASSWORD="<strong-test-pass>" node server/src/data/seedDummyWorkflow.js --seed'
    );
  }

  // Ensure public catalog collections exist cleanly
  await seedDatabase();

  // 1. Seed dummy accounts across User, CA, DPR, and Prosync portals
  const accountSpecs = [
    {
      name: 'Raghavendra Rao (Dummy Promoter)',
      email: DUMMY_EMAILS.user,
      role: 'user',
      company: 'Apex Greenfield Manufacturing Pvt Ltd',
      phone: '+91 98490 11223',
      password: testPassword,
      membershipPlanId: 'promoter_boost',
      membershipTier: 'Promoter Boost',
      membershipStatus: 'Active',
    },
    {
      name: 'CA Arjun Deshmukh (Dummy CA)',
      email: DUMMY_EMAILS.ca,
      role: 'ca',
      company: 'Deshmukh & Associates Chartered Accountants',
      phone: '+91 98490 22334',
      password: testPassword,
    },
    {
      name: 'Vikram Singhania (Dummy DPR Consultant)',
      email: DUMMY_EMAILS.dpr,
      role: 'dpr',
      company: 'Deccan TEV & DPR Engineering LLP',
      phone: '+91 98490 33445',
      password: testPassword,
    },
    {
      name: 'Meera Nair (Dummy ProSync Desk)',
      email: DUMMY_EMAILS.prosync,
      role: 'prosync',
      company: 'ProSync Debt Syndication Desk',
      phone: '+91 9951445544',
      password: testPassword,
    },
  ];

  const userResults = {};
  for (const spec of accountSpecs) {
    const { user, action } = await upsertUser(spec);
    userResults[spec.role] = user;
    console.log(`👤 User [${spec.role}] ${spec.email}: ${action}`);
  }

  const dummyUser = userResults.user;
  const dummyCa = userResults.ca;

  // 2. Seed 3 Projects owned by dummyuser@gmail.com (idempotent by clientProjectId)
  const projectPayloads = [
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-01',
      email: DUMMY_EMAILS.user,
      mobile: '9849011223',
      promoterName: 'Raghavendra Rao',
      projectName: 'Apex Precision Components Manufacturing Unit',
      industry: 'Manufacturing',
      location: 'Pune, Maharashtra',
      capexCr: 18.5,
      loanCr: 12.95,
      equityCr: 5.55,
      dscr: 1.72,
      feasibilityScore: 84,
      bankabilityRating: 'A',
      subsidyEligible: true,
      status: 'Pending Audit',
      caReviewNotes: 'Plant & machinery quotations uploaded; awaiting CA balance-sheet audit signoff.',
      assignedCA: DUMMY_EMAILS.ca,
      dprAssignedTo: DUMMY_EMAILS.dpr,
      consultationAssignedTo: DUMMY_EMAILS.prosync,
      documentsUploaded: true,
      checklistUploaded: true,
      checklistFileName: 'dummy-seed-doc-company-kyc.pdf',
      assignedBank: 'State Bank of India',
    },
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-02',
      email: DUMMY_EMAILS.user,
      mobile: '9849011223',
      promoterName: 'Raghavendra Rao',
      projectName: 'Deccan CleanGrid 5MW Solar Park',
      industry: 'Solar & Renewable Energy',
      location: 'Anantapur, Andhra Pradesh',
      capexCr: 24.0,
      loanCr: 18.0,
      equityCr: 6.0,
      dscr: 1.88,
      feasibilityScore: 90,
      bankabilityRating: 'A+',
      subsidyEligible: true,
      status: 'CA Approved',
      caReviewNotes: 'PPA term sheet & CMA sensitivity reviewed; cleared for IREDA / PSU consortium pitch.',
      assignedCA: DUMMY_EMAILS.ca,
      dprAssignedTo: DUMMY_EMAILS.dpr,
      consultationAssignedTo: DUMMY_EMAILS.prosync,
      documentsUploaded: true,
      assignedBank: 'IREDA',
    },
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-03',
      email: DUMMY_EMAILS.user,
      mobile: '9849011223',
      promoterName: 'Raghavendra Rao',
      projectName: 'Suryodaya Diagnostic & Imaging Wing',
      industry: 'Healthcare & Hospitals',
      location: 'Hyderabad, Telangana',
      capexCr: 9.8,
      loanCr: 6.86,
      equityCr: 2.94,
      dscr: 1.54,
      feasibilityScore: 76,
      bankabilityRating: 'B+',
      subsidyEligible: false,
      status: 'Draft',
      caReviewNotes: 'Preliminary assessment drafted by promoter; pending medical equipment quote upload.',
      assignedCA: '',
      dprAssignedTo: '',
      consultationAssignedTo: '',
      documentsUploaded: false,
    },
  ];

  const seededProjects = [];
  for (const p of projectPayloads) {
    const doc = await Project.findOneAndUpdate(
      { clientProjectId: p.clientProjectId },
      { $set: p },
      { upsert: true, new: true, runValidators: true }
    );
    seededProjects.push(doc);
  }

  // 3. Seed 3 Assessments tied to dummyuser@gmail.com
  const assessmentPayloads = [
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-01',
      promoterName: 'Raghavendra Rao',
      email: DUMMY_EMAILS.user,
      mobile: '9849011223',
      industry: 'Manufacturing',
      projectCostCr: 18.5,
      equityPercent: 30,
      landStatus: 'owned',
      collateralStatus: 'Industrial plot & factory shed',
      promoterExpYears: 9,
      locationState: 'Maharashtra',
      dprReady: true,
      targetBankType: 'PSU',
      feasibilityScore: 84,
      bankabilityGrade: 'A',
      maxLoanAmountCr: 12.95,
      dscrEstimate: 1.72,
      paybackYears: 4.8,
      keyRisks: ['Raw material price volatility'],
      strengthPoints: ['Owned MIDC land', 'Healthy 30% promoter equity margin'],
    },
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-02',
      promoterName: 'Raghavendra Rao',
      email: DUMMY_EMAILS.user,
      mobile: '9849011223',
      industry: 'Solar & Renewable Energy',
      projectCostCr: 24.0,
      equityPercent: 25,
      landStatus: 'leased',
      collateralStatus: 'Long-term PPA receivables & escrow',
      promoterExpYears: 11,
      locationState: 'Andhra Pradesh',
      dprReady: true,
      targetBankType: 'PSU',
      feasibilityScore: 90,
      bankabilityGrade: 'A+',
      maxLoanAmountCr: 18.0,
      dscrEstimate: 1.88,
      paybackYears: 5.2,
      keyRisks: ['Grid curtailment windows'],
      strengthPoints: ['25-year captive industrial PPA', 'Strong 1.88 indicative DSCR'],
    },
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-03',
      promoterName: 'Raghavendra Rao',
      email: DUMMY_EMAILS.user,
      mobile: '9849011223',
      industry: 'Healthcare & Hospitals',
      projectCostCr: 9.8,
      equityPercent: 30,
      landStatus: 'identified',
      collateralStatus: 'Commercial lease + promoter residential collateral',
      promoterExpYears: 6,
      locationState: 'Telangana',
      dprReady: false,
      targetBankType: 'Private',
      feasibilityScore: 76,
      bankabilityGrade: 'B+',
      maxLoanAmountCr: 6.86,
      dscrEstimate: 1.54,
      paybackYears: 5.6,
      keyRisks: ['Lease registration pending'],
      strengthPoints: ['High local outpatient demand in Madhapur'],
    },
  ];

  for (const a of assessmentPayloads) {
    await Assessment.findOneAndUpdate(
      { clientProjectId: a.clientProjectId },
      { $set: a },
      { upsert: true, new: true, runValidators: true }
    );
  }

  // 4. Seed 4 Leads spanning User, CA, DPR, Prosync, and Admin dashboards
  const leadPayloads = [
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-01',
      fullName: 'Raghavendra Rao',
      mobile: '9849011223',
      email: DUMMY_EMAILS.user,
      projectName: 'Apex Precision Components Manufacturing Unit',
      industry: 'Manufacturing',
      location: 'Pune, Maharashtra',
      totalCostCr: 18.5,
      loanRequiredCr: 12.95,
      feasibilityScore: 84,
      bankabilityRating: 'A',
      dscrEstimate: 1.72,
      source: 'Web Portal Submission',
      downloadedPDF: true,
      notes: `[${DUMMY_TAG}] DPR & CMA assigned to CA, DPR, and ProSync teams.`,
      promoterContribCr: 5.55,
      landStatus: 'Owned Industrial Plot',
      collateralStatus: 'Factory Land & Shed',
      promoterExp: '9 Years',
      status: 'DPR In Progress',
      assignedTeam: 'Pune Advisory Pod',
      assignedRole: 'ca',
      assignedCA: DUMMY_EMAILS.ca,
      dprAssignedTo: DUMMY_EMAILS.dpr,
      consultationAssignedTo: DUMMY_EMAILS.prosync,
      successProbability: 82,
    },
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-02',
      fullName: 'Raghavendra Rao',
      mobile: '9849011223',
      email: DUMMY_EMAILS.user,
      projectName: 'Deccan CleanGrid 5MW Solar Park',
      industry: 'Solar & Renewable Energy',
      location: 'Anantapur, Andhra Pradesh',
      totalCostCr: 24.0,
      loanRequiredCr: 18.0,
      feasibilityScore: 90,
      bankabilityRating: 'A+',
      dscrEstimate: 1.88,
      source: 'Web Portal Submission',
      downloadedPDF: true,
      notes: `[${DUMMY_TAG}] Ready for lender syndication via ProSync desk.`,
      promoterContribCr: 6.0,
      landStatus: '28-Year Lease',
      collateralStatus: 'PPA Escrow + Project Assets',
      promoterExp: '11 Years',
      status: 'CA Approved',
      assignedTeam: 'Green Energy Syndicate',
      assignedRole: 'prosync',
      assignedCA: DUMMY_EMAILS.ca,
      dprAssignedTo: DUMMY_EMAILS.dpr,
      consultationAssignedTo: DUMMY_EMAILS.prosync,
      successProbability: 90,
    },
    {
      userId: dummyUser._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-03',
      fullName: 'Raghavendra Rao',
      mobile: '9849011223',
      email: DUMMY_EMAILS.user,
      projectName: 'Suryodaya Diagnostic & Imaging Wing',
      industry: 'Healthcare & Hospitals',
      location: 'Hyderabad, Telangana',
      totalCostCr: 9.8,
      loanRequiredCr: 6.86,
      feasibilityScore: 76,
      bankabilityRating: 'B+',
      dscrEstimate: 1.54,
      source: 'Web Portal Submission',
      downloadedPDF: false,
      notes: `[${DUMMY_TAG}] Initial intake awaiting consultant review.`,
      promoterContribCr: 2.94,
      landStatus: 'Identified Commercial Space',
      collateralStatus: 'Collateral Under Verification',
      promoterExp: '6 Years',
      status: 'In Appraisal',
      successProbability: 74,
    },
    {
      userId: dummyCa._id,
      clientProjectId: 'INISIO-DUMMY-PRJ-04',
      fullName: 'CA Arjun Deshmukh (Client Mandate)',
      mobile: '9849022334',
      email: DUMMY_EMAILS.ca,
      projectName: 'Sahyadri Cold Chain & Agro Logistics Hub',
      industry: 'Logistics & Supply Chain',
      location: 'Nashik, Maharashtra',
      totalCostCr: 14.2,
      loanRequiredCr: 9.94,
      feasibilityScore: 81,
      bankabilityRating: 'A',
      dscrEstimate: 1.66,
      source: 'CA Own Lead',
      downloadedPDF: true,
      notes: `[${DUMMY_TAG}] CA-sourced cold chain lead routed for DPR & lender syndication.`,
      promoterContribCr: 4.26,
      landStatus: 'Owned Agri-Industrial Land',
      collateralStatus: 'Cold Storage Warehouse Mortgage',
      promoterExp: '8 Years',
      status: 'DPR Requested',
      assignedRole: 'ca',
      assignedCA: DUMMY_EMAILS.ca,
      dprAssignedTo: DUMMY_EMAILS.dpr,
      consultationAssignedTo: DUMMY_EMAILS.prosync,
      successProbability: 80,
    },
  ];

  const seededLeads = [];
  for (const l of leadPayloads) {
    const doc = await Lead.findOneAndUpdate(
      { clientProjectId: l.clientProjectId },
      { $set: l },
      { upsert: true, new: true, runValidators: true }
    );
    seededLeads.push(doc);
  }

  // 5. Seed Document metadata records linked to dummy projects & leads
  const docPayloads = [
    {
      projectId: seededProjects[0]._id,
      leadId: seededLeads[0]._id,
      userId: dummyUser._id,
      category: 'Company KYC',
      originalName: 'Apex_Incorporation_and_GST_KYC.pdf',
      storageName: DUMMY_STORAGE_NAMES[0],
      storageProvider: 'local',
      mimeType: 'application/pdf',
      size: 482190,
    },
    {
      projectId: seededProjects[0]._id,
      leadId: seededLeads[0]._id,
      userId: dummyUser._id,
      category: 'DPR',
      originalName: 'Apex_Precision_Preliminary_DPR_v1.pdf',
      storageName: DUMMY_STORAGE_NAMES[1],
      storageProvider: 'local',
      mimeType: 'application/pdf',
      size: 1420500,
    },
    {
      projectId: seededProjects[1]._id,
      leadId: seededLeads[1]._id,
      userId: dummyUser._id,
      category: 'Financial Model',
      originalName: 'Deccan_Solar_5MW_CMA_Model.xlsx',
      storageName: DUMMY_STORAGE_NAMES[2],
      storageProvider: 'local',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: 318420,
    },
  ];

  for (const d of docPayloads) {
    await Document.findOneAndUpdate(
      { storageName: d.storageName },
      { $set: d },
      { upsert: true, new: true, runValidators: true }
    );
  }

  // 6. Seed Payments
  const paymentPayloads = [
    {
      orderId: DUMMY_ORDER_IDS[0],
      paymentId: 'pay_dummy_inisio_001',
      userId: dummyUser._id,
      userEmail: DUMMY_EMAILS.user,
      userName: dummyUser.name,
      userPhone: '9849011223',
      amount: 899,
      baseAmount: 762,
      gstRate: 0.18,
      gstAmount: 137,
      amountPaise: 89900,
      planId: 'promoter_boost',
      consentAccepted: true,
      consentAcceptedAt: new Date(),
      currency: 'INR',
      status: 'captured',
      itemType: 'membership',
      itemId: 'promoter_boost',
      planName: 'Promoter Boost Membership Plan',
      billingCycle: 'quarterly',
      receipt: 'rcpt_dummy_inisio_001',
      invoiceNumber: 'INV-DUMMY-2026-001',
      paymentMethod: 'upi',
      notes: { dummySeedTag: DUMMY_TAG, label: 'Promoter Boost Test Seed' },
    },
    {
      orderId: DUMMY_ORDER_IDS[1],
      paymentId: '',
      userId: dummyUser._id,
      userEmail: DUMMY_EMAILS.user,
      userName: dummyUser.name,
      userPhone: '9849011223',
      amount: 499,
      baseAmount: 423,
      gstRate: 0.18,
      gstAmount: 76,
      amountPaise: 49900,
      planId: 'assessment_pack',
      consentAccepted: true,
      consentAcceptedAt: new Date(),
      currency: 'INR',
      status: 'created',
      itemType: 'assessment',
      itemId: 'assessment_pack',
      planName: 'Additional Greenfield Assessment Pack',
      billingCycle: 'one-time',
      receipt: 'rcpt_dummy_inisio_002',
      notes: { dummySeedTag: DUMMY_TAG, label: 'Assessment Pack Test Seed' },
    },
  ];

  for (const pay of paymentPayloads) {
    await Payment.findOneAndUpdate(
      { orderId: pay.orderId },
      { $set: pay },
      { upsert: true, new: true, runValidators: true }
    );
  }

  // 7. Seed Consultations, ContactEnquiries & ContactMessages
  await Consultation.findOneAndUpdate(
    { email: DUMMY_EMAILS.user, companyName: 'Apex Greenfield Manufacturing Pvt Ltd' },
    {
      $set: {
        fullName: 'Raghavendra Rao',
        email: DUMMY_EMAILS.user,
        phone: '+91 98490 11223',
        companyName: 'Apex Greenfield Manufacturing Pvt Ltd',
        industry: 'Manufacturing',
        projectCostCr: '18.5',
        preferredDate: '2026-12-05',
        preferredSlot: 'Morning (10:00 AM - 1:00 PM)',
        additionalNotes: `[${DUMMY_TAG}] Seeking term loan structuring & SBI syndication guidance.`,
        status: 'confirmed',
        assignedAdvisor: 'Meera Nair (ProSync)',
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  await Consultation.findOneAndUpdate(
    { email: DUMMY_EMAILS.enquiry, companyName: 'Deccan Agro Cold Storage LLP' },
    {
      $set: {
        fullName: 'Ananya Verma',
        email: DUMMY_EMAILS.enquiry,
        phone: '+91 98490 55667',
        companyName: 'Deccan Agro Cold Storage LLP',
        industry: 'Agriculture & Agri-Tech',
        projectCostCr: '12.0',
        preferredDate: '2026-12-08',
        preferredSlot: 'Afternoon (2:00 PM - 5:00 PM)',
        additionalNotes: `[${DUMMY_TAG}] Evaluating NABARD AIF subsidy + term debt mix.`,
        status: 'pending',
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  await ContactEnquiry.findOneAndUpdate(
    { email: DUMMY_EMAILS.user, subject: `[${DUMMY_TAG}] DPR & TEV Readiness Query` },
    {
      $set: {
        name: 'Raghavendra Rao',
        phone: '+91 98490 11223',
        email: DUMMY_EMAILS.user,
        company: 'Apex Greenfield Manufacturing Pvt Ltd',
        subject: `[${DUMMY_TAG}] DPR & TEV Readiness Query`,
        message: 'Looking for timeline estimate on TEV validation and PSU bank teaser review.',
        status: 'In Progress',
        assignedTo: 'ProSync Debt Advisory Desk',
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  await ContactMessage.findOneAndUpdate(
    { email: DUMMY_EMAILS.enquiry, subject: `[${DUMMY_TAG}] Lender Consortium Onboarding` },
    {
      $set: {
        fullName: 'Ananya Verma',
        email: DUMMY_EMAILS.enquiry,
        phone: '+91 98490 55667',
        subject: `[${DUMMY_TAG}] Lender Consortium Onboarding`,
        message: 'Would like a preliminary discussion on cold-chain term loan norms.',
        status: 'unread',
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  // 8. Seed IntroductionRequests (Promoter <-> CA & Promoter <-> ProSync)
  await IntroductionRequest.findOneAndUpdate(
    { userEmail: DUMMY_EMAILS.user, projectId: 'INISIO-DUMMY-PRJ-01', consultantEmail: DUMMY_EMAILS.ca },
    {
      $set: {
        userId: dummyUser._id,
        userEmail: DUMMY_EMAILS.user,
        promoterName: 'Raghavendra Rao',
        promoterPhone: '+91 98490 11223',
        projectId: 'INISIO-DUMMY-PRJ-01',
        projectName: 'Apex Precision Components Manufacturing Unit',
        projectLocation: 'Pune, Maharashtra',
        projectCostCr: '18.5 Cr',
        consultantId: String(dummyCa._id),
        consultantName: 'CA Arjun Deshmukh',
        consultantEmail: DUMMY_EMAILS.ca,
        consultantPhone: '+91 98490 22334',
        consultantCity: 'Pune',
        consultantState: 'Maharashtra',
        isProsync: false,
        serviceCategory: 'CMA & Financial Analysis',
        preferredDate: '2026-12-06',
        preferredSlot: '11:00 AM IST',
        notes: `[${DUMMY_TAG}] Promoter requested CA review of projected DSCR & CMA data.`,
        status: 'Contacted',
        consentToShareProjectData: true,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  await IntroductionRequest.findOneAndUpdate(
    { userEmail: DUMMY_EMAILS.user, projectId: 'INISIO-DUMMY-PRJ-02', isProsync: true },
    {
      $set: {
        userId: dummyUser._id,
        userEmail: DUMMY_EMAILS.user,
        promoterName: 'Raghavendra Rao',
        promoterPhone: '+91 98490 11223',
        projectId: 'INISIO-DUMMY-PRJ-02',
        projectName: 'Deccan CleanGrid 5MW Solar Park',
        projectLocation: 'Anantapur, Andhra Pradesh',
        projectCostCr: '24.0 Cr',
        consultantId: 'prosync-desk',
        consultantName: 'ProSync Debt Advisory Desk',
        consultantEmail: 'docs.1@prosyncindia.com',
        consultantPhone: '+91 9951445544',
        consultantCity: 'Hyderabad',
        consultantState: 'Telangana',
        isProsync: true,
        serviceCategory: 'Debt Syndication & Lender Consortium',
        preferredDate: '2026-12-07',
        preferredSlot: '03:00 PM IST',
        notes: `[${DUMMY_TAG}] Solar term loan syndication shortlist discussion.`,
        status: 'Discussion',
        consentToShareProjectData: true,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  // 9. Seed CaProfile records for CA Admin Dashboard ('activated', 'claimed', 'invited', 'pending')
  const caProfilePayloads = [
    {
      name: 'CA Arjun Deshmukh',
      email: DUMMY_EMAILS.ca,
      phone: '+91 98490 22334',
      firmName: 'Deshmukh & Associates Chartered Accountants',
      membershipNumber: '518401',
      city: 'Pune',
      state: 'Maharashtra',
      sourceTag: DUMMY_CA_SOURCE_TAG,
      status: 'activated',
      claimedAt: new Date(),
      activatedAt: new Date(),
      userId: dummyCa._id,
      notes: `[${DUMMY_TAG}] Active empaneled CA account linked to dummyca@gmail.com.`,
    },
    {
      name: 'CA Kavita Kulkarni',
      email: DUMMY_EMAILS.caClaimed,
      phone: '+91 98490 66778',
      firmName: 'Kulkarni Advisory & Co.',
      membershipNumber: '518402',
      city: 'Bengaluru',
      state: 'Karnataka',
      sourceTag: DUMMY_CA_SOURCE_TAG,
      status: 'claimed',
      claimedAt: new Date(),
      notes: `[${DUMMY_TAG}] Claimed CA profile awaiting CA Admin activation approval.`,
    },
    {
      name: 'CA Rajeshwar Reddy',
      email: DUMMY_EMAILS.caInvited,
      phone: '+91 98490 77889',
      firmName: 'Reddy & Partners Financial Advisory',
      membershipNumber: '518403',
      city: 'Hyderabad',
      state: 'Telangana',
      sourceTag: DUMMY_CA_SOURCE_TAG,
      status: 'invited',
      notes: `[${DUMMY_TAG}] Invited via claim link; awaiting CA onboarding completion.`,
    },
    {
      name: 'CA Sneha Iyer',
      email: DUMMY_EMAILS.caPending,
      phone: '+91 98490 88990',
      firmName: 'Iyer Capital Compliance LLP',
      membershipNumber: '518404',
      city: 'Chennai',
      state: 'Tamil Nadu',
      sourceTag: DUMMY_CA_SOURCE_TAG,
      status: 'pending',
      notes: `[${DUMMY_TAG}] Newly scanned visiting card profile in CA Admin queue.`,
    },
  ];

  for (const cap of caProfilePayloads) {
    await CaProfile.findOneAndUpdate(
      { email: cap.email },
      { $set: cap },
      { upsert: true, new: true, runValidators: true }
    );
  }

  // 10. Seed Notifications
  const notificationPayloads = [
    {
      type: 'ASSESSMENT_SUBMITTED',
      title: 'Project Assessment Completed',
      message: 'Apex Precision Components Manufacturing Unit scored 84/100 (Rating: A).',
      userEmail: DUMMY_EMAILS.user,
      userName: dummyUser.name,
      projectName: 'Apex Precision Components Manufacturing Unit',
      read: false,
      metadata: { dummySeedTag: DUMMY_TAG, key: 'notif-1' },
    },
    {
      type: 'CA_AUDIT_UPDATE',
      title: 'CA Audit Approved',
      message: 'CA Arjun Deshmukh marked Deccan CleanGrid 5MW Solar Park as CA Approved.',
      userEmail: DUMMY_EMAILS.ca,
      userName: dummyCa.name,
      projectName: 'Deccan CleanGrid 5MW Solar Park',
      read: false,
      metadata: { dummySeedTag: DUMMY_TAG, key: 'notif-2' },
    },
    {
      type: 'CONSULTATION_BOOKED',
      title: 'Consultation Confirmed',
      message: 'ProSync Debt Advisory confirmed slot for Apex Precision Components Manufacturing Unit.',
      userEmail: DUMMY_EMAILS.prosync,
      userName: 'Meera Nair',
      projectName: 'Apex Precision Components Manufacturing Unit',
      read: true,
      metadata: { dummySeedTag: DUMMY_TAG, key: 'notif-3' },
    },
  ];

  for (const n of notificationPayloads) {
    await Notification.findOneAndUpdate(
      { 'metadata.dummySeedTag': DUMMY_TAG, 'metadata.key': n.metadata.key },
      { $set: n },
      { upsert: true, new: true, runValidators: true }
    );
  }

  console.log('\n✅ Dummy workflow seeding complete!');
  console.log('Test password used for dummy portal accounts:', testPassword);
  console.log('Dummy portal accounts:');
  console.log(' - User Dashboard       :', DUMMY_EMAILS.user);
  console.log(' - CA Dashboard         :', DUMMY_EMAILS.ca);
  console.log(' - DPR Dashboard        :', DUMMY_EMAILS.dpr);
  console.log(' - ProSync Dashboard    :', DUMMY_EMAILS.prosync);
  console.log('Allowlisted Admin portals (validated strictly against env rules):');
  console.log(' - Admin Panel          :', config.ADMIN_EMAIL);
  console.log(' - Super Admin          :', config.SUPER_ADMIN_EMAIL);
  console.log(' - CA Admin Dashboard   :', config.CA_ADMIN_EMAIL);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isCleanup = args.has('--cleanup');
  const uri = getMongoUriFromEnv();

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log(`🔌 Connected to MongoDB database: ${mongoose.connection.name}`);

  try {
    if (isCleanup) {
      await cleanupDummyWorkflow();
    } else {
      await seedDummyWorkflow();
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('❌ seedDummyWorkflow failed:', err.message);
  process.exit(1);
});
