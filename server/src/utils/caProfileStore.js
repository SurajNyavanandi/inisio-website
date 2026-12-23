import crypto from 'crypto';
import CaProfile from '../models/CaProfile.js';
import User from '../models/User.js';
import { isDBConnected } from '../config/db.js';
import { renderClaimInvitationEmail, getClaimInvitationTemplate } from '../templates/claimInvitationEmail.js';
import { renderActivationConfirmationEmail, getActivationConfirmationTemplate } from '../templates/activationConfirmationEmail.js';
import { sendEmail } from './emailService.js';
import { recordAuditLog } from './auditLogService.js';
import { generateToken, generateRefreshToken, hashRefreshToken } from './generateToken.js';
import {
  memoryUsers,
  addMemoryUser,
  findMemoryUserByEmail,
  isAuthorizedAdminEmail,
  isAuthorizedCaAdminGmail,
  isCaAdminEmail,
} from './memoryUserStore.js';
import bcrypt from 'bcryptjs';
import Tesseract from 'tesseract.js';
import config from '../config/env.js';
import { escapeRegex } from '../validators/requestValidators.js';

// In-memory CA Profile Store (starts empty, populated strictly via Card Registration workflow)
export let memoryCaProfiles = [];

const parseCardFieldsFromText = (rawText = '', overrides = {}) => {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = rawText.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/) || rawText.match(/(?:\+?\d[\d\s\-()]{8,16}\d)/);
  const mbrMatch = rawText.match(/(?:FCA|ACA|M\.?\s*No\.?|Reg\.?\s*No\.?)[\s:\-#]*([A-Z0-9\-]{4,14})/i);
  const firmMatch = lines.find((l) => /(&\s*Co|Associates|Chartered\s*Accountants|LLP|Advisors|Consultants)/i.test(l));
  const nameMatch = lines.find(
    (l) =>
      !/^(\+?\d|email|e-mail|tel|mob|www\.|http)/i.test(l) &&
      !l.includes('@') &&
      l !== firmMatch
  );

  const states = [
    'Telangana', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'Gujarat',
    'Delhi', 'Uttar Pradesh', 'Rajasthan', 'West Bengal', 'Kerala',
    'Andhra Pradesh', 'Madhya Pradesh', 'Haryana', 'Punjab', 'Odisha', 'Bihar',
  ];
  const cities = [
    'Hyderabad', 'Mumbai', 'Pune', 'Bengaluru', 'Bangalore', 'Chennai',
    'Ahmedabad', 'Surat', 'New Delhi', 'Noida', 'Gurugram', 'Kolkata',
    'Jaipur', 'Indore', 'Kochi', 'Visakhapatnam', 'Vijayawada',
  ];

  const foundState = states.find((s) => new RegExp(`\\b${s}\\b`, 'i').test(rawText)) || '';
  const foundCity = cities.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(rawText)) || '';

  return {
    name: overrides.extractedName || nameMatch || '',
    firmName: overrides.extractedFirm || firmMatch || '',
    email: overrides.extractedEmail || (emailMatch ? emailMatch[0].toLowerCase() : ''),
    phone: overrides.extractedPhone || (phoneMatch ? phoneMatch[0].trim() : ''),
    membershipNumber: overrides.extractedMembershipNumber || (mbrMatch ? mbrMatch[0].trim() : ''),
    city: overrides.extractedCity || foundCity,
    state: overrides.extractedState || foundState,
  };
};

/**
 * Production OCR Extraction Service (Tesseract.js default + configurable Google Cloud Vision adapter)
 */
