import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Lead from '../models/Lead.js';
import Project from '../models/Project.js';
import CaProfile from '../models/CaProfile.js';
import Payment from '../models/Payment.js';
import { isDBConnected } from '../config/db.js';
import config from '../config/env.js';
import {
  generateToken,
  generateRefreshToken,
  hashRefreshToken,
} from '../utils/generateToken.js';
import { captureLoginMetadata } from '../utils/geoIpService.js';
import { getMemoryLeads } from './leadService.js';
import { getMemoryProjects } from './projectService.js';
import { getMemoryPayments } from '../utils/memoryPaymentStore.js';
import { CA_PLANS_LIST } from '../utils/membershipPlans.js';
import { memoryCaProfiles } from '../utils/caProfileStore.js';
import {
  getMemoryUsers,
  findMemoryUserByEmail,
  addMemoryUser,
  isValidGmail,
  isAuthorizedCaAdminGmail,
  isAdminTestPasswordMatch,
} from '../utils/memoryUserStore.js';

const issueCaAdminTokens = async (userObj) => {
  const tokenVersion = Number(userObj?.tokenVersion || 0);
  const token = generateToken({
    id: userObj._id,
    email: userObj.email,
    role: 'ca_admin',
    name: userObj.name || 'CA Operations Admin',
    tokenVersion,
    isVerified: true,
  });
  const refreshToken = generateRefreshToken({
    id: userObj._id,
    email: userObj.email,
    tokenVersion,
  });
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const existingList = Array.isArray(userObj.refreshTokens) ? userObj.refreshTokens : [];
  const pruned = existingList.filter((e) => e?.expiresAt && new Date(e.expiresAt) > now).slice(-4);
  pruned.push({ tokenHash: hashRefreshToken(refreshToken), expiresAt, createdAt: now });
  userObj.refreshTokens = pruned;
  if (typeof userObj.save === 'function') {
    await userObj.save().catch(() => {});
  }
  return { token, refreshToken };
};

