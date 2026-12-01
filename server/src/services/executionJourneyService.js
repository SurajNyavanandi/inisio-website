import crypto from 'node:crypto';
import Lead from '../models/Lead.js';
import Project from '../models/Project.js';
import { isDBConnected } from '../config/db.js';
import {
  EXECUTION_STAGES,
  MILESTONE_STATUSES,
  resolveJourneyTemplate,
} from '../data/executionJourneyTemplates.js';

const addDaysIsoDate = (startDate, daysToAdd) => {
  const d = new Date(startDate);
  d.setUTCDate(d.getUTCDate() + Math.max(0, Number(daysToAdd) || 0));
  return d.toISOString().slice(0, 10);
};

export const calculateJourneyProgress = (milestones = []) => {
  const list = Array.isArray(milestones) ? milestones : [];
  let totalApplicableWeight = 0;
  let completedWeight = 0;
  let applicableCount = 0;
  let completedCount = 0;
  let notApplicableCount = 0;
  let inProgressCount = 0;
  let delayedOrBlockedCount = 0;

  for (const item of list) {
    const status = String(item?.status || 'Not Started');
    if (status === 'Not Applicable') {
      notApplicableCount += 1;
      continue;
    }

    const weight = Number(item?.weight) > 0 ? Number(item.weight) : 1;
    applicableCount += 1;
    totalApplicableWeight += weight;

    if (status === 'Completed') {
      completedCount += 1;
      completedWeight += weight;
    } else if (status === 'In Progress') {
      inProgressCount += 1;
    } else if (status === 'Delayed' || status === 'Blocked') {
      delayedOrBlockedCount += 1;
    }
  }

  const progressPct =
    totalApplicableWeight > 0
      ? Math.round((completedWeight / totalApplicableWeight) * 100)
      : 0;

  return {
    progressPct,
    completedCount,
    applicableCount,
    notApplicableCount,
    inProgressCount,
    delayedOrBlockedCount,
    totalCount: list.length,
    completedWeight: Number(completedWeight.toFixed(2)),
    totalApplicableWeight: Number(totalApplicableWeight.toFixed(2)),
  };
};

const renumberMilestones = (milestones = []) =>
  milestones.map((item, idx) => ({
    ...item,
    stepNumber: idx + 1,
  }));

