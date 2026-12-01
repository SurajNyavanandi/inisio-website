export type MilestoneStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Completed'
  | 'Delayed'
  | 'Blocked'
  | 'Not Applicable';

export type ProjectNature = 'Greenfield' | 'Expansion';

export interface MilestoneComment {
  id: string;
  text: string;
  author: string;
  createdAt: string;
}

export interface MilestoneSupportingDocument {
  documentId: string;
  fileName: string;
  category: string;
  fileUrl?: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface ExecutionMilestone {
  milestoneId: string;
  milestoneKey?: string;
  stepNumber: number;
  stage: string;
  title: string;
  description: string;
  status: MilestoneStatus;
  plannedStartDate: string;
  plannedCompletionDate: string;
  actualCompletionDate: string;
  completedBy?: string;
  responsiblePerson: string;
  assignedAdvisor?: string;
  supportingDocuments: MilestoneSupportingDocument[];
  comments: MilestoneComment[];
  notApplicableReason?: string;
  dependencies: string[];
  weight: number;
  isOptional: boolean;
  defaultDocumentChecklist: string[];
  suggestedDurationDays: number;
  isCustom?: boolean;
  retainedFromPreviousTemplate?: boolean;
}

export interface JourneyActivityLogEntry {
  id: string;
  type: string;
  milestoneId?: string;
  message: string;
  actor: string;
  timestamp: string;
}

export interface JourneyTemplateHistoryEntry {
  previousTemplateId?: string;
  templateId: string;
  templateVersion: string;
  industry: string;
  projectType: string;
  projectNature: ProjectNature;
  appliedAt: string;
  appliedBy: string;
  action: 'initialized' | 'switched';
  reason?: string;
}

export interface ExecutionJourney {
  templateId: string;
  templateVersion: string;
  industry: string;
  resolvedIndustry?: string;
  projectType: string;
  projectNature: ProjectNature;
  scaleTier?: string;
  scaleNotes?: string;
  location: string;
  estimatedCostCr: number;
  currentProjectStage?: string;
  description: string;
  progressPct: number;
  completedCount: number;
  applicableCount: number;
  notApplicableCount: number;
  inProgressCount: number;
  delayedOrBlockedCount: number;
  totalCount: number;
  completedWeight: number;
  totalApplicableWeight: number;
  milestones: ExecutionMilestone[];
  templateHistory: JourneyTemplateHistoryEntry[];
  activityLog: JourneyActivityLogEntry[];
  updatedAt: string;
}

export interface JourneyTemplateSummary {
  templateId: string;
  version: string;
  industry: string;
  industryAliases: string[];
  projectTypes: string[];
  applicableNatures: ProjectNature[];
  scaleNotes?: string;
  description: string;
  milestoneCount: number;
}

export const EXECUTION_STAGES: string[] = [
  'Stage 1 — Project Planning',
  'Stage 2 — Land & Infrastructure',
  'Stage 3 — Project Preparation',
  'Stage 4 — Approvals & Licensing',
  'Stage 5 — Funding',
  'Stage 6 — Implementation',
  'Stage 7 — Project Commencement',
];

export const MILESTONE_STATUS_OPTIONS: MilestoneStatus[] = [
  'Not Started',
  'In Progress',
  'Completed',
  'Delayed',
  'Blocked',
  'Not Applicable',
];

export const PROJECT_STAGE_OPTIONS: string[] = [
  'Project Planning',
  'Land & Infrastructure',
  'Project Preparation / DPR',
  'Approvals & Licensing',
  'Funding & Bank Application',
  'Implementation & Construction',
  'Trial Run & Commencement',
];

export const INDUSTRY_PROJECT_TYPE_OPTIONS: Record<string, string[]> = {
  'Renewable Energy & CBG / Bio-Gas': [
    'LPG Bottling / Gas Distribution Plant',
    'CBG / Bio-CNG Plant',
    'City Gas & Industrial Fuel Depot',
  ],
  'Food Processing & Cold Chain': [
    'Dairy Processing Unit',
    'Food Processing & Packaging Plant',
    'Cold Chain & Controlled Atmosphere Storage',
  ],
  'Pharmaceuticals & Healthcare': [
    'Multi-Specialty Hospital Project',
    'Diagnostic & Specialty Care Centre',
    'Pharmaceutical / Medical Unit',
  ],
  'Manufacturing & Heavy Industry': [
    'Industrial Manufacturing Unit',
    'Engineering / Auto Component Plant',
    'Textiles / Garment Facility',
    'Chemicals / Packaging Plant',
  ],
  'Solar & Wind Power Infrastructure': [
    'Ground-Mounted Solar / Open Access Plant',
    'C&I Captive Solar / Wind Hybrid',
  ],
  'Renewable Energy & Solar': [
    'Ground-Mounted Solar / Open Access Plant',
    'C&I Captive Solar / Wind Hybrid',
  ],
  'Logistics & Warehousing': [
    'Grade-A Industrial / Logistics Park',
    'Agri / Bonded Warehouse Facility',
  ],
  'Textiles & Apparel': ['Textiles / Garment Facility', 'Spinning & Weaving Unit'],
  'Chemicals & Fertilizers': ['Chemicals / Packaging Plant', 'Specialty Chemical Unit'],
  'Specialty Chemicals': ['Specialty Chemical Unit', 'Chemicals / Packaging Plant'],
  'Pharmaceuticals & Life Sciences': ['Pharmaceutical / Medical Unit', 'Multi-Specialty Hospital Project'],
  'Real Estate & Commercial Infra': ['Greenfield Commercial / Industrial Project', 'Business Expansion Project'],
  'Hotels & Hospitality': ['Greenfield Commercial / Industrial Project', 'Service / Infrastructure Facility'],
  'Hospitality & Commercial': ['Greenfield Commercial / Industrial Project', 'Service / Infrastructure Facility'],
  'Data Centers & Tech Parks': ['Service / Infrastructure Facility', 'Greenfield Commercial / Industrial Project'],
  'Other Greenfield Sector': ['Greenfield Commercial / Industrial Project', 'Service / Infrastructure Facility', 'Business Expansion Project'],
};

export const getProjectTypesForIndustry = (industry: string): string[] => {
  if (industry && INDUSTRY_PROJECT_TYPE_OPTIONS[industry]) {
    return INDUSTRY_PROJECT_TYPE_OPTIONS[industry];
  }
  const lower = String(industry || '').toLowerCase();
  if (lower.includes('lpg') || lower.includes('gas') || lower.includes('cbg')) {
    return INDUSTRY_PROJECT_TYPE_OPTIONS['Renewable Energy & CBG / Bio-Gas'];
  }
  if (lower.includes('food') || lower.includes('dairy')) {
    return INDUSTRY_PROJECT_TYPE_OPTIONS['Food Processing & Cold Chain'];
  }
  if (lower.includes('hospital') || lower.includes('health') || lower.includes('pharma')) {
    return INDUSTRY_PROJECT_TYPE_OPTIONS['Pharmaceuticals & Healthcare'];
  }
  if (lower.includes('solar') || lower.includes('wind')) {
    return INDUSTRY_PROJECT_TYPE_OPTIONS['Solar & Wind Power Infrastructure'];
  }
  if (lower.includes('logistic') || lower.includes('warehous')) {
    return INDUSTRY_PROJECT_TYPE_OPTIONS['Logistics & Warehousing'];
  }
  if (lower.includes('manufactur') || lower.includes('chemical') || lower.includes('textile')) {
    return INDUSTRY_PROJECT_TYPE_OPTIONS['Manufacturing & Heavy Industry'];
  }
  return INDUSTRY_PROJECT_TYPE_OPTIONS['Other Greenfield Sector'];
};

export const calculateJourneyProgress = (milestones: ExecutionMilestone[] = []) => {
  let totalApplicableWeight = 0;
  let completedWeight = 0;
  let applicableCount = 0;
  let completedCount = 0;
  let notApplicableCount = 0;
  let inProgressCount = 0;
  let delayedOrBlockedCount = 0;

  for (const item of milestones) {
    if (item.status === 'Not Applicable') {
      notApplicableCount += 1;
      continue;
    }
    const w = Number(item.weight) > 0 ? Number(item.weight) : 1;
    applicableCount += 1;
    totalApplicableWeight += w;

    if (item.status === 'Completed') {
      completedCount += 1;
      completedWeight += w;
    } else if (item.status === 'In Progress') {
      inProgressCount += 1;
    } else if (item.status === 'Delayed' || item.status === 'Blocked') {
      delayedOrBlockedCount += 1;
    }
  }

  return {
    progressPct: totalApplicableWeight > 0 ? Math.round((completedWeight / totalApplicableWeight) * 100) : 0,
    completedCount,
    applicableCount,
    notApplicableCount,
    inProgressCount,
    delayedOrBlockedCount,
    totalCount: milestones.length,
    completedWeight: Number(completedWeight.toFixed(2)),
    totalApplicableWeight: Number(totalApplicableWeight.toFixed(2)),
  };
};

export const formatJourneyDate = (isoDate?: string): string => {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const STATUS_BADGE_CLASSES: Record<MilestoneStatus, string> = {
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'In Progress': 'bg-blue-50 text-blue-700 border-blue-200',
  Delayed: 'bg-amber-50 text-amber-800 border-amber-200',
  Blocked: 'bg-rose-50 text-rose-700 border-rose-200',
  'Not Started': 'bg-slate-100 text-slate-600 border-slate-200',
  'Not Applicable': 'bg-slate-50 text-slate-400 border-slate-200',
};
