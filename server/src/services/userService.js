import mongoose from 'mongoose';
import User from '../models/User.js';
import Lead from '../models/Lead.js';
import Project from '../models/Project.js';
import CaProfile from '../models/CaProfile.js';
import { isDBConnected } from '../config/db.js';
import { escapeRegex } from '../validators/requestValidators.js';
import { recordAuditLog } from '../utils/auditLogService.js';
import { memoryCaProfiles } from '../utils/caProfileStore.js';
import {
  getMemoryUsers,
  findMemoryUserById,
  findMemoryUserByEmail,
  updateMemoryUser,
  deleteMemoryUser as removeMemoryUser,
} from '../utils/memoryUserStore.js';
import { getMemoryLeads } from './leadService.js';
import { getMemoryProjects } from './projectService.js';

export const listUsersWithCounts = async ({ page = 1, limit = 50, role = '', status = '', search = '' } = {}) => {
  const parsedLimit = parseInt(limit, 10);
  const parsedPage = parseInt(page, 10);
  const safeLimit = Math.min(100, Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : 50));
  const safePage = Math.max(1, Number.isFinite(parsedPage) ? parsedPage : 1);
  const skip = (safePage - 1) * safeLimit;
  const cleanRole = String(role || '').trim().toLowerCase();
  const cleanStatus = String(status || '').trim();
  const cleanSearch = String(search || '').trim();

  if (isDBConnected()) {
    try {
      const filter = {};
      if (cleanRole && cleanRole !== 'all') {
        filter.role = cleanRole;
      }
      if (cleanStatus && cleanStatus.toLowerCase() !== 'all') {
        filter.status = new RegExp(`^${escapeRegex(cleanStatus)}$`, 'i');
      }
      if (cleanSearch) {
        const s = escapeRegex(cleanSearch.slice(0, 120));
        filter.$or = [
          { name: { $regex: s, $options: 'i' } },
          { email: { $regex: s, $options: 'i' } },
          { company: { $regex: s, $options: 'i' } },
          { phone: { $regex: s, $options: 'i' } },
        ];
      }

      const [users, total] = await Promise.all([
        User.find(filter)
          .select('-password')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(safeLimit)
          .lean(),
        User.countDocuments(filter),
      ]);

      if (!users || users.length === 0) {
        return { users: [], total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
      }

      const userIds = users.map((u) => u._id);
      const userEmails = users.map((u) => u.email).filter(Boolean);

      const [leadCountsById, leadCountsByEmail, projectCountsById, projectCountsByEmail] = await Promise.all([
        Lead.aggregate([{ $match: { userId: { $in: userIds } } }, { $group: { _id: '$userId', count: { $sum: 1 } } }]),
        Lead.aggregate([{ $match: { email: { $in: userEmails } } }, { $group: { _id: '$email', count: { $sum: 1 } } }]),
        Project.aggregate([{ $match: { userId: { $in: userIds } } }, { $group: { _id: '$userId', count: { $sum: 1 } } }]),
        Project.aggregate([{ $match: { email: { $in: userEmails } } }, { $group: { _id: '$email', count: { $sum: 1 } } }]),
      ]);

      const leadMap = new Map();
      leadCountsById.forEach((r) => leadMap.set(String(r._id), (leadMap.get(String(r._id)) || 0) + r.count));
      leadCountsByEmail.forEach((r) => leadMap.set(String(r._id).toLowerCase(), (leadMap.get(String(r._id).toLowerCase()) || 0) + r.count));

      const projectMap = new Map();
      projectCountsById.forEach((r) => projectMap.set(String(r._id), (projectMap.get(String(r._id)) || 0) + r.count));
      projectCountsByEmail.forEach((r) => projectMap.set(String(r._id).toLowerCase(), (projectMap.get(String(r._id).toLowerCase()) || 0) + r.count));

      const enriched = users.map((u) => {
        const uid = String(u._id);
        const uemail = (u.email || '').toLowerCase();
        const leadCount = Math.max(leadMap.get(uid) || 0, leadMap.get(uemail) || 0);
        const projectCount = Math.max(projectMap.get(uid) || 0, projectMap.get(uemail) || 0);
        return { ...u, projectsCount: Math.max(leadCount, projectCount) };
      });
      return {
        users: enriched,
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      };
    } catch (err) {
      console.warn('DB error in listUsersWithCounts:', err.message);
    }
  }

  const memLeads = getMemoryLeads();
  const memProjects = getMemoryProjects();
  const filteredMem = getMemoryUsers().filter((u) => {
    if (cleanRole && cleanRole !== 'all' && String(u.role || '').toLowerCase() !== cleanRole) return false;
    if (cleanStatus && cleanStatus.toLowerCase() !== 'all' && String(u.status || '').toLowerCase() !== cleanStatus.toLowerCase()) {
      return false;
    }
    if (cleanSearch) {
      const s = cleanSearch.toLowerCase();
      const hit =
        (u.name || '').toLowerCase().includes(s) ||
        (u.email || '').toLowerCase().includes(s) ||
        (u.company || '').toLowerCase().includes(s) ||
        (u.phone || '').toLowerCase().includes(s);
      if (!hit) return false;
    }
    return true;
  });

  const paginated = filteredMem
    .map(({ password, ...u }) => {
      const uid = String(u._id);
      const uemail = (u.email || '').toLowerCase();
      const leadCount = memLeads.filter(
        (l) => String(l.userId || '') === uid || (uemail && (l.email || '').toLowerCase() === uemail)
      ).length;
      const projCount = memProjects.filter(
        (p) => String(p.userId || '') === uid || (uemail && (p.email || '').toLowerCase() === uemail)
      ).length;
      return { ...u, projectsCount: Math.max(leadCount, projCount) };
    })
    .slice(skip, skip + safeLimit);

  return {
    users: paginated,
    total: filteredMem.length,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(filteredMem.length / safeLimit)),
  };
};