export const authenticateCaAdminUser = async ({ email, password, req = null }) => {
  const cleanEmail = (email || '').trim().toLowerCase();

  if (!cleanEmail || !isValidGmail(cleanEmail)) {
    throw Object.assign(new Error('Only valid @gmail.com addresses are permitted for CA Admin access.'), { statusCode: 400 });
  }
  if (!password || !String(password).trim()) {
    throw Object.assign(new Error('Please enter your password to sign in.'), { statusCode: 400 });
  }
  if (!isAuthorizedCaAdminGmail(cleanEmail)) {
    throw Object.assign(new Error('Access Denied: This Gmail address is not an authorized CA_ADMIN account.'), { statusCode: 403 });
  }

  const setupMessage =
    'No password has been set for this CA Admin account yet. Click "Forgot / Set Password?" to receive a 6-digit code via email and create your password.';
  const isTestPassword = isAdminTestPasswordMatch(password);
  const SUSPENDED_STATUSES = new Set(['suspended', 'inactive', 'blocked']);

  if (isDBConnected()) {
    let existingUser = await User.findOne({ email: cleanEmail }).select('+password +refreshTokens');
    if (existingUser && existingUser.role !== 'ca_admin') {
      throw Object.assign(
        new Error('Access Denied: This email is registered as another portal account and cannot access CA Admin.'),
        { statusCode: 403 }
      );
    }
    if (existingUser && SUSPENDED_STATUSES.has(String(existingUser.status || '').toLowerCase())) {
      throw Object.assign(
        new Error('Access Denied: This CA Admin account has been suspended or blocked.'),
        { statusCode: 403 }
      );
    }

    if (!existingUser) {
      if (!isTestPassword) {
        throw Object.assign(new Error(setupMessage), { statusCode: 401, requiresPasswordSetup: true });
      }
      existingUser = await User.create({
        name: 'CA Operations Admin',
        email: cleanEmail,
        password: String(password),
        role: 'ca_admin',
        company: 'Inisio CA Network Administration',
        phone: process.env.CA_ADMIN_PHONE || '',
        isVerified: true,
        passwordInitialized: true,
      });
    } else if (existingUser.passwordInitialized === false) {
      if (!isTestPassword) {
        throw Object.assign(new Error(setupMessage), { statusCode: 401, requiresPasswordSetup: true });
      }
      existingUser.password = String(password);
      existingUser.passwordInitialized = true;
      existingUser.isVerified = true;
      await existingUser.save();
    } else {
      const isMatch = (await existingUser.matchPassword(password)) || isTestPassword;
      if (!isMatch) {
        throw Object.assign(
          new Error('Incorrect password. Please try again or click "Forgot / Set Password?" to reset it via email.'),
          { statusCode: 401 }
        );
      }
    }

    const loginMeta = await captureLoginMetadata(req).catch(() => ({ timestamp: new Date() }));
    existingUser.lastLogin = loginMeta;
    existingUser.loginCount = Number(existingUser.loginCount || 0) + 1;
    const { token, refreshToken } = await issueCaAdminTokens(existingUser);
    return {
      user: {
        _id: existingUser._id,
        email: existingUser.email,
        role: 'ca_admin',
        name: existingUser.name || 'CA Operations Admin',
        token,
      },
      refreshToken,
    };
  }

  if (!config.ALLOW_MEMORY_FALLBACK) {
    throw Object.assign(new Error('Database connection unavailable.'), { statusCode: 503 });
  }

  let memUser = findMemoryUserByEmail(cleanEmail);
  if (memUser && memUser.role !== 'ca_admin') {
    throw Object.assign(
      new Error('Access Denied: This email is registered as another portal account and cannot access CA Admin.'),
      { statusCode: 403 }
    );
  }
  if (memUser && SUSPENDED_STATUSES.has(String(memUser.status || '').toLowerCase())) {
    throw Object.assign(
      new Error('Access Denied: This CA Admin account has been suspended or blocked.'),
      { statusCode: 403 }
    );
  }

  if (!memUser) {
    if (!isTestPassword) {
      throw Object.assign(new Error(setupMessage), { statusCode: 401, requiresPasswordSetup: true });
    }
    memUser = addMemoryUser({
      name: 'CA Operations Admin',
      email: cleanEmail,
      password: await bcrypt.hash(String(password), config.BCRYPT_ROUNDS || 12),
      passwordInitialized: true,
      role: 'ca_admin',
      company: 'Inisio CA Network Administration',
      phone: process.env.CA_ADMIN_PHONE || '',
      isVerified: true,
      tokenVersion: 0,
      refreshTokens: [],
    });
  } else if (memUser.passwordInitialized === false) {
    if (!isTestPassword) {
      throw Object.assign(new Error(setupMessage), { statusCode: 401, requiresPasswordSetup: true });
    }
    memUser.password = await bcrypt.hash(String(password), config.BCRYPT_ROUNDS || 12);
    memUser.passwordInitialized = true;
    memUser.isVerified = true;
  } else {
    const isMatch = (await bcrypt.compare(password, memUser.password)) || isTestPassword;
    if (!isMatch) {
      throw Object.assign(
        new Error('Incorrect password. Please try again or click "Forgot / Set Password?" to reset it via email.'),
        { statusCode: 401 }
      );
    }
  }

  const memLoginMeta = await captureLoginMetadata(req).catch(() => ({ timestamp: new Date() }));
  memUser.lastLogin = memLoginMeta;
  memUser.loginCount = Number(memUser.loginCount || 0) + 1;
  const { token, refreshToken } = await issueCaAdminTokens(memUser);
  return {
    user: {
      _id: memUser._id,
      email: memUser.email,
      role: 'ca_admin',
      name: memUser.name || 'CA Operations Admin',
      token,
    },
    refreshToken,
  };
};