export const buildInitialJourney = ({
  industry = '',
  projectType = '',
  projectNature = 'Greenfield',
  location = 'India',
  estimatedCostCr = 0,
  currentProjectStage = '',
  actorName = 'Promoter',
  assessmentCompleted = false,
} = {}) => {
  const tpl = resolveJourneyTemplate({
    industry,
    projectType,
    projectNature,
    estimatedCostCr,
  });

  const now = new Date();
  let cursorDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const stageHint = String(currentProjectStage || '').toLowerCase();
  let activeStageHintIndex = 0;
  if (stageHint.includes('commence') || stageHint.includes('trial')) activeStageHintIndex = 6;
  else if (stageHint.includes('implement') || stageHint.includes('construct')) activeStageHintIndex = 5;
  else if (stageHint.includes('fund') || stageHint.includes('loan') || stageHint.includes('bank')) activeStageHintIndex = 4;
  else if (stageHint.includes('approv') || stageHint.includes('licens')) activeStageHintIndex = 3;
  else if (stageHint.includes('dpr') || stageHint.includes('prepar') || stageHint.includes('feasib')) activeStageHintIndex = 2;
  else if (stageHint.includes('land') || stageHint.includes('site')) activeStageHintIndex = 1;

  const milestones = tpl.milestones.map((m, idx) => {
    const startIso = cursorDate.toISOString().slice(0, 10);
    const endIso = addDaysIsoDate(cursorDate, m.suggestedDurationDays || 14);
    cursorDate = new Date(`${endIso}T00:00:00Z`);

    const stageIdx = EXECUTION_STAGES.findIndex((s) => s === m.stage);
    let initialStatus = 'Not Started';
    if (stageIdx === activeStageHintIndex && m.stepNumber === 1) {
      initialStatus = 'In Progress';
    } else if (activeStageHintIndex > 0 && stageIdx === activeStageHintIndex) {
      initialStatus = 'In Progress';
    } else if (assessmentCompleted && idx === 0) {
      initialStatus = 'In Progress';
    }

    return {
      milestoneId: `ms_${m.milestoneKey}_${crypto.randomUUID().slice(0, 6)}`,
      milestoneKey: m.milestoneKey,
      stepNumber: m.stepNumber,
      stage: m.stage,
      title: m.title,
      description: m.description,
      status: initialStatus,
      plannedStartDate: startIso,
      plannedCompletionDate: endIso,
      actualCompletionDate: '',
      completedBy: '',
      responsiblePerson: m.defaultResponsiblePerson || 'Promoter',
      assignedAdvisor: '',
      supportingDocuments: [],
      comments: [],
      notApplicableReason: '',
      dependencies: [...(m.dependencies || [])],
      weight: Number(m.weight) || 1,
      isOptional: Boolean(m.isOptional),
      defaultDocumentChecklist: [...(m.defaultDocumentChecklist || [])],
      suggestedDurationDays: Number(m.suggestedDurationDays) || 14,
      isCustom: false,
      retainedFromPreviousTemplate: false,
    };
  });

  const stats = calculateJourneyProgress(milestones);

  return {
    templateId: tpl.templateId,
    templateVersion: tpl.version,
    industry: industry || tpl.industry,
    resolvedIndustry: tpl.industry,
    projectType: projectType || tpl.projectTypes[0] || '',
    projectNature: tpl.resolvedNature,
    scaleTier: tpl.scaleTier,
    scaleNotes: tpl.scaleNotes,
    location: location || 'India',
    estimatedCostCr: Number(estimatedCostCr) || 0,
    currentProjectStage: currentProjectStage || 'Project Planning',
    description: tpl.description,
    ...stats,
    milestones,
    templateHistory: [
      {
        templateId: tpl.templateId,
        templateVersion: tpl.version,
        industry: industry || tpl.industry,
        projectType: projectType || tpl.projectTypes[0] || '',
        projectNature: tpl.resolvedNature,
        appliedAt: now.toISOString(),
        appliedBy: actorName || 'Promoter',
        action: 'initialized',
      },
    ],
    activityLog: [
      {
        id: `act_${Date.now()}`,
        type: 'JOURNEY_INITIALIZED',
        message: `Execution journey initialized from "${tpl.industry}" template (${tpl.resolvedNature}, v${tpl.version}).`,
        actor: actorName || 'Promoter',
        timestamp: now.toISOString(),
      },
    ],
    updatedAt: now.toISOString(),
  };
};

