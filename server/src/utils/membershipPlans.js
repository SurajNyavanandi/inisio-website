/**
 * Canonical Promoter & CA/Consultant Membership Plans, GST Configuration, and Benefit Limits.
 * Promoter and CA catalogs are strictly separated by audience (`promoter` vs `ca`).
 */

export const GST_RATE = Number(process.env.MEMBERSHIP_GST_RATE || 0.18);

const computeGstInclusiveBreakdown = (totalInr, multiplier = 1) => {
  const qty = Math.max(1, Number(multiplier) || 1);
  const totalPayableInr = Number((Number(totalInr) * qty).toFixed(2));
  const basePriceInr = Number((totalPayableInr / (1 + GST_RATE)).toFixed(2));
  const gstAmountInr = Number((totalPayableInr - basePriceInr).toFixed(2));
  return { basePriceInr, gstAmountInr, totalPayableInr };
};

const BOOST_PRICING = computeGstInclusiveBreakdown(3000);
const PLUS_PRICING = computeGstInclusiveBreakdown(9999);

const CA_CITY_3M_PRICING = computeGstInclusiveBreakdown(9999);
const CA_CITY_6M_PRICING = computeGstInclusiveBreakdown(14999);
const CA_CITY_12M_PRICING = computeGstInclusiveBreakdown(16999);
const CA_STATE_ANNUAL_PRICING = computeGstInclusiveBreakdown(24999);
const CA_PAN_INDIA_ANNUAL_PRICING = computeGstInclusiveBreakdown(149999);

export const PROMOTER_PLAN_CATALOG = {
  free_plan: {
    id: 'free_plan',
    audience: 'promoter',
    tier: 'free',
    tierRank: 0,
    name: 'Free – Project Assessment',
    shortName: 'Free Plan',
    aliases: ['free', 'free_starter', 'free starter', 'free plan', 'free – project assessment', 'standard', 'starter'],
    basePriceInr: 0,
    gstRate: 0,
    gstAmountInr: 0,
    totalPayableInr: 0,
    priceInPaise: 0,
    durationMonths: 0,
    validityDays: null,
    validityLabel: '—',
    billingCycle: 'one-time',
    assessmentsLimit: 1,
    consultantIntroLimit: 0,
    prosyncIntroLimit: 0,
    totalIntroLimit: 0,
    extendedTracking: false,
    readinessFollowUp: 'Not included',
    trackingLabel: 'Basic',
    features: [
      '1 free project assessment & indicative bankability scorecard',
      '1 editable project teaser (DOCX) & PDF summary',
      'Basic project execution tracking',
    ],
  },
  promoter_boost: {
    id: 'promoter_boost',
    audience: 'promoter',
    tier: 'boost',
    tierRank: 1,
    name: 'Promoter Boost',
    shortName: 'Promoter Boost',
    aliases: ['promoter_boost', 'promoter boost', 'boost', 'plus_pack'],
    basePriceInr: BOOST_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: BOOST_PRICING.gstAmountInr,
    totalPayableInr: BOOST_PRICING.totalPayableInr,
    priceInPaise: Math.round(BOOST_PRICING.totalPayableInr * 100),
    durationMonths: 3,
    validityDays: 90,
    validityLabel: '3 months',
    billingCycle: 'quarterly',
    assessmentsLimit: 1,
    consultantIntroLimit: 1,
    prosyncIntroLimit: 1,
    totalIntroLimit: 2, // 2 consultants guaranteed per boost (one being Prosync Consulting)
    extendedTracking: false,
    readinessFollowUp: 'Basic',
    trackingLabel: '3 months',
    features: [
      '1 project assessment & editable teaser',
      '2 consultant introductions (1 Consultant/DPR + 1 Prosync Consulting)',
      '3 months active project tracking',
      'Includes 18% GST',
    ],
  },
  promoter_plus: {
    id: 'promoter_plus',
    audience: 'promoter',
    tier: 'plus',
    tierRank: 2,
    name: 'Promoter Plus',
    shortName: 'Promoter Plus',
    aliases: ['promoter_plus', 'promoter plus', 'plus', 'pro_growth'],
    basePriceInr: PLUS_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: PLUS_PRICING.gstAmountInr,
    totalPayableInr: PLUS_PRICING.totalPayableInr,
    priceInPaise: Math.round(PLUS_PRICING.totalPayableInr * 100),
    durationMonths: 12,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    assessmentsLimit: 3,
    consultantIntroLimit: 5,
    prosyncIntroLimit: 1,
    totalIntroLimit: 6,
    extendedTracking: true,
    readinessFollowUp: 'Extended',
    trackingLabel: '12 months',
    features: [
      'Up to 3 project assessments & editable teasers',
      'Up to 6 consultant introductions (5 Consultant/DPR + 1 Prosync Consulting)',
      '12 months extended project tracking & readiness follow-up',
      'Includes 18% GST',
    ],
  },
};

