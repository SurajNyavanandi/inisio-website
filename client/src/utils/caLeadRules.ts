/**
 * Pure CA lead ownership filter (CA-14).
 * Explicit CA practice / assignment rules only — never matches arbitrary substrings like "ca" in "Callback" or "Application".
 */

export interface CaLeadLike {
  source?: string;
  assignedCA?: string;
}

const EXPLICIT_OWN_SOURCES = [
  'own',
  'own lead',
  'own practice',
  'practice',
  'ca practice',
  'ca referral',
  'ca-referral',
  'ca created',
  'ca-created',
  'ca partner',
  'ca-partner',
  'ca direct',
  'direct practice',
];

export function isOwnCaLead(lead: CaLeadLike, caEmail?: string | null): boolean {
  const src = String(lead?.source || '').trim().toLowerCase();
  const assignedCa = String(lead?.assignedCA || '').trim().toLowerCase();
  const cleanUserEmail = String(caEmail || '').trim().toLowerCase();

  if (cleanUserEmail && (assignedCa === cleanUserEmail || assignedCa === `ca:${cleanUserEmail}`)) {
    return true;
  }

  return EXPLICIT_OWN_SOURCES.some((keyword) => {
    if (src === keyword) return true;
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(src);
  });
}

export function isInisioPlatformLead(lead: CaLeadLike, caEmail?: string | null): boolean {
  return !isOwnCaLead(lead, caEmail);
}