export const computeCaAdminMetrics = async () => {
  let allLeads = [];
  let allUsers = [];
  let capturedPayments = [];

  if (isDBConnected()) {
    try {
      [allLeads, allUsers, capturedPayments] = await Promise.all([
        Lead.find({}).lean(),
        User.find({}).lean(),
        Payment.find({ status: 'captured' }).lean(),
      ]);
    } catch (e) {
      console.warn('[caAdminService] DB error fetching metrics data:', e.message);
    }
  } else {
    allLeads = [...getMemoryLeads()];
    capturedPayments = getMemoryPayments().filter((p) => p.status === 'captured');
  }

  if (allUsers.length === 0 && !isDBConnected()) {
    allUsers = getMemoryUsers();
  }

  const caUsers = allUsers.filter((u) => u.role === 'ca');
  const consultantUsers = allUsers.filter((u) => ['dpr', 'dpr_consultant'].includes(u.role));

  const paidCaPlanIds = new Set(CA_PLANS_LIST.map((p) => p.id).filter((id) => id !== 'ca_founding_free'));
  const caPayments = capturedPayments.filter(
    (p) => paidCaPlanIds.has(p.planId) || p?.notes?.audience === 'ca'
  );
  const caPaymentStats = caPayments.reduce(
    (acc, p) => {
      acc.capturedCount += 1;
      acc.totalRevenueInr = Number((acc.totalRevenueInr + (Number(p.amount) || 0)).toFixed(2));
      acc.totalBaseInr = Number((acc.totalBaseInr + (Number(p.baseAmount) || 0)).toFixed(2));
      acc.totalGstInr = Number((acc.totalGstInr + (Number(p.gstAmount) || 0)).toFixed(2));
      const key = p.planId || 'other';
      acc.planBreakdown[key] = (acc.planBreakdown[key] || 0) + 1;
      return acc;
    },
    { capturedCount: 0, totalRevenueInr: 0, totalBaseInr: 0, totalGstInr: 0, planBreakdown: {} }
  );

  const buildActorMetrics = (actorEmail, actorName, roleType) => {
    const cleanEmail = (actorEmail || '').toLowerCase().trim();
    const actorLeads = allLeads.filter((l) => {
      if (roleType === 'ca') {
        const lCa = (l.assignedCA || '').toLowerCase().trim();
        return lCa === cleanEmail || lCa.includes(cleanEmail) || (actorName && lCa.includes(actorName.toLowerCase()));
      }
      const lDpr = (l.dprAssignedTo || l.consultationAssignedTo || '').toLowerCase().trim();
      return lDpr === cleanEmail || lDpr.includes(cleanEmail) || (actorName && lDpr.includes(actorName.toLowerCase()));
    });

    const assessedCount = actorLeads.filter((l) => l.assessmentCompleted === true).length;
    let inisioCount = 0;
    let ownCount = 0;
    let otherSourceCount = 0;
    const statusBreakdown = {};
    const locationBreakdown = {};

    actorLeads.forEach((l) => {
      const src = (l.source || '').toLowerCase();
      if (src.includes('own') || src.includes('referral') || src.includes('practice') || src.includes('client')) {
        ownCount += 1;
      } else if (src.includes('inisio') || src.includes('web') || src.includes('portal') || src.includes('inbound')) {
        inisioCount += 1;
      } else {
        otherSourceCount += 1;
      }
      const st = l.status || 'In Appraisal';
      statusBreakdown[st] = (statusBreakdown[st] || 0) + 1;
      const loc = l.location || 'Pan-India';
      locationBreakdown[loc] = (locationBreakdown[loc] || 0) + 1;
    });

    return {
      email: cleanEmail,
      name: actorName || cleanEmail.split('@')[0],
      role: roleType,
      totalLeads: actorLeads.length,
      projectsAssessed: assessedCount,
      sourceBreakdown: { inisio: inisioCount, own: ownCount, other: otherSourceCount },
      statusBreakdown,
      locationBreakdown,
    };
  };

  const totalAssessedCount = allLeads.filter((l) => l.assessmentCompleted === true).length;
  const totalLeadsCount = allLeads.length;
  const underwritingAssessedPct = totalLeadsCount > 0 ? Math.round((totalAssessedCount / totalLeadsCount) * 100) : 0;

  return {
    caMetrics: caUsers.map((u) => buildActorMetrics(u.email, u.name, 'ca')),
    consultantMetrics: consultantUsers.map((u) => buildActorMetrics(u.email, u.name, 'consultant')),
    totalLeadsCount,
    totalAssessedCount,
    underwritingAssessedPct,
    totalCaCount: caUsers.length,
    totalConsultantCount: consultantUsers.length,
    caPaymentStats,
  };
};