export const CA_PLAN_CATALOG = {
  ca_founding_free: {
    id: 'ca_founding_free',
    audience: 'ca',
    tier: 'founding',
    tierRank: 0,
    name: 'Founding Consultant Offer (Free Plan)',
    shortName: 'Founding Consultant Offer',
    aliases: ['ca_founding_free', 'founding consultant offer', 'founding consultant', 'founding ca offer', 'founding ca', 'associate ca'],
    basePriceInr: 0,
    gstRate: 0,
    gstAmountInr: 0,
    totalPayableInr: 0,
    priceInPaise: 0,
    durationMonths: 6,
    earlyBonusMonths: 6,
    validityDays: 180, // 6 months free (+6 months bonus for early members toward 1,000 Consultants)
    validityLabel: '6 months free (+6 months early bonus)',
    billingCycle: 'one-time',
    citiesMin: 1,
    citiesMax: 1,
    statesCount: 0,
    coverage: 'Own city + 10 km radius',
    leadPriority: 'standard',
    assessmentsLimit: 10, // First 10 client assessments free in first 6 months
    promoterIntrosIncluded: 2,
    earlyBonusIntros: 2,
    features: [
      'Own city + 10 km radius coverage',
      'First 10 client assessments free in first 6 months',
      '2 promoter introductions (+2 early bonus intros)',
    ],
  },
  ca_city_3m: {
    id: 'ca_city_3m',
    audience: 'ca',
    tier: 'growth_city',
    tierRank: 1,
    name: 'Consultant Growth — 3 Months',
    shortName: '3 Months Plan',
    aliases: ['ca_city_3m', 'consultant 3 months', 'consultant city 3m', 'ca 3 months', 'ca city 3m'],
    basePriceInr: CA_CITY_3M_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_CITY_3M_PRICING.gstAmountInr,
    totalPayableInr: CA_CITY_3M_PRICING.totalPayableInr,
    priceInPaise: Math.round(CA_CITY_3M_PRICING.totalPayableInr * 100),
    durationMonths: 3,
    validityDays: 90,
    validityLabel: '3 months',
    billingCycle: 'quarterly',
    citiesMin: 2,
    citiesMax: 3,
    statesCount: 0,
    coverage: '2–3 cities',
    leadPriority: 'standard',
    assessmentsLimit: 999,
    features: [
      '3 months active Consultant visibility across 2–3 cities',
      'Standard daily promoter leads in your chosen services',
      'Client project workspace & teaser tools',
      'Includes 18% GST',
    ],
  },
  ca_city_6m: {
    id: 'ca_city_6m',
    audience: 'ca',
    tier: 'growth_city',
    tierRank: 1,
    name: 'Consultant Growth — 6 Months',
    shortName: '6 Months Plan',
    aliases: ['ca_city_6m', 'consultant 6 months', 'consultant city 6m', 'ca 6 months', 'ca city 6m', 'chartered partner'],
    basePriceInr: CA_CITY_6M_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_CITY_6M_PRICING.gstAmountInr,
    totalPayableInr: CA_CITY_6M_PRICING.totalPayableInr,
    priceInPaise: Math.round(CA_CITY_6M_PRICING.totalPayableInr * 100),
    durationMonths: 6,
    validityDays: 180,
    validityLabel: '6 months',
    billingCycle: 'half-yearly',
    citiesMin: 2,
    citiesMax: 3,
    statesCount: 0,
    coverage: '2–3 cities',
    leadPriority: 'standard',
    assessmentsLimit: 999,
    features: [
      '6 months active Consultant visibility across 2–3 cities',
      'Standard daily promoter leads in your chosen services',
      'Client project workspace & teaser tools',
      'Includes 18% GST',
    ],
  },
  ca_city_12m: {
    id: 'ca_city_12m',
    audience: 'ca',
    tier: 'growth_city',
    tierRank: 1,
    name: 'Consultant Growth — 12 Months',
    shortName: '12 Months Plan',
    aliases: ['ca_city_12m', 'consultant 12 months', 'consultant city 12m', 'ca 12 months', 'ca city 12m'],
    basePriceInr: CA_CITY_12M_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_CITY_12M_PRICING.gstAmountInr,
    totalPayableInr: CA_CITY_12M_PRICING.totalPayableInr,
    priceInPaise: Math.round(CA_CITY_12M_PRICING.totalPayableInr * 100),
    durationMonths: 12,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    citiesMin: 2,
    citiesMax: 3,
    statesCount: 0,
    coverage: '2–3 cities',
    leadPriority: 'standard',
    assessmentsLimit: 999,
    features: [
      '12 months active Consultant visibility across 2–3 cities',
      'Standard daily promoter leads in your chosen services',
      'Client project workspace & teaser tools',
      'Includes 18% GST',
    ],
  },
  ca_state_annual: {
    id: 'ca_state_annual',
    audience: 'ca',
    tier: 'priority_state',
    tierRank: 2,
    name: 'Consultant Priority — State Annual',
    shortName: 'State, Annual',
    aliases: ['ca_state_annual', 'consultant state annual', 'state annual', 'ca state'],
    basePriceInr: CA_STATE_ANNUAL_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_STATE_ANNUAL_PRICING.gstAmountInr,
    totalPayableInr: CA_STATE_ANNUAL_PRICING.totalPayableInr,
    priceInPaise: Math.round(CA_STATE_ANNUAL_PRICING.totalPayableInr * 100),
    unitLabel: 'per state',
    supportsQuantity: true,
    durationMonths: 12,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    citiesMin: 1,
    citiesMax: 999,
    statesCount: 1,
    coverage: 'Whole state',
    leadPriority: 'priority',
    assessmentsLimit: 999,
    features: [
      'Whole state coverage for 12 months',
      'Priority daily leads (receive each day’s leads first)',
      'Client project workspace & teaser tools',
      'Includes 18% GST',
    ],
  },
  ca_pan_india_annual: {
    id: 'ca_pan_india_annual',
    audience: 'ca',
    tier: 'priority_pan_india',
    tierRank: 3,
    name: 'Consultant Priority — Pan-India Annual',
    shortName: 'Pan-India, Annual',
    aliases: ['ca_pan_india_annual', 'consultant pan india', 'pan-india annual', 'national practice', 'ca pan india'],
    basePriceInr: CA_PAN_INDIA_ANNUAL_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_PAN_INDIA_ANNUAL_PRICING.gstAmountInr,
    totalPayableInr: CA_PAN_INDIA_ANNUAL_PRICING.totalPayableInr,
    priceInPaise: Math.round(CA_PAN_INDIA_ANNUAL_PRICING.totalPayableInr * 100),
    durationMonths: 12,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    citiesMin: 1,
    citiesMax: 9999,
    statesCount: 36,
    coverage: 'All states',
    leadPriority: 'priority',
    assessmentsLimit: 999,
    features: [
      'All-India coverage across all states for 12 months',
      'Priority daily leads (receive each day’s leads first)',
      'Client project workspace & teaser tools',
      'Includes 18% GST',
    ],
  },
};

