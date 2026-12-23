import { z } from 'zod';
import validator from 'validator';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { sendError } from '../utils/responseHandler.js';

/**
 * Escapes user input to safely use in regex queries without NoSQL injection
 */
export const escapeRegex = (string = '') => {
  return String(string).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

/**
 * Recursively strips MongoDB operator keys ($...) and prototype pollution keys from plain objects
 */
export const stripUnsafeKeys = (value) => {
  if (Array.isArray(value)) {
    return value.map(stripUnsafeKeys);
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      clean[k] = stripUnsafeKeys(v);
    }
    return clean;
  }
  return value;
};

/**
 * Middleware factory to validate req.body against a Zod schema
 */
export const validateSchema = (schema) => {
  return (req, res, next) => {
    const sanitizedBody = stripUnsafeKeys(req.body || {});
    const result = schema.safeParse(sanitizedBody);
    if (!result.success) {
      const issues = result.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`);
      return sendError(
        res,
        `Validation error: ${issues.join('; ')}`,
        400,
        result.error.format(),
        'VALIDATION_ERROR'
      );
    }
    req.body = result.data;
    next();
  };
};

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(100, 'Password must not exceed 100 characters')
  .refine((val) => /[A-Z]/.test(val), 'Password must include at least one uppercase letter')
  .refine((val) => /[a-z]/.test(val), 'Password must include at least one lowercase letter')
  .refine((val) => /\d/.test(val), 'Password must include at least one number')
  .refine((val) => /[^A-Za-z0-9]/.test(val), 'Password must include at least one special character');

const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((val) => validator.isEmail(val), 'Invalid email address');

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: normalizedEmailSchema,
    password: strongPasswordSchema,
    phone: z.string().optional(),
    company: z.string().max(150).optional(),
    role: z.enum(['user', 'dpr_consultant', 'prosync', 'promoter']).default('user').optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z.string().min(1, 'Password is required').max(100),
  })
  .strict();

export const adminLoginSchema = z
  .object({
    email: normalizedEmailSchema.refine((val) => /^[^\s@]+@gmail\.com$/i.test(val), 'Only valid @gmail.com addresses are permitted for admin access'),
    password: z.string().min(1, 'Password is required').max(100),
  })
  .strict();

export const otpVerifySchema = z
  .object({
    email: normalizedEmailSchema,
    otp: z.string().trim().refine((val) => validator.isNumeric(val, { no_symbols: true }) && val.length === 6, 'OTP must be exactly 6 digits'),
  })
  .strict();

export const emailOnlySchema = z
  .object({
    email: normalizedEmailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    email: normalizedEmailSchema,
    otp: z.string().trim().refine((val) => validator.isNumeric(val, { no_symbols: true }) && val.length === 6, 'OTP must be exactly 6 digits'),
    newPassword: strongPasswordSchema,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(100),
    newPassword: strongPasswordSchema,
  })
  .strict();

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().optional(),
    company: z.string().max(150).optional(),
    avatarUrl: z
      .string()
      .optional()
      .refine((val) => !val || validator.isURL(val, { protocols: ['https', 'http'], require_protocol: true }), 'Invalid avatar URL'),
  })
  .strict();

export const createOrderSchema = z
  .object({
    amount: z.coerce.number().positive('Payment amount must be greater than zero').max(10000000),
    currency: z.string().min(3).max(6).default('INR').optional(),
    userEmail: normalizedEmailSchema.optional().or(z.literal('')),
    userName: z.string().max(120).optional(),
    userPhone: z.string().max(24).optional(),
    itemType: z.string().max(60).optional(),
    itemId: z.string().max(100).optional(),
    planName: z.string().max(120).optional(),
    billingCycle: z.string().max(40).optional(),
    quantity: z.coerce.number().int().min(1).max(36).optional(),
  })
  .passthrough();

export const verifyPaymentSchema = z
  .object({
    razorpay_order_id: z.string().trim().min(1, 'Order ID is required').max(120),
    razorpay_payment_id: z.string().trim().min(1, 'Payment ID is required').max(120),
    razorpay_signature: z.string().max(256).optional(),
    userEmail: normalizedEmailSchema.optional().or(z.literal('')),
    planName: z.string().max(120).optional(),
    paymentMethod: z.string().max(60).optional(),
  })
  .passthrough();

export const caProfileCreateSchema = z
  .object({
    name: z.string().trim().min(2, 'Consultant name is required').max(120),
    email: normalizedEmailSchema,
    phone: z.string().trim().min(10, 'Phone number is required (10-digit Indian mobile)').max(30),
    firmName: z.string().max(160).optional(),
    membershipNumber: z
      .string()
      .trim()
      .max(60)
      .optional()
      .refine(
        (val) => !val || /^[A-Z0-9\-\/\s]{4,24}$/i.test(val),
        'Invalid membership number format (4-24 alphanumeric characters)'
      ),
    city: z.string().max(80).optional(),
    state: z.string().max(80).optional(),
    sourceTag: z.string().max(80).optional(),
  })
  .passthrough();

export const caProfileUpdateSchema = z
  .object({
    name: z.string().trim().min(2, 'Consultant name must be at least 2 characters').max(120).optional(),
    phone: z.string().trim().min(10, 'Valid 10-digit mobile number is required').max(30).optional(),
    firmName: z.string().trim().max(160).optional(),
    membershipNumber: z
      .string()
      .trim()
      .max(60)
      .optional()
      .refine(
        (val) => !val || /^[A-Z0-9\-\/\s]{4,24}$/i.test(val),
        'Invalid membership number format (4-24 alphanumeric characters)'
      ),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
    sourceTag: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(2000).optional(),
    status: z.enum(['pending', 'invited', 'claimed', 'activated', 'rejected', 'revoked']).optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, 'At least one field to update is required');

export const activateCaSchema = z
  .object({
    token: z.string().trim().min(10, 'Invalid activation token').max(256),
    password: strongPasswordSchema,
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().max(30).optional(),
    firmName: z.string().max(160).optional(),
    city: z.string().max(80).optional(),
  })
  .passthrough();

export const leadCreateSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Full name is required').max(150),
    email: normalizedEmailSchema,
    mobile: z.string().trim().min(10, 'Valid mobile number is required').max(24),
  })
  .passthrough();

export const userRoleUpdateSchema = z
  .object({
    role: z.enum(['user', 'ca', 'dpr', 'dpr_consultant', 'prosync', 'prosync_admin', 'admin', 'ca_admin', 'superadmin']),
  })
  .strict();

export const userStatusUpdateSchema = z
  .object({
    status: z.enum(['Active', 'Inactive', 'Suspended', 'Pending']),
  })
  .strict();

export const contactEnquirySchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    fullName: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(24).optional(),
    mobile: z.string().trim().max(24).optional(),
    email: normalizedEmailSchema,
    company: z.string().trim().max(150).optional(),
    companyName: z.string().trim().max(150).optional(),
    subject: z.string().trim().max(200).optional(),
    message: z.string().trim().max(4000).optional(),
    projectBrief: z.string().trim().max(4000).optional(),
    source: z.string().trim().max(100).optional(),
  })
  .refine((d) => Boolean(d.name || d.fullName), 'Full name is required')
  .refine((d) => Boolean(d.phone || d.mobile), 'Mobile number is required')
  .refine((d) => String(d.message || d.projectBrief || '').trim().length >= 5, 'Message must be at least 5 characters');

export const contactUpdateSchema = z
  .object({
    status: z.enum(['New', 'Contacted', 'In Progress', 'Closed', 'Spam', 'unread', 'read', 'replied']).optional(),
    notes: z.string().trim().max(2000).optional(),
    assignedTo: z.string().trim().max(120).optional(),
    isArchived: z.boolean().optional(),
  })
  .strict();

export const consultationCreateSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(120),
    phone: z.string().trim().min(10, 'Valid phone number is required').max(24),
    email: normalizedEmailSchema.optional().or(z.literal('')),
    companyName: z.string().trim().max(160).optional(),
    industry: z.string().trim().max(120).optional(),
    projectCostCr: z.union([z.string(), z.number()]).optional(),
    preferredDate: z.string().trim().max(40).optional(),
    preferredSlot: z.string().trim().max(80).optional(),
    additionalNotes: z.string().trim().max(2000).optional(),
    message: z.string().trim().max(2000).optional(),
  })
  .strict();

export const statusOnlySchema = z
  .object({
    status: z.string().trim().min(1, 'Status is required').max(80),
    feedback: z.string().trim().max(2000).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const introductionStatusUpdateSchema = z
  .object({
    status: z.string().trim().min(1, 'Status is required').max(80).optional(),
    feedback: z.string().trim().max(2000).optional(),
    notes: z.string().trim().max(2000).optional(),
    callCenterStatus: z.string().trim().max(300).optional(),
    whatsappSharedToConsultant: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.status !== undefined ||
      d.callCenterStatus !== undefined ||
      d.whatsappSharedToConsultant !== undefined ||
      d.feedback !== undefined ||
      d.notes !== undefined,
    'At least one introduction status or tracking field is required'
  );

export const introductionCreateSchema = z
  .object({
    projectId: z.string().trim().max(120).optional(),
    projectName: z.string().trim().max(200).optional(),
    projectLocation: z.string().trim().max(160).optional(),
    projectCostCr: z.union([z.string(), z.number()]).optional(),
    consultantId: z.string().trim().max(120).optional(),
    consultantName: z.string().trim().min(2, 'Consultant name is required').max(160),
    consultantEmail: normalizedEmailSchema.optional().or(z.literal('')),
    consultantPhone: z.string().trim().max(24).optional(),
    consultantCity: z.string().trim().max(100).optional(),
    consultantState: z.string().trim().max(100).optional(),
    isProsync: z.boolean().optional(),
    serviceCategory: z.string().trim().max(120).optional(),
    preferredDate: z.string().trim().max(40).optional(),
    preferredSlot: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(2000).optional(),
    promoterPhone: z.string().trim().max(24).optional(),
    consentToShareProjectData: z.boolean().optional(),
  })
  .strict();

export const projectCreateSchema = z
  .object({
    promoterName: z.string().trim().min(1, 'Promoter name is required').max(150),
    projectName: z.string().trim().min(1, 'Project name is required').max(200),
    industry: z.string().trim().min(1, 'Industry is required').max(120),
    capexCr: z.coerce.number().min(0).max(100000),
    loanCr: z.coerce.number().min(0).max(100000),
  })
  .passthrough();

export const visitorTrackSchema = z
  .object({
    sessionId: z.string().trim().max(100).optional(),
    path: z.string().trim().max(300).optional(),
    userEmail: normalizedEmailSchema.optional().or(z.literal('')),
  })
  .strict();

export const contentCreateSchema = z
  .object({
    title: z.string().trim().max(250).optional(),
    question: z.string().trim().max(300).optional(),
    label: z.string().trim().max(150).optional(),
    name: z.string().trim().max(150).optional(),
  })
  .passthrough()
  .refine(
    (d) => Boolean(d.title || d.question || d.label || d.name),
    'A valid title, question, label, or name is required'
  );

export const notificationCreateSchema = z
  .object({
    type: z.string().trim().max(60).optional(),
    title: z.string().trim().min(2, 'Title is required').max(180),
    message: z.string().trim().min(2, 'Message is required').max(1500),
    userEmail: normalizedEmailSchema.optional().or(z.literal('')),
    userName: z.string().trim().max(120).optional(),
    projectName: z.string().trim().max(200).optional(),
    metadata: z.record(z.unknown()).optional(),
  })
  .strict();

export const leadAssignSchema = z
  .object({
    assignedCA: z.string().trim().max(160).optional(),
    dprAssignedTo: z.string().trim().max(160).optional(),
    consultationAssignedTo: z.string().trim().max(160).optional(),
    assignedBank: z.string().trim().max(160).optional(),
  })
  .strict();

export const leadProgressSchema = z
  .object({
    assessmentCompleted: z.boolean().optional(),
    documentsUploaded: z.boolean().optional(),
    dprCompleted: z.boolean().optional(),
    bankApplicationSubmitted: z.boolean().optional(),
    isFunded: z.boolean().optional(),
  })
  .strict();

export const journeyActionSchema = z
  .object({
    action: z.enum(['update_milestone', 'add_milestone', 'switch_template']),
    milestoneId: z.string().trim().max(160).optional(),
    status: z.enum(['Not Started', 'In Progress', 'Completed', 'Delayed', 'Blocked', 'Not Applicable']).optional(),
    plannedStartDate: z.string().trim().max(40).optional(),
    plannedCompletionDate: z.string().trim().max(40).optional(),
    actualCompletionDate: z.string().trim().max(60).optional(),
    responsiblePerson: z.string().trim().max(160).optional(),
    assignedAdvisor: z.string().trim().max(160).optional(),
    notApplicableReason: z.string().trim().max(500).optional(),
    weight: z.coerce.number().min(0.1).max(20).optional(),
    newComment: z.string().trim().max(2000).optional(),
    supportingDocument: z
      .object({
        documentId: z.string().trim().max(160).optional(),
        fileName: z.string().trim().min(1).max(260),
        category: z.string().trim().max(100).optional(),
        fileUrl: z.string().trim().max(500).optional(),
      })
      .optional(),
    title: z.string().trim().max(220).optional(),
    description: z.string().trim().max(1200).optional(),
    stage: z.string().trim().max(120).optional(),
    industry: z.string().trim().max(160).optional(),
    projectType: z.string().trim().max(160).optional(),
    projectNature: z.enum(['Greenfield', 'Expansion']).optional(),
    location: z.string().trim().max(160).optional(),
    estimatedCostCr: z.coerce.number().min(0).max(100000).optional(),
    confirmChange: z.boolean().optional(),
    reason: z.string().trim().max(400).optional(),
  })
  .strict();

export const promoterFundAssistanceSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    email: normalizedEmailSchema.optional().or(z.literal('')),
    mobile: z.string().trim().max(24).optional(),
    phone: z.string().trim().max(24).optional(),
    projectName: z.string().trim().min(1, 'Project name is required').max(200),
    clientProjectId: z.string().trim().max(120).optional(),
    projectId: z.string().trim().max(120).optional(),
    leadId: z.string().trim().max(120).optional(),
    requiredAmountCr: z.union([z.string(), z.number()]).optional(),
    assistanceType: z.string().trim().max(180).optional(),
    notes: z.string().trim().max(2000).optional(),
    industry: z.string().trim().max(120).optional(),
    location: z.string().trim().max(160).optional(),
    totalCostCr: z.union([z.string(), z.number()]).optional(),
    loanRequiredCr: z.union([z.string(), z.number()]).optional(),
    promoterContribCr: z.union([z.string(), z.number()]).optional(),
    leadOwnerEmail: normalizedEmailSchema.optional().or(z.literal('')),
  })
  .strict();

export const assessmentEvaluateSchema = z
  .object({
    industry: z.string().trim().min(1, 'Industry is required').max(150),
    projectCostCr: z.coerce.number().finite().positive('Project cost must be greater than zero').max(100000),
    equityPercent: z.coerce.number().finite().min(0).max(100).optional(),
    promoterExpYears: z.coerce.number().finite().min(0).max(100).optional(),
    landStatus: z.string().trim().max(60).optional(),
    targetBankType: z.string().trim().max(60).optional(),
    email: normalizedEmailSchema.optional().or(z.literal('')),
  })
  .passthrough();

export const assessmentQuickCalcSchema = z
  .object({
    industry: z.string().trim().max(150).optional(),
    projectCostCr: z.coerce.number().finite().positive('Project cost must be greater than zero').max(100000).optional(),
    equityPercent: z.coerce.number().finite().min(0).max(100).optional(),
    promoterExpYears: z.coerce.number().finite().min(0).max(100).optional(),
    landStatus: z.string().trim().max(60).optional(),
    targetBankType: z.string().trim().max(60).optional(),
  })
  .passthrough();

export const leadUpdateSchema = z
  .object({
    fullName: z.string().trim().min(1).max(150).optional(),
    promoterName: z.string().trim().min(1).max(150).optional(),
    projectName: z.string().trim().min(1).max(200).optional(),
    industry: z.string().trim().max(150).optional(),
    location: z.string().trim().max(160).optional(),
    email: normalizedEmailSchema.optional().or(z.literal('')),
    mobile: z.string().trim().max(24).optional(),
    status: z.string().trim().min(1).max(80).optional(),
    capexCr: z.coerce.number().finite().min(0).max(100000).optional(),
    loanCr: z.coerce.number().finite().min(0).max(100000).optional(),
    equityCr: z.coerce.number().finite().min(0).max(100000).optional(),
    dscr: z.coerce.number().finite().min(0).max(100).optional(),
    feasibilityScore: z.coerce.number().finite().min(0).max(100).optional(),
    caReviewNotes: z.string().trim().max(4000).optional(),
    notes: z.string().trim().max(4000).optional(),
    assignedCA: z.string().trim().max(160).optional(),
    dprAssignedTo: z.string().trim().max(160).optional(),
    consultationAssignedTo: z.string().trim().max(160).optional(),
    assignedBank: z.string().trim().max(160).optional(),
  })
  .passthrough();

export const projectUpdateSchema = z
  .object({
    promoterName: z.string().trim().min(1).max(150).optional(),
    projectName: z.string().trim().min(1).max(200).optional(),
    industry: z.string().trim().max(150).optional(),
    location: z.string().trim().max(160).optional(),
    email: normalizedEmailSchema.optional().or(z.literal('')),
    mobile: z.string().trim().max(24).optional(),
    capexCr: z.coerce.number().finite().min(0).max(100000).optional(),
    loanCr: z.coerce.number().finite().min(0).max(100000).optional(),
    equityCr: z.coerce.number().finite().min(0).max(100000).optional(),
    dscr: z.coerce.number().finite().min(0).max(100).optional(),
    feasibilityScore: z.coerce.number().finite().min(0).max(100).optional(),
    status: z.string().trim().min(1).max(80).optional(),
    caReviewNotes: z.string().trim().max(4000).optional(),
  })
  .passthrough();

export const projectAuditSchema = z
  .object({
    status: z.string().trim().min(1).max(80).optional(),
    cmaAuditStatus: z.string().trim().min(1).max(80).optional(),
    bankabilityStatus: z.string().trim().min(1).max(80).optional(),
    caReviewNotes: z.string().trim().max(4000).optional(),
    assignedCA: z.string().trim().max(160).optional(),
    dscr: z.coerce.number().finite().min(0).max(100).optional(),
    debtEquityRatio: z.union([z.string().trim().max(40), z.coerce.number().finite().min(0).max(100)]).optional(),
  })
  .passthrough();

export const cardScanSchema = z
  .object({
    rawText: z.string().max(20000).optional(),
    ocrText: z.string().max(20000).optional(),
    imageDataUrl: z.string().max(1500000).optional(),
    name: z.string().trim().max(120).optional(),
    email: z.string().trim().max(160).optional(),
    phone: z.string().trim().max(30).optional(),
    firmName: z.string().trim().max(160).optional(),
    membershipNumber: z.string().trim().max(60).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
  })
  .passthrough();

export const caDuplicateCheckSchema = z
  .object({
    email: z.string().trim().max(160).optional().or(z.literal('')),
    phone: z.string().trim().max(30).optional().or(z.literal('')),
    membershipNumber: z.string().trim().max(60).optional().or(z.literal('')),
    excludeId: z.string().trim().max(120).optional().or(z.literal('')),
  })
  .strict();

export const emailTemplateUpdateSchema = z
  .object({
    subject: z.string().trim().min(2, 'Template subject is required').max(300),
    html: z.string().trim().min(5, 'Template HTML is required').max(50000),
    text: z.string().trim().max(20000).optional(),
  })
  .strict();

export const validateBody = (requiredFields = []) => {
  return (req, res, next) => {
    const missing = [];
    for (const field of requiredFields) {
      if (req.body[field] === undefined || req.body[field] === null || req.body[field] === '') {
        missing.push(field);
      }
    }

    if (missing.length > 0) {
      return sendError(
        res,
        `Missing required fields: ${missing.join(', ')}`,
        400,
        { missingFields: missing },
        'MISSING_FIELDS'
      );
    }

    next();
  };
};

export const validateIndianPhone = (field) => {
  return (req, res, next) => {
    const value = req.body[field];
    if (value === undefined || value === null || value === '') {
      return next();
    }

    const parsed = parsePhoneNumberFromString(String(value).trim(), 'IN');
    const clean = parsed?.nationalNumber || String(value).trim().replace(/\D/g, '').slice(-10);

    const dummyNumbers = new Set(['0123456789', '1234567890', '9876543210', '9848012345']);
    const isSequential =
      clean.length === 10 &&
      clean.split('').every((digit, index, digits) => {
        if (index === 0) return true;
        const difference = Number(digit) - Number(digits[index - 1]);
        return difference === 1 || difference === -1;
      });

    if (
      (parsed && !parsed.isValid()) ||
      clean.length !== 10 ||
      !/^[6-9]\d{9}$/.test(clean) ||
      /^(\d)\1{9}$/.test(clean) ||
      dummyNumbers.has(clean) ||
      isSequential
    ) {
      return sendError(res, `Please provide a valid 10-digit Indian mobile number for ${field}`, 400);
    }

    req.body[field] = parsed?.number || `+91${clean}`;
    next();
  };
};

export default {
  validateSchema,
  stripUnsafeKeys,
  escapeRegex,
  strongPasswordSchema,
  registerSchema,
  loginSchema,
  adminLoginSchema,
  otpVerifySchema,
  emailOnlySchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
  createOrderSchema,
  verifyPaymentSchema,
  caProfileCreateSchema,
  caProfileUpdateSchema,
  activateCaSchema,
  leadCreateSchema,
  userRoleUpdateSchema,
  userStatusUpdateSchema,
  contactEnquirySchema,
  contactUpdateSchema,
  consultationCreateSchema,
  statusOnlySchema,
  introductionStatusUpdateSchema,
  introductionCreateSchema,
  projectCreateSchema,
  visitorTrackSchema,
  contentCreateSchema,
  notificationCreateSchema,
  leadAssignSchema,
  leadProgressSchema,
  journeyActionSchema,
  promoterFundAssistanceSchema,
  assessmentEvaluateSchema,
  assessmentQuickCalcSchema,
  leadUpdateSchema,
  projectUpdateSchema,
  projectAuditSchema,
  cardScanSchema,
  caDuplicateCheckSchema,
  emailTemplateUpdateSchema,
  validateBody,
  validateIndianPhone,
};
