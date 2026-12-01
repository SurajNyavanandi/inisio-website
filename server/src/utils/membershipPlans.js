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
    name: 'Free – Project Assessment',
    shortName: 'Free Plan',
    aliases: ['free', 'free_starter', 'free starter', 'free plan', 'free – project assessment', 'standard', 'starter'],
    basePriceInr: 0,
    gstRate: 0,
    gstAmountInr: 0,
    totalPayableInr: 0,
    validityDays: null,
    validityLabel: '—',
    billingCycle: 'one-time',
    assessmentsLimit: 1,
    consultantIntroLimit: 0,
    prosyncIntroLimit: 0,
    totalIntroLimit: 0,
    readinessFollowUp: 'Not included',
    trackingLabel: 'Basic',
  },
  promoter_boost: {
    id: 'promoter_boost',
    audience: 'promoter',
    name: 'Promoter Boost',
    shortName: 'Promoter Boost',
    aliases: ['promoter_boost', 'promoter boost', 'boost', 'plus_pack'],
    basePriceInr: BOOST_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: BOOST_PRICING.gstAmountInr,
    totalPayableInr: BOOST_PRICING.totalPayableInr,
    validityDays: 90,
    validityLabel: '3 months',
    billingCycle: 'quarterly',
    assessmentsLimit: 1,
    consultantIntroLimit: 1,
    prosyncIntroLimit: 1,
    totalIntroLimit: 2, // 2 consultants guaranteed per boost (one being Prosync Consulting)
    readinessFollowUp: 'Basic',
    trackingLabel: '3 months',
  },
  promoter_plus: {
    id: 'promoter_plus',
    audience: 'promoter',
    name: 'Promoter Plus',
    shortName: 'Promoter Plus',
    aliases: ['promoter_plus', 'promoter plus', 'plus', 'pro_growth'],
    basePriceInr: PLUS_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: PLUS_PRICING.gstAmountInr,
    totalPayableInr: PLUS_PRICING.totalPayableInr,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    assessmentsLimit: 3,
    consultantIntroLimit: 5,
    prosyncIntroLimit: 1,
    totalIntroLimit: 6,
    readinessFollowUp: 'Extended',
    trackingLabel: '12 months',
  },
};

export const CA_PLAN_CATALOG = {
  ca_founding_free: {
    id: 'ca_founding_free',
    audience: 'ca',
    name: 'Founding CA Offer (Free Plan)',
    shortName: 'Founding CA Offer',
    aliases: ['ca_founding_free', 'founding ca offer', 'founding ca', 'associate ca'],
    basePriceInr: 0,
    gstRate: 0,
    gstAmountInr: 0,
    totalPayableInr: 0,
    validityDays: 180, // 6 months free (+6 months bonus for early members toward 1,000 CAs)
    validityLabel: '6 months free (+6 months early bonus)',
    billingCycle: 'one-time',
    coverage: 'Own city + 10 km radius',
    leadPriority: 'standard',
    assessmentsLimit: 10, // First 10 client assessments free in first 6 months
    promoterIntrosIncluded: 2,
    earlyBonusIntros: 2,
  },
  ca_city_3m: {
    id: 'ca_city_3m',
    audience: 'ca',
    name: 'CA Growth — 3 Months',
    shortName: '3 Months Plan',
    aliases: ['ca_city_3m', 'ca 3 months', 'ca city 3m'],
    basePriceInr: CA_CITY_3M_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_CITY_3M_PRICING.gstAmountInr,
    totalPayableInr: CA_CITY_3M_PRICING.totalPayableInr,
    validityDays: 90,
    validityLabel: '3 months',
    billingCycle: 'quarterly',
    coverage: '2–3 cities',
    leadPriority: 'standard',
    assessmentsLimit: 999,
  },
  ca_city_6m: {
    id: 'ca_city_6m',
    audience: 'ca',
    name: 'CA Growth — 6 Months',
    shortName: '6 Months Plan',
    aliases: ['ca_city_6m', 'ca 6 months', 'ca city 6m', 'chartered partner'],
    basePriceInr: CA_CITY_6M_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_CITY_6M_PRICING.gstAmountInr,
    totalPayableInr: CA_CITY_6M_PRICING.totalPayableInr,
    validityDays: 180,
    validityLabel: '6 months',
    billingCycle: 'half-yearly',
    coverage: '2–3 cities',
    leadPriority: 'standard',
    assessmentsLimit: 999,
  },
  ca_city_12m: {
    id: 'ca_city_12m',
    audience: 'ca',
    name: 'CA Growth — 12 Months',
    shortName: '12 Months Plan',
    aliases: ['ca_city_12m', 'ca 12 months', 'ca city 12m'],
    basePriceInr: CA_CITY_12M_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_CITY_12M_PRICING.gstAmountInr,
    totalPayableInr: CA_CITY_12M_PRICING.totalPayableInr,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    coverage: '2–3 cities',
    leadPriority: 'standard',
    assessmentsLimit: 999,
  },
  ca_state_annual: {
    id: 'ca_state_annual',
    audience: 'ca',
    name: 'CA Priority — State Annual',
    shortName: 'State, Annual',
    aliases: ['ca_state_annual', 'state annual', 'ca state'],
    basePriceInr: CA_STATE_ANNUAL_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_STATE_ANNUAL_PRICING.gstAmountInr,
    totalPayableInr: CA_STATE_ANNUAL_PRICING.totalPayableInr,
    unitLabel: 'per state',
    supportsQuantity: true,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    coverage: 'Whole state',
    leadPriority: 'priority',
    assessmentsLimit: 999,
  },
  ca_pan_india_annual: {
    id: 'ca_pan_india_annual',
    audience: 'ca',
    name: 'CA Priority — Pan-India Annual',
    shortName: 'Pan-India, Annual',
    aliases: ['ca_pan_india_annual', 'pan-india annual', 'national practice', 'ca pan india'],
    basePriceInr: CA_PAN_INDIA_ANNUAL_PRICING.basePriceInr,
    gstRate: GST_RATE,
    gstAmountInr: CA_PAN_INDIA_ANNUAL_PRICING.gstAmountInr,
    totalPayableInr: CA_PAN_INDIA_ANNUAL_PRICING.totalPayableInr,
    validityDays: 365,
    validityLabel: '12 months',
    billingCycle: 'annual',
    coverage: 'All states',
    leadPriority: 'priority',
    assessmentsLimit: 999,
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
  if (clean.includes('ca_') || clean.includes('founding ca')) return CA_PLAN_CATALOG.ca_founding_free;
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
    const label = planId === 'ca_founding_free' ? 'Founding CA Offer' : 'Free Plan';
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
};