export const mergeJourneyTemplate = ({
  existingJourney,
  industry = '',
  projectType = '',
  projectNature = 'Greenfield',
  location = '',
  estimatedCostCr = 0,
  actorName = 'Promoter',
  reason = 'Updated project sector/type configuration',
} = {}) => {
  if (!existingJourney || !Array.isArray(existingJourney.milestones) || existingJourney.milestones.length === 0) {
    return buildInitialJourney({
      industry,
      projectType,
      projectNature,
      location,
      estimatedCostCr,
      actorName,
    });
  }

  const nextTpl = resolveJourneyTemplate({
    industry,
    projectType,
    projectNature,
    estimatedCostCr,
  });

  const now = new Date();
  const prevMilestones = existingJourney.milestones;

  // Preserve completed milestones, documented milestones, commented milestones, and custom milestones
  const preservedHistoryMilestones = [];
  const existingByKey = new Map();

  for (const prev of prevMilestones) {
    if (prev.milestoneKey) {
      existingByKey.set(prev.milestoneKey, prev);
    }
    const hasDocs = Array.isArray(prev.supportingDocuments) && prev.supportingDocuments.length > 0;
    const hasComments = Array.isArray(prev.comments) && prev.comments.length > 0;
    const shouldPreserveHistory = prev.isCustom || prev.status === 'Completed' || hasDocs || hasComments;

    if (shouldPreserveHistory) {
      const stillInNextTemplate = Boolean(
        prev.milestoneKey && nextTpl.milestones.some((nm) => nm.milestoneKey === prev.milestoneKey)
      );
      preservedHistoryMilestones.push({
        ...prev,
        retainedFromPreviousTemplate: !prev.isCustom && !stillInNextTemplate,
      });
    }
  }

  let cursorDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const mergedList = [];
  const addedKeys = new Set();

  for (const tplMs of nextTpl.milestones) {
    const startIso = cursorDate.toISOString().slice(0, 10);
    const endIso = addDaysIsoDate(cursorDate, tplMs.suggestedDurationDays || 14);
    cursorDate = new Date(`${endIso}T00:00:00Z`);

    const matchingPreserved = preservedHistoryMilestones.find(
      (p) => p.milestoneKey && p.milestoneKey === tplMs.milestoneKey
    );

    if (matchingPreserved) {
      addedKeys.add(tplMs.milestoneKey);
      mergedList.push({
        ...matchingPreserved,
        stage: tplMs.stage,
        dependencies: [...(tplMs.dependencies || [])],
        defaultDocumentChecklist: [...(tplMs.defaultDocumentChecklist || [])],
        retainedFromPreviousTemplate: false,
      });
    } else {
      const prevUncompleted = existingByKey.get(tplMs.milestoneKey);
      mergedList.push({
        milestoneId: prevUncompleted?.milestoneId || `ms_${tplMs.milestoneKey}_${crypto.randomUUID().slice(0, 6)}`,
        milestoneKey: tplMs.milestoneKey,
        stepNumber: tplMs.stepNumber,
        stage: tplMs.stage,
        title: tplMs.title,
        description: tplMs.description,
        status: prevUncompleted?.status || 'Not Started',
        plannedStartDate: prevUncompleted?.plannedStartDate || startIso,
        plannedCompletionDate: prevUncompleted?.plannedCompletionDate || endIso,
        actualCompletionDate: prevUncompleted?.actualCompletionDate || '',
        completedBy: prevUncompleted?.completedBy || '',
        responsiblePerson: prevUncompleted?.responsiblePerson || tplMs.defaultResponsiblePerson || 'Promoter',
        assignedAdvisor: prevUncompleted?.assignedAdvisor || '',
        supportingDocuments: prevUncompleted?.supportingDocuments || [],
        comments: prevUncompleted?.comments || [],
        notApplicableReason: prevUncompleted?.notApplicableReason || '',
        dependencies: [...(tplMs.dependencies || [])],
        weight: Number(tplMs.weight) || 1,
        isOptional: Boolean(tplMs.isOptional),
        defaultDocumentChecklist: [...(tplMs.defaultDocumentChecklist || [])],
        suggestedDurationDays: Number(tplMs.suggestedDurationDays) || 14,
        isCustom: false,
        retainedFromPreviousTemplate: false,
      });
    }
  }

  // Append retained historical / custom milestones that are not in the new template so zero history is lost
  for (const retained of preservedHistoryMilestones) {
    if (!retained.milestoneKey || !addedKeys.has(retained.milestoneKey)) {
      if (!mergedList.some((m) => m.milestoneId === retained.milestoneId)) {
        mergedList.push(retained);
      }
    }
  }

  const finalMilestones = renumberMilestones(mergedList);
  const stats = calculateJourneyProgress(finalMilestones);

  const prevHistory = Array.isArray(existingJourney.templateHistory)
    ? existingJourney.templateHistory
    : [];
  const prevActivity = Array.isArray(existingJourney.activityLog)
    ? existingJourney.activityLog
    : [];

  return {
    ...existingJourney,
    templateId: nextTpl.templateId,
    templateVersion: nextTpl.version,
    industry: industry || nextTpl.industry,
    resolvedIndustry: nextTpl.industry,
    projectType: projectType || nextTpl.projectTypes[0] || '',
    projectNature: nextTpl.resolvedNature,
    scaleTier: nextTpl.scaleTier,
    scaleNotes: nextTpl.scaleNotes,
    location: location || existingJourney.location || 'India',
    estimatedCostCr: Number(estimatedCostCr) || existingJourney.estimatedCostCr || 0,
    description: nextTpl.description,
    ...stats,
    milestones: finalMilestones,
    templateHistory: [
      ...prevHistory,
      {
        previousTemplateId: existingJourney.templateId,
        templateId: nextTpl.templateId,
        templateVersion: nextTpl.version,
        industry: industry || nextTpl.industry,
        projectType: projectType || nextTpl.projectTypes[0] || '',
        projectNature: nextTpl.resolvedNature,
        appliedAt: now.toISOString(),
        appliedBy: actorName || 'Promoter',
        action: 'switched',
        reason,
      },
    ],
    activityLog: [
      {
        id: `act_${Date.now()}`,
        type: 'TEMPLATE_CHANGED',
        message: `Switched journey template from "${existingJourney.industry || existingJourney.templateId}" to "${industry || nextTpl.industry}" while preserving completed milestones & documents.`,
        actor: actorName || 'Promoter',
        timestamp: now.toISOString(),
      },
      ...prevActivity.slice(0, 49),
    ],
    updatedAt: now.toISOString(),
  };
};