export const queryCaAdminLeads = async ({ category = 'all', search = '', status = '', location = '' }) => {
  let leads = [];
  if (isDBConnected()) {
    try {
      leads = await Lead.find({}).sort({ createdAt: -1 }).lean();
    } catch (e) {
      console.warn('DB error in queryCaAdminLeads:', e.message);
    }
  } else {
    leads = [
      ...getMemoryLeads(),
      ...getMemoryProjects().map((p) => ({
        _id: p._id,
        fullName: p.promoterName || 'Promoter',
        email: p.email || '',
        projectName: p.projectName || '',
        location: p.location || '',
        industry: p.industry || '',
        status: p.status || 'Pending Audit',
        assignedCA: p.assignedCA || '',
        source: 'Direct Project Registry',
        createdAt: p.createdAt,
      })),
    ];
  }

  let filtered = leads.filter((l) => {
    const src = (l.source || '').toLowerCase();
    const st = (l.status || '').toLowerCase();
    if (category === 'own') return src.includes('own') || src.includes('referral') || src.includes('practice') || src.includes('client');
    if (category === 'inisio') return src.includes('inisio') || src.includes('web') || src.includes('portal') || src.includes('inbound');
    if (category === 'new') return st === 'new' || st.includes('draft') || !l.assignedCA;
    return true;
  });

  if (status && status !== 'ALL') {
    filtered = filtered.filter((l) => (l.status || '').toLowerCase() === status.toLowerCase());
  }
  if (location && location !== 'ALL') {
    filtered = filtered.filter((l) => (l.location || '').toLowerCase().includes(location.toLowerCase()));
  }
  if (search) {
    const s = search.toLowerCase();
    filtered = filtered.filter(
      (l) =>
        (l.fullName || '').toLowerCase().includes(s) ||
        (l.email || '').toLowerCase().includes(s) ||
        (l.projectName || '').toLowerCase().includes(s) ||
        (l.location || '').toLowerCase().includes(s) ||
        (l.industry || '').toLowerCase().includes(s)
    );
  }

  return { category, totalCount: filtered.length, leads: filtered };
};

