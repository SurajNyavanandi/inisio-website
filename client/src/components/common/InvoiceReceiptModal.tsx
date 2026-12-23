import React from 'react';
import { X, Download, Printer, CheckCircle2, RotateCcw } from 'lucide-react';

export interface InvoiceReceiptData {
  invoiceNumber?: string;
  planName?: string;
  billingCycle?: string;
  baseAmount?: number;
  gstAmount?: number;
  amount?: number;
  currency?: string;
  paymentId?: string;
  orderId?: string;
  status?: string;
  userName?: string;
  userEmail?: string;
  paymentMethod?: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  paidAt?: string | Date;
  grantedExpiresAt?: string | Date | null;
  expiresAt?: string | Date | null;
}

interface InvoiceReceiptModalProps {
  invoice: InvoiceReceiptData | null;
  isOpen: boolean;
  onClose: () => void;
  fallbackEmail?: string;
  fallbackName?: string;
}

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatIstDate = (raw?: string | Date | null): string => {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })} IST`;
};

const formatInr = (val?: number): string =>
  Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const resolveInvoiceStatusMeta = (rawStatus?: string) => {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'captured' || s === 'paid') {
    return { label: 'PAID', badgeBg: '#ecfdf5', badgeColor: '#047857', isPaid: true, isNegative: false };
  }
  if (s === 'refunded') {
    return { label: 'REFUNDED', badgeBg: '#fef2f2', badgeColor: '#b91c1c', isPaid: false, isNegative: true };
  }
  if (s === 'failed') {
    return { label: 'FAILED', badgeBg: '#fef2f2', badgeColor: '#b91c1c', isPaid: false, isNegative: true };
  }
  return { label: 'UNPAID', badgeBg: '#fffbeb', badgeColor: '#b45309', isPaid: false, isNegative: false };
};

export const buildStandaloneInvoiceHtml = (
  invoice: InvoiceReceiptData,
  fallbackName = 'Customer',
  fallbackEmail = ''
): string => {
  const invoiceNo = invoice.invoiceNumber || invoice.orderId || 'INV-INISIO';
  const statusMeta = resolveInvoiceStatusMeta(invoice.status);
  const statusUpper = statusMeta.label;
  const badgeBg = statusMeta.badgeBg;
  const badgeColor = statusMeta.badgeColor;
  const issuedDate = formatIstDate(invoice.paidAt || invoice.updatedAt || invoice.createdAt || new Date());
  const expiryRaw = invoice.grantedExpiresAt || invoice.expiresAt;
  const expiryDate = expiryRaw ? formatIstDate(expiryRaw) : '';
  const customerName = (invoice.userName || fallbackName || 'Customer').trim();
  const customerEmail = (invoice.userEmail || fallbackEmail || '').trim();
  const currency = (invoice.currency || 'INR').toUpperCase();
  const itemLabel = `${invoice.planName || 'Inisio Membership'}${invoice.billingCycle ? ` (${invoice.billingCycle})` : ''}`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>Inisio Invoice ${escapeHtml(invoiceNo)}</title>
  <style>
    body { margin: 0; padding: 32px 16px; background: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0f172a; }
    .card { max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; }
    .hdr { padding: 24px 28px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .brand { font-size: 18px; font-weight: 800; color: #0f172a; }
    .sub { font-size: 12px; color: #64748b; margin-top: 4px; }
    .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; background: ${badgeBg}; color: ${badgeColor}; }
    .body { padding: 24px 28px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 14px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 12px; margin-bottom: 20px; }
    .meta-lbl { color: #64748b; font-size: 11px; margin-bottom: 2px; }
    .meta-val { font-weight: 600; color: #0f172a; word-break: break-all; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 0; border-bottom: 1px solid #f1f5f9; text-align: left; }
    td.num, th.num { text-align: right; }
    tr.total td { border-top: 2px solid #e2e8f0; border-bottom: none; padding-top: 14px; font-weight: 800; font-size: 15px; }
    .ftr { padding: 16px 28px; background: #f8fafc; border-top: 1px solid #f1f5f9; font-size: 11px; color: #64748b; }
    @media print { body { background: #ffffff; padding: 0; } .card { border: none; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div>
        <div class="brand"><img src="https://res.cloudinary.com/dfr0zghtc/image/upload/v1798020686/inisio-logo-320px_nw0m6s.png" alt="Inisio" style="height:26px;width:auto;vertical-align:middle;margin-right:8px;" />Tax Invoice</div>
        <div class="sub">${escapeHtml(invoiceNo)} · Issued ${escapeHtml(issuedDate)}</div>
      </div>
      <span class="badge">${statusUpper}</span>
    </div>
    <div class="body">
      <div class="meta">
        <div>
          <div class="meta-lbl">Billed To</div>
          <div class="meta-val">${escapeHtml(customerName)}${customerEmail ? ` (${escapeHtml(customerEmail)})` : ''}</div>
        </div>
        <div>
          <div class="meta-lbl">Payment Method</div>
          <div class="meta-val">${escapeHtml(invoice.paymentMethod || 'Razorpay Gateway')}</div>
        </div>
        <div>
          <div class="meta-lbl">Razorpay Payment ID</div>
          <div class="meta-val">${escapeHtml(invoice.paymentId || '—')}</div>
        </div>
        <div>
          <div class="meta-lbl">Razorpay Order ID</div>
          <div class="meta-val">${escapeHtml(invoice.orderId || '—')}</div>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Description</th>
            <th class="num">Amount (${escapeHtml(currency)})</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${escapeHtml(itemLabel)}${expiryDate ? `<br/><span style="font-size:11px;color:#64748b;">Valid Until: ${escapeHtml(expiryDate)}</span>` : ''}</td>
            <td class="num">${escapeHtml(formatInr(invoice.baseAmount ?? invoice.amount))}</td>
          </tr>
          <tr>
            <td>Applicable GST (18%)</td>
            <td class="num">${escapeHtml(formatInr(invoice.gstAmount ?? 0))}</td>
          </tr>
          <tr class="total">
            <td>Total Paid</td>
            <td class="num">${escapeHtml(currency)} ${escapeHtml(formatInr(invoice.amount))}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="ftr">
      Inisio Advisory Platform · Computer-generated invoice receipt. All plans are one-time purchases with zero auto-renewal.
    </div>
  </div>
</body>
</html>`;
};

