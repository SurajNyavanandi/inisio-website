import React, { useState, useEffect } from 'react';
import { AuthUser } from '../types';
import {
  LayoutDashboard,
  FileCode,
  CheckCircle2,
  BookOpen,
  FolderOpen,
  RefreshCw,
  Clock,
  ArrowRight,
  Wrench,
  Layers,
  Eye,
  Download,
} from 'lucide-react';
import { fetchLeadsFromDatabase, getStoredLeads, LeadRecord } from '../utils/leadStore';
import { PdfPreviewModal, PdfPreviewState } from '../components/common/PdfPreviewModal';
import { useToast } from '../components/common/ui/Toast';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import {
  DashboardCard,
  DashboardCardHeader,
  DashboardEmptyState,
  DashboardKpiCard,
  DashboardLoadingState,
  DashboardSearchInput,
  DashboardSectionBanner,
  DashboardStatusBadge,
  DASHBOARD_TABLE,
} from '../components/layout/DashboardPrimitives';

interface DPRConsultantDashboardProps {
  user?: AuthUser | null;
  onLogout?: () => void;
  onNavigateHome?: () => void;
}

type DPRTab = 'overview' | 'drafting' | 'tev' | 'guidelines';

export const DPRConsultantDashboard: React.FC<DPRConsultantDashboardProps> = ({
  user,
  onLogout,
  onNavigateHome,
}) => {
  const [activeTab, setActiveTab] = useState<DPRTab>('overview');
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);
  const { toast: showToast } = useToast();

  const handleDprSummaryPdf = async (lead: LeadRecord, action: 'preview' | 'download') => {
    try {
      const { mapLeadRecordToPdfData, generateDprExecutiveSummaryPDF } = await import(
        '../utils/pdfGenerator'
      );
      const payload = mapLeadRecordToPdfData(lead);
      const res = generateDprExecutiveSummaryPDF(payload, action);
      if (action === 'preview' && res) {
        setPdfPreview({
          blobUrl: res.blobUrl,
          filename: res.filename,
          title: `${res.resolved.projectName} - Detailed Project Report (DPR)`,
          subtitle: `Promoter: ${res.resolved.promoter} · ${res.resolved.sector}`,
          resolved: res.resolved,
          documentType: 'dpr',
        });
      } else if (res) {
        showToast(`Downloaded ${res.filename}`, { type: 'success' });
      }
    } catch (err) {
      console.error('Failed to generate DPR Summary PDF:', err);
      showToast('Could not generate DPR PDF. Please try again.', { type: 'error' });
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchLeadsFromDatabase().catch(() => getStoredLeads());
      setLeads(data);
    } catch (err) {
      console.warn('Error loading DPR data:', err);
      setLeads(getStoredLeads());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener('inisio_lead_added', handleUpdate);
    return () => window.removeEventListener('inisio_lead_added', handleUpdate);
  }, []);

  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      if (e.state?.dprTab) {
        setActiveTab(e.state.dprTab);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const filteredLeads = leads.filter(
    (l) =>
      (l.projectName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.fullName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.industry || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const navItems = [
    { id: 'overview' as DPRTab, label: 'Overview', mobileLabel: 'Overview', icon: LayoutDashboard },
    { id: 'drafting' as DPRTab, label: 'DPR Drafting', mobileLabel: 'Drafting', icon: FileCode, count: leads.length },
    { id: 'tev' as DPRTab, label: 'TEV Clearances', mobileLabel: 'TEV', icon: CheckCircle2 },
    { id: 'guidelines' as DPRTab, label: 'Technical Guidelines', mobileLabel: 'Guidelines', icon: BookOpen },
  ];

  const handleSelectTab = (tab: string) => {
    const nextTab = tab as DPRTab;
    setActiveTab(nextTab);
    try {
      window.history.pushState({ dprTab: nextTab }, '', window.location.href);
    } catch {
      // ignore
    }
  };

  const handleGoBack = () => {
    if (window.history.state?.dprTab && window.history.length > 1) {
      window.history.back();
    } else if (activeTab !== 'overview') {
      setActiveTab('overview');
    } else if (window.history.length > 1) {
      window.history.back();
    } else if (onNavigateHome) {
      onNavigateHome();
    }
  };

  const activeNav = navItems.find((i) => i.id === activeTab);

  return (
    <DashboardLayout
      portalName="Inisio"
      portalSubtitle="DPR Desk"
      portalIcon={FileCode}
      roleLabel="Consultant Network"
      userName={user?.name}
      userEmail={user?.email}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      pageTitle={activeTab === 'overview' ? 'DPR Engineering Overview' : activeNav?.label || 'DPR Desk'}
      pageBreadcrumb={activeTab !== 'overview' ? 'Overview' : undefined}
      showBackButton={activeTab !== 'overview'}
      onGoBack={handleGoBack}
      onNavigateHome={onNavigateHome}
      onLogout={onLogout}
      mobileStickyAction={
        activeTab === 'drafting' ? (
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="w-full min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Pipeline</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleSelectTab('drafting')}
            className="w-full min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileCode className="w-4 h-4 shrink-0" />
            <span>DPR Drafting ({leads.length})</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        )
      }
      headerActions={
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          aria-label="Refresh Pipeline"
          className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh Pipeline</span>
        </button>
      }
    >
      {/* 1. Overview Tab */}
      {activeTab === 'overview' && (
        <div className="space-y-5 sm:space-y-6">
          <DashboardSectionBanner
            eyebrow="DPR Engineering & Technical Desk"
            eyebrowIcon={FileCode}
            title="Detailed Project Report Drafting Hub"
            description="Techno-economic viability (TEV) validation, plant machinery layout, and civil works cost estimation."
            actions={
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                className="hidden lg:flex px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-lg transition-colors items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh Pipeline</span>
              </button>
            }
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            <DashboardKpiCard
              label="Assigned DPRs"
              value={leads.length}
              subtext="In engineering drafting pipeline"
              icon={FileCode}
              tone="blue"
              onClick={() => handleSelectTab('drafting')}
            />
            <DashboardKpiCard
              label="TEV Clearances"
              value={leads.length > 0 ? '100%' : '0%'}
              valueClassName="text-emerald-600"
              subtext="Empaneled engineer approved"
              icon={CheckCircle2}
              tone="emerald"
              onClick={() => handleSelectTab('tev')}
            />
            <div className="col-span-2 sm:col-span-1">
              <DashboardKpiCard
                label="Average Turnaround"
                value={leads.length > 0 ? '7 Days' : '—'}
                subtext="Comprehensive report generation"
                icon={Clock}
                tone="slate"
              />
            </div>
          </div>

          <DashboardCard>
            <DashboardCardHeader
              title="Active Technical Clearances"
              description="Recent greenfield projects queued for engineering appraisal."
              actions={
                <button
                  type="button"
                  onClick={() => handleSelectTab('drafting')}
                  className="min-h-[44px] sm:min-h-0 px-2 sm:px-0 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            {loading && leads.length === 0 ? (
              <DashboardLoadingState label="Loading DPR assignments..." />
            ) : leads.length === 0 ? (
              <DashboardEmptyState
                icon={FolderOpen}
                title="No active DPR drafting mandates"
                description="Newly assigned projects requiring technical appraisal will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {leads.slice(0, 4).map((l, idx) => (
                  <div
                    key={l.id || l._id || idx}
                    className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-semibold text-slate-900 text-sm truncate">
                          {l.projectName || 'Greenfield Plant'}
                        </h4>
                        <div className="sm:hidden shrink-0">
                          <DashboardStatusBadge status={l.status || 'Active DPR'} />
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Promoter: {l.fullName} · {l.industry || 'Manufacturing'} · Outlay: ₹{' '}
                        {l.projectCost || l.totalCostCr || '0'} Cr
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                      <div className="hidden sm:block">
                        <DashboardStatusBadge status={l.status || 'Active DPR'} />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDprSummaryPdf(l, 'preview')}
                        className="min-h-[44px] sm:min-h-[34px] px-3 py-2 sm:py-1.5 text-xs font-semibold text-slate-700 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        <span>DPR Summary</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDprSummaryPdf(l, 'download')}
                        title="Download DPR Executive Summary PDF"
                        className="min-h-[44px] sm:min-h-[34px] sm:min-w-[34px] px-3 sm:px-2 py-2 sm:py-1.5 text-xs font-semibold text-blue-700 sm:text-slate-600 bg-blue-50 sm:bg-transparent hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span className="sm:hidden">Download</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DashboardCard>
        </div>
      )}

      {/* 2. DPR Drafting Hub Tab */}
      {activeTab === 'drafting' && (
        <DashboardCard>
          <DashboardCardHeader
            title="Technical Drafting Pipeline"
            description="Track and prepare comprehensive Detailed Project Reports (DPR) for greenfield projects."
            actions={
              <DashboardSearchInput
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search projects..."
              />
            }
          />

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {loading ? (
              <DashboardLoadingState label="Loading drafting queue..." />
            ) : filteredLeads.length === 0 ? (
              <DashboardEmptyState
                icon={FolderOpen}
                title="No projects match your search"
                description="Newly assigned projects requiring technical appraisal will appear here."
              />
            ) : (
              filteredLeads.map((l, idx) => (
                <div key={l.id || l._id || idx} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 text-sm">
                        {l.projectName || 'Greenfield Plant'}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {l.fullName || 'Promoter'} · {l.industry || 'Manufacturing'}
                      </div>
                    </div>
                    <DashboardStatusBadge status={l.status || 'Active DPR'} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Outlay</div>
                      <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        ₹ {l.projectCost || l.totalCostCr || '0'} Cr
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Term Loan</div>
                      <div className="font-semibold text-blue-700 tabular-nums mt-0.5">
                        ₹ {l.proposedLoan || l.loanRequiredCr || '0'} Cr
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleDprSummaryPdf(l, 'preview')}
                      className="min-h-[44px] px-3 py-2 text-xs font-semibold text-slate-700 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDprSummaryPdf(l, 'download')}
                      className="min-h-[44px] px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className={`hidden md:block ${DASHBOARD_TABLE.wrapper}`}>
            <table className={DASHBOARD_TABLE.table}>
              <thead className={DASHBOARD_TABLE.thead}>
                <tr>
                  <th className={DASHBOARD_TABLE.th}>Project Name</th>
                  <th className={DASHBOARD_TABLE.th}>Promoter</th>
                  <th className={DASHBOARD_TABLE.th}>Sector</th>
                  <th className={DASHBOARD_TABLE.th}>Outlay</th>
                  <th className={DASHBOARD_TABLE.th}>Term Loan</th>
                  <th className={DASHBOARD_TABLE.th}>Stage</th>
                  <th className={`${DASHBOARD_TABLE.th} text-right`}>DPR Brief</th>
                </tr>
              </thead>
              <tbody className={DASHBOARD_TABLE.tbody}>
                {loading ? (
                  <tr>
                    <td colSpan={7}>
                      <DashboardLoadingState label="Loading drafting queue..." />
                    </td>
                  </tr>
                ) : filteredLeads.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <DashboardEmptyState
                        icon={FolderOpen}
                        title="No projects match your search"
                        description="Newly assigned projects requiring technical appraisal will appear here."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredLeads.map((l, idx) => (
                    <tr key={l.id || l._id || idx} className={DASHBOARD_TABLE.tr}>
                      <td className={`${DASHBOARD_TABLE.td} font-semibold text-slate-900`}>
                        {l.projectName || 'Greenfield Plant'}
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-700`}>{l.fullName || 'Promoter'}</td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-600`}>{l.industry || 'Manufacturing'}</td>
                      <td className={`${DASHBOARD_TABLE.td} font-semibold text-slate-900 tabular-nums whitespace-nowrap`}>
                        ₹ {l.projectCost || l.totalCostCr || '0'} Cr
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} font-semibold text-blue-700 tabular-nums whitespace-nowrap`}>
                        ₹ {l.proposedLoan || l.loanRequiredCr || '0'} Cr
                      </td>
                      <td className={DASHBOARD_TABLE.td}>
                        <DashboardStatusBadge status={l.status || 'Active DPR'} />
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-right`}>
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDprSummaryPdf(l, 'preview')}
                            className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDprSummaryPdf(l, 'download')}
                            title="Download DPR Executive Summary PDF"
                            className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </DashboardCard>
      )}

      {/* 3. TEV Clearances Tab */}
      {activeTab === 'tev' && (
        <div className="space-y-6">
          <DashboardSectionBanner
            eyebrow="Techno-Economic Viability (TEV) Framework"
            eyebrowIcon={CheckCircle2}
            title="Engineering & Technical Clearances"
            description="Standard engineering milestones verified before commercial bank debt disbursement."
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-xs">
                <Wrench className="w-4 h-4" />
                <span>Civil Works &amp; Plant Layout</span>
              </div>
              <h3 className="font-bold text-slate-900 text-sm font-manrope">
                Industrial Site &amp; Factory Specifications
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Architectural layout, plinth area cost validation, shed erection schedules, and structural stability certifications.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-xs">
                <Layers className="w-4 h-4" />
                <span>Plant &amp; Machinery Quotations</span>
              </div>
              <h3 className="font-bold text-slate-900 text-sm font-manrope">
                Equipment Technology Assessment
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                OEM vendor quotations, imported vs indigenous machine splits, production capacity metrics, and balance of plant viability.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold text-xs">
                <CheckCircle2 className="w-4 h-4" />
                <span>Environmental &amp; Utility Sanctions</span>
              </div>
              <h3 className="font-bold text-slate-900 text-sm font-manrope">
                Statutory Infrastructure Feasibility
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Pollution Control Board Consent to Establish (CTE), high-tension power load sanction, effluent treatment, and water supply.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-xs">
                <Clock className="w-4 h-4" />
                <span>Commercial COD Schedule</span>
              </div>
              <h3 className="font-bold text-slate-900 text-sm font-manrope">
                Project Implementation Milestone Tracking
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Gantt chart timelines from financial closure and machine commissioning to commercial operations date (COD).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4. Technical Guidelines Tab */}
      {activeTab === 'guidelines' && (
        <div className="space-y-6">
          <DashboardSectionBanner
            eyebrow="DPR Standardization Norms"
            eyebrowIcon={BookOpen}
            title="DPR Drafting Benchmarks & Submission Norms"
            description="Format standards required by commercial lenders and consortium syndication lead bankers."
          />

          <DashboardCard className="p-5 sm:p-6 space-y-3 text-xs text-slate-700">
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 flex items-start gap-3">
              <span className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shrink-0 text-xs tabular-nums">
                1
              </span>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Executive Summary &amp; Promoters Profile</h4>
                <p className="text-slate-600 mt-1 leading-relaxed">
                  Includes promoter experience, previous execution track record, management hierarchy, and equity shareholding.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 flex items-start gap-3">
              <span className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shrink-0 text-xs tabular-nums">
                2
              </span>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Technical Details &amp; Manufacturing Process</h4>
                <p className="text-slate-600 mt-1 leading-relaxed">
                  Flow diagrams, raw material supply chain contracts, utility consumption factors per ton, and waste disposal systems.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 flex items-start gap-3">
              <span className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shrink-0 text-xs tabular-nums">
                3
              </span>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Market Demand &amp; Offtake Contracts</h4>
                <p className="text-slate-600 mt-1 leading-relaxed">
                  Target market radius, competition analysis, MOUs or letters of intent (LOI) with primary buyers, and pricing dynamics.
                </p>
              </div>
            </div>
          </DashboardCard>
        </div>
      )}
      <PdfPreviewModal preview={pdfPreview} onClose={() => setPdfPreview(null)} />
    </DashboardLayout>
  );
};
