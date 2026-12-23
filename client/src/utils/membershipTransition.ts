/**
 * Shared client-side D2–D7 membership transition evaluator (CA-15).
 * Mirrors server/src/utils/membershipPlans.js evaluateMembershipTransition rules.
 */

export interface MembershipPlanMeta {
  id: string;
  name: string;
  tierRank: number;
  validityDays: number | null;
}

export interface MembershipUserState {
  membershipPlanId?: string | null;
  membershipStatus?: string | null;
  membershipActivatedAt?: string | Date | null;
  membershipExpiresAt?: string | Date | null;
}

export interface MembershipTransitionResult {
  allowed: boolean;
  mode?: 'new' | 'extend' | 'supersede';
  reason?: string;
  actionLabel?: string;
  isCurrent?: boolean;
  activatedAt?: Date;
  expiresAt?: Date | null;
}

const CA_PLAN_META_MAP: Record<string, MembershipPlanMeta> = {
  ca_founding_free: { id: 'ca_founding_free', name: 'Founding Consultant Offer (Free Plan)', tierRank: 0, validityDays: 180 },
  ca_city_3m: { id: 'ca_city_3m', name: 'Consultant Growth — 3 Months', tierRank: 1, validityDays: 90 },
  ca_city_6m: { id: 'ca_city_6m', name: 'Consultant Growth — 6 Months', tierRank: 1, validityDays: 180 },
  ca_city_12m: { id: 'ca_city_12m', name: 'Consultant Growth — 12 Months', tierRank: 1, validityDays: 365 },
  ca_state_annual: { id: 'ca_state_annual', name: 'Consultant Priority — State Annual', tierRank: 2, validityDays: 365 },
  ca_pan_india_annual: { id: 'ca_pan_india_annual', name: 'Consultant Priority — Pan-India Annual', tierRank: 3, validityDays: 365 },
  free_plan: { id: 'free_plan', name: 'Free – Project Assessment', tierRank: 0, validityDays: null },
  promoter_boost: { id: 'promoter_boost', name: 'Promoter Boost', tierRank: 1, validityDays: 90 },
  promoter_plus: { id: 'promoter_plus', name: 'Promoter Plus', tierRank: 2, validityDays: 365 },
};

const resolvePlanMeta = (planOrId: MembershipPlanMeta | string | null | undefined, fallbackId = 'free_plan'): MembershipPlanMeta => {
  if (planOrId && typeof planOrId === 'object') {
    const known = CA_PLAN_META_MAP[planOrId.id];
    return {
      id: planOrId.id,
      name: planOrId.name || known?.name || planOrId.id,
      tierRank: Number(planOrId.tierRank ?? known?.tierRank ?? 0),
      validityDays: planOrId.validityDays ?? known?.validityDays ?? null,
    };
  }
  const clean = String(planOrId || '').trim().toLowerCase();
  return CA_PLAN_META_MAP[clean] || CA_PLAN_META_MAP[fallbackId];
};

const formatIstDateLabel = (dateVal: Date | null): string => {
  if (!dateVal) return 'your current validity period';
  return `${dateVal.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })} IST`;
};

export function evaluateMembershipTransition({
  existingUser,
  targetPlan,
  now = new Date(),
}: {
  existingUser?: MembershipUserState | null;
  targetPlan: MembershipPlanMeta | string;
  now?: Date;
}): MembershipTransitionResult {
  const target = resolvePlanMeta(targetPlan);
  const targetDays = Number(target.validityDays) || 0;
  const freshExpiresAt = targetDays > 0 ? new Date(now.getTime() + targetDays * 86400000) : null;

  if (!existingUser) {
    return { allowed: true, mode: 'new', actionLabel: 'Select Plan', activatedAt: now, expiresAt: freshExpiresAt };
  }

  const currentPlanId = existingUser.membershipPlanId || 'free_plan';
  const current = resolvePlanMeta(currentPlanId);
  const currentExpiresAt = existingUser.membershipExpiresAt ? new Date(existingUser.membershipExpiresAt) : null;
  const isPaidCurrent = current.id !== 'free_plan' && current.id !== 'ca_founding_free';
  const isActive =
    isPaidCurrent &&
    ['Active', 'Expiring Soon'].includes(String(existingUser.membershipStatus || '')) &&
    (!currentExpiresAt || currentExpiresAt.getTime() > now.getTime());

  // D7: Free or expired plan -> any plan allowed
  if (!isActive) {
    return { allowed: true, mode: 'new', actionLabel: 'Select Plan', activatedAt: now, expiresAt: freshExpiresAt };
  }

  const istExpiry = formatIstDateLabel(currentExpiresAt);
  const daysRemaining = currentExpiresAt
    ? Math.ceil((currentExpiresAt.getTime() - now.getTime()) / 86400000)
    : 999;

  // D6: Same plan while still active -> block unless expiring within 7 days
  if (current.id === target.id) {
    if (daysRemaining > 7) {
      return {
        allowed: false,
        isCurrent: true,
        actionLabel: 'Active Plan',
        reason: `Your ${current.name} plan is already active until ${istExpiry}.`,
      };
    }
    const baseStart = currentExpiresAt && currentExpiresAt.getTime() > now.getTime() ? currentExpiresAt : now;
    return {
      allowed: true,
      mode: 'extend',
      isCurrent: true,
      actionLabel: 'Renew Plan',
      activatedAt: existingUser.membershipActivatedAt ? new Date(existingUser.membershipActivatedAt) : now,
      expiresAt: targetDays > 0 ? new Date(baseStart.getTime() + targetDays * 86400000) : null,
    };
  }

  // D5: Lower tier while higher tier is active -> BLOCKED
  if (Number(target.tierRank || 0) < Number(current.tierRank || 0)) {
    return {
      allowed: false,
      actionLabel: 'Included in Active Plan',
      reason: `You already have an active ${current.name} plan until ${istExpiry}, which includes higher-tier access.`,
    };
  }

  // D4: Same tier, shorter duration while longer is active -> BLOCKED
  if (
    Number(target.tierRank || 0) === Number(current.tierRank || 0) &&
    Number(target.validityDays || 0) < Number(current.validityDays || 0)
  ) {
    return {
      allowed: false,
      actionLabel: 'Covered by Longer Plan',
      reason: `Your ${current.name} is active until ${istExpiry}. You already have this plan and access for longer.`,
    };
  }

  // D2: Same tier, longer duration -> extend from current expiry
  if (
    Number(target.tierRank || 0) === Number(current.tierRank || 0) &&
    Number(target.validityDays || 0) > Number(current.validityDays || 0)
  ) {
    const baseStart = currentExpiresAt && currentExpiresAt.getTime() > now.getTime() ? currentExpiresAt : now;
    return {
      allowed: true,
      mode: 'extend',
      actionLabel: 'Extend Duration',
      activatedAt: existingUser.membershipActivatedAt ? new Date(existingUser.membershipActivatedAt) : now,
      expiresAt: targetDays > 0 ? new Date(baseStart.getTime() + targetDays * 86400000) : null,
    };
  }

  // D3: Higher tier while active -> replace/supersede starting today
  return {
    allowed: true,
    mode: 'supersede',
    actionLabel: 'Upgrade Tier',
    activatedAt: now,
    expiresAt: freshExpiresAt,
  };
}