export const extractBusinessCardOcr = async (cardPayload = {}) => {
  const imageInput =
    cardPayload?.imageBase64 ||
    cardPayload?.imageDataUrl ||
    cardPayload?.image ||
    cardPayload?.filePath ||
    null;

  let ocrRawText = String(cardPayload?.rawText || cardPayload?.extractedText || '').trim();
  let confidenceScore = 0;

  if (imageInput) {
    if (config.ocr?.provider === 'google_vision' && config.ocr?.googleVisionApiKey) {
      const base64Content = String(imageInput).replace(/^data:image\/[a-zA-Z0-9+]+;base64,/, '');
      const visionResp = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(config.ocr.googleVisionApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [
              {
                image: { content: base64Content },
                features: [{ type: 'TEXT_DETECTION' }],
              },
            ],
          }),
        }
      );
      const visionJson = await visionResp.json().catch(() => ({}));
      const detectedText = visionJson?.responses?.[0]?.fullTextAnnotation?.text || '';
      if (detectedText) {
        ocrRawText = detectedText.trim();
        confidenceScore = 96;
      }
    } else {
      const imageSource =
        typeof imageInput === 'string' && !imageInput.startsWith('data:') && !imageInput.includes('/') && !imageInput.includes('\\')
          ? Buffer.from(imageInput, 'base64')
          : imageInput;
      const result = await Tesseract.recognize(imageSource, 'eng');
      ocrRawText = String(result?.data?.text || '').trim();
      confidenceScore = Number((result?.data?.confidence || 0).toFixed(1));
    }
  }

  if (!ocrRawText && !cardPayload?.extractedName && !cardPayload?.extractedEmail) {
    const err = new Error('Please upload a visiting card image (base64/data URL) or OCR text payload for extraction.');
    err.statusCode = 400;
    throw err;
  }

  const parsed = parseCardFieldsFromText(ocrRawText, cardPayload);
  return {
    ...parsed,
    ocrRawText,
    confidenceScore,
    provider: config.ocr?.provider === 'google_vision' && config.ocr?.googleVisionApiKey ? 'google_vision' : 'tesseract.js',
  };
};

// Backwards-compatible export alias for caAdminController
export const mockOcrExtractFromCard = extractBusinessCardOcr;

/**
 * Duplicate check for email, phone, or registration number (membershipNumber)
 */
export const checkDuplicateCa = async ({ email, phone, membershipNumber, excludeId = null }) => {
  const cleanEmail = (email || '').toLowerCase().trim();
  const cleanPhone = (phone || '').replace(/[\s-]/g, '').trim();
  const cleanReg = (membershipNumber || '').trim().toLowerCase();

  // 1. Check in MongoDB if connected
  if (isDBConnected()) {
    try {
      const orConditions = [];
      if (cleanEmail) orConditions.push({ email: cleanEmail });
      if (cleanPhone.length >= 8) {
        orConditions.push({ phone: { $regex: escapeRegex(cleanPhone.slice(-10)), $options: 'i' } });
      }
      if (cleanReg) {
        orConditions.push({ membershipNumber: { $regex: `^${escapeRegex(cleanReg)}$`, $options: 'i' } });
      }

      if (orConditions.length > 0) {
        const query = { $or: orConditions };
        if (excludeId) query._id = { $ne: excludeId };

        const existingInDb = await CaProfile.findOne(query);
        if (existingInDb) {
          let field = 'email';
          if (cleanReg && existingInDb.membershipNumber && existingInDb.membershipNumber.toLowerCase() === cleanReg) {
            field = 'registration number';
          } else if (cleanPhone && existingInDb.phone && existingInDb.phone.replace(/[\s-]/g, '').endsWith(cleanPhone.slice(-8))) {
            field = 'phone';
          }
          return {
            duplicate: true,
            field,
            existingProfile: existingInDb,
          };
        }
      }

      // Check User accounts by email
      if (cleanEmail) {
        const existingUser = await User.findOne({ email: cleanEmail });
        if (existingUser) {
          return {
            duplicate: true,
            field: 'email (Active Inisio User Account)',
            existingProfile: { name: existingUser.name, email: existingUser.email, role: existingUser.role },
          };
        }
      }
    } catch (e) {
      console.warn('MongoDB duplicate check error:', e.message);
    }
  }

  // 2. Check in memory
  const existingInMem = memoryCaProfiles.find((p) => {
    if (excludeId && String(p._id) === String(excludeId)) return false;
    const pEmail = (p.email || '').toLowerCase().trim();
    const pPhone = (p.phone || '').replace(/[\s-]/g, '').trim();
    const pReg = (p.membershipNumber || '').trim().toLowerCase();

    if (cleanEmail && pEmail === cleanEmail) return true;
    if (cleanPhone.length >= 8 && pPhone.endsWith(cleanPhone.slice(-8))) return true;
    if (cleanReg && pReg === cleanReg) return true;
    return false;
  });

  if (existingInMem) {
    let field = 'email';
    const pReg = (existingInMem.membershipNumber || '').trim().toLowerCase();
    if (cleanReg && pReg === cleanReg) {
      field = 'registration number';
    } else if (cleanPhone && (existingInMem.phone || '').replace(/[\s-]/g, '').endsWith(cleanPhone.slice(-8))) {
      field = 'phone';
    }
    return {
      duplicate: true,
      field,
      existingProfile: existingInMem,
    };
  }

  return { duplicate: false };
};

