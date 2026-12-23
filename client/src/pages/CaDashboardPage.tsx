import React, { useState, useEffect } from 'react';
import { AuthUser } from '../types';
import {
  LayoutDashboard,
  FolderOpen,
  FileCheck2,
  CheckCircle2,
  PlusCircle,
  Award,
  MapPin,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  Mail,
  Phone,
  Sparkles,
  ExternalLink,
  Crown,
  Check,
  Receipt,
  UserCog,
  ClipboardCheck,
} from 'lucide-react';
import { fetchLeadsFromDatabase, getStoredLeads, LeadRecord } from '../utils/leadStore';
import { isOwnCaLead, isInisioPlatformLead } from '../utils/caLeadRules';
import {
  CA_FOUNDING_OFFER,
  CA_CITY_PLANS,
  CA_PRIORITY_PLANS,
  CA_MEMBERSHIP_NOTES,
  CaMembershipPlanId,
  AssessmentQuotaStatus,
  fetchServerAssessmentQuota,
  evaluateMembershipTransition,
  getCaPlanByIdOrName,
} from '../utils/membershipStore';
import { CaMembershipModal } from '../components/common/CaMembershipModal';
import { CaLeadWorkspaceModal } from '../components/common/CaLeadWorkspaceModal';
import { InvoiceReceiptModal, InvoiceReceiptData } from '../components/common/InvoiceReceiptModal';
import { showToast } from '../components/common/ui/Toast';
import { validateStrongPassword } from '../utils/validation';
import api from '../api/apiClient';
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

interface CADashboardProps {
  user: AuthUser | null;
  onLogout?: () => void;
  onNavigateHome?: () => void;
}

type CATab =
  | 'overview'
  | 'own-leads'
  | 'inisio-leads'
  | 'projects-assessed'
  | 'new-leads'
  | 'nearest-consultant'
  | 'upgrade'
  | 'profile';