// Backward-compatible aliases strictly scoped to Promoter plans
export const MEMBERSHIP_PLAN_CATALOG = PROMOTER_PLAN_CATALOG;
export const MEMBERSHIP_PLANS_LIST = [
  PROMOTER_PLAN_CATALOG.free_plan,
  PROMOTER_PLAN_CATALOG.promoter_boost,
  PROMOTER_PLAN_CATALOG.promoter_plus,
];

export const PROMOTER_PLANS_LIST = MEMBERSHIP_PLANS_LIST;
export const CA_PLANS_LIST = [
  CA_PLAN_CATALOG.ca_founding_free,
  CA_PLAN_CATALOG.ca_city_3m,
  CA_PLAN_CATALOG.ca_city_6m,
  CA_PLAN_CATALOG.ca_city_12m,
  CA_PLAN_CATALOG.ca_state_annual,
  CA_PLAN_CATALOG.ca_pan_india_annual,
];

export const ALL_MEMBERSHIP_PLANS_CATALOG = {
  ...PROMOTER_PLAN_CATALOG,
  ...CA_PLAN_CATALOG,
};

export const ALL_MEMBERSHIP_PLANS_LIST = [...PROMOTER_PLANS_LIST, ...CA_PLANS_LIST];

export const resolvePlanDefinition = (planKeyOrName = '', preferredAudience = null) => {
  const clean = String(planKeyOrName || '').trim().toLowerCase();
  if (!clean) {
    return preferredAudience === 'ca' ? CA_PLAN_CATALOG.ca_founding_free : PROMOTER_PLAN_CATALOG.free_plan;
  }

  const searchList =
    preferredAudience === 'ca'
      ? CA_PLANS_LIST
      : preferredAudience === 'promoter'
      ? PROMOTER_PLANS_LIST
      : ALL_MEMBERSHIP_PLANS_LIST;

  for (const plan of searchList) {
    if (plan.id === clean || plan.name.toLowerCase() === clean || plan.aliases.includes(clean)) {
      return plan;
    }
  }

  // Fallback substring matching strictly separated by audience keywords
  if (clean.includes('pan') && clean.includes('india')) return CA_PLAN_CATALOG.ca_pan_india_annual;
  if (clean.includes('state') && clean.includes('ca')) return CA_PLAN_CATALOG.ca_state_annual;
  if (clean.includes('ca_') || clean.includes('founding ca') || clean.includes('founding consultant')) return CA_PLAN_CATALOG.ca_founding_free;
  if (clean.includes('plus') && !clean.includes('pack')) return PROMOTER_PLAN_CATALOG.promoter_plus;
  if (clean.includes('boost')) return PROMOTER_PLAN_CATALOG.promoter_boost;

  return preferredAudience === 'ca' ? CA_PLAN_CATALOG.ca_founding_free : PROMOTER_PLAN_CATALOG.free_plan;
};