export const InvoiceReceiptModal: React.FC<InvoiceReceiptModalProps> = ({
  invoice,
  isOpen,
  onClose,
  fallbackEmail = '',
  fallbackName = 'Customer',
}) => {
  if (!isOpen || !invoice) return null;

  const statusMeta = resolveInvoiceStatusMeta(invoice.status);
  const isRefunded = String(invoice.status || '').toLowerCase() === 'refunded';
  const isPaid = statusMeta.isPaid;
  const invoiceNo = invoice.invoiceNumber || invoice.orderId || 'INV-INISIO';
  const currency = (invoice.currency || 'INR').toUpperCase();
  const issuedDate = formatIstDate(invoice.paidAt || invoice.updatedAt || invoice.createdAt || new Date());
  const expiryRaw = invoice.grantedExpiresAt || invoice.expiresAt;
  const expiryDate = expiryRaw ? formatIstDate(expiryRaw) : '';
  const customerName = (invoice.userName || fallbackName || 'Customer').trim();
  const customerEmail = (invoice.userEmail || fallbackEmail || '').trim();

  const handleDownloadHtml = () => {
    const html = buildStandaloneInvoiceHtml(invoice, customerName, customerEmail);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${invoiceNo.replace(/[^A-Za-z0-9_-]/g, '_')}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    const html = buildStandaloneInvoiceHtml(invoice, customerName, customerEmail);
    const printWin = window.open('', '_blank', 'width=760,height=780');
    if (!printWin) return;
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => printWin.print(), 250);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs font-inter">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden p-1">
              <img
                src="https://res.cloudinary.com/dfr0zghtc/image/upload/v1798020686/inisio-icon-256_scqanu.png"
                alt="Inisio"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 font-manrope">Inisio Tax Invoice</h3>
              <p className="text-xs text-slate-500 font-mono">
                {invoiceNo} · {issuedDate}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                statusMeta.isNegative
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : isPaid
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {isRefunded || statusMeta.isNegative ? <RotateCcw className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
              <span>{statusMeta.label}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <div className="text-[11px] text-slate-500">Customer</div>
            <div className="font-semibold text-slate-900 wrap-break-word">
              {customerName}
              {customerEmail ? ` (${customerEmail})` : ''}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Payment Method</div>
            <div className="font-semibold text-slate-900">{invoice.paymentMethod || 'Razorpay Gateway'}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Payment ID</div>
            <div className="font-mono font-semibold text-slate-800 break-all">{invoice.paymentId || '—'}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Order ID</div>
            <div className="font-mono font-semibold text-slate-800 break-all">{invoice.orderId || '—'}</div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Plan / Item</span>
            <span className="font-bold text-slate-900 text-right">
              {invoice.planName || 'Inisio Membership'}
              {invoice.billingCycle ? ` (${invoice.billingCycle})` : ''}
            </span>
          </div>
          {expiryDate && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Validity Until (No Auto-Renew)</span>
              <span className="font-semibold text-slate-800">{expiryDate}</span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Base Amount</span>
            <span className="font-semibold text-slate-900">
              ₹ {formatInr(invoice.baseAmount ?? invoice.amount)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Applicable GST (18%)</span>
            <span className="font-semibold text-slate-900">₹ {formatInr(invoice.gstAmount ?? 0)}</span>
          </div>
          <div className="flex justify-between gap-2 pt-2.5 border-t border-slate-200 text-sm font-extrabold text-slate-900">
            <span>Total Paid</span>
            <span className="text-blue-700">
              {currency} ₹ {formatInr(invoice.amount)}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 min-h-10 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="flex-1 min-h-10 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Invoice</span>
          </button>
        </div>
      </div>
    </div>
  );
};
