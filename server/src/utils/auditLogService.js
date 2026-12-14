import AuditLog from '../models/AuditLog.js';
import { isDBConnected } from '../config/db.js';
import config from '../config/env.js';

const memoryAuditLogs = [];

export const computeAuditDiff = (beforeObj = {}, afterObj = {}) => {
  const diff = {};
  const keys = new Set([...Object.keys(beforeObj || {}), ...Object.keys(afterObj || {})]);
  for (const key of keys) {
    const prevVal = beforeObj?.[key];
    const nextVal = afterObj?.[key];
    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      diff[key] = { before: prevVal ?? null, after: nextVal ?? null };
    }
  }
  return diff;
};

export const recordAuditLog = async ({
  action,
  targetType,
  targetId,
  targetEmail = '',
  actor = null,
  before = null,
  after = null,
}) => {
  const diff = computeAuditDiff(before || {}, after || {});
  const payload = {
    action,
    targetType,
    targetId: String(targetId || ''),
    targetEmail: String(targetEmail || '').toLowerCase().trim(),
    actorId: actor?._id ? String(actor._id) : actor?.id ? String(actor.id) : '',
    actorEmail: String(actor?.email || 'system').toLowerCase().trim(),
    actorRole: String(actor?.role || 'system').toLowerCase().trim(),
    before,
    after,
    diff,
    timestamp: new Date(),
  };

  if (isDBConnected()) {
    try {
      return await AuditLog.create(payload);
    } catch (err) {
      console.warn('[auditLogService] Failed saving audit log:', err.message);
      return null;
    }
  }

  if (config.ALLOW_MEMORY_FALLBACK) {
    const memEntry = { _id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ...payload };
    memoryAuditLogs.unshift(memEntry);
    return memEntry;
  }
  return null;
};

export const getAuditLogsForTarget = async ({ targetType, targetId, limit = 50 } = {}) => {
  if (isDBConnected()) {
    const filter = {};
    if (targetType) filter.targetType = targetType;
    if (targetId) filter.targetId = String(targetId);
    return AuditLog.find(filter).sort({ timestamp: -1 }).limit(limit).lean();
  }
  return memoryAuditLogs
    .filter((entry) => (!targetType || entry.targetType === targetType) && (!targetId || entry.targetId === String(targetId)))
    .slice(0, limit);
};

export default {
  computeAuditDiff,
  recordAuditLog,
  getAuditLogsForTarget,
};
