import Notification from '../models/Notification.js';
import { isDBConnected } from '../config/db.js';

let memoryNotifs = [];

const ADMIN_NOTIF_ROLES = new Set(['admin', 'superadmin', 'admin1', 'admin2', 'admin3']);

const buildNotificationScope = (requester = null) => {
  if (!requester) return null;
  if (ADMIN_NOTIF_ROLES.has(String(requester.role || '').toLowerCase())) {
    return {};
  }
  const cleanEmail = String(requester.email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  return { userEmail: cleanEmail };
};

export const getNotifications = async (query = {}, requester = null) => {
  const scope = buildNotificationScope(requester);
  if (scope === null) return [];

  if (isDBConnected()) {
    try {
      const filter = { ...scope };
      if (query.unread === 'true') {
        filter.read = false;
      }
      const notifs = await Notification.find(filter).sort({ createdAt: -1 }).limit(100).lean();
      return notifs;
    } catch (err) {
      console.warn('MongoDB query failed in getNotifications, using memory fallback:', err.message);
    }
  }

  let results = [...memoryNotifs];
  if (scope.userEmail) {
    results = results.filter((n) => String(n.userEmail || '').trim().toLowerCase() === scope.userEmail);
  }
  if (query.unread === 'true') {
    results = results.filter((n) => !n.read);
  }
  return results.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
};

export const createNotification = async (data) => {
  const normalizedData = {
    ...data,
    ...(data?.userEmail ? { userEmail: String(data.userEmail).trim().toLowerCase() } : {}),
  };

  if (isDBConnected()) {
    try {
      return await Notification.create({
        ...normalizedData,
        timestamp: new Date(),
      });
    } catch (err) {
      console.warn('Notification create warning:', err.message);
    }
  }

  const notif = {
    _id: `notif_${Date.now()}`,
    ...normalizedData,
    read: false,
    createdAt: new Date(),
    timestamp: new Date(),
  };
  memoryNotifs.unshift(notif);
  return notif;
};

export const markAsRead = async (id, requester = null) => {
  const scope = buildNotificationScope(requester);
  if (scope === null) return null;

  if (isDBConnected()) {
    try {
      return await Notification.findOneAndUpdate({ _id: id, ...scope }, { read: true }, { new: true });
    } catch (err) {}
  }
  const idx = memoryNotifs.findIndex(
    (n) =>
      String(n._id) === String(id) &&
      (!scope.userEmail || String(n.userEmail || '').trim().toLowerCase() === scope.userEmail)
  );
  if (idx !== -1) {
    memoryNotifs[idx].read = true;
    return memoryNotifs[idx];
  }
  return null;
};

export const markAllAsRead = async (requester = null) => {
  const scope = buildNotificationScope(requester);
  if (scope === null) return { message: 'All notifications marked as read' };

  if (isDBConnected()) {
    try {
      await Notification.updateMany({ read: false, ...scope }, { read: true });
    } catch (err) {}
  }
  memoryNotifs.forEach((n) => {
    if (!scope.userEmail || String(n.userEmail || '').trim().toLowerCase() === scope.userEmail) {
      n.read = true;
    }
  });
  return { message: 'All notifications marked as read' };
};

export const clearNotifications = async () => {
  if (isDBConnected()) {
    try {
      await Notification.deleteMany({});
    } catch (err) {}
  }
  memoryNotifs = [];
  return { message: 'All notifications cleared' };
};

export default {
  getNotifications,
  createNotification,
  markAsRead,
  markAllAsRead,
  clearNotifications,
};

