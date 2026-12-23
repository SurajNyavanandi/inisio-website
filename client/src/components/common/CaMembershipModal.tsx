import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  ShieldCheck,
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Receipt,
  Crown,
  MapPin,
} from 'lucide-react';
import { AuthUser } from '../../types';
import {
  CA_FOUNDING_OFFER,
  CA_CITY_PLANS,
  CA_PRIORITY_PLANS,
  CA_MEMBERSHIP_PLAN_TIERS,
  CA_MEMBERSHIP_NOTES,
  CaMembershipPlanId,
  CaMembershipPlanTier,
  calculateCaPlanPricing,
  evaluateMembershipTransition,
  setLocalPaidMembership,
  syncPlansFromServerConfig,
} from '../../utils/membershipStore';
import { api } from '../../api/apiClient';
import { loadRazorpayCheckoutScript, isUsableRazorpayKey } from '../../utils/razorpayCheckout';
import { InvoiceReceiptModal } from './InvoiceReceiptModal';
import { showToast } from './ui/Toast';

interface CaMembershipModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: AuthUser | null;
  initialPlanId?: CaMembershipPlanId | null;
  onMembershipActivated?: (result: any) => void;
}

export const CaMembershipModal: React.FC<CaMembershipModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialPlanId = null,
  onMembershipActivated,
}) => {
  const [checkoutPlan, setCheckoutPlan] = useState<CaMembershipPlanTier | null>(null);
  const [stateCount, setStateCount] = useState<number>(1);
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [processing, setProcessing] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string>('');
  const [activationReceipt, setActivationReceipt] = useState<any>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [, setPlanSyncTick] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setCheckoutPlan(null);
      setStateCount(1);
      setConsentChecked(false);
      setCheckoutError('');
      setActivationReceipt(null);
      return;
    }
    syncPlansFromServerConfig();
    loadRazorpayCheckoutScript();
    const handlePlansSynced = () => setPlanSyncTick((t) => t + 1);
    window.addEventListener('inisio_plans_synced', handlePlansSynced);
    if (initialPlanId) {
      const found = CA_MEMBERSHIP_PLAN_TIERS.find((p) => p.id === initialPlanId);
      if (found && found.totalPayableInr > 0) {
        setCheckoutPlan(found);
      }
    }
    return () => window.removeEventListener('inisio_plans_synced', handlePlansSynced);
  }, [isOpen, initialPlanId]);

  if (!isOpen) return null;

  const currentPlanId = currentUser?.membershipPlanId || 'ca_founding_free';
  const currentMembershipState = {
    membershipPlanId: currentPlanId,
    membershipStatus: currentUser?.membershipStatus || (currentPlanId !== 'ca_founding_free' && currentPlanId !== 'free_plan' ? 'Active' : 'Free Plan'),
    membershipActivatedAt: currentUser?.membershipActivatedAt || null,
    membershipExpiresAt: currentUser?.membershipExpiresAt || null,
  };

  const handleSelectPlan = (plan: CaMembershipPlanTier) => {
    if (plan.id === 'ca_founding_free') {
      onClose();
      return;
    }
    const transition = evaluateMembershipTransition({
      existingUser: currentMembershipState,
      targetPlan: plan.id,
    });
    if (!transition.allowed) {
      setCheckoutError(transition.reason || 'This plan is not available for your current active membership.');
      return;
    }
    setCheckoutError('');
    setConsentChecked(false);
    setStateCount(1);
    setCheckoutPlan(plan);
  };

  const handleConfirmPayment = async () => {
    if (!checkoutPlan) return;
    if (!currentUser) {
      setCheckoutError('Please sign in to your Consultant account before proceeding to payment.');
      return;
    }
    if (!consentChecked) {
      setCheckoutError('Please accept the Inisio Consultant Membership Terms checkbox to proceed.');
      return;
    }

    const pricing = calculateCaPlanPricing(checkoutPlan, stateCount);
    setProcessing(true);
    setCheckoutError('');

    let checkoutModalOpen = false;
    try {
      const order = await api.payments.createOrder({
        amount: pricing.totalPayableInr,
        currency: 'INR',
        userEmail: currentUser.email,
        userName: currentUser.name || 'Consultant Partner',
        userPhone: currentUser.phone,
        itemType: 'membership',
        itemId: checkoutPlan.id,
        planId: checkoutPlan.id,
        planName:
          pricing.quantity > 1
            ? `${checkoutPlan.name} (${pricing.quantity} States)`
            : checkoutPlan.name,
        billingCycle: checkoutPlan.validityDays === 365 ? 'annual' : checkoutPlan.validityDays === 180 ? 'half-yearly' : 'quarterly',
        quantity: pricing.quantity,
        consentAccepted: true,
      });

      const completeVerification = async (
        paymentId: string,
        signature: string,
        paymentMethod = 'Razorpay Checkout'
      ) => {
        let verified: any = null;
        try {
          verified = await api.payments.verifySignature({
            razorpay_order_id: order.orderId,
            razorpay_payment_id: paymentId,
            razorpay_signature: signature,
            userEmail: currentUser.email,
            planId: checkoutPlan.id,
            planName: checkoutPlan.name,
            paymentMethod,
          });
        } catch (verifyErr: any) {
          // Network drop / timeout fallback: recover server-side order status activated by webhook
          let statusResp = await api.payments.getOrderStatus(order.orderId).catch(() => null);
          if (!statusResp || statusResp.status !== 'captured') {
            await new Promise((r) => setTimeout(r, 1500));
            statusResp = await api.payments.getOrderStatus(order.orderId).catch(() => null);
          }
          if (statusResp && statusResp.status === 'captured') {
            verified = {
              ...statusResp,
              activatedAt: statusResp.updatedAt || new Date().toISOString(),
              expiresAt: statusResp.grantedExpiresAt || null,
            };
          } else {
            throw verifyErr;
          }
        }

        setLocalPaidMembership(currentUser.email, checkoutPlan.name, {
          planId: checkoutPlan.id,
          activatedAt: verified.activatedAt,
          expiresAt: verified.expiresAt,
        });

        window.dispatchEvent(new CustomEvent('inisio_membership_updated', { detail: verified }));
        setActivationReceipt(verified);
        showToast(`${checkoutPlan.name} activated successfully!`, { type: 'success' });
        if (onMembershipActivated) {
          onMembershipActivated(verified);
        }
      };

      const canOpenRazorpay = isUsableRazorpayKey(order.keyId) && !order.isSimulatedOrder;
      if (canOpenRazorpay) {
        const sdkLoaded = await loadRazorpayCheckoutScript();
        const RazorpaySDK = sdkLoaded ? (window as any).Razorpay : null;
        if (!RazorpaySDK) {
          throw new Error('Unable to load Razorpay Checkout. Please disable any ad-blocker and try again.');
        }
        const rzp = new RazorpaySDK({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency || 'INR',
          name: 'Inisio Consultant Desk',
          description: `${checkoutPlan.name} (Incl. GST)`,
          image: 'https://res.cloudinary.com/dfr0zghtc/image/upload/v1798020686/inisio-icon-256_scqanu.png',
          order_id: order.orderId,
          prefill: {
            name: currentUser.name || 'Consultant Partner',
            email: currentUser.email,
            contact: currentUser.phone || '',
          },
          theme: { color: '#2563EB' },
          modal: {
            ondismiss: () => {
              setProcessing(false);
              showToast('Payment cancelled. No charges were made.', { type: 'info' });
            },
          },
          handler: async (response: any) => {
            try {
              await completeVerification(
                response.razorpay_payment_id,
                response.razorpay_signature,
                'Razorpay Live'
              );
            } catch (err: any) {
              setCheckoutError(err?.message || 'Payment verification failed.');
            } finally {
              setProcessing(false);
            }
          },
        });
        rzp.on('payment.failed', (resp: any) => {
          setCheckoutError(resp?.error?.description || 'Payment failed in Razorpay Checkout.');
          setProcessing(false);
        });
        checkoutModalOpen = true;
        rzp.open();
        return;
      }

      if (order.isSimulatedOrder || order.isTestMode) {
        await completeVerification(
          `pay_sim_ca_${Date.now()}`,
          `sim_sig_${order.orderId}`,
          'Razorpay Test Mode'
        );
      } else {
        throw new Error('Payment gateway checkout is currently unavailable.');
      }
    } catch (err: any) {
      setCheckoutError(err?.message || 'Unable to process Consultant membership checkout.');
    } finally {
      if (!checkoutModalOpen) {
        setProcessing(false);
      }
    }
  };

  const checkoutPricing = checkoutPlan ? calculateCaPlanPricing(checkoutPlan, stateCount) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-xs font-inter"
      role="dialog"
      aria-modal="true"
      aria-label="Inisio Consultant Membership Plans"
    >
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 shadow-2xl border border-slate-200">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Consultant membership modal"
          className="absolute top-3 right-3 sm:top-5 sm:right-5 min-w-10 min-h-10 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {activationReceipt ? (
          <div className="max-w-lg mx-auto py-4 space-y-5 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Consultant Membership Activated
              </span>
              <h2 className="font-manrope text-2xl font-extrabold text-slate-900">
                {activationReceipt.planName}
              </h2>
              <p className="text-xs text-slate-600">
                Your Consultant coverage and daily lead benefits are now active on your partner account.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-left space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Tax Invoice #:</span>
                <span className="font-mono font-bold text-slate-900">{activationReceipt.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Taxable Value:</span>
                <span className="font-semibold text-slate-900">₹ {Number(activationReceipt.baseAmount || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Included GST (18%):</span>
                <span className="font-semibold text-slate-900">₹ {Number(activationReceipt.gstAmount || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-slate-900">
                <span>Total Paid (Incl. GST):</span>
                <span className="text-blue-700">₹ {Number(activationReceipt.amount || 0).toFixed(2)}</span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setShowInvoiceModal(true)}
                className="flex-1 min-h-11 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                View / Download Tax Invoice
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-11 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Return to Consultant Dashboard
              </button>
            </div>
            <InvoiceReceiptModal
              invoice={activationReceipt}
              isOpen={showInvoiceModal}
              onClose={() => setShowInvoiceModal(false)}
              fallbackName={currentUser?.name}
              fallbackEmail={currentUser?.email}
            />
          </div>
        ) : checkoutPlan && checkoutPricing ? (
          <div className="max-w-xl mx-auto space-y-5">
            <button
              type="button"
              onClick={() => setCheckoutPlan(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Consultant Plans</span>
            </button>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                <Receipt className="w-3.5 h-3.5" />
                <span>Consultant Membership Checkout (GST Inclusive)</span>
              </div>
              <h2 className="font-manrope text-xl sm:text-2xl font-extrabold text-slate-900">
                Confirm Plan: {checkoutPlan.name}
              </h2>
              <p className="text-xs text-slate-500">
                Duration: <strong>{checkoutPlan.durationLabel}</strong> · Coverage: <strong>{checkoutPlan.coverage}</strong>
              </p>
            </div>

            {checkoutPlan.supportsQuantity && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-slate-800">Number of States</div>
                  <div className="text-[11px] text-slate-500">{checkoutPlan.priceLabel} per state (Annual · Whole state, priority leads)</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStateCount((s) => Math.max(1, s - 1))}
                    className="w-8 h-8 rounded-lg border border-slate-300 bg-white font-bold text-sm cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-8 text-center font-bold text-sm tabular-nums">{stateCount}</span>
                  <button
                    type="button"
                    onClick={() => setStateCount((s) => Math.min(36, s + 1))}
                    className="w-8 h-8 rounded-lg border border-slate-300 bg-white font-bold text-sm cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-700">
                <span>
                  {checkoutPlan.name} ({checkoutPlan.durationLabel}
                  {checkoutPricing.quantity > 1 ? ` × ${checkoutPricing.quantity} states` : ''})
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  ₹ {checkoutPricing.basePriceInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Included GST (18%)</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  ₹ {checkoutPricing.gstAmountInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-blue-200 text-sm font-extrabold text-slate-900">
                <span>Total Payable (Includes GST)</span>
                <span className="text-blue-700 tabular-nums">
                  ₹ {checkoutPricing.totalPayableInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200">
              <label className="flex items-start gap-3 cursor-pointer text-xs text-slate-700 leading-relaxed">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => {
                    setConsentChecked(e.target.checked);
                    if (e.target.checked) setCheckoutError('');
                  }}
                  className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0 cursor-pointer"
                />
                <span>{CA_MEMBERSHIP_NOTES.consentStatement}</span>
              </label>
            </div>

            {checkoutError && (
              <div data-testid="ca-checkout-error" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{checkoutError}</span>
              </div>
            )}

            <button
              type="button"
              data-testid="ca-checkout-proceed-btn"
              onClick={handleConfirmPayment}
              disabled={processing || !consentChecked}
              className="w-full min-h-11.5 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {processing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Payment...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    Proceed to Pay ₹ {checkoutPricing.totalPayableInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="text-center max-w-2xl mx-auto space-y-1.5 pr-6 sm:pr-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Consultant Practice Plans</span>
              </div>
              <h2 className="font-manrope text-xl sm:text-2xl font-extrabold text-slate-900">
                Start Free, Expand When You Grow
              </h2>
              <p className="text-xs text-slate-500">
                Dedicated membership plans exclusively for Financial and Project Finance Consultants.
              </p>
            </div>

            {/* 1. Basic / Founding CA Offer First */}
            <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/35 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                    Founding Consultant Offer
                  </span>
                  <span className="text-xs font-bold text-emerald-800">{CA_FOUNDING_OFFER.priceLabel}</span>
                </div>
                <h3 className="font-manrope font-bold text-base text-slate-900">
                  Start with 6 Months Free + First 10 Client Assessments Free
                </h3>
                <ul className="space-y-1 text-xs text-slate-700">
                  {CA_FOUNDING_OFFER.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <span className="px-4 py-2 rounded-xl bg-white border border-emerald-200 text-emerald-700 text-xs font-bold shrink-0 self-start md:self-center">
                {currentPlanId === 'ca_founding_free' || currentPlanId === 'free_plan' ? 'Active Offer' : 'Included Base'}
              </span>
            </div>

            {/* 2. Paid City Coverage Plans Ascending */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-manrope font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-blue-600" />
                  <span>City Coverage Plans (2–3 Cities · Includes GST)</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {CA_CITY_PLANS.map((plan) => {
                  const transition = evaluateMembershipTransition({
                    existingUser: currentMembershipState,
                    targetPlan: plan.id,
                  });
                  const isBlocked = !transition.allowed;
                  return (
                    <div
                      key={plan.id}
                      className={`rounded-2xl p-5 flex flex-col justify-between border ${
                        plan.popular ? 'border-blue-600 bg-blue-50/20 shadow-xs' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-500">{plan.durationLabel}</span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                            {plan.coverage}
                          </span>
                        </div>
                        <h4 className="font-manrope font-bold text-base text-slate-900">{plan.name}</h4>
                        <div className="font-manrope text-2xl font-black text-slate-900 tabular-nums">
                          {plan.priceLabel}{' '}
                          <span className="text-xs font-medium text-slate-500">incl. GST</span>
                        </div>
                        <p className="text-xs text-slate-600">{plan.positioning}</p>
                      </div>
                      <div className="mt-4 space-y-1.5">
                        <button
                          type="button"
                          data-testid={`ca-modal-plan-btn-${plan.id}`}
                          disabled={isBlocked}
                          title={transition.reason || undefined}
                          onClick={() => handleSelectPlan(plan)}
                          className={`w-full min-h-11 py-2.5 px-4 rounded-xl text-xs font-bold transition-colors ${
                            isBlocked
                              ? transition.isCurrent
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-not-allowed'
                                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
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
                          <p className="text-[11px] text-slate-500 leading-snug text-center">{transition.reason}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Priority Lead Plans */}
            <div className="space-y-3">
              <h3 className="font-manrope font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-600" />
                <span>Priority Lead Plans (Annual · Receive Each Day’s Leads First)</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {CA_PRIORITY_PLANS.map((plan) => {
                  const transition = evaluateMembershipTransition({
                    existingUser: currentMembershipState,
                    targetPlan: plan.id,
                  });
                  const isBlocked = !transition.allowed;
                  return (
                    <div
                      key={plan.id}
                      className="rounded-2xl p-5 border-2 border-amber-300/80 bg-amber-50/25 flex flex-col justify-between"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold uppercase">
                            {plan.badgeText}
                          </span>
                          <span className="text-xs font-semibold text-slate-600">{plan.coverage}</span>
                        </div>
                        <h4 className="font-manrope font-bold text-base text-slate-900">{plan.name}</h4>
                        <div className="font-manrope text-2xl font-black text-slate-900 tabular-nums">
                          {plan.priceLabel}{' '}
                          <span className="text-xs font-medium text-slate-500">
                            {plan.unitLabel ? `${plan.unitLabel} · ` : ''}incl. GST
                          </span>
                        </div>
                        <ul className="space-y-1 text-xs text-slate-700 pt-1">
                          {plan.features.map((f, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <Check className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="mt-4 space-y-1.5">
                        <button
                          type="button"
                          data-testid={`ca-modal-plan-btn-${plan.id}`}
                          disabled={isBlocked}
                          title={transition.reason || undefined}
                          onClick={() => handleSelectPlan(plan)}
                          className={`w-full min-h-11 py-2.5 px-4 rounded-xl text-xs font-bold transition-colors ${
                            isBlocked
                              ? transition.isCurrent
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-not-allowed'
                                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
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
                          <p className="text-[11px] text-slate-500 leading-snug text-center">{transition.reason}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 text-center">
              {CA_MEMBERSHIP_NOTES.taxAndPriority}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
export default CaMembershipModal;