export const applyMilestoneUpdateToJourney = (journey, payload = {}, actor = {}) => {
  const actorLabel = String(actor?.name || actor?.email || 'Promoter').trim();
  const nowIso = new Date().toISOString();
  const milestones = Array.isArray(journey?.milestones) ? [...journey.milestones] : [];
  const idx = milestones.findIndex((m) => m.milestoneId === payload.milestoneId);

  if (idx === -1) {
    const err = new Error('Milestone not found in project journey');
    err.statusCode = 404;
    throw err;
  }

  const prev = { ...milestones[idx] };
  const next = { ...prev };
  const logEntries = [];

  if (payload.status !== undefined && MILESTONE_STATUSES.includes(payload.status)) {
    next.status = payload.status;
    if (payload.status === 'Completed' && prev.status !== 'Completed') {
      next.actualCompletionDate = payload.actualCompletionDate || nowIso;
      next.completedBy = actorLabel;
      next.notApplicableReason = '';
      logEntries.push({
        id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        type: 'MILESTONE_COMPLETED',
        milestoneId: next.milestoneId,
        message: `Marked "${next.title}" as Completed.`,
        actor: actorLabel,
        timestamp: nowIso,
      });
    } else if (payload.status !== 'Completed') {
      if (prev.status === 'Completed') {
        next.actualCompletionDate = '';
        next.completedBy = '';
      }
      if (payload.status === 'Not Applicable') {
        next.notApplicableReason = String(payload.notApplicableReason || next.notApplicableReason || '').trim();
      } else {
        next.notApplicableReason = '';
      }
      if (prev.status !== payload.status) {
        logEntries.push({
          id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          type: 'MILESTONE_STATUS_UPDATED',
          milestoneId: next.milestoneId,
          message: `Updated "${next.title}" status from ${prev.status} to ${payload.status}${
            next.notApplicableReason ? ` (${next.notApplicableReason})` : ''
          }.`,
          actor: actorLabel,
          timestamp: nowIso,
        });
      }
    }
  }

  if (payload.plannedStartDate !== undefined) next.plannedStartDate = String(payload.plannedStartDate || '');
  if (payload.plannedCompletionDate !== undefined) next.plannedCompletionDate = String(payload.plannedCompletionDate || '');
  if (payload.responsiblePerson !== undefined) next.responsiblePerson = String(payload.responsiblePerson || '').trim() || 'Promoter';
  if (payload.assignedAdvisor !== undefined) {
    const cleanAdvisor = String(payload.assignedAdvisor || '').trim();
    if (cleanAdvisor !== prev.assignedAdvisor) {
      next.assignedAdvisor = cleanAdvisor;
      if (cleanAdvisor) {
        logEntries.push({
          id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          type: 'MILESTONE_ASSIGNED',
          milestoneId: next.milestoneId,
          message: `Assigned "${next.title}" to ${cleanAdvisor}.`,
          actor: actorLabel,
          timestamp: nowIso,
        });
      }
    }
  }
  if (payload.notApplicableReason !== undefined && next.status === 'Not Applicable') {
    next.notApplicableReason = String(payload.notApplicableReason || '').trim();
  }
  if (payload.weight !== undefined && Number(payload.weight) > 0) {
    next.weight = Number(payload.weight);
  }

  if (payload.newComment && String(payload.newComment).trim()) {
    const commentText = String(payload.newComment).trim();
    const existingComments = Array.isArray(next.comments) ? [...next.comments] : [];
    existingComments.unshift({
      id: `cmt_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      text: commentText,
      author: actorLabel,
      createdAt: nowIso,
    });
    next.comments = existingComments;
    logEntries.push({
      id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: 'MILESTONE_COMMENT',
      milestoneId: next.milestoneId,
      message: `Comment added on "${next.title}": "${commentText.slice(0, 80)}${commentText.length > 80 ? '...' : ''}"`,
      actor: actorLabel,
      timestamp: nowIso,
    });
  }

  if (payload.supportingDocument && payload.supportingDocument.fileName) {
    const docs = Array.isArray(next.supportingDocuments) ? [...next.supportingDocuments] : [];
    docs.unshift({
      documentId: String(payload.supportingDocument.documentId || `doc_${Date.now()}`),
      fileName: String(payload.supportingDocument.fileName),
      category: String(payload.supportingDocument.category || 'Other Document'),
      fileUrl: String(payload.supportingDocument.fileUrl || ''),
      uploadedAt: nowIso,
      uploadedBy: actorLabel,
    });
    next.supportingDocuments = docs;
    logEntries.push({
      id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type: 'MILESTONE_DOCUMENT_UPLOADED',
      milestoneId: next.milestoneId,
      message: `Uploaded supporting document "${payload.supportingDocument.fileName}" under "${next.title}".`,
      actor: actorLabel,
      timestamp: nowIso,
    });
  }

  milestones[idx] = next;
  const stats = calculateJourneyProgress(milestones);
  const existingLog = Array.isArray(journey?.activityLog) ? journey.activityLog : [];

  return {
    ...journey,
    ...stats,
    milestones,
    activityLog: [...logEntries, ...existingLog].slice(0, 60),
    updatedAt: nowIso,
  };
};

export const addCustomMilestoneToJourney = (journey, payload = {}, actor = {}) => {
  const actorLabel = String(actor?.name || actor?.email || 'Promoter').trim();
  const nowIso = new Date().toISOString();
  const milestones = Array.isArray(journey?.milestones) ? [...journey.milestones] : [];
  const title = String(payload.title || '').trim();
  if (!title) {
    const err = new Error('Custom milestone title is required');
    err.statusCode = 400;
    throw err;
  }

  const stage = EXECUTION_STAGES.includes(payload.stage) ? payload.stage : EXECUTION_STAGES[5];
  const todayIso = nowIso.slice(0, 10);
  const customItem = {
    milestoneId: `ms_custom_${crypto.randomUUID().slice(0, 8)}`,
    milestoneKey: `custom_${Date.now()}`,
    stepNumber: milestones.length + 1,
    stage,
    title,
    description: String(payload.description || 'Custom promoter milestone').trim(),
    status: MILESTONE_STATUSES.includes(payload.status) ? payload.status : 'Not Started',
    plannedStartDate: String(payload.plannedStartDate || todayIso),
    plannedCompletionDate: String(payload.plannedCompletionDate || addDaysIsoDate(todayIso, 14)),
    actualCompletionDate: payload.status === 'Completed' ? nowIso : '',
    completedBy: payload.status === 'Completed' ? actorLabel : '',
    responsiblePerson: String(payload.responsiblePerson || 'Promoter').trim(),
    assignedAdvisor: String(payload.assignedAdvisor || '').trim(),
    supportingDocuments: [],
    comments: [],
    notApplicableReason: '',
    dependencies: [],
    weight: Number(payload.weight) > 0 ? Number(payload.weight) : 1,
    isOptional: false,
    defaultDocumentChecklist: [],
    suggestedDurationDays: 14,
    isCustom: true,
    retainedFromPreviousTemplate: false,
  };

  // Insert right after the last milestone of the chosen stage so timeline stays stage-ordered
  let insertIdx = milestones.length;
  for (let i = milestones.length - 1; i >= 0; i -= 1) {
    if (milestones[i].stage === stage) {
      insertIdx = i + 1;
      break;
    }
  }
  milestones.splice(insertIdx, 0, customItem);

  const numbered = renumberMilestones(milestones);
  const stats = calculateJourneyProgress(numbered);
  const existingLog = Array.isArray(journey?.activityLog) ? journey.activityLog : [];

  return {
    ...journey,
    ...stats,
    milestones: numbered,
    activityLog: [
      {
        id: `act_${Date.now()}`,
        type: 'CUSTOM_MILESTONE_ADDED',
        milestoneId: customItem.milestoneId,
        message: `Added custom milestone "${customItem.title}" under ${stage}.`,
        actor: actorLabel,
        timestamp: nowIso,
      },
      ...existingLog.slice(0, 59),
    ],
    updatedAt: nowIso,
  };
};

export const hydrateOrBuildJourneyForRecord = (record = {}, actorName = 'Promoter') => {
  if (
    record?.executionJourney &&
    Array.isArray(record.executionJourney.milestones) &&
    record.executionJourney.milestones.length > 0
  ) {
    const stats = calculateJourneyProgress(record.executionJourney.milestones);
    return {
      ...record.executionJourney,
      ...stats,
    };
  }

  return buildInitialJourney({
    industry: record.industry || '',
    projectType: record.projectType || record.subSector || '',
    projectNature: record.projectNature || 'Greenfield',
    location: record.location || 'India',
    estimatedCostCr: record.totalCostCr ?? record.capexCr ?? record.projectCost ?? 0,
    currentProjectStage: record.currentProjectStage || record.stage || '',
    actorName,
    assessmentCompleted: Boolean(record.assessmentCompleted),
  });
};

export const persistRecordJourney = async ({
  recordType,
  record,
  journey,
  updatedFields = {},
  memoryLeads = [],
  memoryProjects = [],
}) => {
  if (isDBConnected() && record?._id && !String(record._id).startsWith('lead_') && !String(record._id).startsWith('proj_')) {
    const Model = recordType === 'project' ? Project : Lead;
    const saved = await Model.findByIdAndUpdate(
      record._id,
      { $set: { executionJourney: journey, ...updatedFields } },
      { new: true }
    );
    if (saved) return saved;
  }

  const targetList = recordType === 'project' ? memoryProjects : memoryLeads;
  const idx = targetList.findIndex(
    (item) => String(item._id || item.id) === String(record?._id || record?.id)
  );
  if (idx !== -1) {
    targetList[idx] = {
      ...targetList[idx],
      ...updatedFields,
      executionJourney: journey,
      updatedAt: new Date(),
    };
    return targetList[idx];
  }
  return { ...record, ...updatedFields, executionJourney: journey };
};

export default {
  EXECUTION_STAGES,
  MILESTONE_STATUSES,
  calculateJourneyProgress,
  buildInitialJourney,
  mergeJourneyTemplate,
  applyMilestoneUpdateToJourney,
  addCustomMilestoneToJourney,
  hydrateOrBuildJourneyForRecord,
  persistRecordJourney,
};
