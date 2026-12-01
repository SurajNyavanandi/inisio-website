import leadService from '../services/leadService.js';
import { listJourneyTemplateSummaries } from '../data/executionJourneyTemplates.js';
import { sendSuccess, sendError } from '../utils/responseHandler.js';

export const getLeads = async (req, res, next) => {
  try {
    const leads = await leadService.getAllLeads(req.query, req.user);
    return sendSuccess(res, leads, 'Leads retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createLead = async (req, res, next) => {
  try {
    const lead = await leadService.createLead(req.body, req.user || null);
    return sendSuccess(res, lead, 'Lead captured successfully', 201);
  } catch (error) {
    next(error);
  }
};

export const getLeadById = async (req, res, next) => {
  try {
    const lead = await leadService.getLeadById(req.params.id, req.user);
    return sendSuccess(res, lead, 'Lead retrieved');
  } catch (error) {
    next(error);
  }
};

export const updateLead = async (req, res, next) => {
  try {
    const lead = await leadService.updateLead(req.params.id, req.body, req.user);
    return sendSuccess(res, lead, 'Lead updated successfully');
  } catch (error) {
    next(error);
  }
};

export const deleteLead = async (req, res, next) => {
  try {
    await leadService.deleteLead(req.params.id, req.user);
    return sendSuccess(res, null, 'Lead deleted successfully');
  } catch (error) {
    next(error);
  }
};

export const clearAllLeads = async (req, res, next) => {
  try {
    const result = await leadService.clearAllLeads(req.user);
    return sendSuccess(res, result, 'All leads cleared');
  } catch (error) {
    next(error);
  }
};

export const assignLead = async (req, res, next) => {
  try {
    const lead = await leadService.assignLead(req.params.id, req.body, req.user);
    return sendSuccess(res, lead, 'Project assignment updated');
  } catch (error) {
    next(error);
  }
};

export const updateLeadProgress = async (req, res, next) => {
  try {
    const lead = await leadService.updateLeadProgress(req.params.id, req.body, req.user);
    return sendSuccess(res, lead, 'Project progress updated');
  } catch (error) {
    next(error);
  }
};

export const requestPromoterFundAssistance = async (req, res, next) => {
  try {
    const result = await leadService.requestPromoterFundAssistance(req.body, req.user || null);
    return sendSuccess(
      res,
      result,
      'Promoter fund assistance request tagged and emails dispatched to promoter and lead owner',
      201
    );
  } catch (error) {
    next(error);
  }
};

export const getJourneyTemplates = async (req, res, next) => {
  try {
    return sendSuccess(res, listJourneyTemplateSummaries(), 'Execution journey templates retrieved');
  } catch (error) {
    next(error);
  }
};

export const getLeadJourney = async (req, res, next) => {
  try {
    const journey = await leadService.getProjectExecutionJourney(req.params.id, req.user);
    return sendSuccess(res, journey, 'Execution journey retrieved');
  } catch (error) {
    next(error);
  }
};

export const updateLeadJourney = async (req, res, next) => {
  try {
    const journey = await leadService.updateProjectExecutionJourney(req.params.id, req.body, req.user);
    return sendSuccess(res, journey, 'Execution journey updated');
  } catch (error) {
    next(error);
  }
};

export default {
  getLeads,
  createLead,
  getLeadById,
  updateLead,
  deleteLead,
  clearAllLeads,
  assignLead,
  updateLeadProgress,
  requestPromoterFundAssistance,
  getJourneyTemplates,
  getLeadJourney,
  updateLeadJourney,
};