export const findUserById = async (id) => {
  if (isDBConnected() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const user = await User.findById(id).select('-password').lean();
      if (user) return user;
    } catch {}
  }
  const found = findMemoryUserById(id);
  if (!found) return null;
  const { password, ...safeUser } = found;
  return safeUser;
};

export const findUserByEmail = async (email) => {
  const cleanEmail = decodeURIComponent(email || '').trim().toLowerCase();
  if (isDBConnected()) {
    try {
      const user = await User.findOne({ email: cleanEmail }).select('-password').lean();
      if (user) return user;
    } catch {}
  }
  const found = findMemoryUserByEmail(cleanEmail);
  if (!found) return null;
  const { password, ...safeUser } = found;
  return safeUser;
};

export const changeUserRole = async (id, role, actor = null) => {
  if (isDBConnected() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const prev = await User.findById(id).select('role status email').lean();
      const user = await User.findByIdAndUpdate(
        id,
        { $set: { role }, $inc: { tokenVersion: 1 } },
        { new: true }
      )
        .select('-password')
        .lean();
      if (user) {
        await recordAuditLog({
          action: 'USER_ROLE_CHANGED',
          targetType: 'User',
          targetId: user._id,
          targetEmail: user.email,
          actor,
          before: prev ? { role: prev.role, status: prev.status } : null,
          after: { role: user.role, status: user.status },
        });
        return user;
      }
    } catch {}
  }
  const existingMem = findMemoryUserById(id);
  const prevRole = existingMem?.role;
  const prevStatus = existingMem?.status;
  const nextTokenVersion = Number(existingMem?.tokenVersion || 0) + 1;
  const updated = updateMemoryUser(id, { role, tokenVersion: nextTokenVersion });
  if (!updated) return null;
  await recordAuditLog({
    action: 'USER_ROLE_CHANGED',
    targetType: 'User',
    targetId: updated._id,
    targetEmail: updated.email,
    actor,
    before: { role: prevRole, status: prevStatus },
    after: { role: updated.role, status: updated.status },
  });
  const { password, ...safeUser } = updated;
  return safeUser;
};