export const calculatePlanPricing = (planKeyOrName, { quantity = 1, audience = null } = {}) => {
  const plan = resolvePlanDefinition(planKeyOrName, audience);
  const safeQty = plan.supportsQuantity ? Math.min(36, Math.max(1, parseInt(quantity, 10) || 1)) : 1;
  const { basePriceInr, gstAmountInr, totalPayableInr } = computeGstInclusiveBreakdown(
    plan.totalPayableInr || 0,
    safeQty
  );

  return {
    planId: plan.id,
    planName: safeQty > 1 ? `${plan.name} (${safeQty} States)` : plan.name,
    audience: plan.audience || 'promoter',
    quantity: safeQty,
    coverage: plan.coverage || null,
    leadPriority: plan.leadPriority || null,
    basePriceInr,
    gstRate: totalPayableInr > 0 ? GST_RATE : 0,
    gstPercentage: totalPayableInr > 0 ? Math.round(GST_RATE * 100) : 0,
    gstAmountInr,
    totalPayableInr,
    validityDays: plan.validityDays,
    validityLabel: plan.validityLabel,
    billingCycle: plan.billingCycle,
  };
};

export const computeMembershipStatusLabel = ({ planId, expiresAt }) => {
  if (!planId || planId === 'free_plan' || planId === 'ca_founding_free') {
    const label = planId === 'ca_founding_free' ? 'Founding Consultant Offer' : 'Free Plan';
    return { statusLabel: label, isPaidActive: false, isExpired: false, isExpiringSoon: false, daysRemaining: null };
  }
  if (!expiresAt) {
    return { statusLabel: 'Active', isPaidActive: true, isExpired: false, isExpiringSoon: false, daysRemaining: null };
  }
  const now = Date.now();
  const expMs = new Date(expiresAt).getTime();
  const diffMs = expMs - now;
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffMs <= 0) {
    return { statusLabel: 'Expired', isPaidActive: false, isExpired: true, isExpiringSoon: false, daysRemaining: 0 };
  }
  if (daysRemaining <= 14) {
    return { statusLabel: 'Expiring Soon', isPaidActive: true, isExpired: false, isExpiringSoon: true, daysRemaining };
  }
  return { statusLabel: 'Active', isPaidActive: true, isExpired: false, isExpiringSoon: false, daysRemaining };
};

const formatIstDateLabel = (dateVal) => {
  if (!dateVal) return 'your current validity period';
  return `${new Date(dateVal).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })} IST`;
};

/**
 * Evaluates D2–D7 membership entitlement rules and computes UTC start/expiry dates.
 */
