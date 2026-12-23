import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Check,
  Crown,
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { AuthUser } from '../../types';
import {
  MEMBERSHIP_PLAN_TIERS,
  MembershipPlanTier,
  OFFICIAL_DISCLAIMERS,
  hasActivePaidMembership,
  setLocalPaidMembership,
  syncPlansFromServerConfig,
} from '../../utils/membershipStore';
import { api } from '../../api/apiClient';
import { loadRazorpayCheckoutScript, isUsableRazorpayKey } from '../../utils/razorpayCheckout';
import { InvoiceReceiptModal } from './InvoiceReceiptModal';
import { showToast } from './ui/Toast';

interface MembershipPlansModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: AuthUser | null;
  onOpenAuth?: (mode?: 'login' | 'signup') => void;
  onOpenConsultation?: () => void;
  onViewFullPricingPage?: () => void;
  onMembershipActivated?: (result: any) => void;
  initialReason?: string;
  initialPlanId?: 'promoter_boost' | 'promoter_plus' | null;
}

export const MembershipPlansModal: React.FC<MembershipPlansModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onOpenAuth,
  onViewFullPricingPage,
  onMembershipActivated,
  initialReason,
  initialPlanId = null,
}) => {
  const [showTermsView, setShowTermsView] = useState(false);
  const [processingPlanId, setProcessingPlanId] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState('');
  const [activationReceipt, setActivationReceipt] = useState<any>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [, setPlanSyncTick] = useState(0);
  const autoTriggeredRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    syncPlansFromServerConfig();
    const handlePlansSynced = () => setPlanSyncTick((t) => t + 1);
    window.addEventListener('inisio_plans_synced', handlePlansSynced);
    return () => window.removeEventListener('inisio_plans_synced', handlePlansSynced);
  }, [isOpen]);

  const startRazorpayPayment = useCallback(
    async (plan: MembershipPlanTier) => {
      if (!currentUser) {
        showToast('Please sign in or create a free account before upgrading your membership.', {
          type: 'info',
        });
        onClose();
        onOpenAuth?.('login');
        return;
      }

      setProcessingPlanId(plan.id);
      setCheckoutError('');

      try {
        const order = await api.payments.createOrder({
          amount: plan.totalPayableInr,
          currency: 'INR',
          userEmail: currentUser.email,
          userName: currentUser.name,
          userPhone: currentUser.phone,
          itemType: 'membership',
          itemId: plan.id,
          planId: plan.id,
          planName: plan.name,
          billingCycle: plan.id === 'promoter_plus' ? 'annual' : 'quarterly',
          consentAccepted: true,
        });

        const completeVerification = async (
          paymentId: string,
          signature: string,
          paymentMethod = 'Razorpay Checkout'
        ) => {
          const verified = await api.payments.verifySignature({
            razorpay_order_id: order.orderId,
            razorpay_payment_id: paymentId,
            razorpay_signature: signature,
            userEmail: currentUser.email,
            planId: plan.id,
            planName: plan.name,
            paymentMethod,
          });

          setLocalPaidMembership(currentUser.email, plan.name, {
            planId: plan.id,
            activatedAt: verified.activatedAt,
            expiresAt: verified.expiresAt,
          });

          window.dispatchEvent(new CustomEvent('inisio_membership_updated', { detail: verified }));
          setActivationReceipt(verified);
          showToast(`${plan.name} activated successfully!`, { type: 'success' });
          onMembershipActivated?.(verified);
        };

        const canOpenRazorpay = isUsableRazorpayKey(order.keyId) && !order.isSimulatedOrder;
        if (canOpenRazorpay) {
          const sdkLoaded = await loadRazorpayCheckoutScript();
          const RazorpaySDK = sdkLoaded ? (window as any).Razorpay : null;
          if (!RazorpaySDK) {
            throw new Error('Unable to load Razorpay Checkout. Please disable any ad-blocker and try again.');
          }
          const options = {
            key: order.keyId,
            amount: order.amount,
            currency: order.currency,
            name: 'Inisio Advisory Platform',
            description: `${plan.name} (${plan.validityLabel})`,
            image: 'https://res.cloudinary.com/dfr0zghtc/image/upload/v1798020686/inisio-icon-256_scqanu.png',
            order_id: order.orderId,
            prefill: {
              name: currentUser.name || '',
              email: currentUser.email,
              contact: currentUser.phone || '',
            },
            theme: { color: '#2563EB' },
            handler: async (response: any) => {
              try {
                await completeVerification(
                  response.razorpay_payment_id,
                  response.razorpay_signature,
                  'Razorpay Gateway'
                );
              } catch (err: any) {
                const msg = err?.message || 'Payment verification failed.';
                setCheckoutError(msg);
                showToast(msg, { type: 'error' });
              } finally {
                setProcessingPlanId(null);
              }
            },
            modal: {
              ondismiss: () => {
                setProcessingPlanId(null);
                showToast('Payment cancelled. No charges were made.', { type: 'info' });
              },
            },
          };
          const rzp = new RazorpaySDK(options);
          rzp.on('payment.failed', (resp: any) => {
            const msg = resp?.error?.description || 'Payment failed in Razorpay Checkout.';
            setCheckoutError(msg);
            showToast(msg, { type: 'error' });
            setProcessingPlanId(null);
          });
          rzp.open();
          return;
        }

        // Test-mode / simulated order checkout confirmation
        const simPaymentId = `pay_sim_${Date.now()}`;
        const simSignature = `sim_sig_${order.orderId}`;
        await completeVerification(simPaymentId, simSignature, 'Razorpay Test Mode');
        setProcessingPlanId(null);
      } catch (err: any) {
        const msg = err?.message || 'Unable to process checkout right now. Please try again.';
        setCheckoutError(msg);
        showToast(msg, { type: 'error' });
        setProcessingPlanId(null);
      }
    },
    [currentUser, onClose, onMembershipActivated, onOpenAuth]
  );

  useEffect(() => {
    if (!isOpen) {
      setShowTermsView(false);
      setCheckoutError('');
      setActivationReceipt(null);
      setProcessingPlanId(null);
      autoTriggeredRef.current = null;
      return;
    }
    loadRazorpayCheckoutScript();
    if (initialPlanId && autoTriggeredRef.current !== initialPlanId) {
      const target = MEMBERSHIP_PLAN_TIERS.find((p) => p.id === initialPlanId);
      const alreadyHasTarget =
        hasActivePaidMembership(currentUser) &&
        ((currentUser as any)?.membershipPlanId === initialPlanId ||
          ((currentUser as any)?.membershipPlanId === 'promoter_plus' && initialPlanId === 'promoter_boost'));
      if (target && target.basePriceInr > 0 && !alreadyHasTarget) {
        autoTriggeredRef.current = initialPlanId;
        startRazorpayPayment(target);
      }
    }
  }, [isOpen, initialPlanId, currentUser, startRazorpayPayment]);

  if (!isOpen) return null;

  const isPaid = hasActivePaidMembership(currentUser);
  const currentPlanId = (currentUser as any)?.membershipPlanId || '';
  const currentTier = String(
    (currentUser as any)?.membershipTier || currentUser?.membershipPlan || ''
  )
    .trim()
    .toLowerCase();

  const handleSelectPlan = (plan: MembershipPlanTier) => {
    if (plan.id === 'free_plan') {
      if (!currentUser && onOpenAuth) {
        onClose();
        onOpenAuth('signup');
        return;
      }
      onClose();
      return;
    }

    startRazorpayPayment(plan);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-xs font-inter">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 shadow-2xl border border-slate-200">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close membership plans"
          className="absolute top-3 right-3 sm:top-5 sm:right-5 min-w-10 min-h-10 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Terms & Disclaimers Sub-Modal View */}
        {showTermsView ? (
          <div className="space-y-5 max-w-3xl mx-auto">
            <button
              type="button"
              onClick={() => setShowTermsView(false)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Checkout</span>
            </button>
            <div className="space-y-1">
              <h2 className="font-manrope text-xl font-extrabold text-slate-900">
                Inisio Membership Terms, Conditions &amp; Disclaimers
              </h2>
              <p className="text-xs text-slate-500">
                Please review all applicable platform terms before activating a paid membership.
              </p>
            </div>
            {[
              OFFICIAL_DISCLAIMERS.membership,
              OFFICIAL_DISCLAIMERS.consultantNetwork,
              OFFICIAL_DISCLAIMERS.prosyncAdvisory,
              OFFICIAL_DISCLAIMERS.assessment,
            ].map((block) => (
              <div key={block.title} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                  {block.title}
                </h3>
                {block.paragraphs.map((p, idx) => (
                  <p key={idx} className="text-xs text-slate-600 leading-relaxed">
                    {p}
                  </p>
                ))}
              </div>
            ))}
          </div>
        ) : activationReceipt ? (
          /* Success Receipt View */
          <div className="max-w-lg mx-auto text-center py-6 space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Membership Activated
              </span>
              <h2 className="font-manrope text-2xl font-extrabold text-slate-900">
                {activationReceipt.planName}
              </h2>
              <p className="text-xs text-slate-600">
                Payment confirmed and tax invoice recorded against your promoter account.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-left space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Tax Invoice #:</span>
                <span className="font-mono font-bold text-slate-900">{activationReceipt.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment ID:</span>
                <span className="font-mono font-semibold text-slate-700">{activationReceipt.paymentId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Taxable Value:</span>
                <span className="font-semibold text-slate-900">₹ {Number(activationReceipt.baseAmount || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Applicable GST (18%):</span>
                <span className="font-semibold text-slate-900">₹ {Number(activationReceipt.gstAmount || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-slate-900">
                <span>Total Paid:</span>
                <span className="text-blue-700">₹ {Number(activationReceipt.amount || 0).toFixed(2)}</span>
              </div>
              {activationReceipt.expiresAt && (
                <div className="flex justify-between pt-1">
                  <span className="text-slate-500">Valid Until (No Auto-Renew):</span>
                  <span className="font-semibold text-slate-800">
                    {new Date(activationReceipt.expiresAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              )}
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
                Continue to Promoter Workspace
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
        ) : (
          /* Plan Selection Cards View */
          <>
            <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8 pt-2 sm:pt-0 space-y-2 pr-6 sm:pr-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                <Crown className="w-3.5 h-3.5" />
                <span>Inisio Promoter Membership Plans</span>
              </div>
              <h2 className="font-manrope text-xl sm:text-3xl font-extrabold text-slate-900">
                Choose the Right Plan for Your Project
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                {initialReason ||
                  'Start with your free project assessment and upgrade when you need independent professional introductions and extended project support.'}
              </p>
              {isPaid && (
                <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  <span className="font-bold">{(currentUser as any)?.membershipTier || 'Active Plan'}</span>
                  <span>·</span>
                  <span>Status: Active</span>
                  {(currentUser as any)?.membershipActivatedAt && (
                    <>
                      <span>·</span>
                      <span>
                        Started{' '}
                        {new Date((currentUser as any).membershipActivatedAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </>
                  )}
                  {(currentUser as any)?.membershipExpiresAt && (
                    <>
                      <span>·</span>
                      <span>
                        Valid until{' '}
                        {new Date((currentUser as any).membershipExpiresAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {checkoutError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{checkoutError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              {MEMBERSHIP_PLAN_TIERS.map((plan) => {
                const isCurrentFree = plan.id === 'free_plan' && !isPaid;
                const isCurrentPaid =
                  plan.id !== 'free_plan' &&
                  isPaid &&
                  (currentPlanId === plan.id ||
                    currentTier === plan.name.toLowerCase() ||
                    currentTier === plan.id);
                const isLowerThanActive =
                  isPaid &&
                  currentPlanId === 'promoter_plus' &&
                  plan.id === 'promoter_boost';
                const isCurrent = isCurrentFree || isCurrentPaid;
                const isDisabled = isCurrentPaid || isLowerThanActive || (isPaid && plan.id === 'free_plan');
                const canUpgrade = isPaid && currentPlanId === 'promoter_boost' && plan.id === 'promoter_plus';

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl p-5 sm:p-6 flex flex-col justify-between transition-all ${
                      isCurrentPaid
                        ? 'border-2 border-emerald-500 bg-emerald-50/20 shadow-sm relative'
                        : plan.popular
                        ? 'border-2 border-blue-600 bg-blue-50/20 shadow-md relative'
                        : 'border border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {(isCurrentPaid || plan.badgeText) && (
                      <span
                        className={`absolute -top-3 left-1/2 -translate-x-1/2 text-white text-[10px] font-extrabold uppercase px-3 py-0.5 rounded-full tracking-wider whitespace-nowrap ${
                          isCurrentPaid ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                      >
                        {isCurrentPaid ? 'Active Plan' : plan.badgeText}
                      </span>
                    )}

                    <div className="space-y-4">
                      <div>
                        <h3 className="font-manrope font-bold text-lg text-slate-900">{plan.name}</h3>
                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">{plan.positioning}</p>
                      </div>

                      <div className="pt-2 border-t border-slate-100">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-manrope text-2xl sm:text-3xl font-black text-slate-900">
                            {plan.priceLabel}
                          </span>
                          <span className="text-xs text-slate-500">
                            {plan.basePriceInr > 0 ? `Includes GST · ${plan.validityLabel}` : '· 1 Free Assessment'}
                          </span>
                        </div>
                      </div>

                      <ul className="space-y-2 pt-1 text-xs text-slate-600">
                        {plan.id === 'promoter_boost' && (
                          <li className="text-[11px] font-bold text-blue-700">Includes all Free Plan benefits, plus:</li>
                        )}
                        {plan.id === 'promoter_plus' && (
                          <li className="text-[11px] font-bold text-blue-700">Includes all Promoter Boost benefits, plus:</li>
                        )}
                        {plan.features.map((feature, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-5 mt-4">
                      <button
                        type="button"
                        disabled={isDisabled || Boolean(processingPlanId)}
                        onClick={() => handleSelectPlan(plan)}
                        className={`w-full min-h-11 py-2.5 px-4 rounded-xl text-xs font-bold transition-all inline-flex items-center justify-center gap-2 ${
                          isCurrentPaid
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                            : isDisabled
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : plan.popular
                            ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer'
                            : 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                        }`}
                      >
                        {processingPlanId === plan.id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Opening Razorpay...</span>
                          </>
                        ) : isCurrentPaid ? (
                          'Active Plan'
                        ) : isLowerThanActive ? (
                          'Included in Promoter Plus'
                        ) : isCurrent ? (
                          'Current Active Plan'
                        ) : canUpgrade ? (
                          'Upgrade to Promoter Plus'
                        ) : (
                          plan.buttonText
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer Links & Disclaimer Summary */}
            <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-500">
              <span>
                Inisio does not guarantee loan sanction or funding. Separate fees apply for independent consultants.
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowTermsView(true)}
                  className="text-blue-600 font-semibold hover:underline cursor-pointer"
                >
                  Membership Terms &amp; Disclaimers
                </button>
                {onViewFullPricingPage && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewFullPricingPage();
                    }}
                    className="text-slate-800 font-bold hover:text-blue-600 cursor-pointer"
                  >
                    View Comparison Table →
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
