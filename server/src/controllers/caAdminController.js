import { sendSuccess, sendError } from '../utils/responseHandler.js';
import { getRefreshCookieOptions } from '../utils/generateToken.js';
import {
  authenticateCaAdminUser,
  computeCaAdminMetrics,
  queryCaAdminLeads,
  findNearestOnboardedConsultants,
} from '../services/caAdminService.js';
import {
  mockOcrExtractFromCard,
  checkDuplicateCa,
  createPendingCaProfile,
  getCaProfiles,
  updateCaProfileById,
  dispatchClaimInvitation,
  verifyClaimToken,
  activateCaProfile,
  getProfileReportsBySourceTag,
} from '../utils/caProfileStore.js';
import {
  claimInvitationTemplate,
  getClaimInvitationTemplate,
  saveClaimInvitationTemplate,
} from '../templates/claimInvitationEmail.js';
import {
  activationConfirmationTemplate,
  getActivationConfirmationTemplate,
  saveActivationConfirmationTemplate,
} from '../templates/activationConfirmationEmail.js';

export const authenticateCaAdmin = async (req, res, next) => {
  try {
    const { user, refreshToken } = await authenticateCaAdminUser({ ...(req.body || {}), req });
    if (refreshToken) {
      res.cookie('inisio_refresh_token', refreshToken, getRefreshCookieOptions());
    }
    return sendSuccess(res, user, 'Consultant Admin authenticated successfully');
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        ...(error.requiresPasswordSetup ? { requiresPasswordSetup: true } : {}),
        message: error.message,
      });
    }
    next(error);
  }
};

export const getCaAdminMetrics = async (req, res, next) => {
  try {
    const metrics = await computeCaAdminMetrics();
    return sendSuccess(res, metrics, 'Consultant network metrics computed successfully');
  } catch (error) {
    next(error);
  }
};

export const getCaAdminLeads = async (req, res, next) => {
  try {
    const result = await queryCaAdminLeads(req.query);
    return sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
};

export const getNearestConsultants = async (req, res, next) => {
  try {
    const result = await findNearestOnboardedConsultants({
      ...req.query,
      isAuthenticated: Boolean(req.user),
    });
    return sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
};

export const scanCardOcr = async (req, res, next) => {
  try {
    const cardData = await mockOcrExtractFromCard(req.body);
    return sendSuccess(res, cardData, 'Visiting card OCR parsed successfully');
  } catch (error) {
    next(error);
  }
};

export const checkDuplicate = async (req, res, next) => {
  try {
    const { email, phone, membershipNumber, excludeId } = req.body;
    const result = await checkDuplicateCa({ email, phone, membershipNumber, excludeId });
    return sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
};

export const createProfile = async (req, res, next) => {
  try {
    const profile = await createPendingCaProfile(req.body);
    return sendSuccess(res, profile, 'Pending Consultant profile created successfully', 201);
  } catch (error) {
    next(error);
  }
};

export const getProfiles = async (req, res, next) => {
  try {
    const { sourceTag, status, search, page, limit } = req.query;
    const profiles = await getCaProfiles({ sourceTag, status, search, page, limit });
    return sendSuccess(res, profiles);
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const updated = await updateCaProfileById(req.params.id, req.body, req.user);
    return sendSuccess(res, updated, 'Consultant profile updated successfully');
  } catch (error) {
    next(error);
  }
};

export const sendClaimInvitation = async (req, res, next) => {
  try {
    const { id } = req.params;
    let origin = req.headers.origin;
    if (!origin && req.headers.referer) {
      try {
        const urlObj = new URL(req.headers.referer);
        origin = `${urlObj.protocol}//${urlObj.host}`;
      } catch {
        origin = req.headers.referer;
      }
    }
    const result = await dispatchClaimInvitation(id, origin);
    return sendSuccess(res, result, result.message);
  } catch (error) {
    next(error);
  }
};

export const verifyClaim = async (req, res, next) => {
  try {
    const result = await verifyClaimToken(req.query.token);
    return sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
};

export const activateProfile = async (req, res, next) => {
  try {
    const result = await activateCaProfile(req.body);
    const { refreshToken, ...safeResult } = result || {};
    if (refreshToken) {
      res.cookie('inisio_refresh_token', refreshToken, getRefreshCookieOptions());
    }
    return sendSuccess(res, safeResult, safeResult.message);
  } catch (error) {
    next(error);
  }
};

export const getReports = async (req, res, next) => {
  try {
    const reports = await getProfileReportsBySourceTag();
    return sendSuccess(res, reports, 'Source tag reports fetched successfully');
  } catch (error) {
    next(error);
  }
};

export const getEmailTemplates = async (req, res, next) => {
  try {
    const [claimInvitation, activationConfirmation] = await Promise.all([
      getClaimInvitationTemplate(),
      getActivationConfirmationTemplate(),
    ]);
    return sendSuccess(res, {
      claimInvitation: claimInvitation || claimInvitationTemplate,
      activationConfirmation: activationConfirmation || activationConfirmationTemplate,
    });
  } catch (error) {
    next(error);
  }
};

export const updateEmailTemplate = async (req, res, next) => {
  try {
    const { type } = req.params;
    const { subject, html, text } = req.body;
    const updatedBy = req.user?.email || '';
    if (type === 'claim-invitation') {
      const updated = await saveClaimInvitationTemplate({ subject, html, text, updatedBy });
      return sendSuccess(res, updated, 'Claim invitation template updated successfully');
    }
    if (type === 'activation-confirmation') {
      const updated = await saveActivationConfirmationTemplate({ subject, html, text, updatedBy });
      return sendSuccess(res, updated, 'Activation confirmation template updated successfully');
    }
    return sendError(res, 'Unknown template type', 400);
  } catch (error) {
    next(error);
  }
};

export default {
  authenticateCaAdmin,
  getCaAdminMetrics,
  getCaAdminLeads,
  getNearestConsultants,
  scanCardOcr,
  checkDuplicate,
  createProfile,
  getProfiles,
  updateProfile,
  sendClaimInvitation,
  verifyClaim,
  activateProfile,
  getReports,
  getEmailTemplates,
  updateEmailTemplate,
};
