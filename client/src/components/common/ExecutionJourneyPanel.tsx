import React, { useState, useEffect, useCallback } from 'react';
import {
  Check,
  Clock,
  AlertTriangle,
  Ban,
  MinusCircle,
  ChevronDown,
  ChevronUp,
  Plus,
  Calendar,
  FileText,
  Upload,
  MessageSquare,
  UserCheck,
  History,
  RefreshCw,
  Download,
  Sparkles,
  CheckCircle2,
  Loader2,
  GitBranch,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../api/apiClient';
import { LeadRecord } from '../../utils/leadStore';
import {
  EXECUTION_STAGES,
  MILESTONE_STATUS_OPTIONS,
  INDUSTRY_PROJECT_TYPE_OPTIONS,
  STATUS_BADGE_CLASSES,
  ExecutionJourney,
  ExecutionMilestone,
  MilestoneStatus,
  ProjectNature,
  formatJourneyDate,
  getProjectTypesForIndustry,
} from '../../utils/executionJourney';
import { useToast } from './ui/Toast';
import { UISelect } from './ui/Select';

interface ExecutionJourneyPanelProps {
  project: LeadRecord;
  onJourneyUpdated?: (journey: ExecutionJourney, updatedRecordMeta?: Partial<LeadRecord>) => void;
  readOnly?: boolean;
}

const INDUSTRY_CHOICES = Object.keys(INDUSTRY_PROJECT_TYPE_OPTIONS);

export const ExecutionJourneyPanel: React.FC<ExecutionJourneyPanelProps> = ({
  project,
  onJourneyUpdated,
  readOnly = false,
}) => {
  const { toast: showToast } = useToast();
  const projectId = String(project?._id || project?.id || '').trim();

  const [journey, setJourney] = useState<ExecutionJourney | null>(project?.executionJourney || null);
  const [loading, setLoading] = useState<boolean>(!project?.executionJourney);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [expandedMilestoneId, setExpandedMilestoneId] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [showActivityLog, setShowActivityLog] = useState<boolean>(false);

  // Add custom milestone modal state
  const [showCustomModal, setShowCustomModal] = useState<boolean>(false);
  const [customStage, setCustomStage] = useState<string>(EXECUTION_STAGES[5]);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customDescription, setCustomDescription] = useState<string>('');
  const [customPlannedStart, setCustomPlannedStart] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [customPlannedEnd, setCustomPlannedEnd] = useState<string>('');
  const [customResponsible, setCustomResponsible] = useState<string>('Promoter');

  // Switch industry / template modal state
  const [showSwitchModal, setShowSwitchModal] = useState<boolean>(false);
  const [switchIndustry, setSwitchIndustry] = useState<string>(project?.industry || INDUSTRY_CHOICES[0]);
  const [switchProjectType, setSwitchProjectType] = useState<string>(
    project?.projectType || getProjectTypesForIndustry(project?.industry || '')[0] || ''
  );
  const [switchNature, setSwitchNature] = useState<ProjectNature>(
    project?.projectNature === 'Expansion' ? 'Expansion' : 'Greenfield'
  );
  const [switchReason, setSwitchReason] = useState<string>('');
  const [switchConfirmChecked, setSwitchConfirmChecked] = useState<boolean>(false);

  // Per-milestone editable draft inputs (comments, N/A reason, advisor, dates)
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [naReasonDrafts, setNaReasonDrafts] = useState<Record<string, string>>({});
  const [advisorDrafts, setAdvisorDrafts] = useState<Record<string, string>>({});
  const [responsibleDrafts, setResponsibleDrafts] = useState<Record<string, string>>({});
  const [dateDrafts, setDateDrafts] = useState<Record<string, { start: string; end: string }>>({});
  const [uploadingMilestoneId, setUploadingMilestoneId] = useState<string | null>(null);

  const loadJourney = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const data = await api.leads.getJourney(projectId);
      if (data && Array.isArray(data.milestones)) {
        setJourney(data);
        if (!expandedMilestoneId) {
          const active =
            data.milestones.find((m: ExecutionMilestone) => m.status === 'In Progress') ||
            data.milestones.find((m: ExecutionMilestone) => m.status !== 'Completed' && m.status !== 'Not Applicable');
          if (active) setExpandedMilestoneId(active.milestoneId);
        }
      }
    } catch (err: any) {
      if (project?.executionJourney) {
        setJourney(project.executionJourney);
      } else {
        showToast(err?.message || 'Unable to load project execution journey.', { type: 'error' });
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (project?.executionJourney?.milestones?.length) {
      setJourney(project.executionJourney);
      setLoading(false);
      const active =
        project.executionJourney.milestones.find((m: ExecutionMilestone) => m.status === 'In Progress') ||
        project.executionJourney.milestones.find(
          (m: ExecutionMilestone) => m.status !== 'Completed' && m.status !== 'Not Applicable'
        );
      if (active) setExpandedMilestoneId((prev) => prev || active.milestoneId);
    } else if (projectId) {
      loadJourney();
    }
  }, [projectId, project?.executionJourney, loadJourney]);

  useEffect(() => {
    setSwitchIndustry(journey?.industry || project?.industry || INDUSTRY_CHOICES[0]);
    setSwitchProjectType(
      journey?.projectType ||
        project?.projectType ||
        getProjectTypesForIndustry(journey?.industry || project?.industry || '')[0] ||
        ''
    );
    setSwitchNature((journey?.projectNature || project?.projectNature) === 'Expansion' ? 'Expansion' : 'Greenfield');
  }, [journey?.industry, journey?.projectType, journey?.projectNature, project?.industry, project?.projectType, project?.projectNature]);

  const mutateJourney = async (payload: any, savingKey: string, successMessage?: string) => {
    if (!projectId) return;
    setSavingId(savingKey);
    try {
      const updated = await api.leads.updateJourney(projectId, payload);
      setJourney(updated);
      if (onJourneyUpdated) {
        onJourneyUpdated(updated, {
          industry: updated.industry,
          projectType: updated.projectType,
          projectNature: updated.projectNature,
          executionJourney: updated,
        });
      }
      if (successMessage) showToast(successMessage, { type: 'success' });
      return updated;
    } catch (err: any) {
      showToast(err?.message || 'Could not update execution journey.', { type: 'error' });
      return null;
    } finally {
      setSavingId(null);
    }
  };

  const handleStatusChange = async (milestone: ExecutionMilestone, newStatus: MilestoneStatus) => {
    const reasonText =
      newStatus === 'Not Applicable'
        ? (naReasonDrafts[milestone.milestoneId] ?? milestone.notApplicableReason ?? '').trim() ||
          'Marked not applicable for this project'
        : undefined;
    await mutateJourney(
      {
        action: 'update_milestone',
        milestoneId: milestone.milestoneId,
        status: newStatus,
        ...(reasonText !== undefined ? { notApplicableReason: reasonText } : {}),
      },
      milestone.milestoneId,
      `Milestone "${milestone.title}" marked ${newStatus}.`
    );
  };

  const handleSaveDatesAndOwner = async (milestone: ExecutionMilestone) => {
    const d = dateDrafts[milestone.milestoneId];
    const resp = responsibleDrafts[milestone.milestoneId] ?? milestone.responsiblePerson;
    const advisor = advisorDrafts[milestone.milestoneId] ?? milestone.assignedAdvisor ?? '';
    const reason = naReasonDrafts[milestone.milestoneId] ?? milestone.notApplicableReason ?? '';

    await mutateJourney(
      {
        action: 'update_milestone',
        milestoneId: milestone.milestoneId,
        plannedStartDate: d?.start ?? milestone.plannedStartDate,
        plannedCompletionDate: d?.end ?? milestone.plannedCompletionDate,
        responsiblePerson: resp,
        assignedAdvisor: advisor,
        ...(milestone.status === 'Not Applicable' ? { notApplicableReason: reason } : {}),
      },
      milestone.milestoneId,
      'Milestone schedule and owner updated.'
    );
  };

  const handleAddComment = async (milestone: ExecutionMilestone) => {
    const text = (commentDrafts[milestone.milestoneId] || '').trim();
    if (!text) return;
    const res = await mutateJourney(
      {
        action: 'update_milestone',
        milestoneId: milestone.milestoneId,
        newComment: text,
      },
      milestone.milestoneId,
      'Comment saved.'
    );
    if (res) {
      setCommentDrafts((prev) => ({ ...prev, [milestone.milestoneId]: '' }));
    }
  };

  const handleUploadMilestoneDocument = async (milestone: ExecutionMilestone, file: File) => {
    if (!projectId || !file) return;
    setUploadingMilestoneId(milestone.milestoneId);
    try {
      const uploaded = await api.documents.upload(projectId, 'Other Document', file);
      const docId = String(uploaded?._id || uploaded?.id || `doc_${Date.now()}`);
      await mutateJourney(
        {
          action: 'update_milestone',
          milestoneId: milestone.milestoneId,
          supportingDocument: {
            documentId: docId,
            fileName: uploaded?.originalName || file.name,
            category: uploaded?.category || 'Other Document',
            fileUrl: `/api/documents/${docId}/download`,
          },
        },
        milestone.milestoneId,
        `Uploaded "${file.name}" to milestone.`
      );
    } catch (err: any) {
      showToast(err?.message || 'Document upload failed. Ensure you are signed in and file is valid.', {
        type: 'error',
      });
    } finally {
      setUploadingMilestoneId(null);
    }
  };

  const handleDownloadSupportingDoc = async (doc: { documentId: string; fileName: string }) => {
    try {
      const blob = await api.documents.downloadBlob(doc.documentId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName || 'supporting-document';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast(err?.message || 'Unable to download document.', { type: 'error' });
    }
  };

  const handleAddCustomMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) {
      showToast('Please enter a milestone title.', { type: 'warning' });
      return;
    }
    const updated = await mutateJourney(
      {
        action: 'add_milestone',
        stage: customStage,
        title: customTitle.trim(),
        description: customDescription.trim(),
        plannedStartDate: customPlannedStart,
        plannedCompletionDate: customPlannedEnd || customPlannedStart,
        responsiblePerson: customResponsible.trim() || 'Promoter',
      },
      'custom_add',
      'Custom milestone added to your journey.'
    );
    if (updated) {
      setShowCustomModal(false);
      setCustomTitle('');
      setCustomDescription('');
    }
  };

  const handleConfirmSwitchTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!switchConfirmChecked) {
      showToast('Please confirm keeping your existing history before switching template.', { type: 'warning' });
      return;
    }
    const updated = await mutateJourney(
      {
        action: 'switch_template',
        industry: switchIndustry,
        projectType: switchProjectType,
        projectNature: switchNature,
        confirmChange: true,
        reason: switchReason.trim() || 'Sector or project type updated by promoter',
      },
      'switch_template',
      `Execution journey updated to ${switchIndustry} (${switchProjectType}). Completed history preserved.`
    );
    if (updated) {
      setShowSwitchModal(false);
      setSwitchConfirmChecked(false);
      setSwitchReason('');
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <Loader2 className="w-6 h-6 text-blue-600 animate-spin mx-auto" />
        <p className="text-xs font-semibold text-slate-600">Loading industry-specific execution journey...</p>
      </div>
    );
  }

  if (!journey) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <AlertCircle className="w-6 h-6 text-amber-600 mx-auto" />
        <p className="text-sm font-semibold text-slate-800">Execution Journey Not Available Yet</p>
        <p className="text-xs text-slate-500">Save or refresh this project to generate its industry milestone timeline.</p>
        <button
          type="button"
          onClick={loadJourney}
          className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Initialize Journey
        </button>
      </div>
    );
  }

  const milestoneTitleByKey = new Map<string, string>();
  journey.milestones.forEach((ms) => {
    if (ms.milestoneKey) milestoneTitleByKey.set(ms.milestoneKey, `Step ${ms.stepNumber}: ${ms.title}`);
  });

  const visibleMilestones =
    stageFilter === 'ALL'
      ? journey.milestones
      : journey.milestones.filter((m) => m.stage === stageFilter);

  const stageCounts = EXECUTION_STAGES.map((stageName) => ({
    stageName,
    shortLabel: stageName.split('—')[1]?.trim() || stageName,
    count: journey.milestones.filter((m) => m.stage === stageName).length,
  }));

  return (
    <div className="space-y-5 font-inter">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Execution Journey · v{journey.templateVersion || '1.0.0'}</span>
            </div>
            <h2 className="font-manrope text-xl sm:text-2xl font-extrabold text-slate-900">
              {project.projectName || 'Greenfield Project'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 font-semibold">
                {journey.industry || project.industry || 'General Sector'}
              </span>
              {journey.projectType && (
                <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold border border-indigo-100">
                  {journey.projectType}
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-semibold border border-emerald-100">
                {journey.projectNature || 'Greenfield'}
              </span>
              {journey.scaleTier && (
                <span className="px-2.5 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200">
                  {journey.scaleTier}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">{journey.description}</p>
          </div>

          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSwitchModal(true)}
                className="min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Change Industry / Template</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCustomModal(true)}
                className="min-h-10 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom Milestone</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Progress Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Overall Execution Progress
            </div>
            <div className="flex items-baseline gap-3 mt-1">
              <span className="font-manrope text-3xl sm:text-4xl font-black text-slate-900 tabular-nums">
                {journey.progressPct}%
              </span>
              <span className="text-xs text-slate-600 font-medium tabular-nums">
                {journey.completedCount} of {journey.applicableCount} applicable milestones completed
                {journey.notApplicableCount > 0 ? ` (${journey.notApplicableCount} marked N/A)` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold tabular-nums">
              Completed: {journey.completedCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-semibold tabular-nums">
              In Progress: {journey.inProgressCount}
            </span>
            {journey.delayedOrBlockedCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold tabular-nums">
                Delayed / Blocked: {journey.delayedOrBlockedCount}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowActivityLog((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              <span>Activity Log ({journey.activityLog?.length || 0})</span>
            </button>
          </div>
        </div>

        {/* Horizontal Progress Bar */}
        <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              journey.progressPct === 100 ? 'bg-emerald-600' : 'bg-blue-600'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, journey.progressPct))}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setStageFilter('ALL')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
              stageFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Stages ({journey.milestones.length})
          </button>
          {stageCounts
            .filter((s) => s.count > 0)
            .map((s) => (
              <button
                key={s.stageName}
                type="button"
                onClick={() => setStageFilter(s.stageName)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  stageFilter === s.stageName
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {s.shortLabel} ({s.count})
              </button>
            ))}
        </div>

        {/* Collapsible Activity & Template Version History */}
        {showActivityLog && (
          <div className="mt-3 pt-4 border-t border-slate-200 space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">Project Activity Log</div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {(journey.activityLog || []).map((entry) => (
                    <div key={entry.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="text-slate-800 font-medium">{entry.message}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {entry.actor} · {new Date(entry.timestamp).toLocaleString('en-IN')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-blue-600" />
                  <span>Template Version History</span>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {(journey.templateHistory || []).map((hist, i) => (
                    <div key={`${hist.templateId}_${i}`} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="font-semibold text-slate-800">
                        {hist.industry} — {hist.projectType} ({hist.projectNature})
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {hist.action === 'switched' ? 'Switched' : 'Initialized'} v{hist.templateVersion} by {hist.appliedBy} on{' '}
                        {formatJourneyDate(hist.appliedAt)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add Custom Milestone Inline Modal Card */}
      {showCustomModal && (
        <form
          onSubmit={handleAddCustomMilestone}
          className="bg-blue-50/50 rounded-2xl border border-blue-200 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-manrope font-bold text-sm text-slate-900">Add Custom Milestone</h3>
            <button
              type="button"
              onClick={() => setShowCustomModal(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Execution Stage</label>
              <UISelect
                value={customStage}
                onValueChange={setCustomStage}
                options={EXECUTION_STAGES}
                triggerClassName="bg-white border-slate-200 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Milestone Title *</label>
              <input
                type="text"
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Custom Export Registration / State Incentive Approval"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Short Description</label>
              <input
                type="text"
                value={customDescription}
                onChange={(e) => setCustomDescription(e.target.value)}
                placeholder="Describe deliverable or inspection scope..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Planned Start Date</label>
              <input
                type="date"
                value={customPlannedStart}
                onChange={(e) => setCustomPlannedStart(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Planned Completion Date</label>
              <input
                type="date"
                value={customPlannedEnd}
                onChange={(e) => setCustomPlannedEnd(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Responsible Person</label>
              <input
                type="text"
                value={customResponsible}
                onChange={(e) => setCustomResponsible(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={savingId === 'custom_add'}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
            >
              {savingId === 'custom_add' ? 'Adding...' : 'Save Custom Milestone'}
            </button>
          </div>
        </form>
      )}

      {/* Switch Template Confirmation Card */}
      {showSwitchModal && (
        <form
          onSubmit={handleConfirmSwitchTemplate}
          className="bg-amber-50/70 rounded-2xl border border-amber-200 p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-manrope font-bold text-sm text-amber-950">
                Change Industry / Execution Template
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                All completed milestones, uploaded supporting documents, comments, and custom milestones will be preserved safely in your history.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSwitchModal(false)}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Industry</label>
              <UISelect
                value={switchIndustry}
                onValueChange={(val) => {
                  setSwitchIndustry(val);
                  const nextTypes = getProjectTypesForIndustry(val);
                  setSwitchProjectType(nextTypes[0] || '');
                }}
                options={INDUSTRY_CHOICES}
                triggerClassName="bg-white border-slate-200 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Project Type</label>
              <UISelect
                value={switchProjectType}
                onValueChange={setSwitchProjectType}
                options={getProjectTypesForIndustry(switchIndustry)}
                triggerClassName="bg-white border-slate-200 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Project Nature</label>
              <UISelect
                value={switchNature}
                onValueChange={(val) => setSwitchNature(val as ProjectNature)}
                options={['Greenfield', 'Expansion']}
                triggerClassName="bg-white border-slate-200 text-xs"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for Change (Logged)</label>
              <input
                type="text"
                value={switchReason}
                onChange={(e) => setSwitchReason(e.target.value)}
                placeholder="e.g. Refined project scope to Dairy Processing Unit"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={switchConfirmChecked}
              onChange={(e) => setSwitchConfirmChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600"
            />
            <span>
              Confirm switching template: keep completed milestones &amp; uploaded documents, mark obsolete steps cleanly, and merge new industry milestones.
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!switchConfirmChecked || savingId === 'switch_template'}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              {savingId === 'switch_template' ? 'Applying Template...' : 'Confirm & Switch Template'}
            </button>
          </div>
        </form>
      )}

      {/* Vertical Connected Timeline */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs">
        <div className="relative">
          {visibleMilestones.map((ms, idx) => {
            const isLast = idx === visibleMilestones.length - 1;
            const isExpanded = expandedMilestoneId === ms.milestoneId;
            const isCompleted = ms.status === 'Completed';
            const isInProgress = ms.status === 'In Progress';
            const isDelayed = ms.status === 'Delayed';
            const isBlocked = ms.status === 'Blocked';
            const isNa = ms.status === 'Not Applicable';
            const dateDraft = dateDrafts[ms.milestoneId] || {
              start: ms.plannedStartDate || '',
              end: ms.plannedCompletionDate || '',
            };
            const isSavingThis = savingId === ms.milestoneId;

            return (
              <div key={ms.milestoneId} className="relative flex gap-3 sm:gap-5 pb-6 last:pb-0">
                {/* Connected Vertical Line & Step Indicator */}
                <div className="flex flex-col items-center shrink-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-extrabold border-2 z-10 transition-colors ${
                      isCompleted
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                        : isInProgress
                        ? 'bg-blue-600 border-blue-200 text-white ring-4 ring-blue-100'
                        : isDelayed
                        ? 'bg-amber-500 border-amber-200 text-white'
                        : isBlocked
                        ? 'bg-rose-600 border-rose-200 text-white'
                        : isNa
                        ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                        : 'bg-slate-200 border-slate-300 text-slate-600'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="w-4 h-4 stroke-[2.75]" />
                    ) : isDelayed ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : isBlocked ? (
                      <Ban className="w-4 h-4" />
                    ) : isNa ? (
                      <MinusCircle className="w-4 h-4" />
                    ) : (
                      <span>{ms.stepNumber}</span>
                    )}
                  </div>
                  {!isLast && (
                    <div
                      className={`w-0.5 flex-1 mt-1.5 ${
                        isCompleted ? 'bg-emerald-400' : 'bg-slate-200'
                      }`}
                    />
                  )}
                </div>

                {/* Milestone Card */}
                <div
                  className={`flex-1 rounded-xl border transition-all ${
                    isExpanded
                      ? 'border-blue-300 bg-blue-50/15 shadow-sm'
                      : isCompleted
                      ? 'border-emerald-200/80 bg-emerald-50/20 hover:border-emerald-300'
                      : isNa
                      ? 'border-slate-200 bg-slate-50/70 opacity-75'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {/* Summary Clickable Row */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpandedMilestoneId(isExpanded ? null : ms.milestoneId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedMilestoneId(isExpanded ? null : ms.milestoneId);
                      }
                    }}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                          Step {ms.stepNumber} · {ms.stage.split('—')[1]?.trim() || ms.stage}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            STATUS_BADGE_CLASSES[ms.status]
                          }`}
                        >
                          {ms.status}
                        </span>
                        {ms.isCustom && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Custom
                          </span>
                        )}
                        {ms.retainedFromPreviousTemplate && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            From Previous Template
                          </span>
                        )}
                      </div>

                      <h3
                        className={`font-manrope font-bold text-sm sm:text-base ${
                          isNa ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        {ms.title}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{ms.description}</p>

                      {ms.dependencies && ms.dependencies.length > 0 && (
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="font-semibold">Dependencies:</span>
                          <span>
                            {ms.dependencies
                              .map((k) => milestoneTitleByKey.get(k) || k)
                              .join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <div className="text-right">
                        {isCompleted && ms.actualCompletionDate ? (
                          <div className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Completed: {formatJourneyDate(ms.actualCompletionDate)}</span>
                          </div>
                        ) : isNa ? (
                          <div className="text-xs font-semibold text-slate-400">Excluded from Progress</div>
                        ) : (
                          <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Planned: {formatJourneyDate(ms.plannedCompletionDate)}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-end gap-2 mt-1 text-[11px] text-slate-500">
                          {ms.supportingDocuments?.length > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <FileText className="w-3 h-3" /> {ms.supportingDocuments.length}
                            </span>
                          )}
                          {ms.comments?.length > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <MessageSquare className="w-3 h-3" /> {ms.comments.length}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {!readOnly && !isCompleted && !isNa && (
                          <button
                            type="button"
                            disabled={isSavingThis}
                            onClick={() => handleStatusChange(ms, 'Completed')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50"
                          >
                            {isSavingThis ? 'Saving...' : 'Mark Complete'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedMilestoneId(isExpanded ? null : ms.milestoneId)}
                          aria-label={isExpanded ? 'Collapse milestone details' : 'Expand milestone details'}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Interactive Milestone Details */}
                  {isExpanded && (
                    <div className="px-4 pb-4 pt-3 border-t border-slate-200 space-y-4 bg-white rounded-b-xl">
                      {/* Status Picker */}
                      {!readOnly && (
                        <div className="space-y-2">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Update Milestone Status (Independent — No Sequential Lock)
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {MILESTONE_STATUS_OPTIONS.map((statusOpt) => (
                              <button
                                key={statusOpt}
                                type="button"
                                disabled={isSavingThis}
                                onClick={() => handleStatusChange(ms, statusOpt)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer disabled:opacity-50 ${
                                  ms.status === statusOpt
                                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {statusOpt}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* N/A Reason */}
                      {(ms.status === 'Not Applicable' || ms.notApplicableReason) && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                          <label className="block text-xs font-semibold text-slate-700">
                            Reason Marked Not Applicable
                          </label>
                          <input
                            type="text"
                            disabled={readOnly}
                            value={naReasonDrafts[ms.milestoneId] ?? ms.notApplicableReason ?? ''}
                            onChange={(e) =>
                              setNaReasonDrafts((prev) => ({ ...prev, [ms.milestoneId]: e.target.value }))
                            }
                            placeholder="e.g. Existing land already owned for expansion"
                            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                          />
                        </div>
                      )}

                      {/* Planned Dates & Assignment Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Planned Start Date
                          </label>
                          <input
                            type="date"
                            disabled={readOnly}
                            value={dateDraft.start}
                            onChange={(e) =>
                              setDateDrafts((prev) => ({
                                ...prev,
                                [ms.milestoneId]: { ...dateDraft, start: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Planned Completion Date
                          </label>
                          <input
                            type="date"
                            disabled={readOnly}
                            value={dateDraft.end}
                            onChange={(e) =>
                              setDateDrafts((prev) => ({
                                ...prev,
                                [ms.milestoneId]: { ...dateDraft, end: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Responsible Person
                          </label>
                          <input
                            type="text"
                            disabled={readOnly}
                            value={responsibleDrafts[ms.milestoneId] ?? ms.responsiblePerson ?? 'Promoter'}
                            onChange={(e) =>
                              setResponsibleDrafts((prev) => ({
                                ...prev,
                                [ms.milestoneId]: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                            <UserCheck className="w-3 h-3 text-blue-600" />
                            <span>Assign CA / Consultant</span>
                          </label>
                          <input
                            type="text"
                            disabled={readOnly}
                            value={advisorDrafts[ms.milestoneId] ?? ms.assignedAdvisor ?? ''}
                            onChange={(e) =>
                              setAdvisorDrafts((prev) => ({
                                ...prev,
                                [ms.milestoneId]: e.target.value,
                              }))
                            }
                            placeholder={project.assignedCA || project.dprAssignedTo || 'e.g. CA Name or Email'}
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                        </div>
                      </div>

                      {!readOnly && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] text-slate-500">
                            Weight: <strong>{ms.weight}</strong> · Suggested duration: <strong>{ms.suggestedDurationDays} days</strong>
                            {ms.completedBy ? ` · Completed by ${ms.completedBy}` : ''}
                          </div>
                          <button
                            type="button"
                            disabled={isSavingThis}
                            onClick={() => handleSaveDatesAndOwner(ms)}
                            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {isSavingThis ? 'Saving...' : 'Save Dates & Assignment'}
                          </button>
                        </div>
                      )}

                      {/* Default Document Checklist */}
                      {ms.defaultDocumentChecklist && ms.defaultDocumentChecklist.length > 0 && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                            Recommended Document Checklist
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {ms.defaultDocumentChecklist.map((docLabel, i) => (
                              <span
                                key={i}
                                className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs text-slate-700"
                              >
                                {docLabel}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Supporting Documents & Comments */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                        {/* Supporting Documents */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-blue-600" />
                              <span>Supporting Documents ({ms.supportingDocuments?.length || 0})</span>
                            </span>
                            {!readOnly && (
                              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer">
                                {uploadingMilestoneId === ms.milestoneId ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Upload className="w-3 h-3" />
                                )}
                                <span>{uploadingMilestoneId === ms.milestoneId ? 'Uploading...' : 'Upload File'}</span>
                                <input
                                  type="file"
                                  className="hidden"
                                  disabled={uploadingMilestoneId === ms.milestoneId}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleUploadMilestoneDocument(ms, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>

                          {(!ms.supportingDocuments || ms.supportingDocuments.length === 0) ? (
                            <p className="text-xs text-slate-400">No documents attached to this milestone yet.</p>
                          ) : (
                            <div className="space-y-1.5">
                              {ms.supportingDocuments.map((doc) => (
                                <div
                                  key={doc.documentId}
                                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-800 truncate">{doc.fileName}</div>
                                    <div className="text-[11px] text-slate-500">
                                      {doc.uploadedBy} · {formatJourneyDate(doc.uploadedAt)}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadSupportingDoc(doc)}
                                    className="p-1.5 rounded-md hover:bg-slate-200 text-slate-600 cursor-pointer shrink-0"
                                    title="Download document"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Notes / Comments */}
                        <div className="space-y-2">
                          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                            <span>Notes &amp; Comments ({ms.comments?.length || 0})</span>
                          </div>
                          {!readOnly && (
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={commentDrafts[ms.milestoneId] || ''}
                                onChange={(e) =>
                                  setCommentDrafts((prev) => ({
                                    ...prev,
                                    [ms.milestoneId]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddComment(ms);
                                  }
                                }}
                                placeholder="Add progress note or consultant update..."
                                className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                              />
                              <button
                                type="button"
                                disabled={isSavingThis || !(commentDrafts[ms.milestoneId] || '').trim()}
                                onClick={() => handleAddComment(ms)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                              >
                                Post
                              </button>
                            </div>
                          )}
                          <div className="max-h-36 overflow-y-auto space-y-1.5">
                            {(ms.comments || []).length === 0 ? (
                              <p className="text-xs text-slate-400">No notes logged yet.</p>
                            ) : (
                              ms.comments.map((c) => (
                                <div key={c.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                                  <div className="text-slate-800">{c.text}</div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {c.author} · {formatJourneyDate(c.createdAt)}
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
export default ExecutionJourneyPanel;
