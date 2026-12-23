import React, { useEffect, useState } from 'react';
import { X, Loader2, FileText, Download, CheckCircle2, ClipboardCheck, Layers } from 'lucide-react';
import { LeadRecord } from '../../utils/leadStore';
import api from '../../api/apiClient';
import { showToast } from './ui/Toast';

interface CaLeadWorkspaceModalProps {
  lead: LeadRecord | null;
  projects: any[];
  isOpen: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export const CaLeadWorkspaceModal: React.FC<CaLeadWorkspaceModalProps> = ({
  lead,
  projects,
  isOpen,
  onClose,
  onUpdated,
}) => {
  const leadId = String(lead?.id || lead?._id || '');
  const matchedProject = projects.find(
    (p) =>
      String(p._id || p.id) === leadId ||
      (lead?.projectName &&
        p.projectName === lead.projectName &&
        String(p.email || '').toLowerCase() === String(lead.email || '').toLowerCase())
  );

  const [progress, setProgress] = useState({
    assessmentCompleted: false,
    documentsUploaded: false,
    dprCompleted: false,
    bankApplicationSubmitted: false,
    isFunded: false,
  });
  const [auditStatus, setAuditStatus] = useState('In Appraisal');
  const [caReviewNotes, setCaReviewNotes] = useState('');
  const [journeyMilestones, setJourneyMilestones] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [loadingExtras, setLoadingExtras] = useState(false);
  const [savingProgress, setSavingProgress] = useState(false);
  const [savingAudit, setSavingAudit] = useState(false);

  useEffect(() => {
    if (!isOpen || !lead) return;
    setProgress({
      assessmentCompleted: Boolean(lead.assessmentCompleted),
      documentsUploaded: Boolean(lead.documentsUploaded),
      dprCompleted: Boolean((lead as any).dprCompleted),
      bankApplicationSubmitted: Boolean((lead as any).bankApplicationSubmitted),
      isFunded: Boolean(lead.isFunded),
    });
    setAuditStatus(matchedProject?.status || lead.status || 'In Appraisal');
    setCaReviewNotes(matchedProject?.caReviewNotes || lead.caReviewNotes || '');

    if (!leadId) return;
    setLoadingExtras(true);
    Promise.all([
      api.leads.getJourney(leadId).catch(() => null),
      api.documents.listForProject(leadId).catch(() => []),
    ])
      .then(([journeyData, docsData]) => {
        const list = Array.isArray(journeyData?.milestones)
          ? journeyData.milestones
          : Array.isArray(journeyData?.journey?.milestones)
            ? journeyData.journey.milestones
            : [];
        setJourneyMilestones(list);
        setDocuments(Array.isArray(docsData) ? docsData : []);
      })
      .finally(() => setLoadingExtras(false));
  }, [isOpen, lead, leadId, matchedProject]);

  if (!isOpen || !lead) return null;

  const handleSaveProgress = async () => {
    if (!leadId) return;
    setSavingProgress(true);
    try {
      await api.leads.updateProgress(leadId, progress);
      showToast('Lead progress updated successfully.', { type: 'success' });
      onUpdated();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update lead progress.', { type: 'error' });
    } finally {
      setSavingProgress(false);
    }
  };

  const handleMilestoneStatus = async (milestoneId: string, status: string) => {
    if (!leadId || !milestoneId) return;
    try {
      const res = await api.leads.updateJourney(leadId, {
        action: 'update_milestone',
        milestoneId,
        status,
      });
      const updatedList = res?.milestones || res?.journey?.milestones;
      if (Array.isArray(updatedList)) {
        setJourneyMilestones(updatedList);
      }
      showToast('Milestone status updated.', { type: 'success' });
      onUpdated();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update journey milestone.', { type: 'error' });
    }
  };

  const handleSaveAudit = async () => {
    const projectTargetId = String(matchedProject?._id || matchedProject?.id || '');
    if (!projectTargetId) {
      showToast('No linked Project registry item found for CMA audit update.', { type: 'error' });
      return;
    }
    setSavingAudit(true);
    try {
      await api.projects.updateAudit(projectTargetId, {
        status: auditStatus,
        caReviewNotes,
      });
      showToast('Consultant audit status and notes saved.', { type: 'success' });
      onUpdated();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update project audit.', { type: 'error' });
    } finally {
      setSavingAudit(false);
    }
  };

  const handleDownloadDoc = async (doc: any) => {
    try {
      const blob = await api.documents.downloadBlob(String(doc._id || doc.id), true);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName || doc.originalName || 'document';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast(err?.message || 'Unable to download document.', { type: 'error' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs font-inter">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Consultant Mandate Workspace</div>
            <h3 className="text-lg font-extrabold text-slate-900 font-manrope">
              {lead.projectName || 'Greenfield Project'}
            </h3>
            <p className="text-xs text-slate-500">
              {lead.fullName} · {lead.location || 'India'} · {lead.industry || 'General Industry'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Lead Progress Flags */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              <span>Lead Progress Checkpoints</span>
            </h4>
            <button
              type="button"
              onClick={handleSaveProgress}
              disabled={savingProgress}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
            >
              {savingProgress ? 'Saving...' : 'Save Progress'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            {(
              [
                ['assessmentCompleted', 'Assessment Completed'],
                ['documentsUploaded', 'Documents Uploaded'],
                ['dprCompleted', 'DPR Completed'],
                ['bankApplicationSubmitted', 'Bank App Submitted'],
                ['isFunded', 'Funded / Sanctioned'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 p-2 bg-white rounded-lg border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={progress[key]}
                  onChange={(e) => setProgress((prev) => ({ ...prev, [key]: e.target.checked }))}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span className="text-slate-700 font-medium">{label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* 2. CMA / Project Audit Update */}
        {matchedProject && (
          <div className="p-4 rounded-xl bg-blue-50/40 border border-blue-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4 text-blue-600" />
                <span>CMA Underwriting &amp; Audit Review</span>
              </h4>
              <button
                type="button"
                onClick={handleSaveAudit}
                disabled={savingAudit}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingAudit ? 'Saving...' : 'Submit Audit'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={auditStatus}
                onChange={(e) => setAuditStatus(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="In Appraisal">In Appraisal</option>
                <option value="Pending Audit">Pending Audit</option>
                <option value="CA Approved">CA Approved</option>
                <option value="Revision Needed">Revision Needed</option>
                <option value="Funded / Sanctioned">Funded / Sanctioned</option>
              </select>
              <input
                type="text"
                value={caReviewNotes}
                onChange={(e) => setCaReviewNotes(e.target.value)}
                placeholder="CMA audit notes, DSCR remarks..."
                className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        )}

        {/* 3. Execution Journey Milestones */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Execution Journey Milestones</span>
          </h4>
          {loadingExtras ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading journey and documents...</span>
            </div>
          ) : journeyMilestones.length === 0 ? (
            <p className="text-xs text-slate-500">No execution milestones recorded yet for this lead.</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {journeyMilestones.slice(0, 8).map((m: any) => (
                <div
                  key={m.id || m.milestoneId || m.title}
                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-slate-800 truncate">{m.title}</span>
                  <select
                    value={m.status || 'Not Started'}
                    onChange={(e) => handleMilestoneStatus(String(m.id || m.milestoneId), e.target.value)}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md"
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Delayed">Delayed</option>
                    <option value="Blocked">Blocked</option>
                    <option value="Not Applicable">Not Applicable</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4. Uploaded Project Documents */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-emerald-600" />
            <span>Client Documents ({documents.length})</span>
          </h4>
          {documents.length === 0 ? (
            <p className="text-xs text-slate-500">No documents uploaded for this mandate yet.</p>
          ) : (
            <div className="space-y-2">
              {documents.map((doc: any) => (
                <div
                  key={doc._id || doc.id}
                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">
                      {doc.fileName || doc.originalName || 'Uploaded Document'}
                    </div>
                    <div className="text-[11px] text-slate-500">{doc.category || 'General'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadDoc(doc)}
                    className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
