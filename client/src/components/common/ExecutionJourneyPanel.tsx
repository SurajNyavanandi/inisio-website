import React, { useState, useEffect, useCallback } from 'react';
import {
  Check,
  Clock,
  Plus,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api/apiClient';
import { LeadRecord } from '../../utils/leadStore';
import {
  EXECUTION_STAGES,
  MILESTONE_STATUS_OPTIONS,
  INDUSTRY_PROJECT_TYPE_OPTIONS,
  ExecutionJourney,
  ExecutionMilestone,
  MilestoneStatus,
  ProjectNature,
  formatJourneyDate,
  getProjectTypesForIndustry,
} from '../../utils/executionJourney';
import { useToast } from './ui/Toast';
import { FileUpload, DocumentActionRow, UploadedDocMeta } from './FileUpload';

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
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Minimal drafts for expanded milestone
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [naReasonDrafts, setNaReasonDrafts] = useState<Record<string, string>>({});

  // Custom milestone modal
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customStage, setCustomStage] = useState(EXECUTION_STAGES[5]);

  // Switch industry modal
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [switchIndustry, setSwitchIndustry] = useState(project?.industry || INDUSTRY_CHOICES[0]);
  const [switchProjectType, setSwitchProjectType] = useState(
    project?.projectType || getProjectTypesForIndustry(project?.industry || '')[0] || ''
  );
  const [switchNature, setSwitchNature] = useState<ProjectNature>(
    project?.projectNature === 'Expansion' ? 'Expansion' : 'Greenfield'
  );
  const [switchConfirmed, setSwitchConfirmed] = useState(false);

  const loadJourney = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const data = await api.leads.getJourney(projectId);
      if (data && Array.isArray(data.milestones)) {
        setJourney(data);
      }
    } catch (err: any) {
      if (project?.executionJourney) {
        setJourney(project.executionJourney);
      } else {
        showToast(err?.message || 'Unable to load execution journey.', { type: 'error' });
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (project?.executionJourney && Array.isArray(project.executionJourney.milestones)) {
      setJourney(project.executionJourney);
      setLoading(false);
    } else {
      loadJourney();
    }
  }, [projectId, loadJourney]);

  const syncJourney = (nextJourney: ExecutionJourney, meta?: Partial<LeadRecord>) => {
    setJourney(nextJourney);
    onJourneyUpdated?.(nextJourney, meta);
  };

  const handleStatusChange = async (milestone: ExecutionMilestone, nextStatus: MilestoneStatus) => {
    if (readOnly || !projectId) return;
    if (nextStatus === 'Not Applicable' && !naReasonDrafts[milestone.milestoneId]?.trim() && !milestone.notApplicableReason) {
      setExpandedId(milestone.milestoneId);
      showToast('Please enter a brief reason for marking Not Applicable.', { type: 'info' });
      return;
    }

    setSavingId(milestone.milestoneId);
    try {
      const updated = await api.leads.updateJourney(projectId, {
        action: 'update_milestone',
        milestoneId: milestone.milestoneId,
        status: nextStatus,
        notApplicableReason:
          nextStatus === 'Not Applicable'
            ? (naReasonDrafts[milestone.milestoneId] ?? milestone.notApplicableReason ?? 'Not applicable to this project')
            : undefined,
      });
      syncJourney(updated);
      showToast(`Step ${milestone.stepNumber} marked ${nextStatus}.`, { type: 'success' });
    } catch (err: any) {
      showToast(err?.message || 'Unable to update milestone.', { type: 'error' });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNote = async (milestone: ExecutionMilestone) => {
    if (readOnly || !projectId) return;
    const text = (noteDrafts[milestone.milestoneId] || '').trim();
    if (!text) return;

    setSavingId(milestone.milestoneId);
    try {
      const updated = await api.leads.updateJourney(projectId, {
        action: 'update_milestone',
        milestoneId: milestone.milestoneId,
        comment: text,
      });
      syncJourney(updated);
      setNoteDrafts((prev) => ({ ...prev, [milestone.milestoneId]: '' }));
      showToast('Note saved.', { type: 'success' });
    } catch (err: any) {
      showToast(err?.message || 'Unable to save note.', { type: 'error' });
    } finally {
      setSavingId(null);
    }
  };

  const handleAttachUploadedDoc = async (milestone: ExecutionMilestone, uploaded: UploadedDocMeta) => {
    if (readOnly || !projectId) return;
    const docId = String(uploaded?._id || uploaded?.id || '');
    if (!docId) return;
    try {
      const updated = await api.leads.updateJourney(projectId, {
        action: 'update_milestone',
        milestoneId: milestone.milestoneId,
        supportingDocument: {
          documentId: docId,
          fileName: uploaded?.filename || uploaded?.originalName || 'document',
          category: milestone.title,
          fileUrl: `/api/documents/${docId}/download`,
        },
      });
      syncJourney(updated);
    } catch (err: any) {
      showToast(err?.message || 'Unable to link uploaded document.', { type: 'error' });
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !projectId || !customTitle.trim()) return;
    setSavingId('__custom__');
    try {
      const updated = await api.leads.updateJourney(projectId, {
        action: 'add_milestone',
        stage: customStage,
        title: customTitle.trim(),
      });
      syncJourney(updated);
      setCustomTitle('');
      setShowCustomModal(false);
      showToast('Custom step added.', { type: 'success' });
    } catch (err: any) {
      showToast(err?.message || 'Unable to add step.', { type: 'error' });
    } finally {
      setSavingId(null);
    }
  };

  const handleSwitchTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !projectId || !switchConfirmed) return;
    setSavingId('__switch__');
    try {
      const updated = await api.leads.updateJourney(projectId, {
        action: 'switch_template',
        industry: switchIndustry,
        projectType: switchProjectType,
        projectNature: switchNature,
        confirmChange: true,
      });
      syncJourney(updated, {
        industry: switchIndustry,
        projectType: switchProjectType,
        projectNature: switchNature,
      });
      setShowSwitchModal(false);
      setSwitchConfirmed(false);
      showToast(`Switched to ${switchIndustry} journey.`, { type: 'success' });
    } catch (err: any) {
      showToast(err?.message || 'Unable to switch template.', { type: 'error' });
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex items-center justify-center text-slate-400 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Execution Journey...</span>
      </div>
    );
  }

  if (!journey || !Array.isArray(journey.milestones)) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        Execution journey is unavailable for this project.
      </div>
    );
  }

  const milestones = journey.milestones;
  const progressPct = Math.max(0, Math.min(100, Number(journey.progressPct || 0)));

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-8 font-inter">
      {/* Minimal Header + Progress Card */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6 border-b border-slate-100">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 font-manrope tracking-tight">
            Execution Journey
          </h2>
          <p className="text-sm text-slate-500">
            {journey.projectType || journey.industry}
            {journey.projectNature ? ` · ${journey.projectNature}` : ''}
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowSwitchModal(true)}
                className="ml-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-700 underline underline-offset-2 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Change Industry
              </button>
            )}
          </p>
        </div>

        {/* Clean Progress Card */}
        <div className="sm:min-w-57.5 bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-2xs">
          <div className="flex items-center justify-between gap-4 mb-2">
            <span className="text-xs font-medium text-slate-500">Progress</span>
            <span className="text-lg font-extrabold text-slate-900 font-manrope tabular-nums">
              {progressPct}%
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-slate-900 rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Ultra-Minimalistic Vertical Connected Timeline */}
      <div className="mt-6">
        {milestones.map((ms, idx) => {
          const isLast = idx === milestones.length - 1;
          const isCompleted = ms.status === 'Completed';
          const isInProgress = ms.status === 'In Progress';
          const isNA = ms.status === 'Not Applicable';
          const isExpanded = expandedId === ms.milestoneId;
          const isSaving = savingId === ms.milestoneId;

          return (
            <div key={ms.milestoneId} className="relative flex gap-4">
              {/* Vertical Connector & Status Indicator */}
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  disabled={readOnly || isSaving}
                  onClick={() =>
                    handleStatusChange(ms, isCompleted ? 'Not Started' : 'Completed')
                  }
                  title={readOnly ? ms.status : isCompleted ? 'Mark Not Started' : 'Mark Completed'}
                  className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                    isCompleted
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-600'
                      : isInProgress
                      ? 'bg-blue-50 border-blue-400 text-blue-600'
                      : isNA
                      ? 'bg-slate-50 border-slate-200 text-slate-300'
                      : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                  } ${readOnly ? 'cursor-default' : 'cursor-pointer'}`}
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
                  ) : isCompleted ? (
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  ) : isInProgress ? (
                    <span className="w-2 h-2 rounded-full bg-blue-500" />
                  ) : null}
                </button>
                {!isLast && (
                  <div
                    className={`w-px flex-1 min-h-7 my-1 ${
                      isCompleted ? 'bg-emerald-200' : 'bg-slate-200'
                    }`}
                  />
                )}
              </div>

              {/* Step Content */}
              <div className={`flex-1 ${isLast ? 'pb-1' : 'pb-6'}`}>
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : ms.milestoneId)}
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                      STEP {ms.stepNumber}
                    </span>
                    <span
                      className={`text-sm sm:text-[15px] font-semibold transition-colors ${
                        isNA
                          ? 'text-slate-400 line-through'
                          : isCompleted
                          ? 'text-slate-900'
                          : 'text-slate-700 group-hover:text-slate-900'
                      }`}
                    >
                      {ms.title}
                    </span>
                    {!isCompleted && ms.status !== 'Not Started' && (
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          isInProgress
                            ? 'bg-blue-50 text-blue-700'
                            : isNA
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {ms.status}
                      </span>
                    )}
                  </div>

                  {/* Completion Timestamp */}
                  {isCompleted && ms.actualCompletionDate && (
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-600">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Completed on {formatJourneyDate(ms.actualCompletionDate)}</span>
                    </div>
                  )}
                </button>

                {/* Minimal Expanded Details */}
                {isExpanded && (
                  <div className="mt-3 p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-3 text-xs">
                    {ms.description && (
                      <p className="text-slate-600 leading-relaxed">{ms.description}</p>
                    )}

                    {!readOnly && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-slate-500 font-medium">Status:</label>
                        <select
                          value={ms.status}
                          disabled={isSaving}
                          onChange={(e) =>
                            handleStatusChange(ms, e.target.value as MilestoneStatus)
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:outline-none focus:border-slate-400"
                        >
                          {MILESTONE_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>

                        {ms.status === 'Not Applicable' || naReasonDrafts[ms.milestoneId] !== undefined ? (
                          <input
                            type="text"
                            placeholder="Reason for Not Applicable..."
                            value={naReasonDrafts[ms.milestoneId] ?? ms.notApplicableReason ?? ''}
                            onChange={(e) =>
                              setNaReasonDrafts((prev) => ({
                                ...prev,
                                [ms.milestoneId]: e.target.value,
                              }))
                            }
                            className="flex-1 min-w-45 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs"
                          />
                        ) : null}

                        <div className="ml-auto">
                          <FileUpload
                            leadId={projectId}
                            category="Other Document"
                            label="Attach Doc"
                            compact
                            disabled={isSaving}
                            onUploaded={(doc) => handleAttachUploadedDoc(ms, doc)}
                          />
                        </div>
                      </div>
                    )}

                    {/* Attached Docs */}
                    {ms.supportingDocuments && ms.supportingDocuments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {ms.supportingDocuments.map((doc) => (
                          <DocumentActionRow
                            key={doc.documentId}
                            documentId={doc.documentId}
                            filename={doc.fileName}
                            readOnly={readOnly}
                          />
                        ))}
                      </div>
                    )}

                    {/* Brief Note Input & Latest Note */}
                    {ms.comments && ms.comments.length > 0 && (
                      <div className="space-y-1 text-slate-600">
                        {ms.comments.slice(-2).map((c) => (
                          <div key={c.id} className="text-[11px] bg-white px-2.5 py-1.5 rounded border border-slate-100">
                            <span className="font-semibold text-slate-700">{c.author}:</span> {c.text}
                          </div>
                        ))}
                      </div>
                    )}

                    {!readOnly && (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Add a brief note..."
                          value={noteDrafts[ms.milestoneId] || ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [ms.milestoneId]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveNote(ms);
                            }
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs focus:outline-none focus:border-slate-400"
                        />
                        <button
                          type="button"
                          disabled={isSaving || !(noteDrafts[ms.milestoneId] || '').trim()}
                          onClick={() => handleSaveNote(ms)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-medium disabled:opacity-40 cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Minimal Add Custom Step */}
      {!readOnly && (
        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowCustomModal(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Custom Milestone
          </button>
        </div>
      )}

      {/* Custom Milestone Modal */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <form
            onSubmit={handleAddCustom}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900 font-manrope">Add Custom Milestone</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Stage</label>
                <select
                  value={customStage}
                  onChange={(e) => setCustomStage(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800"
                >
                  {EXECUTION_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Milestone Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Boiler Inspection & PESO Clearance"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-slate-800"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingId === '__custom__'}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                {savingId === '__custom__' ? 'Adding...' : 'Add Step'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Switch Industry Template Modal */}
      {showSwitchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <form
            onSubmit={handleSwitchTemplate}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900 font-manrope">Change Industry Template</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Industry</label>
                <select
                  value={switchIndustry}
                  onChange={(e) => {
                    const nextInd = e.target.value;
                    setSwitchIndustry(nextInd);
                    setSwitchProjectType(getProjectTypesForIndustry(nextInd)[0] || '');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800"
                >
                  {INDUSTRY_CHOICES.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Project Type</label>
                <select
                  value={switchProjectType}
                  onChange={(e) => setSwitchProjectType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800"
                >
                  {getProjectTypesForIndustry(switchIndustry).map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Nature</label>
                <select
                  value={switchNature}
                  onChange={(e) => setSwitchNature(e.target.value as ProjectNature)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800"
                >
                  <option value="Greenfield">Greenfield</option>
                  <option value="Expansion">Expansion</option>
                </select>
              </div>
              <label className="flex items-start gap-2 pt-1 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={switchConfirmed}
                  onChange={(e) => setSwitchConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Confirm switching template. Completed milestones and uploaded documents will be preserved.
                </span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSwitchModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!switchConfirmed || savingId === '__switch__'}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                {savingId === '__switch__' ? 'Updating...' : 'Apply Template'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default ExecutionJourneyPanel;