export const evaluateMembershipTransition = ({ existingUser, targetPlan, now = new Date() }) => {
  const targetDays = Number(targetPlan?.validityDays) || 0;
  const freshExpiresAt = targetDays > 0 ? new Date(now.getTime() + targetDays * 86400000) : null;

  if (!existingUser) {
    return { allowed: true, mode: 'new', activatedAt: now, expiresAt: freshExpiresAt, historyEntry: null };
  }

  const currentPlanId = existingUser.membershipPlanId || 'free_plan';
  const currentPlan = resolvePlanDefinition(currentPlanId, targetPlan?.audience || null);
  const currentExpiresAt = existingUser.membershipExpiresAt ? new Date(existingUser.membershipExpiresAt) : null;
  const isPaidCurrent = currentPlan.id !== 'free_plan' && currentPlan.id !== 'ca_founding_free';
  const isActive =
    isPaidCurrent &&
    ['Active', 'Expiring Soon'].includes(existingUser.membershipStatus) &&
    (!currentExpiresAt || currentExpiresAt.getTime() > now.getTime());

  // D7: Expired or free plan -> allow any plan, archive expired paid plan in history
  if (!isActive) {
    const historyEntry =
      isPaidCurrent && currentExpiresAt && currentExpiresAt.getTime() <= now.getTime()
        ? {
            planId: currentPlan.id,
            planName: currentPlan.name,
            status: 'Expired',
            changedAt: now,
            previousActivatedAt: existingUser.membershipActivatedAt || null,
            previousExpiresAt: currentExpiresAt,
          }
        : null;
    return { allowed: true, mode: 'new', activatedAt: now, expiresAt: freshExpiresAt, historyEntry };
  }

  const istExpiry = formatIstDateLabel(currentExpiresAt);
  const daysRemaining = currentExpiresAt
    ? Math.ceil((currentExpiresAt.getTime() - now.getTime()) / 86400000)
    : 999;

  // D6: Same plan while still active (allow renewal only if expiring within 7 days)
  if (currentPlan.id === targetPlan.id) {
    if (daysRemaining > 7) {
      return {
        allowed: false,
        reason: `Your ${currentPlan.name} plan is already active until ${istExpiry}.`,
      };
    }
    const baseStart = currentExpiresAt && currentExpiresAt.getTime() > now.getTime() ? currentExpiresAt : now;
    return {
      allowed: true,
      mode: 'extend',
      activatedAt: existingUser.membershipActivatedAt || now,
      expiresAt: targetDays > 0 ? new Date(baseStart.getTime() + targetDays * 86400000) : null,
      historyEntry: {
        planId: currentPlan.id,
        planName: currentPlan.name,
        status: 'Renewed',
        changedAt: now,
        previousActivatedAt: existingUser.membershipActivatedAt || null,
        previousExpiresAt: currentExpiresAt,
      },
    };
  }

  // D5: Lower tier while higher tier is active -> BLOCKED
  if (Number(targetPlan.tierRank || 0) < Number(currentPlan.tierRank || 0)) {
    return {
      allowed: false,
      reason: `You already have an active ${currentPlan.name} plan until ${istExpiry}, which includes higher-tier access.`,
    };
  }

  // D4: Same tier, shorter duration while longer is active -> BLOCKED
  if (
    Number(targetPlan.tierRank || 0) === Number(currentPlan.tierRank || 0) &&
    Number(targetPlan.validityDays || 0) < Number(currentPlan.validityDays || 0)
  ) {
    return {
      allowed: false,
      reason: `Your ${currentPlan.name} is active until ${istExpiry}. You already have this plan and access for longer.`,
    };
  }

  // D2: Same tier, longer duration -> starts at current expiry date and adds new duration
  if (
    Number(targetPlan.tierRank || 0) === Number(currentPlan.tierRank || 0) &&
    Number(targetPlan.validityDays || 0) > Number(currentPlan.validityDays || 0)
  ) {
    const baseStart = currentExpiresAt && currentExpiresAt.getTime() > now.getTime() ? currentExpiresAt : now;
    return {
      allowed: true,
      mode: 'extend',
      activatedAt: existingUser.membershipActivatedAt || now,
      expiresAt: targetDays > 0 ? new Date(baseStart.getTime() + targetDays * 86400000) : null,
      historyEntry: {
        planId: currentPlan.id,
        planName: currentPlan.name,
        status: 'Renewed',
        changedAt: now,
        previousActivatedAt: existingUser.membershipActivatedAt || null,
        previousExpiresAt: currentExpiresAt,
      },
    };
  }

  // D3: Higher tier while active -> starts today, replaces old plan (marked Superseded in history)
  return {
    allowed: true,
    mode: 'supersede',
    activatedAt: now,
    expiresAt: freshExpiresAt,
    historyEntry: {
      planId: currentPlan.id,
      planName: currentPlan.name,
      status: 'Superseded',
      changedAt: now,
      previousActivatedAt: existingUser.membershipActivatedAt || null,
      previousExpiresAt: currentExpiresAt,
    },
  };
};

export default {
  GST_RATE,
  PROMOTER_PLAN_CATALOG,
  CA_PLAN_CATALOG,
  MEMBERSHIP_PLAN_CATALOG,
  MEMBERSHIP_PLANS_LIST,
  PROMOTER_PLANS_LIST,
  CA_PLANS_LIST,
  ALL_MEMBERSHIP_PLANS_CATALOG,
  ALL_MEMBERSHIP_PLANS_LIST,
  resolvePlanDefinition,
  calculatePlanPricing,
  computeMembershipStatusLabel,
  evaluateMembershipTransition,
};