export const changeUserStatus = async (id, status, actor = null) => {
  const isRevoking = ['suspended', 'inactive', 'blocked'].includes(String(status || '').toLowerCase());
  if (isDBConnected() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const prev = await User.findById(id).select('role status email').lean();
      const updateOp = isRevoking
        ? { $set: { status, refreshTokens: [] }, $inc: { tokenVersion: 1 } }
        : { $set: { status } };
      const user = await User.findByIdAndUpdate(id, updateOp, { new: true })
        .select('-password')
        .lean();
      if (user) {
        await recordAuditLog({
          action: 'USER_STATUS_CHANGED',
          targetType: 'User',
          targetId: user._id,
          targetEmail: user.email,
          actor,
          before: prev ? { role: prev.role, status: prev.status } : null,
          after: { role: user.role, status: user.status },
        });
        return user;
      }
    } catch {}
  }
  const existingMem = findMemoryUserById(id);
  const prevRole = existingMem?.role;
  const prevStatus = existingMem?.status;
  const nextTokenVersion = isRevoking ? Number(existingMem?.tokenVersion || 0) + 1 : Number(existingMem?.tokenVersion || 0);
  const updated = updateMemoryUser(id, {
    status,
    tokenVersion: nextTokenVersion,
    ...(isRevoking ? { refreshTokens: [] } : {}),
  });
  if (!updated) return null;
  await recordAuditLog({
    action: 'USER_STATUS_CHANGED',
    targetType: 'User',
    targetId: updated._id,
    targetEmail: updated.email,
    actor,
    before: { role: prevRole, status: prevStatus },
    after: { role: updated.role, status: updated.status },
  });
  const { password, ...safeUser } = updated;
  return safeUser;
};

export const removeUserById = async (id, actor = null) => {
  if (isDBConnected() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const user = await User.findByIdAndDelete(id);
      if (user) {
        const cleanEmail = String(user.email || '').toLowerCase().trim();
        const linkedProfiles = await CaProfile.find({
          $or: [{ userId: user._id }, ...(cleanEmail ? [{ email: cleanEmail }] : [])],
        }).lean();

        if (linkedProfiles.length > 0) {
          await CaProfile.updateMany(
            { $or: [{ userId: user._id }, ...(cleanEmail ? [{ email: cleanEmail }] : [])] },
            {
              $set: {
                userId: null,
                status: 'revoked',
                claimToken: null,
                claimExpiresAt: null,
                notes: 'Linked CA user account deleted; profile unlinked and archived.',
              },
            }
          );
          for (const prof of linkedProfiles) {
            await recordAuditLog({
              action: 'CA_PROFILE_UNLINKED_ON_USER_DELETE',
              targetType: 'CaProfile',
              targetId: prof._id,
              targetEmail: prof.email,
              actor,
              before: { userId: String(prof.userId || ''), status: prof.status },
              after: { userId: null, status: 'revoked' },
            });
          }
        }
        return true;
      }
    } catch {}
  }

  const memUser = findMemoryUserById(id);
  const removed = Boolean(removeMemoryUser(id));
  if (removed && memUser) {
    const cleanEmail = String(memUser.email || '').toLowerCase().trim();
    for (const p of memoryCaProfiles) {
      if (String(p.userId || '') === String(id) || (cleanEmail && String(p.email || '').toLowerCase() === cleanEmail)) {
        const beforeSnap = { userId: String(p.userId || ''), status: p.status };
        p.userId = null;
        p.status = 'revoked';
        p.claimToken = null;
        p.claimExpiresAt = null;
        p.notes = 'Linked CA user account deleted; profile unlinked and archived.';
        await recordAuditLog({
          action: 'CA_PROFILE_UNLINKED_ON_USER_DELETE',
          targetType: 'CaProfile',
          targetId: p._id,
          targetEmail: p.email,
          actor,
          before: beforeSnap,
          after: { userId: null, status: 'revoked' },
        });
      }
    }
  }
  return removed;
};