export const CADashboard: React.FC<CADashboardProps> = ({
  user,
  onLogout,
  onNavigateHome,
}) => {
  const [activeTab, setActiveTab] = useState<CATab>('overview');
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [caProjects, setCaProjects] = useState<any[]>([]);
  const [selectedLead, setSelectedLead] = useState<LeadRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [selectedCaPlanId, setSelectedCaPlanId] = useState<CaMembershipPlanId | null>(null);
  const [caQuota, setCaQuota] = useState<AssessmentQuotaStatus | null>(null);
  const [caPaymentHistory, setCaPaymentHistory] = useState<any[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceReceiptData | null>(null);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileFirm, setProfileFirm] = useState(user?.company || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const openCaMembershipModal = (planId: CaMembershipPlanId | null = null) => {
    setSelectedCaPlanId(planId);
    setIsUpgradeModalOpen(true);
  };

  const [consultantLocation, setConsultantLocation] = useState('Mumbai, Maharashtra');
  const [consultants, setConsultants] = useState<any[]>([]);
  const [consultantLoading, setConsultantLoading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [leadData, projectsData] = await Promise.all([
        fetchLeadsFromDatabase().catch(() => getStoredLeads()),
        api.projects.getAll().catch(() => []),
      ]);
      setLeads(leadData);
      setCaProjects(Array.isArray(projectsData) ? projectsData : []);
      if (user?.email) {
        const [quota, history] = await Promise.all([
          fetchServerAssessmentQuota({
            user,
            email: user.email,
            mobile: user.phone,
            localCompletedCount: leadData.filter((l) => l.assessmentCompleted).length,
          }).catch(() => null),
          api.payments.getHistory().catch(() => []),
        ]);
        if (quota) setCaQuota(quota);
        if (Array.isArray(history)) setCaPaymentHistory(history);
      }
    } catch (err) {
      console.warn('Error loading CA dashboard data:', err);
      setLeads(getStoredLeads());
    } finally {
      setLoading(false);
    }
  };

  const fetchConsultants = async (loc = consultantLocation) => {
    setConsultantLoading(true);
    try {
      const data = await api.caAdmin.getNearestConsultants(loc);
      setConsultants(Array.isArray(data?.consultants) ? data.consultants : []);
    } catch {
      setConsultants([]);
    } finally {
      setConsultantLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    fetchConsultants();
    const handleUpdate = () => loadData();
    window.addEventListener('inisio_lead_added', handleUpdate);
    return () => window.removeEventListener('inisio_lead_added', handleUpdate);
  }, []);

  const userEmail = (user?.email || '').toLowerCase().trim();

  const ownLeads = leads.filter((l) => isOwnCaLead(l, userEmail));

  const inisioLeads = leads.filter((l) => isInisioPlatformLead(l, userEmail));

  const assessedProjects = leads.filter((l) => {
    return (
      l.assessmentCompleted === true ||
      (l.status || '').toLowerCase().includes('assessed') ||
      (l.status || '').toLowerCase().includes('approved')
    );
  });

  const newLeads = [...leads].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const navItems = [
    { id: 'overview' as CATab, label: 'Overview', mobileLabel: 'Overview', icon: LayoutDashboard },
    { id: 'own-leads' as CATab, label: 'Own Leads', mobileLabel: 'Own Leads', icon: FolderOpen, count: ownLeads.length },
    { id: 'inisio-leads' as CATab, label: 'Inisio Leads', mobileLabel: 'Inisio', icon: FileCheck2, count: inisioLeads.length },
    { id: 'projects-assessed' as CATab, label: 'Projects Assessed', mobileLabel: 'Assessed', icon: CheckCircle2, count: assessedProjects.length },
    { id: 'new-leads' as CATab, label: 'New Leads', mobileLabel: 'New Leads', icon: PlusCircle, count: newLeads.length },
    { id: 'nearest-consultant' as CATab, label: 'Contact Consultant', mobileLabel: 'Consultant', icon: MapPin },
    { id: 'upgrade' as CATab, label: 'Membership Upgrade', mobileLabel: 'Upgrade', icon: Award },
    { id: 'profile' as CATab, label: 'Profile & Security', mobileLabel: 'Profile', icon: UserCog },
  ];

  const handleSelectTab = (tab: string) => {
    setActiveTab(tab as CATab);
  };

  const handleGoBack = () => {
    if (activeTab !== 'overview') {
      setActiveTab('overview');
    } else if (onNavigateHome) {
      onNavigateHome();
    }
  };

  const matchesSearch = (item: LeadRecord) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      (item.fullName || '').toLowerCase().includes(term) ||
      (item.projectName || '').toLowerCase().includes(term) ||
      (item.location || '').toLowerCase().includes(term) ||
      (item.status || '').toLowerCase().includes(term) ||
      (item.industry || '').toLowerCase().includes(term)
    );
  };

  const activeNav = navItems.find((i) => i.id === activeTab);

  return (
    <DashboardLayout
      portalName="Inisio"
      portalSubtitle="Consultant Partner Desk"
      portalIcon={ShieldCheck}
      roleLabel="Consultant / CMA Partner"
      userName={user?.name}
      userEmail={user?.email}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      pageTitle={activeTab === 'overview' ? 'Partner Overview' : activeNav?.label || 'Consultant Partner Desk'}
      pageBreadcrumb={activeTab !== 'overview' ? 'Overview' : undefined}
      showBackButton={activeTab !== 'overview'}
      onGoBack={handleGoBack}
      onNavigateHome={onNavigateHome}
      onLogout={onLogout}
      sidebarAction={
        <button
          type="button"
          onClick={() => openCaMembershipModal(null)}
          className="w-full min-h-11 lg:min-h-0 py-2.5 px-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>Consultant Plans</span>
        </button>
      }
      mobileStickyAction={
        activeTab === 'nearest-consultant' ? (
          <button
            type="button"
            onClick={() => fetchConsultants(consultantLocation)}
            disabled={consultantLoading}
            className="w-full min-h-11 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <span>{consultantLoading ? 'Locating...' : 'Find Consultants'}</span>
          </button>
        ) : activeTab === 'upgrade' ? (
          <button
            type="button"
            onClick={() => openCaMembershipModal(null)}
            className="w-full min-h-11 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Compare Consultant Plans</span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openCaMembershipModal(null)}
              className="flex-1 min-h-11 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Consultant Plans</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('nearest-consultant')}
              className="min-h-11 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span>Consultants</span>
            </button>
          </div>
        )
      }
      headerActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            aria-label="Refresh leads"
            className="min-w-11 min-h-11 sm:min-w-0 sm:min-h-9 px-2.5 sm:px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => openCaMembershipModal(null)}
            className="hidden lg:flex px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Consultant Plans</span>
          </button>
        </div>
      }
    >
      {/* 1. Overview Tab */}
      {activeTab === 'overview' && (
        <div className="space-y-5 sm:space-y-6">
          <DashboardSectionBanner
            eyebrow="Consultant Advisory Desk"
            eyebrowIcon={ShieldCheck}
            title="Partner Lead & Project Dashboard"
            description="Track your own created client mandates, evaluate inbound Inisio debt syndication leads, monitor assessed projects, and coordinate with regional DPR consultants."
            actions={
              <div className="hidden lg:flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={loadData}
                  disabled={loading}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCaMembershipModal(null)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Consultant Plans</span>
                </button>
              </div>
            }
          />

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <DashboardKpiCard
              label="Own Leads"
              value={ownLeads.length}
              subtext="Practice & referral leads"
              icon={FolderOpen}
              tone="blue"
              onClick={() => handleSelectTab('own-leads')}
            />
            <DashboardKpiCard
              label="Inisio Leads"
              value={inisioLeads.length}
              subtext="Platform syndicated leads"
              icon={FileCheck2}
              tone="indigo"
              onClick={() => handleSelectTab('inisio-leads')}
            />
            <DashboardKpiCard
              label="Projects Assessed"
              value={assessedProjects.length}
              valueClassName="text-emerald-600"
              subtext="Assessed & cleared"
              icon={CheckCircle2}
              tone="emerald"
              onClick={() => handleSelectTab('projects-assessed')}
            />
            <DashboardKpiCard
              label="New Leads"
              value={newLeads.length}
              subtext="Recent inbound additions"
              icon={PlusCircle}
              tone="amber"
              onClick={() => handleSelectTab('new-leads')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => handleSelectTab('nearest-consultant')}
              className="p-5 rounded-xl bg-white border border-slate-200 hover:border-blue-400 transition-colors text-left flex items-start gap-4 cursor-pointer"
            >
              <div className="w-10 h-10 bg-blue-50 text-blue-600 border border-blue-100 rounded-lg flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 font-manrope">Contact Nearest Consultant</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Locate accredited DPR consultants closest to your client's project site for techno-economic validation.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('upgrade')}
              className="p-5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 transition-colors text-left flex items-start gap-4 cursor-pointer"
            >
              <div className="w-10 h-10 bg-indigo-50 text-indigo-600 border border-indigo-100 rounded-lg flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 font-manrope">Consultant Membership &amp; Coverage</h3>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    {getCaPlanByIdOrName(caQuota?.activePlanId || user?.membershipPlanId || 'ca_founding_free').shortName}
                  </span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {(() => {
                    const activeCaPlan = getCaPlanByIdOrName(caQuota?.activePlanId || user?.membershipPlanId || 'ca_founding_free');
                    return `Coverage: ${activeCaPlan.coverage} · Priority: ${activeCaPlan.leadPriority === 'priority' ? 'Priority Daily Leads' : 'Standard'} · ${caQuota?.limit ? `Client Assessments: ${caQuota.usedCount || 0} / ${caQuota.limit}` : 'First 10 free in 6 months'}.`;
                  })()}
                </p>
              </div>
            </button>
          </div>

          <DashboardCard>
            <DashboardCardHeader
              title="Recent Inbound & Practice Leads"
              description="Latest borrower files across practice and Inisio pipelines."
              actions={
                <button
                  type="button"
                  onClick={() => handleSelectTab('new-leads')}
                  className="min-h-11 sm:min-h-0 px-2 sm:px-0 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>View All New Leads</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            {loading && newLeads.length === 0 ? (
              <DashboardLoadingState label="Loading partner leads..." />
            ) : newLeads.length === 0 ? (
              <DashboardEmptyState
                icon={FolderOpen}
                title="No leads yet"
                description="Client mandates and syndicated borrower leads will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {newLeads.slice(0, 5).map((l, idx) => (
                  <div
                    key={l.id || l._id || idx}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-semibold text-sm text-slate-900">{l.fullName}</h4>
                        <DashboardStatusBadge status={l.status || 'Active'} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {l.projectName || 'Greenfield Project'} · {l.industry || 'Industrial'} · Location:{' '}
                        {l.location || 'India'}
                      </p>
                    </div>
                    <div className="sm:text-right shrink-0 tabular-nums">
                      <div className="text-xs font-bold text-slate-900">
                        ₹ {l.totalCostCr || l.projectCost || '0'} Cr
                      </div>
                      <div className="text-xs text-slate-500">
                        Loan: ₹ {l.loanRequiredCr || l.proposedLoan || '0'} Cr
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DashboardCard>
        </div>
      )}

      {/* 2. Own Leads Tab */}
      {activeTab === 'own-leads' && (
        <DashboardCard>
          <DashboardCardHeader
            title="Own Leads"
            description="Client mandates created or owned directly by your consulting practice."
            actions={
              <DashboardSearchInput
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search own leads..."
              />
            }
          />

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {ownLeads.filter(matchesSearch).length === 0 ? (
              <DashboardEmptyState
                icon={FolderOpen}
                title="No leads yet"
                description="Practice-created mandates matching your search will appear here."
              />
            ) : (
              ownLeads.filter(matchesSearch).map((lead) => (
                <div key={lead.id || lead._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 text-sm">{lead.fullName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {lead.projectName || 'Greenfield Project'}
                      </div>
                    </div>
                    <DashboardStatusBadge status={lead.status || 'Active'} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {lead.location || 'India'}
                    </span>
                    <span>{lead.industry || 'General Industry'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Capex</div>
                      <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                        ₹ {lead.totalCostCr || lead.projectCost || '0'} Cr
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Debt</div>
                      <div className="font-bold text-blue-700 tabular-nums mt-0.5">
                        ₹ {lead.loanRequiredCr || lead.proposedLoan || '0'} Cr
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className={`hidden md:block ${DASHBOARD_TABLE.wrapper}`}>
            <table className={DASHBOARD_TABLE.table}>
              <thead className={DASHBOARD_TABLE.thead}>
                <tr>
                  <th className={DASHBOARD_TABLE.th}>Client / Project</th>
                  <th className={DASHBOARD_TABLE.th}>Status</th>
                  <th className={DASHBOARD_TABLE.th}>Location</th>
                  <th className={DASHBOARD_TABLE.th}>Sector</th>
                  <th className={`${DASHBOARD_TABLE.th} text-right`}>Capex / Loan</th>
                </tr>
              </thead>
              <tbody className={DASHBOARD_TABLE.tbody}>
                {ownLeads.filter(matchesSearch).length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <DashboardEmptyState
                        icon={FolderOpen}
                        title="No leads yet"
                        description="Practice-created mandates matching your search will appear here."
                      />
                    </td>
                  </tr>
                ) : (
                  ownLeads.filter(matchesSearch).map((lead) => (
                    <tr key={lead.id || lead._id} className={DASHBOARD_TABLE.tr}>
                      <td className={`${DASHBOARD_TABLE.td} font-semibold text-slate-900`}>
                        <div>{lead.fullName}</div>
                        <div className="text-xs text-slate-500 font-normal mt-0.5">
                          {lead.projectName || 'Greenfield Project'}
                        </div>
                      </td>
                      <td className={DASHBOARD_TABLE.td}>
                        <DashboardStatusBadge status={lead.status || 'Active'} />
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-700`}>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{lead.location || 'India'}</span>
                        </div>
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-600`}>
                        {lead.industry || 'General Industry'}
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-right font-bold text-slate-900 tabular-nums whitespace-nowrap`}>
                        <div className="flex items-center justify-end gap-3">
                          <div>
                            <div>₹ {lead.totalCostCr || lead.projectCost || '0'} Cr</div>
                            <div className="text-xs font-normal text-slate-500">
                              Debt: ₹ {lead.loanRequiredCr || lead.proposedLoan || '0'} Cr
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedLead(lead)}
                            className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-xs rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Workspace</span>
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

      {/* 3. Inisio Leads Tab */}
      {activeTab === 'inisio-leads' && (
        <DashboardCard>
          <DashboardCardHeader
            title="Inisio Leads"
            description="Institutional borrower assessment leads originating from Inisio platform syndication."
            actions={
              <DashboardSearchInput
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search Inisio leads..."
              />
            }
          />

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {inisioLeads.filter(matchesSearch).length === 0 ? (
              <DashboardEmptyState
                icon={FileCheck2}
                title="No leads yet"
                description="Syndicated borrower leads from the Inisio platform will appear here."
              />
            ) : (
              inisioLeads.filter(matchesSearch).map((lead) => (
                <div key={lead.id || lead._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 text-sm">{lead.fullName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {lead.projectName || 'Greenfield Project'}
                      </div>
                    </div>
                    <DashboardStatusBadge status={lead.status || 'Active'} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {lead.location || 'India'}
                    </span>
                    <span>{lead.industry || 'General Industry'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Capex</div>
                      <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                        ₹ {lead.totalCostCr || lead.projectCost || '0'} Cr
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Debt</div>
                      <div className="font-bold text-blue-700 tabular-nums mt-0.5">
                        ₹ {lead.loanRequiredCr || lead.proposedLoan || '0'} Cr
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className={`hidden md:block ${DASHBOARD_TABLE.wrapper}`}>
            <table className={DASHBOARD_TABLE.table}>
              <thead className={DASHBOARD_TABLE.thead}>
                <tr>
                  <th className={DASHBOARD_TABLE.th}>Client / Project</th>
                  <th className={DASHBOARD_TABLE.th}>Status</th>
                  <th className={DASHBOARD_TABLE.th}>Location</th>
                  <th className={DASHBOARD_TABLE.th}>Sector</th>
                  <th className={`${DASHBOARD_TABLE.th} text-right`}>Capex / Loan</th>
                </tr>
              </thead>
              <tbody className={DASHBOARD_TABLE.tbody}>
                {inisioLeads.filter(matchesSearch).length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <DashboardEmptyState
                        icon={FileCheck2}
                        title="No leads yet"
                        description="Syndicated borrower leads from the Inisio platform will appear here."
                      />
                    </td>
                  </tr>
                ) : (
                  inisioLeads.filter(matchesSearch).map((lead) => (
                    <tr key={lead.id || lead._id} className={DASHBOARD_TABLE.tr}>
                      <td className={`${DASHBOARD_TABLE.td} font-semibold text-slate-900`}>
                        <div>{lead.fullName}</div>
                        <div className="text-xs text-slate-500 font-normal mt-0.5">
                          {lead.projectName || 'Greenfield Project'}
                        </div>
                      </td>
                      <td className={DASHBOARD_TABLE.td}>
                        <DashboardStatusBadge status={lead.status || 'Active'} />
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-700`}>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{lead.location || 'India'}</span>
                        </div>
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-600`}>
                        {lead.industry || 'General Industry'}
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-right font-bold text-slate-900 tabular-nums whitespace-nowrap`}>
                        <div className="flex items-center justify-end gap-3">
                          <div>
                            <div>₹ {lead.totalCostCr || lead.projectCost || '0'} Cr</div>
                            <div className="text-xs font-normal text-slate-500">
                              Debt: ₹ {lead.loanRequiredCr || lead.proposedLoan || '0'} Cr
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedLead(lead)}
                            className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-xs rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Workspace</span>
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

      {/* 4. Projects Assessed Tab */}
      {activeTab === 'projects-assessed' && (
        <DashboardCard>
          <DashboardCardHeader
            title="Projects Assessed"
            description="Greenfield capital outlay projects evaluated and vetted through CMA underwriting."
            actions={
              <DashboardSearchInput
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search assessed projects..."
              />
            }
          />

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {assessedProjects.filter(matchesSearch).length === 0 ? (
              <DashboardEmptyState
                icon={CheckCircle2}
                title="No projects yet"
                description="Completed CMA assessments will appear in this ledger."
              />
            ) : (
              assessedProjects.filter(matchesSearch).map((proj) => (
                <div key={proj.id || proj._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 text-sm">
                        {proj.projectName || 'Greenfield Project'}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {proj.fullName} · {proj.industry || 'Manufacturing'}
                      </div>
                    </div>
                    <DashboardStatusBadge status={proj.status || 'Assessed'} />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-600">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{proj.location || 'India'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">DSCR</div>
                      <div className="font-bold text-blue-600 tabular-nums mt-0.5">
                        {proj.dscr || proj.dscrEstimate || '1.45'}x
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Capex</div>
                      <div className="font-bold text-slate-900 tabular-nums mt-0.5">
                        ₹ {proj.totalCostCr || proj.projectCost || '0'} Cr
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className={`hidden md:block ${DASHBOARD_TABLE.wrapper}`}>
            <table className={DASHBOARD_TABLE.table}>
              <thead className={DASHBOARD_TABLE.thead}>
                <tr>
                  <th className={DASHBOARD_TABLE.th}>Project Name</th>
                  <th className={DASHBOARD_TABLE.th}>Promoter</th>
                  <th className={DASHBOARD_TABLE.th}>Status</th>
                  <th className={DASHBOARD_TABLE.th}>Location</th>
                  <th className={DASHBOARD_TABLE.th}>DSCR</th>
                  <th className={`${DASHBOARD_TABLE.th} text-right`}>Capex</th>
                </tr>
              </thead>
              <tbody className={DASHBOARD_TABLE.tbody}>
                {assessedProjects.filter(matchesSearch).length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <DashboardEmptyState
                        icon={CheckCircle2}
                        title="No projects yet"
                        description="Completed CMA assessments will appear in this ledger."
                      />
                    </td>
                  </tr>
                ) : (
                  assessedProjects.filter(matchesSearch).map((proj) => (
                    <tr key={proj.id || proj._id} className={DASHBOARD_TABLE.tr}>
                      <td className={`${DASHBOARD_TABLE.td} font-semibold text-slate-900`}>
                        <div>{proj.projectName || 'Greenfield Project'}</div>
                        <div className="text-xs text-slate-500 font-normal mt-0.5">
                          {proj.industry || 'Manufacturing'}
                        </div>
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-700`}>{proj.fullName}</td>
                      <td className={DASHBOARD_TABLE.td}>
                        <DashboardStatusBadge status={proj.status || 'Assessed'} />
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-700`}>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{proj.location || 'India'}</span>
                        </div>
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} font-bold text-blue-600 tabular-nums`}>
                        {proj.dscr || proj.dscrEstimate || '1.45'}x
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-right font-bold text-slate-900 tabular-nums whitespace-nowrap`}>
                        ₹ {proj.totalCostCr || proj.projectCost || '0'} Cr
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </DashboardCard>
      )}

      {/* 5. New Leads Tab */}
      {activeTab === 'new-leads' && (
        <DashboardCard>
          <DashboardCardHeader
            title="New Leads"
            description="Chronological feed of newly received project assessment submissions."
            actions={
              <DashboardSearchInput
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search new leads..."
              />
            }
          />

          {/* Mobile Stacked Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {newLeads.filter(matchesSearch).length === 0 ? (
              <DashboardEmptyState
                icon={PlusCircle}
                title="No leads yet"
                description="New borrower project submissions will appear here chronologically."
              />
            ) : (
              newLeads.filter(matchesSearch).map((lead) => (
                <div key={lead.id || lead._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 text-sm">{lead.fullName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {lead.projectName || 'Greenfield Project'}
                      </div>
                    </div>
                    <DashboardStatusBadge status={lead.status || 'New'} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {lead.location || 'India'}
                    </span>
                    <span className="tabular-nums text-slate-500">
                      {lead.createdAt ? new Date(lead.createdAt).toLocaleDateString() : 'Recent'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Capex Outlay</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      ₹ {lead.totalCostCr || lead.projectCost || '0'} Cr
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className={`hidden md:block ${DASHBOARD_TABLE.wrapper}`}>
            <table className={DASHBOARD_TABLE.table}>
              <thead className={DASHBOARD_TABLE.thead}>
                <tr>
                  <th className={DASHBOARD_TABLE.th}>Client / Project</th>
                  <th className={DASHBOARD_TABLE.th}>Status</th>
                  <th className={DASHBOARD_TABLE.th}>Location</th>
                  <th className={DASHBOARD_TABLE.th}>Date Added</th>
                  <th className={`${DASHBOARD_TABLE.th} text-right`}>Capex Outlay</th>
                </tr>
              </thead>
              <tbody className={DASHBOARD_TABLE.tbody}>
                {newLeads.filter(matchesSearch).length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <DashboardEmptyState
                        icon={PlusCircle}
                        title="No leads yet"
                        description="New borrower project submissions will appear here chronologically."
                      />
                    </td>
                  </tr>
                ) : (
                  newLeads.filter(matchesSearch).map((lead) => (
                    <tr key={lead.id || lead._id} className={DASHBOARD_TABLE.tr}>
                      <td className={`${DASHBOARD_TABLE.td} font-semibold text-slate-900`}>
                        <div>{lead.fullName}</div>
                        <div className="text-xs text-slate-500 font-normal mt-0.5">
                          {lead.projectName || 'Greenfield Project'}
                        </div>
                      </td>
                      <td className={DASHBOARD_TABLE.td}>
                        <DashboardStatusBadge status={lead.status || 'New'} />
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-700`}>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{lead.location || 'India'}</span>
                        </div>
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-slate-500 tabular-nums whitespace-nowrap`}>
                        {lead.createdAt ? new Date(lead.createdAt).toLocaleDateString() : 'Recent'}
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-right font-bold text-slate-900 tabular-nums whitespace-nowrap`}>
                        ₹ {lead.totalCostCr || lead.projectCost || '0'} Cr
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </DashboardCard>
      )}

      {/* 6. Contact Nearest Consultant Tab */}
      {activeTab === 'nearest-consultant' && (
        <div className="space-y-6">
          <DashboardCard className="p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                <MapPin className="w-4 h-4" />
                <span>Regional Consultant Network</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 font-manrope">
                Contact Nearest DPR Consultant
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
                Inisio connects your clients with accredited Detailed Project Report (DPR) engineering consultants nearest to their industrial location.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 pt-1">
              <div className="relative flex-1 w-full">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={consultantLocation}
                  onChange={(e) => setConsultantLocation(e.target.value)}
                  placeholder="Enter project location (e.g. Mumbai, Gujarat, Hyderabad)..."
                  className="w-full min-h-11 sm:min-h-10 pl-9 pr-4 py-2 text-sm sm:text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                />
              </div>
              <button
                type="button"
                onClick={() => fetchConsultants(consultantLocation)}
                disabled={consultantLoading}
                className="w-full sm:w-auto min-h-11 sm:min-h-10 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50"
              >
                {consultantLoading ? 'Locating...' : 'Find Consultants'}
              </button>
            </div>
          </DashboardCard>

          {!consultantLoading && consultants.length === 0 ? (
            <DashboardCard className="p-6">
              <DashboardEmptyState
                icon={MapPin}
                title="No consultants found for this location"
                description="Try clearing or broadening your city/state search to view accredited DPR & project finance consultants."
              />
            </DashboardCard>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {consultants.map((c, idx) => (
              <div
                key={idx}
                className="bg-white rounded-xl p-5 border border-slate-200 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center font-bold font-manrope shrink-0">
                      {c.name?.slice(0, 2).toUpperCase() || 'DC'}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-slate-900 truncate">{c.name}</h3>
                      <div className="text-xs text-slate-500 truncate">{c.firm}</div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{c.location || [c.city, c.state].filter(Boolean).join(', ') || 'India'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="tabular-nums">{c.phone || 'Contact via introduction desk'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{c.email || 'Shared after introduction request'}</span>
                    </div>
                  </div>

                  {(c.sectors || c.servicesOffered)?.length > 0 && (
                    <div className="text-xs text-slate-500 pt-1">
                      {(c.sectors || c.servicesOffered).join(' · ')}
                    </div>
                  )}
                </div>

                {c.email ? (
                  <a
                    href={`mailto:${c.email}?subject=Project Consultation Inquiry via Inisio Consultant Desk`}
                    className="w-full min-h-11 py-2.5 px-4 bg-slate-900 hover:bg-blue-600 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <span>Contact Consultant</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSelectTab('inisio-leads')}
                    className="w-full min-h-11 py-2.5 px-4 bg-slate-900 hover:bg-blue-600 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <span>Request Introduction</span>
                  </button>
                )}
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      {/* 7. Upgrade Tab — Dedicated CA & Consultant Plans (Basic/Founding First -> City Growth Ascending -> Priority Annual) */}
      {activeTab === 'upgrade' && (() => {
        const activeCaPlanId = caQuota?.activePlanId || user?.membershipPlanId || 'ca_founding_free';
        const activeCaPlan = getCaPlanByIdOrName(activeCaPlanId);
        const caMembershipState = {
          membershipPlanId: activeCaPlanId,
          membershipStatus:
            caQuota?.statusLabel === 'Expired'
              ? 'Expired'
              : caQuota?.hasPaidMembership
                ? caQuota?.isExpiringSoon
                  ? 'Expiring Soon'
                  : 'Active'
                : user?.membershipStatus || 'Free Plan',
          membershipActivatedAt: caQuota?.activatedAt || user?.membershipActivatedAt || null,
          membershipExpiresAt: caQuota?.expiresAt || user?.membershipExpiresAt || null,
        };

        return (
          <div className="space-y-6">
            {/* Active CA Plan Banner */}
            <DashboardCard className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border-blue-200/80 bg-blue-50/20">
              <div className="space-y-1">
                <div className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Current Consultant Plan &amp; Coverage</span>
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 font-manrope">
                  {activeCaPlan.name}
                </h2>
                <p className="text-xs text-slate-600">
                  Coverage: <strong>{activeCaPlan.coverage}</strong> · Lead Routing:{' '}
                  <strong>{activeCaPlan.leadPriority === 'priority' ? 'Priority Daily Leads' : 'Standard Daily Leads'}</strong>{' '}
                  · Client Assessments: <strong>{activeCaPlan.assessmentsSummary}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCaMembershipModal(null)}
                className="min-h-11 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                Open Plan Checkout
              </button>
            </DashboardCard>

            {/* Tier Group A — Shown First: Basic / Founding CA Offer (Free to Join) */}
            <DashboardCard className="p-6 sm:p-7 border-2 border-emerald-200 bg-emerald-50/25 space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                      {CA_FOUNDING_OFFER.badgeText}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-800 text-xs font-semibold">
                      {CA_FOUNDING_OFFER.coverage}
                    </span>
                  </div>
                  <h3 className="text-xl font-extrabold text-slate-900 font-manrope">
                    {CA_FOUNDING_OFFER.name}
                  </h3>
                  <div className="text-2xl font-black text-emerald-700 font-manrope">
                    {CA_FOUNDING_OFFER.priceLabel}{' '}
                    <span className="text-xs font-semibold text-slate-600">
                      · {CA_FOUNDING_OFFER.durationLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{CA_FOUNDING_OFFER.positioning}</p>
                </div>

                <span className="px-4 py-2 rounded-xl bg-white border border-emerald-200 text-emerald-700 font-bold text-xs shrink-0 self-start">
                  {activeCaPlanId === 'ca_founding_free' || activeCaPlanId === 'free_plan'
                    ? 'Current Active Offer'
                    : 'Base Founding Offer'}
                </span>
              </div>

              <ul className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                {CA_FOUNDING_OFFER.features.map((feat, idx) => (
                  <li
                    key={idx}
                    className="p-3.5 rounded-xl bg-white border border-emerald-100 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed"
                  >
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </DashboardCard>

            {/* Tier Group B — Paid Growth Plans (2–3 Cities, Ordered Basic/Shortest First) */}
            <DashboardCard className="p-6 sm:p-7 space-y-5">
              <div className="space-y-1">
                <div className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Paid Growth Plans · 2–3 Cities Coverage</span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 font-manrope">
                  Flexible City Coverage Plans (All Prices Include GST)
                </h3>
                <p className="text-xs text-slate-500">
                  Start with 3 months or choose 6 or 12 months across 2–3 cities when you want steady regional promoter leads.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {CA_CITY_PLANS.map((plan) => {
                  const transition = evaluateMembershipTransition({
                    existingUser: caMembershipState,
                    targetPlan: plan.id,
                  });
                  const isBlocked = !transition.allowed;
                  return (
                    <div
                      key={plan.id}
                      className={`p-5 rounded-2xl border flex flex-col justify-between space-y-4 relative ${
                        plan.popular
                          ? 'border-2 border-blue-600 bg-blue-50/20 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      {plan.badgeText && (
                        <span className="absolute -top-2.5 right-4 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-blue-600 text-white uppercase tracking-wider">
                          {plan.badgeText}
                        </span>
                      )}

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-blue-700">{plan.durationLabel}</span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                            {plan.coverage}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-slate-900 font-manrope">{plan.name}</h4>
                        <div className="text-2xl font-black text-slate-900 font-manrope tabular-nums">
                          {plan.priceLabel}{' '}
                          <span className="text-xs text-slate-500 font-medium">incl. GST</span>
                        </div>
                        <ul className="space-y-2 text-xs text-slate-600 pt-1">
                          {plan.features.map((feat, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-1.5">
                        <button
                          type="button"
                          data-testid={`ca-plan-btn-${plan.id}`}
                          disabled={isBlocked}
                          title={transition.reason || undefined}
                          onClick={() => openCaMembershipModal(plan.id)}
                          className={`w-full min-h-11 py-2.5 font-semibold text-xs rounded-xl transition-colors ${
                            isBlocked
                              ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                              : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer'
                          }`}
                        >
                          {isBlocked
                            ? transition.actionLabel || 'Active Plan'
                            : transition.actionLabel && transition.actionLabel !== 'Select Plan'
                              ? transition.actionLabel
                              : plan.buttonText}
                        </button>
                        {isBlocked && transition.reason && (
                          <p className="text-[11px] text-slate-500 text-center leading-snug">{transition.reason}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </DashboardCard>

            {/* Tier Group C — Priority Lead Plans (Annual State & Pan-India) */}
            <DashboardCard className="p-6 sm:p-7 space-y-5 border-amber-200/80">
              <div className="space-y-1">
                <div className="text-xs font-bold text-amber-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5" />
                  <span>Priority Daily Lead Plans · Annual</span>
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 font-manrope">
                  Whole State &amp; Pan-India Priority Coverage
                </h3>
                <p className="text-xs text-slate-600">
                  Priority plans receive each day&apos;s incoming promoter leads first across an entire state or all states in India.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {CA_PRIORITY_PLANS.map((plan) => {
                  const transition = evaluateMembershipTransition({
                    existingUser: caMembershipState,
                    targetPlan: plan.id,
                  });
                  const isBlocked = !transition.allowed;
                  return (
                    <div
                      key={plan.id}
                      className="p-5 sm:p-6 rounded-2xl border-2 border-amber-300/80 bg-amber-50/25 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold uppercase tracking-wider">
                            {plan.badgeText}
                          </span>
                          <span className="text-xs font-semibold text-slate-700">{plan.coverage}</span>
                        </div>
                        <h4 className="text-base sm:text-lg font-bold text-slate-900 font-manrope">{plan.name}</h4>
                        <div className="text-2xl sm:text-3xl font-black text-slate-900 font-manrope tabular-nums">
                          {plan.priceLabel}{' '}
                          <span className="text-xs text-slate-600 font-medium">
                            {plan.unitLabel ? `${plan.unitLabel} · ` : ''}incl. GST
                          </span>
                        </div>
                        <ul className="space-y-2 text-xs text-slate-700 pt-1">
                          {plan.features.map((feat, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-1.5">
                        <button
                          type="button"
                          data-testid={`ca-plan-btn-${plan.id}`}
                          disabled={isBlocked}
                          title={transition.reason || undefined}
                          onClick={() => openCaMembershipModal(plan.id)}
                          className={`w-full min-h-11 py-2.5 font-semibold text-xs rounded-xl transition-colors ${
                            isBlocked
                              ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                              : 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                          }`}
                        >
                          {isBlocked
                            ? transition.actionLabel || 'Active Plan'
                            : transition.actionLabel && transition.actionLabel !== 'Select Plan'
                              ? transition.actionLabel
                              : plan.buttonText}
                        </button>
                        {isBlocked && transition.reason && (
                          <p className="text-[11px] text-slate-500 text-center leading-snug">{transition.reason}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 font-medium text-center">
                {CA_MEMBERSHIP_NOTES.taxAndPriority}
              </div>
            </DashboardCard>

            {(() => {
              const issuedInvoices = caPaymentHistory.filter((p) =>
                ['captured', 'refunded'].includes(String(p.status || '').toLowerCase())
              );
              if (issuedInvoices.length === 0) return null;
              return (
                <DashboardCard className="p-5 sm:p-6 space-y-3">
                  <DashboardCardHeader
                    title="Consultant Payment & GST Invoices"
                    description="Historical membership tax invoices for your Consultant account"
                  />
                  <div className="space-y-2.5">
                    {issuedInvoices.map((p) => {
                      const statusLower = String(p.status || '').toLowerCase();
                      const isCaptured = statusLower === 'captured';
                      const isRefunded = statusLower === 'refunded';
                      return (
                        <div
                          key={p._id || p.orderId}
                          className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <Receipt className="w-4 h-4 text-blue-600 shrink-0" />
                            <div>
                              <div className="font-bold text-slate-900">
                                {p.planName}
                                {p.invoiceNumber ? (
                                  <span className="ml-2 font-mono text-[11px] font-semibold text-slate-500">
                                    ({p.invoiceNumber})
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Base ₹{p.baseAmount ?? p.amount} + GST ₹{p.gstAmount ?? 0} = ₹{p.amount} INR ·{' '}
                                {new Date(p.updatedAt || p.createdAt).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  timeZone: 'Asia/Kolkata',
                                })}{' '}
                                IST
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 self-start sm:self-auto">
                            <span
                              className={`font-semibold px-2.5 py-0.5 rounded-full border ${
                                isRefunded
                                  ? 'text-rose-700 bg-rose-50 border-rose-200'
                                  : isCaptured
                                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                    : 'text-amber-700 bg-amber-50 border-amber-200'
                              }`}
                            >
                              {isCaptured ? 'Paid' : p.status}
                            </span>
                            {(isCaptured || isRefunded) && (
                              <button
                                type="button"
                                onClick={() => setSelectedInvoice(p)}
                                className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold rounded-lg transition-colors cursor-pointer"
                              >
                                View Invoice
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </DashboardCard>
              );
            })()}
          </div>
        );
      })()}

      {/* 8. Profile & Security Tab */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <DashboardCard className="p-5 sm:p-6 space-y-4">
            <DashboardCardHeader
              title="Consultant Practice Profile"
              description="Update your practice details displayed across promoter introductions and audits."
            />
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Full Name</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Firm / Practice Name</label>
                <input
                  type="text"
                  value={profileFirm}
                  onChange={(e) => setProfileFirm(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Phone Number</label>
                <input
                  type="text"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="button"
                disabled={savingProfile}
                onClick={async () => {
                  setSavingProfile(true);
                  try {
                    await api.auth.updateProfile({
                      name: profileName.trim(),
                      company: profileFirm.trim(),
                      phone: profilePhone.trim(),
                    });
                    showToast('Consultant profile updated successfully.', { type: 'success' });
                    loadData();
                  } catch (err: any) {
                    showToast(err?.message || 'Unable to update Consultant profile.', { type: 'error' });
                  } finally {
                    setSavingProfile(false);
                  }
                }}
                className="min-h-11 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </DashboardCard>

          <DashboardCard className="p-5 sm:p-6 space-y-4">
            <DashboardCardHeader
              title="Password & Active Sessions"
              description="Update your Consultant Desk password or revoke active sessions across all other devices."
            />
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Current Password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  New Password (Min. 8 chars: upper, lower, number, special)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min. 8 chars (A-Z, a-z, 0-9, symbol)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={changingPassword}
                  onClick={async () => {
                    const check = validateStrongPassword(newPassword);
                    if (!check.isValid) {
                      showToast(check.error || 'Password must meet all strength requirements.', { type: 'error' });
                      return;
                    }
                    setChangingPassword(true);
                    try {
                      const res = await api.auth.changePassword({ currentPassword, newPassword });
                      if (res?.token) localStorage.setItem('inisio_auth_token', res.token);
                      setCurrentPassword('');
                      setNewPassword('');
                      showToast('Password updated across your account.', { type: 'success' });
                    } catch (err: any) {
                      showToast(err?.message || 'Unable to change password.', { type: 'error' });
                    } finally {
                      setChangingPassword(false);
                    }
                  }}
                  className="min-h-11 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {changingPassword ? 'Updating...' : 'Change Password'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.auth.logoutAll();
                      showToast('All active sessions revoked.', { type: 'info' });
                      if (onLogout) onLogout();
                    } catch (err: any) {
                      showToast(err?.message || 'Unable to revoke all sessions.', { type: 'error' });
                    }
                  }}
                  className="min-h-11 px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold rounded-xl cursor-pointer"
                >
                  Log Out All Devices
                </button>
              </div>
            </div>
          </DashboardCard>
        </div>
      )}

      <CaLeadWorkspaceModal
        lead={selectedLead}
        projects={caProjects}
        isOpen={Boolean(selectedLead)}
        onClose={() => setSelectedLead(null)}
        onUpdated={loadData}
      />

      <InvoiceReceiptModal
        invoice={selectedInvoice}
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        fallbackName={user?.name}
        fallbackEmail={user?.email}
      />

      {isUpgradeModalOpen && (
        <CaMembershipModal
          isOpen={isUpgradeModalOpen}
          onClose={() => {
            setIsUpgradeModalOpen(false);
            setSelectedCaPlanId(null);
          }}
          currentUser={user}
          initialPlanId={selectedCaPlanId}
          onMembershipActivated={() => {
            loadData();
          }}
        />
      )}
    </DashboardLayout>
  );
};