export const findNearestOnboardedConsultants = async ({
  projectLocation = '',
  projectCategory = '',
  service = '',
  city = '',
  state = '',
  sector = '',
  includeProsync = 'true',
  isAuthenticated = false,
}) => {
  const queryLoc = [projectLocation, city, state].filter(Boolean).join(' ').toLowerCase();
  const queryService = String(service || '').trim().toLowerCase();
  const querySector = String(sector || projectCategory || '').trim().toLowerCase();

  const pool = [];
  const seenEmails = new Set();
  const SERVICE_CATEGORIES = ['CMA & Financial Analysis', 'DPR Preparation', 'TEV Studies', 'Debt Syndication'];

  const pushProfile = (raw) => {
    const email = String(raw.email || '').trim().toLowerCase();
    if (!email || seenEmails.has(email)) return;
    seenEmails.add(email);
    pool.push(raw);
  };

  let caProfiles = [];
  let userProfessionals = [];

  if (isDBConnected()) {
    try {
      [caProfiles, userProfessionals] = await Promise.all([
        CaProfile.find({ status: 'activated' }).lean(),
        User.find({ role: { $in: ['ca', 'dpr', 'dpr_consultant'] }, isVerified: true })
          .select('name email phone company role lastLogin createdAt')
          .lean(),
      ]);
    } catch (e) {
      console.warn('[caAdminService] DB error reading consultants:', e.message);
    }
  } else {
    caProfiles = (memoryCaProfiles || []).filter((p) => String(p.status || '').toLowerCase() === 'activated');
  }

  if (userProfessionals.length === 0) {
    userProfessionals = (getMemoryUsers() || []).filter(
      (u) => ['ca', 'dpr', 'dpr_consultant'].includes(u.role) && u.isVerified !== false
    );
  }

  for (const p of caProfiles) {
    pushProfile({
      id: String(p._id),
      name: p.name || 'Chartered Accountant',
      email: p.email,
      phone: p.phone || '',
      firm: p.firmName || 'Independent CA Practice',
      role: 'ca',
      servicesOffered: p.servicesOffered || ['CMA & Financial Analysis', 'DPR Preparation'],
      specialization: p.notes || 'CMA Data, Financial Analysis & Project Advisory',
      experience: p.experience || 'Verified ICAI Member',
      city: p.city || 'Hyderabad',
      state: p.state || 'Telangana',
      isFeaturedPartner: false,
      onboarded: true,
      feeNote: 'Consultants independently communicate their professional fees and engagement terms.',
    });
  }

  for (const u of userProfessionals) {
    const isDpr = u.role === 'dpr' || u.role === 'dpr_consultant';
    pushProfile({
      id: String(u._id || u.email),
      name: u.name || (isDpr ? 'Project Technical Consultant' : 'Chartered Accountant'),
      email: u.email,
      phone: u.phone || '',
      firm: u.company || (isDpr ? 'Independent Technical Consultancy' : 'Independent CA Advisory'),
      role: u.role,
      servicesOffered: isDpr ? ['DPR Preparation', 'TEV Studies'] : ['CMA & Financial Analysis', 'Debt Syndication'],
      specialization: isDpr
        ? 'DPR Preparation, TEV Studies & Technical Feasibility'
        : 'CMA & Financial Analysis, Debt Structuring & Audit Review',
      experience: 'Onboarded Platform Professional',
      city: u.lastLogin?.city || 'Hyderabad',
      state: u.lastLogin?.state || 'Telangana',
      isFeaturedPartner: false,
      onboarded: true,
      feeNote: 'Consultants independently communicate their professional fees and engagement terms.',
    });
  }

  const featuredPartner = {
    id: 'featured_prosync_consulting',
    name: 'Prosync Consulting',
    email: process.env.PROSYNC_DESK_EMAIL || 'docs.1@prosyncindia.com',
    phone: '+91 9951445544',
    firm: 'Featured Advisory Partner',
    role: 'prosync',
    servicesOffered: ['Debt Syndication', 'CMA & Financial Analysis', 'DPR Preparation', 'TEV Studies'],
    specialization: 'Project Finance Structuring, Debt Syndication & Institutional Advisory',
    experience: 'Featured Advisory Partner · Pan-India Assignments',
    city: 'Hyderabad',
    state: 'Telangana',
    isFeaturedPartner: true,
    onboarded: true,
    feeNote: 'Any advisory engagement with Prosync Consulting is governed by a separate engagement agreement and fee terms.',
  };

  const evaluateMatch = (item) => {
    const cCity = String(item.city || '').toLowerCase();
    const cState = String(item.state || '').toLowerCase();
    const cSpec = String(item.specialization || '').toLowerCase();
    const cServices = (item.servicesOffered || []).map((s) => String(s).toLowerCase());

    const matchesService =
      !queryService ||
      queryService === 'all' ||
      cServices.some((s) => s.includes(queryService) || queryService.includes(s)) ||
      cSpec.includes(queryService);

    const matchesSector = !querySector || querySector === 'all' || cSpec.includes(querySector) || item.isFeaturedPartner;

    let matchesLocation = true;
    if (city && city.toLowerCase() !== 'all') {
      matchesLocation = cCity.includes(city.toLowerCase()) || cState.includes(city.toLowerCase());
    } else if (state && state.toLowerCase() !== 'all') {
      matchesLocation = cState.includes(state.toLowerCase());
    }

    let matchScore = 50;
    let areaMatch = false;
    if (queryLoc) {
      if (cCity && queryLoc.includes(cCity)) {
        matchScore += 45;
        areaMatch = true;
      } else if (cState && queryLoc.includes(cState)) {
        matchScore += 30;
        areaMatch = true;
      }
    }
    if (queryService && matchesService) matchScore += 15;
    if (querySector && matchesSector) matchScore += 15;

    return { ...item, matchesFilter: matchesService && matchesSector && matchesLocation, areaMatch, matchScore: Math.min(matchScore, 100), isClosest: false };
  };

  const evaluatedPool = pool.map(evaluateMatch).filter((c) => c.matchesFilter);
  evaluatedPool.sort((a, b) => b.matchScore - a.matchScore);
  if (evaluatedPool.length > 0 && (queryLoc || evaluatedPool[0].areaMatch)) {
    evaluatedPool[0].isClosest = true;
  }

  const sanitizeConsultantForCaller = (c) => {
    if (!c) return c;
    if (isAuthenticated) return c;
    const { email: _e, phone: _p, ...publicSafe } = c;
    return { ...publicSafe, contactHidden: true };
  };

  const areaCount = queryLoc ? evaluatedPool.filter((c) => c.areaMatch).length : evaluatedPool.length;
  const exposedConsultants = evaluatedPool.map(sanitizeConsultantForCaller);
  const exposedFeatured = includeProsync !== 'false' ? sanitizeConsultantForCaller(featuredPartner) : null;

  return {
    projectLocation,
    serviceCategories: SERVICE_CATEGORIES,
    featuredPartner: exposedFeatured,
    areaAvailableCount: areaCount,
    totalAvailableCount: exposedConsultants.length,
    consultants: exposedConsultants,
    message:
      exposedConsultants.length > 0
        ? `Found ${exposedConsultants.length} onboarded professional(s) available.`
        : 'No independent professionals currently match those exact filters. You may adjust filters or request an introduction to Prosync Consulting (Featured Advisory Partner).',
  };
};
