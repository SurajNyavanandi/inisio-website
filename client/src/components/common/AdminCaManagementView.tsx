import React, { useEffect, useState, useCallback } from 'react';
import { Users, Search, ShieldOff, CheckCircle2, Receipt, RefreshCw } from 'lucide-react';
import api from '../../api/apiClient';
import { LeadRecord } from '../../utils/leadStore';
import { DashboardCard, DashboardCardHeader, DashboardEmptyState, DashboardStatusBadge, DASHBOARD_TABLE } from '../layout/DashboardPrimitives';
import { InvoiceReceiptModal, InvoiceReceiptData } from './InvoiceReceiptModal';
import { showToast } from './ui/Toast';

interface AdminCaManagementViewProps {
  isReadOnly: boolean;
  leads: LeadRecord[];
  onLeadsUpdated?: () => void;
}

export const AdminCaManagementView: React.FC<AdminCaManagementViewProps> = ({
  isReadOnly,
  leads,
  onLeadsUpdated,
}) => {
  const [users, setUsers] = useState<any[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState<string>('ca');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string>('');
  const [selectedCaEmail, setSelectedCaEmail] = useState<string>('');
  const [paymentHistory, setPaymentHistory] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceReceiptData | null>(null);

  const loadCaUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.users.listPaginated({
        role: roleFilter === 'ALL' ? undefined : roleFilter,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        search: search.trim() || undefined,
        limit: 50,
      });
      setUsers(Array.isArray(res?.users) ? res.users : []);
      setTotalUsers(Number(res?.total ?? (res?.users?.length || 0)));
    } catch (err: any) {
      showToast(err?.message || 'Unable to load Consultant directory.', { type: 'error' });
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter, search]);

  useEffect(() => {
    loadCaUsers();
  }, [loadCaUsers]);

  const handleToggleStatus = async (userId: string, currentStatus: string) => {
    if (isReadOnly) return;
    const isCurrentlySuspended = ['suspended', 'inactive', 'blocked'].includes(String(currentStatus || '').toLowerCase());
    const nextStatus = isCurrentlySuspended ? 'Active' : 'Suspended';
    setBusyId(userId);
    try {
      await api.users.updateStatus(userId, nextStatus);
      showToast(`Consultant account status updated to ${nextStatus}.`, { type: 'success' });
      await loadCaUsers();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update Consultant status.', { type: 'error' });
    } finally {
      setBusyId('');
    }
  };

  const handleRoleChange = async (userId: string, nextRole: string) => {
    if (isReadOnly) return;
    setBusyId(userId);
    try {
      await api.users.updateRole(userId, nextRole);
      showToast(`User role updated to ${nextRole}.`, { type: 'success' });
      await loadCaUsers();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update user role.', { type: 'error' });
    } finally {
      setBusyId('');
    }
  };

  const handleAssignLeadToCa = async (leadId: string, assignedCA: string) => {
    if (isReadOnly) return;
    try {
      await api.leads.assign(leadId, { assignedCA });
      showToast('Lead assignedCA updated.', { type: 'success' });
      if (onLeadsUpdated) onLeadsUpdated();
    } catch (err: any) {
      showToast(err?.message || 'Unable to assign Consultant to lead.', { type: 'error' });
    }
  };

  const handleLookupPayments = async (email: string) => {
    if (!email) return;
    setSelectedCaEmail(email);
    setLoadingPayments(true);
    try {
      const history = await api.payments.getHistoryForEmail(email);
      setPaymentHistory(Array.isArray(history) ? history : []);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load payment history.', { type: 'error' });
      setPaymentHistory([]);
    } finally {
      setLoadingPayments(false);
    }
  };

  const caOptions = users.filter((u) => u.role === 'ca' && u.email);

  return (
    <div className="space-y-6">
      <DashboardCard>
        <DashboardCardHeader
          title={`Consultant & Partner Account Directory (${totalUsers})`}
          description="List and search Consultants, inspect membership billing history, and manage access."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Consultant name, email, firm..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter by role"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="ca">Consultant Accounts Only</option>
                <option value="ALL">All Portal Users</option>
                <option value="user">Promoters</option>
                <option value="dpr_consultant">DPR Consultants</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Suspended">Suspended</option>
              </select>
              <button
                type="button"
                onClick={loadCaUsers}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          }
        />

        {users.length === 0 ? (
          <DashboardEmptyState
            icon={Users}
            title="No matching accounts found"
            description="Try adjusting your role, status, or search filter."
          />
        ) : (
          <div className={DASHBOARD_TABLE.wrapper}>
            <table className={DASHBOARD_TABLE.table}>
              <thead className={DASHBOARD_TABLE.thead}>
                <tr>
                  <th className={DASHBOARD_TABLE.th}>Partner / Email</th>
                  <th className={DASHBOARD_TABLE.th}>Role</th>
                  <th className={DASHBOARD_TABLE.th}>Status</th>
                  <th className={DASHBOARD_TABLE.th}>Plan</th>
                  <th className={`${DASHBOARD_TABLE.th} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className={DASHBOARD_TABLE.tbody}>
                {users.map((u) => {
                  const uid = String(u._id || u.id);
                  const isSuspended = ['suspended', 'inactive', 'blocked'].includes(String(u.status || '').toLowerCase());
                  return (
                    <tr key={uid} className={DASHBOARD_TABLE.tr}>
                      <td className={DASHBOARD_TABLE.td}>
                        <div className="font-semibold text-slate-900">{u.name || 'Partner'}</div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className={DASHBOARD_TABLE.td}>
                        {!isReadOnly ? (
                          <select
                            aria-label={`Change role for ${u.email}`}
                            value={u.role}
                            disabled={busyId === uid}
                            onChange={(e) => handleRoleChange(uid, e.target.value)}
                            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md"
                          >
                            <option value="ca">ca</option>
                            <option value="user">user</option>
                            <option value="dpr_consultant">dpr_consultant</option>
                            <option value="prosync">prosync</option>
                          </select>
                        ) : (
                          <span className="text-xs font-mono text-slate-700">{u.role}</span>
                        )}
                      </td>
                      <td className={DASHBOARD_TABLE.td}>
                        <DashboardStatusBadge status={u.status || 'Active'} />
                      </td>
                      <td className={DASHBOARD_TABLE.td}>
                        <span className="text-xs text-slate-700">{u.membershipTier || u.membershipPlanId || 'Free'}</span>
                      </td>
                      <td className={`${DASHBOARD_TABLE.td} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleLookupPayments(u.email)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>Payments</span>
                          </button>
                          {!isReadOnly && (
                            <button
                              type="button"
                              disabled={busyId === uid}
                              onClick={() => handleToggleStatus(uid, u.status || 'Active')}
                              className={`px-2.5 py-1 font-semibold text-xs rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                                isSuspended
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {isSuspended ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldOff className="w-3.5 h-3.5" />}
                              <span>{isSuspended ? 'Reactivate' : 'Suspend'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DashboardCard>

      {/* CA Lead Assignment Table */}
      <DashboardCard>
        <DashboardCardHeader
          title={`Lead Consultant Assignment (${leads.length})`}
          description="Assign borrower mandates to onboarded Consultants."
        />
        <div className={DASHBOARD_TABLE.wrapper}>
          <table className={DASHBOARD_TABLE.table}>
            <thead className={DASHBOARD_TABLE.thead}>
              <tr>
                <th className={DASHBOARD_TABLE.th}>Project / Promoter</th>
                <th className={DASHBOARD_TABLE.th}>Status</th>
                <th className={DASHBOARD_TABLE.th}>Assigned Consultant</th>
              </tr>
            </thead>
            <tbody className={DASHBOARD_TABLE.tbody}>
              {leads.slice(0, 25).map((lead) => {
                const lid = String(lead.id || lead._id);
                return (
                  <tr key={lid} className={DASHBOARD_TABLE.tr}>
                    <td className={DASHBOARD_TABLE.td}>
                      <div className="font-semibold text-slate-900">{lead.projectName || 'Greenfield Project'}</div>
                      <div className="text-xs text-slate-500">{lead.fullName} · {lead.email}</div>
                    </td>
                    <td className={DASHBOARD_TABLE.td}>
                      <DashboardStatusBadge status={lead.status || 'New'} />
                    </td>
                    <td className={DASHBOARD_TABLE.td}>
                      {!isReadOnly ? (
                        <select
                          aria-label={`Assign Consultant for ${lead.projectName || lead.fullName}`}
                          value={lead.assignedCA || ''}
                          onChange={(e) => handleAssignLeadToCa(lid, e.target.value)}
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg min-w-52"
                        >
                          <option value="">Unassigned</option>
                          {caOptions.map((c) => (
                            <option key={c.email} value={c.email}>
                              {c.name} ({c.email})
                            </option>
                          ))}
                          {lead.assignedCA && !caOptions.some((c) => c.email === lead.assignedCA) && (
                            <option value={lead.assignedCA}>{lead.assignedCA}</option>
                          )}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-700">{lead.assignedCA || 'Unassigned'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DashboardCard>

      {/* CA Payment History Lookup */}
      {selectedCaEmail && (
        <DashboardCard className="p-5 space-y-3">
          <DashboardCardHeader
            title={`Consultant Payment History: ${selectedCaEmail}`}
            description="Server-verified membership transactions and tax invoices for the selected Consultant."
          />
          {loadingPayments ? (
            <p className="text-xs text-slate-500">Loading payment records...</p>
          ) : paymentHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No payment transactions recorded for {selectedCaEmail}.</p>
          ) : (
            <div className="space-y-2">
              {paymentHistory.map((p) => (
                <div
                  key={p._id || p.orderId}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {p.planName} ({p.invoiceNumber || p.orderId})
                    </div>
                    <div className="text-slate-500">
                      Status: {p.status} · Amount: ₹{p.amount} (GST ₹{p.gstAmount ?? 0})
                    </div>
                  </div>
                  {['captured', 'refunded'].includes(String(p.status || '').toLowerCase()) && (
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(p)}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg font-semibold cursor-pointer"
                    >
                      View Invoice
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </DashboardCard>
      )}

      <InvoiceReceiptModal
        invoice={selectedInvoice}
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        fallbackName={selectedCaEmail}
        fallbackEmail={selectedCaEmail}
      />
    </div>
  );
};
