import Consultation from '../models/Consultation.js';
import leadService from './leadService.js';
import notificationService from './notificationService.js';
import { isDBConnected } from '../config/db.js';
import { sendConsultationConfirmationEmail } from '../utils/emailService.js';

let memoryConsultations = [];

export const createConsultation = async (data) => {
  let createdItem = null;

  if (isDBConnected()) {
    try {
      createdItem = await Consultation.create(data);
    } catch (err) {
      console.warn('MongoDB create failed in createConsultation, using memory fallback:', err.message);
    }
  }

  if (!createdItem) {
    createdItem = {
      _id: `cons_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      ...data,
      status: (data.status || 'pending').toLowerCase(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryConsultations.unshift(createdItem);
  }

  // Ensure a Lead record & Notification are created/linked across both DB & memory modes
  try {
    await leadService.createLead({
      fullName: createdItem.fullName || 'Consultation Lead',
      mobile: createdItem.phone || 'N/A',
      email: createdItem.email || 'consultation@inisio.in',
      projectName: createdItem.companyName ? `${createdItem.companyName} Greenfield` : `${createdItem.industry || 'Advisory'} Project`,
      industry: createdItem.industry || 'General Sector',
      location: 'India',
      totalCostCr: createdItem.projectCostCr || '0',
      loanRequiredCr: '0',
      source: 'Advisory Call Booked',
      downloadedPDF: false,
      notes: createdItem.additionalNotes || createdItem.message || '',
      consultationStatus: 'Pending',
    });

    await notificationService.createNotification({
      title: 'New Consultation Booking',
      message: `${createdItem.fullName || 'A promoter'} booked a free 1-on-1 advisory session for ₹${createdItem.projectCostCr || 'N/A'} Cr project.`,
      type: 'consultation',
    });
  } catch (err) {
    console.warn('Lead/Notification sync in createConsultation warning:', err.message);
  }

  if (createdItem.email) {
    sendConsultationConfirmationEmail({
      to: createdItem.email,
      name: createdItem.fullName || 'Valued Promoter',
      phone: createdItem.phone || '',
      companyName: createdItem.companyName || '',
      projectCostCr: createdItem.projectCostCr || '',
      capexAmount: createdItem.projectCostCr || '',
      preferredDate: createdItem.preferredDate,
      preferredTime: createdItem.preferredTime,
      topic: createdItem.projectStage || createdItem.industry || createdItem.message || 'Greenfield Project Bankability Consultation',
    }).catch((e) => console.warn('Consultation confirmation email error:', e.message));
  }

  return createdItem;
};

const ADMIN_CONSULT_ROLES = new Set(['admin', 'superadmin', 'admin1', 'admin2', 'admin3']);

const canAccessConsultation = (consultation, requester = null) => {
  if (!requester) return false;
  const role = String(requester.role || '').toLowerCase();
  if (ADMIN_CONSULT_ROLES.has(role)) return true;

  const assigned = String(consultation?.assignedAdvisor || '').trim().toLowerCase();
  const reqEmail = String(requester.email || '').trim().toLowerCase();
  const reqName = String(requester.name || '').trim().toLowerCase();
  if (!assigned) return false;

  return Boolean(
    (reqEmail && (assigned === reqEmail || assigned.includes(reqEmail))) ||
      (reqName && reqName.length >= 2 && assigned === reqName)
  );
};

export const getAllConsultations = async (filter = {}, requester = null) => {
  if (!requester) return [];
  const role = String(requester.role || '').toLowerCase();
  const isAdmin = ADMIN_CONSULT_ROLES.has(role);
  const limit = Math.min(Math.max(parseInt(filter.limit, 10) || 50, 1), 100);

  const safeDbQuery = {};
  if (typeof filter.status === 'string' && ['pending', 'confirmed', 'completed', 'cancelled'].includes(filter.status.toLowerCase())) {
    safeDbQuery.status = filter.status.toLowerCase();
  }

  let items = [];
  if (isDBConnected()) {
    try {
      items = await Consultation.find(safeDbQuery).sort({ createdAt: -1 }).limit(limit).lean();
    } catch (err) {
      console.warn('MongoDB query failed in getAllConsultations, using memory fallback:', err.message);
      items = memoryConsultations.slice(0, limit);
    }
  } else {
    items = memoryConsultations.slice(0, limit);
    if (safeDbQuery.status) {
      items = items.filter((c) => String(c.status || '').toLowerCase() === safeDbQuery.status);
    }
  }

  return isAdmin ? items : items.filter((item) => canAccessConsultation(item, requester));
};

export const getConsultationById = async (id, requester = null) => {
  let found = null;
  if (isDBConnected()) {
    try {
      found = await Consultation.findById(id).lean();
    } catch (err) {}
  }
  if (!found) {
    found = memoryConsultations.find((c) => String(c._id) === String(id));
  }
  if (!found) {
    const error = new Error('Consultation booking not found');
    error.statusCode = 404;
    throw error;
  }
  if (!canAccessConsultation(found, requester)) {
    const error = new Error('Access denied: You are not authorized to view this consultation booking');
    error.statusCode = 403;
    throw error;
  }
  return found;
};

export const updateConsultationStatus = async (id, status, feedback = '', requester = null) => {
  if (isDBConnected()) {
    try {
      const item = await Consultation.findById(id);
      if (item) {
        if (!canAccessConsultation(item, requester)) {
          const error = new Error('Access denied: You are not authorized to update this consultation booking');
          error.statusCode = 403;
          throw error;
        }
        if (status) item.status = status;
        if (feedback !== undefined && feedback !== '') item.feedback = feedback;
        return await item.save();
      }
    } catch (err) {
      if (err.statusCode) throw err;
    }
  }

  const idx = memoryConsultations.findIndex((c) => String(c._id) === String(id));
  if (idx === -1) {
    const error = new Error('Consultation booking not found');
    error.statusCode = 404;
    throw error;
  }
  if (!canAccessConsultation(memoryConsultations[idx], requester)) {
    const error = new Error('Access denied: You are not authorized to update this consultation booking');
    error.statusCode = 403;
    throw error;
  }
  if (status) memoryConsultations[idx].status = status;
  if (feedback !== undefined && feedback !== '') memoryConsultations[idx].feedback = feedback;
  memoryConsultations[idx].updatedAt = new Date();
  return memoryConsultations[idx];
};

export default {
  createConsultation,
  getAllConsultations,
  getConsultationById,
  updateConsultationStatus,
};