/**
 * Step 3: Create Pending Profile
 */
export const createPendingCaProfile = async (profileData) => {
  const cleanEmail = (profileData.email || '').toLowerCase().trim();
  const cleanPhone = (profileData.phone || '').trim();
  const cleanMembershipNumber = (profileData.membershipNumber || '').trim().toUpperCase();
  const sourceTag = (profileData.sourceTag || 'WOFA-2026').trim().toUpperCase();

  if (!cleanEmail || !cleanPhone) {
    const error = new Error('Consultant email and phone number are required.');
    error.statusCode = 400;
    throw error;
  }

  // Duplicate verification
  const dupCheck = await checkDuplicateCa({
    email: cleanEmail,
    phone: cleanPhone,
    membershipNumber: cleanMembershipNumber,
  });
  if (dupCheck.duplicate) {
    const error = new Error(`A profile with this ${dupCheck.field} is already registered in the system.`);
    error.statusCode = 409;
    error.duplicateDetails = dupCheck.existingProfile;
    throw error;
  }

  const claimToken = `clm_${crypto.randomBytes(16).toString('hex')}`;
  const claimExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days expiry

  const newRecord = {
    name: profileData.name || 'Financial Consultant',
    email: cleanEmail,
    phone: cleanPhone,
    firmName: profileData.firmName || 'Independent Consulting Practice',
    membershipNumber: cleanMembershipNumber,
    city: profileData.city || '',
    state: profileData.state || '',
    cardImageUrl: profileData.cardImageUrl || '',
    ocrRawText: profileData.ocrRawText || '',
    sourceTag: sourceTag,
    status: 'pending',
    claimToken,
    claimExpiresAt,
    notes: profileData.notes || '',
    createdAt: new Date(),
  };

  if (isDBConnected()) {
    try {
      const created = await CaProfile.create(newRecord);
      return created;
    } catch (e) {
      if (e?.name === 'ValidationError') {
        const msg = Object.values(e.errors || {})
          .map((err) => err.message)
          .filter(Boolean)
          .join(', ');
        const err = new Error(msg || 'Invalid Consultant profile input');
        err.statusCode = 400;
        throw err;
      }
      if (e?.code === 11000) {
        const err = new Error('A Consultant profile with these details already exists.');
        err.statusCode = 409;
        throw err;
      }
      throw e;
    }
  }

  if (!config.ALLOW_MEMORY_FALLBACK) {
    const error = new Error('Database unavailable while creating Consultant profile.');
    error.statusCode = 503;
    throw error;
  }

  const memoryRecord = {
    ...newRecord,
    _id: `caprof_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
  };
  memoryCaProfiles.unshift(memoryRecord);
  return memoryRecord;
};

/**
 * Fetch Profiles with source tag, status, search filtering, and pagination
 */
export const getCaProfiles = async ({ sourceTag, status, search, page = 1, limit = 50 } = {}) => {
  const parsedPage = parseInt(page, 10);
  const parsedLimit = parseInt(limit, 10);
  const safePage = Math.max(1, Number.isFinite(parsedPage) ? parsedPage : 1);
  const safeLimit = Math.min(200, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : 50));
  const skip = (safePage - 1) * safeLimit;

  if (isDBConnected()) {
    try {
      const filter = {};
      if (sourceTag && sourceTag !== 'ALL') {
        const cleanTag = escapeRegex(String(sourceTag).trim().slice(0, 80));
        filter.sourceTag = new RegExp(`^${cleanTag}$`, 'i');
      }
      if (status && status !== 'ALL') {
        filter.status = String(status).trim().toLowerCase();
      }
      if (search) {
        const s = escapeRegex(String(search).trim().slice(0, 120));
        filter.$or = [
          { name: { $regex: s, $options: 'i' } },
          { email: { $regex: s, $options: 'i' } },
          { firmName: { $regex: s, $options: 'i' } },
          { membershipNumber: { $regex: s, $options: 'i' } },
          { city: { $regex: s, $options: 'i' } },
          { sourceTag: { $regex: s, $options: 'i' } },
        ];
      }
      const [profiles, total] = await Promise.all([
        CaProfile.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
        CaProfile.countDocuments(filter),
      ]);
      return {
        profiles,
        items: profiles,
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      };
    } catch (e) {
      console.warn('MongoDB error in getCaProfiles:', e.message);
    }
  }

  // Fallback to memory
  const filtered = memoryCaProfiles.filter((p) => {
    if (sourceTag && sourceTag !== 'ALL' && (p.sourceTag || '').toUpperCase() !== String(sourceTag).toUpperCase()) {
      return false;
    }
    if (status && status !== 'ALL' && (p.status || '').toLowerCase() !== String(status).toLowerCase()) {
      return false;
    }
    if (search) {
      const s = String(search).toLowerCase();
      const match =
        (p.name || '').toLowerCase().includes(s) ||
        (p.email || '').toLowerCase().includes(s) ||
        (p.firmName || '').toLowerCase().includes(s) ||
        (p.membershipNumber || '').toLowerCase().includes(s) ||
        (p.city || '').toLowerCase().includes(s) ||
        (p.sourceTag || '').toLowerCase().includes(s);
      if (!match) return false;
    }
    return true;
  });
  const paged = filtered.slice(skip, skip + safeLimit);
  return {
    profiles: paged,
    items: paged,
    total: filtered.length,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(filtered.length / safeLimit)),
  };
};

/**
 * Update CA Profile (metadata or reject/revoke transition) with AuditLog recording
 */
export const updateCaProfileById = async (profileId, updates = {}, actor = null) => {
  let profile = null;
  if (isDBConnected()) {
    try {
      profile = await CaProfile.findById(profileId);
    } catch {
      profile = null;
    }
  } else {
    profile = memoryCaProfiles.find((p) => String(p._id) === String(profileId)) || null;
  }

  if (!profile) {
    const error = new Error('Consultant Profile not found');
    error.statusCode = 404;
    throw error;
  }

  const nextPhone = updates.phone !== undefined ? String(updates.phone || '').trim() : profile.phone;
  const nextReg =
    updates.membershipNumber !== undefined
      ? String(updates.membershipNumber || '').trim().toUpperCase()
      : profile.membershipNumber;

  if (updates.phone !== undefined || updates.membershipNumber !== undefined) {
    const dupCheck = await checkDuplicateCa({
      phone: nextPhone,
      membershipNumber: nextReg,
      excludeId: profile._id,
    });
    if (dupCheck.duplicate) {
      const error = new Error(`Another profile with this ${dupCheck.field} already exists.`);
      error.statusCode = 409;
      throw error;
    }
  }

  const snapshot = (p) => ({
    name: p.name || '',
    phone: p.phone || '',
    firmName: p.firmName || '',
    membershipNumber: p.membershipNumber || '',
    city: p.city || '',
    state: p.state || '',
    sourceTag: p.sourceTag || '',
    notes: p.notes || '',
    status: p.status || 'pending',
  });

  const before = snapshot(profile);

  if (updates.name !== undefined) profile.name = String(updates.name).trim();
  if (updates.phone !== undefined) profile.phone = nextPhone;
  if (updates.firmName !== undefined) profile.firmName = String(updates.firmName).trim();
  if (updates.membershipNumber !== undefined) profile.membershipNumber = nextReg;
  if (updates.city !== undefined) profile.city = String(updates.city).trim();
  if (updates.state !== undefined) profile.state = String(updates.state).trim();
  if (updates.sourceTag !== undefined) profile.sourceTag = String(updates.sourceTag).trim().toUpperCase();
  if (updates.notes !== undefined) profile.notes = String(updates.notes).trim();

  if (updates.status !== undefined) {
    const nextStatus = String(updates.status).trim().toLowerCase();
    profile.status = nextStatus;
    if (nextStatus === 'rejected' || nextStatus === 'revoked') {
      profile.claimToken = null;
      profile.claimExpiresAt = null;
      // If linked user exists and is a CA, suspend them and revoke tokens on revoke/reject
      const cleanEmail = String(profile.email || '').toLowerCase().trim();
      if (isDBConnected()) {
        const linkedUser = await User.findOne({
          $or: [...(profile.userId ? [{ _id: profile.userId }] : []), ...(cleanEmail ? [{ email: cleanEmail }] : [])],
          role: 'ca',
        });
        if (linkedUser) {
          linkedUser.status = 'Suspended';
          linkedUser.tokenVersion = Number(linkedUser.tokenVersion || 0) + 1;
          linkedUser.refreshTokens = [];
          await linkedUser.save().catch(() => {});
        }
      } else if (cleanEmail) {
        const memLinked = findMemoryUserByEmail(cleanEmail);
        if (memLinked && memLinked.role === 'ca') {
          memLinked.status = 'Suspended';
          memLinked.tokenVersion = Number(memLinked.tokenVersion || 0) + 1;
          memLinked.refreshTokens = [];
        }
      }
    }
  }

  if (typeof profile.save === 'function') {
    await profile.save();
  }

  const after = snapshot(profile);
  const statusChanged = before.status !== after.status;
  await recordAuditLog({
    action: statusChanged ? 'CA_PROFILE_STATUS_CHANGED' : 'CA_PROFILE_UPDATED',
    targetType: 'CaProfile',
    targetId: profile._id,
    targetEmail: profile.email,
    actor,
    before,
    after,
  });

  return profile;
};

/**
 * Step 4: Send Claim Invitation
 */
export const dispatchClaimInvitation = async (profileId, clientOrigin = '', { sendEmailFn = null } = {}) => {
  let profile = null;

  if (isDBConnected()) {
    try {
      profile = await CaProfile.findById(profileId);
    } catch (e) {
      console.warn('DB error fetching profile for claim:', e.message);
    }
  }

  if (!profile) {
    profile = memoryCaProfiles.find((p) => String(p._id) === String(profileId));
  }

  if (!profile) {
    const error = new Error('Consultant Profile not found');
    error.statusCode = 404;
    throw error;
  }

  if (String(profile.status || '').toLowerCase() === 'activated') {
    const error = new Error('This Consultant profile is already activated and cannot receive another claim invitation.');
    error.statusCode = 409;
    throw error;
  }

  // Generate a fresh unique token valid for 7 days
  const token = `clm_${crypto.randomBytes(16).toString('hex')}`;
  const expiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const baseUrl = (clientOrigin || process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const claimUrl = `${baseUrl}/?action=activate-ca&token=${token}`;

  const tpl = await getClaimInvitationTemplate();
  const emailPayload = renderClaimInvitationEmail(
    {
      name: profile.name,
      firmName: profile.firmName,
      email: profile.email,
      claimUrl,
      expiryDays: 7,
      sourceTag: profile.sourceTag,
    },
    tpl
  );

  const mailer = typeof sendEmailFn === 'function' ? sendEmailFn : sendEmail;
  let mailResult;
  try {
    mailResult = await mailer(
      {
        to: profile.email,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
      },
      { type: 'ca_claim_invitation' }
    );
  } catch (mailErr) {
    const error = new Error(mailErr?.message || 'Failed to dispatch claim invitation email.');
    error.statusCode = 502;
    throw error;
  }

  if (!mailResult || mailResult.success === false) {
    const error = new Error(mailResult?.error || 'Failed to dispatch claim invitation email.');
    error.statusCode = 502;
    throw error;
  }

  // Mark invited and save token ONLY after email delivery succeeds
  profile.claimToken = token;
  profile.claimExpiresAt = expiry;
  profile.status = 'invited';

  if (profile.save) {
    await profile.save();
  }

  return {
    success: true,
    message: `Claim invitation dispatched to ${profile.email}`,
    claimUrl,
    claimToken: token,
    expiresAt: expiry,
  };
};

/**
 * Step 5: Verify Claim Token
 */
export const verifyClaimToken = async (token) => {
  if (!token) {
    const error = new Error('Claim token is required');
    error.statusCode = 400;
    throw error;
  }

  let profile = null;
  if (isDBConnected()) {
    try {
      profile = await CaProfile.findOne({ claimToken: token });
    } catch (e) {
      console.warn('DB error in verifyClaimToken:', e.message);
    }
  }

  if (!profile) {
    profile = memoryCaProfiles.find((p) => p.claimToken === token);
  }

  if (!profile) {
    const error = new Error('Invalid claim link. The invitation token was not found.');
    error.statusCode = 404;
    throw error;
  }

  if (profile.status === 'activated') {
    const error = new Error('This Consultant profile has already been activated. Please sign in to the Consultant Desk.');
    error.statusCode = 410;
    throw error;
  }

  if (profile.claimExpiresAt && new Date() > new Date(profile.claimExpiresAt)) {
    const error = new Error('This claim invitation has expired. Please contact the administrator for a fresh invitation.');
    error.statusCode = 410;
    throw error;
  }

  return {
    valid: true,
    profile: {
      id: profile._id,
      name: profile.name,
      email: profile.email,
      phone: profile.phone,
      firmName: profile.firmName,
      membershipNumber: profile.membershipNumber,
      city: profile.city,
      state: profile.state,
      sourceTag: profile.sourceTag,
      status: profile.status,
    },
  };
};

/**
 * Step 5: Activate CA Profile & Provision User
 */
export const activateCaProfile = async ({ token, password, name, phone, firmName, city, state }) => {
  if (!token) {
    const error = new Error('Claim token is required');
    error.statusCode = 400;
    throw error;
  }
  if (!password || password.length < 8) {
    const error = new Error('Password must be at least 8 characters');
    error.statusCode = 400;
    throw error;
  }

  const { profile: verifiedInfo } = await verifyClaimToken(token);

  let profile = null;
  if (isDBConnected()) {
    try {
      profile = await CaProfile.findById(verifiedInfo.id);
    } catch (e) {}
  }
  if (!profile) {
    profile = memoryCaProfiles.find((p) => String(p._id) === String(verifiedInfo.id));
  }

  if (!profile) {
    const error = new Error('Profile not found for activation');
    error.statusCode = 404;
    throw error;
  }

  const cleanEmail = profile.email.toLowerCase().trim();
  const PROTECTED_ADMIN_ROLES = new Set(['admin', 'superadmin', 'ca_admin', 'admin1', 'admin2', 'admin3']);
  const SUSPENDED_STATUSES = new Set(['suspended', 'inactive', 'blocked']);

  if (
    isAuthorizedAdminEmail(cleanEmail) ||
    isAuthorizedCaAdminGmail(cleanEmail) ||
    isCaAdminEmail(cleanEmail)
  ) {
    const error = new Error('Administrative accounts cannot be activated or overwritten via a Consultant claim link.');
    error.statusCode = 403;
    throw error;
  }

  const assertActivationAccountAllowed = (existingAccount) => {
    if (!existingAccount) return;
    const existingRole = String(existingAccount.role || '').toLowerCase();
    const existingStatus = String(existingAccount.status || '').toLowerCase();
    if (PROTECTED_ADMIN_ROLES.has(existingRole)) {
      const error = new Error('Administrative accounts cannot be overwritten via a Consultant claim link.');
      error.statusCode = 403;
      throw error;
    }
    if (existingRole !== 'ca' && SUSPENDED_STATUSES.has(existingStatus)) {
      const error = new Error('Suspended non-Consultant accounts cannot be activated or overwritten via a Consultant claim link.');
      error.statusCode = 403;
      throw error;
    }
  };

  let createdUser = null;
  let memUser = findMemoryUserByEmail(cleanEmail);
  assertActivationAccountAllowed(memUser);

  if (isDBConnected()) {
    let dbUser = await User.findOne({ email: cleanEmail });
    assertActivationAccountAllowed(dbUser);

    if (!dbUser) {
      dbUser = await User.create({
        name: name || profile.name,
        email: cleanEmail,
        password: password, // Mongoose hashes via pre-save hook
        role: 'ca',
        company: firmName || profile.firmName,
        phone: phone || profile.phone,
        isVerified: true,
        status: 'Active',
        tokenVersion: 0,
        refreshTokens: [],
      });
    } else {
      dbUser.role = 'ca';
      dbUser.isVerified = true;
      dbUser.password = password;
      dbUser.tokenVersion = Number(dbUser.tokenVersion || 0) + 1;
      dbUser.refreshTokens = [];
      if (name || profile.name) dbUser.name = name || profile.name;
      if (firmName || profile.firmName) dbUser.company = firmName || profile.firmName;
      await dbUser.save();
    }
    profile.userId = dbUser._id;
    createdUser = dbUser;
  }

  // Update profile details & mark claim single-use only after account checks/creation succeed
  if (name) profile.name = name;
  if (phone) profile.phone = phone;
  if (firmName) profile.firmName = firmName;
  if (city) profile.city = city;
  if (state) profile.state = state;
  profile.status = 'activated';
  profile.activatedAt = new Date();
  profile.claimedAt = profile.claimedAt || new Date();
  profile.claimToken = null;
  profile.claimExpiresAt = null;
  if (typeof profile.save === 'function') {
    await profile.save();
  }

  // Also maintain in memory store
  const hashedPassword = await bcrypt.hash(password, config.BCRYPT_ROUNDS || 12);
  if (!memUser) {
    memUser = {
      _id: `user_${Date.now()}`,
      name: profile.name,
      email: cleanEmail,
      password: hashedPassword,
      role: 'ca',
      company: profile.firmName,
      phone: profile.phone,
      isVerified: true,
      tokenVersion: 0,
      refreshTokens: [],
      createdAt: new Date(),
    };
    addMemoryUser(memUser);
  } else {
    memUser.role = 'ca';
    memUser.isVerified = true;
    memUser.password = hashedPassword;
    memUser.tokenVersion = Number(memUser.tokenVersion || 0) + 1;
    memUser.refreshTokens = [];
    if (profile.name) memUser.name = profile.name;
  }

  // Issue active session pair directly so the client does not need a second /auth/login call
  const sessionSubject = createdUser || memUser;
  const sessionTokenVersion = Number(sessionSubject?.tokenVersion || 0);
  const sessionToken = generateToken({
    id: sessionSubject._id,
    email: cleanEmail,
    role: 'ca',
    name: profile.name,
    company: profile.firmName,
    phone: profile.phone,
    tokenVersion: sessionTokenVersion,
    isVerified: true,
  });
  const sessionRefreshToken = generateRefreshToken({
    id: sessionSubject._id,
    email: cleanEmail,
    tokenVersion: sessionTokenVersion,
  });
  const nowTs = new Date();
  const refreshExpires = new Date(nowTs.getTime() + 7 * 24 * 60 * 60 * 1000);
  const existingRefresh = Array.isArray(sessionSubject.refreshTokens) ? sessionSubject.refreshTokens : [];
  const nextRefresh = existingRefresh.filter((e) => e?.expiresAt && new Date(e.expiresAt) > nowTs).slice(-4);
  nextRefresh.push({ tokenHash: hashRefreshToken(sessionRefreshToken), expiresAt: refreshExpires, createdAt: nowTs });
  sessionSubject.refreshTokens = nextRefresh;
  if (typeof sessionSubject.save === 'function') {
    await sessionSubject.save().catch(() => {});
  }
  if (memUser && memUser !== sessionSubject) {
    memUser.refreshTokens = nextRefresh;
  }

  // Dispatch activation confirmation email via Resend
  const actTpl = await getActivationConfirmationTemplate();
  const baseAppUrl = (process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const confirmation = renderActivationConfirmationEmail(
    {
      name: profile.name,
      firmName: profile.firmName,
      email: profile.email,
      loginUrl: `${baseAppUrl}/ca-dashboard`,
      sourceTag: profile.sourceTag,
    },
    actTpl
  );

  sendEmail(
    {
      to: profile.email,
      subject: confirmation.subject,
      text: confirmation.text,
      html: confirmation.html,
    },
    { type: 'ca_activation_confirmation' }
  ).catch(() => {});

  return {
    success: true,
    message: 'Profile activated successfully! Your Consultant Audit Desk is now fully enabled.',
    token: sessionToken,
    refreshToken: sessionRefreshToken,
    user: {
      _id: sessionSubject._id,
      email: cleanEmail,
      role: 'ca',
      name: profile.name,
      company: profile.firmName,
      phone: profile.phone,
      isVerified: true,
      token: sessionToken,
    },
    profile: {
      id: profile._id,
      name: profile.name,
      email: profile.email,
      role: 'ca',
      status: 'activated',
    },
  };
};

/**
 * Reporting: Grouped counts of pending, claimed, and activated profiles grouped by source tag
 */
export const getProfileReportsBySourceTag = async () => {
  let allProfiles = [];

  if (isDBConnected()) {
    try {
      allProfiles = await CaProfile.find({}).lean();
    } catch (e) {
      console.warn('DB error in getProfileReportsBySourceTag:', e.message);
    }
  }

  if (allProfiles.length === 0) {
    allProfiles = memoryCaProfiles;
  }

  const grouped = {};

  for (const p of allProfiles) {
    const tag = (p.sourceTag || 'UNTAGGED').toUpperCase();
    if (!grouped[tag]) {
      grouped[tag] = {
        sourceTag: tag,
        total: 0,
        pending: 0,
        invited: 0,
        claimed: 0,
        activated: 0,
        conversionRate: 0,
      };
    }
    grouped[tag].total += 1;
    const st = (p.status || '').toLowerCase();
    if (st === 'pending') grouped[tag].pending += 1;
    else if (st === 'invited' || st === 'claimed') {
      grouped[tag].invited += 1;
      grouped[tag].claimed += 1;
    } else if (st === 'activated') grouped[tag].activated += 1;
  }

  // Calculate conversion rates
  const reportList = Object.values(grouped).map((item) => ({
    ...item,
    conversionRate: item.total > 0 ? Number(((item.activated / item.total) * 100).toFixed(1)) : 0,
  }));

  const totals = {
    totalProfiles: allProfiles.length,
    pending: allProfiles.filter((p) => (p.status || '').toLowerCase() === 'pending').length,
    invited: allProfiles.filter((p) => {
      const st = (p.status || '').toLowerCase();
      return st === 'invited' || st === 'claimed';
    }).length,
    claimed: allProfiles.filter((p) => {
      const st = (p.status || '').toLowerCase();
      return st === 'invited' || st === 'claimed';
    }).length,
    activated: allProfiles.filter((p) => (p.status || '').toLowerCase() === 'activated').length,
  };

  return {
    totals,
    bySourceTag: reportList,
  };
};

export default {
  extractBusinessCardOcr,
  mockOcrExtractFromCard,
  checkDuplicateCa,
  createPendingCaProfile,
  getCaProfiles,
  updateCaProfileById,
  dispatchClaimInvitation,
  verifyClaimToken,
  activateCaProfile,
  getProfileReportsBySourceTag,
};
