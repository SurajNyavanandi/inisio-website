import mongoose from 'mongoose';
import User from '../models/User.js';
import Lead from '../models/Lead.js';
import Project from '../models/Project.js';
import { isDBConnected } from '../config/db.js';
import {
  getMemoryUsers,
  findMemoryUserById,
  findMemoryUserByEmail,
  updateMemoryUser,
  deleteMemoryUser as removeMemoryUser,
} from '../utils/memoryUserStore.js';
import { getMemoryLeads } from './leadService.js';
import { getMemoryProjects } from './projectService.js';

export const listUsersWithCounts = async ({ page = 1, limit = 50 }) => {
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit || '50', 10)));
  const safePage = Math.max(1, parseInt(page || '1', 10));
  const skip = (safePage - 1) * safeLimit;

  if (isDBConnected()) {
    try {
      const users = await User.find({})
        .select('-password')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean();

      if (!users || users.length === 0) return [];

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

      return users.map((u) => {
        const uid = String(u._id);
        const uemail = (u.email || '').toLowerCase();
        const leadCount = Math.max(leadMap.get(uid) || 0, leadMap.get(uemail) || 0);
        const projectCount = Math.max(projectMap.get(uid) || 0, projectMap.get(uemail) || 0);
        return { ...u, projectsCount: Math.max(leadCount, projectCount) };
      });
    } catch (err) {
      console.warn('DB error in listUsersWithCounts:', err.message);
    }
  }

  const memLeads = getMemoryLeads();
  const memProjects = getMemoryProjects();
  return getMemoryUsers()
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

export const changeUserRole = async (id, role) => {
  if (isDBConnected() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const user = await User.findByIdAndUpdate(
        id,
        { $set: { role }, $inc: { tokenVersion: 1 } },
        { new: true }
      )
        .select('-password')
        .lean();
      if (user) return user;
    } catch {}
  }
  const existingMem = findMemoryUserById(id);
  const nextTokenVersion = Number(existingMem?.tokenVersion || 0) + 1;
  const updated = updateMemoryUser(id, { role, tokenVersion: nextTokenVersion });
  if (!updated) return null;
  const { password, ...safeUser } = updated;
  return safeUser;
};

export const changeUserStatus = async (id, status) => {
  const isRevoking = ['suspended', 'inactive', 'blocked'].includes(String(status || '').toLowerCase());
  if (isDBConnected() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const updateOp = isRevoking
        ? { $set: { status }, $inc: { tokenVersion: 1 } }
        : { $set: { status } };
      const user = await User.findByIdAndUpdate(id, updateOp, { new: true })
        .select('-password')
        .lean();
      if (user) return user;
    } catch {}
  }
  const existingMem = findMemoryUserById(id);
  const nextTokenVersion = isRevoking ? Number(existingMem?.tokenVersion || 0) + 1 : Number(existingMem?.tokenVersion || 0);
  const updated = updateMemoryUser(id, { status, tokenVersion: nextTokenVersion });
  if (!updated) return null;
  const { password, ...safeUser } = updated;
  return safeUser;
};

export const removeUserById = async (id) => {
  if (isDBConnected() && mongoose.Types.ObjectId.isValid(id)) {
    try {
      const user = await User.findByIdAndDelete(id);
      if (user) return true;
    } catch {}
  }
  return Boolean(removeMemoryUser(id));
};
