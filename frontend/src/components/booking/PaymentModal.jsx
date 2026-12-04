import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CreditCard,
  Landmark,
  Loader2,
  Lock,
  Mountain,
  QrCode,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { account, AccountError } from '../../lib/account';
import { formatAmount, formatDateRange } from '../account/accountUi';

const STEPS = [
  { id: 'summary', label: 'Summary' },
  { id: 'pay', label: 'Pay' },
  { id: 'verify', label: 'Verify' },
  { id: 'success', label: 'Confirmed' },
];

const METHODS = [
  { id: 'upi', label: 'UPI / QR', sub: 'GPay, PhonePe, Paytm', icon: QrCode },
  { id: 'card', label: 'Card', sub: 'Visa, Mastercard, RuPay', icon: CreditCard },
  { id: 'netbanking', label: 'Netbanking', sub: 'All major Indian banks', icon: Landmark },
  { id: 'wallet', label: 'Wallets', sub: 'Amazon Pay, OlaMoney', icon: Wallet },
];

const CONFETTI = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  tx: `${((i % 6) - 2.5) * 42 + (i % 2 === 0 ? 10 : -10)}px`,
  ty: `${-65 - (i % 4) * 26}px`,
  rot: `${(i % 2 === 0 ? 1 : -1) * (110 + i * 22)}deg`,
  color: ['#B89A5A', '#075333', '#E2BD74', '#13805F'][i % 4],
  delay: `${(i % 5) * 60}ms`,
}));

function loadRazorpaySdk() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function PaymentModal({ booking, onClose, onSuccess }) {
  const total = booking?.totalAmount ?? 0;
  const paid = booking?.paidAmount ?? 0;
  const balance = Math.max(0, total - paid);
  const depositDue =
    booking?.advanceAmount > 0 && paid < booking.advanceAmount
      ? Math.min(balance, booking.advanceAmount - paid)
      : 0;

  const [purpose, setPurpose] = useState(
    depositDue > 0 && depositDue < balance ? 'advance' : 'balance',
  );
  const [method, setMethod] = useState('upi');
  const [stage, setStage] = useState('summary'); // summary | demo_checkout | verifying | success
  const [orderInfo, setOrderInfo] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const payableAmount = useMemo(
    () => (purpose === 'advance' && depositDue > 0 ? depositDue : balance),
    [purpose, depositDue, balance],
  );

  const activeStepIndex =
    stage === 'summary' ? 0 : stage === 'demo_checkout' ? 1 : stage === 'verifying' ? 2 : 3;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && stage !== 'verifying') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, stage]);

  async function verifyWithServer({ orderId, paymentId, signature, methodLabel }) {
    setStage('verifying');
    setError(null);
    try {
      const response = await account.bookings.verifyPayment(booking.reference, {
        providerOrderId: orderId,
        providerPaymentId: paymentId,
        signature,
        methodLabel,
      });
      setReceipt({
        paymentId,
        orderId,
        amount: payableAmount,
        booking: response.data.booking,
      });
      setStage('success');
      await onSuccess?.();
    } catch (caught) {
      setError(caught instanceof AccountError ? caught.message : 'Could not verify payment.');
      setStage('summary');
    } finally {
      setBusy(false);
    }
  }

  async function startCheckout() {
    setBusy(true);
    setError(null);
    try {
      const response = await account.bookings.createPaymentOrder(booking.reference, {
        purpose,
        methodHint: method,
      });
      const order = response.data;
      setOrderInfo(order);

      if (order.mode === 'razorpay' && order.keyId) {
        const sdkLoaded = await loadRazorpaySdk();
        if (!sdkLoaded || !window.Razorpay) {
          throw new Error('Could not load Razorpay checkout. Please check your connection.');
        }

        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          name: 'Chaufer',
          description: `${order.tripTitle} (${order.bookingReference})`,
          order_id: order.orderId,
          prefill: order.prefill,
          theme: { color: '#043A25' },
          handler: (result) => {
            verifyWithServer({
              orderId: result.razorpay_order_id,
              paymentId: result.razorpay_payment_id,
              signature: result.razorpay_signature,
              methodLabel: method.toUpperCase(),
            });
          },
          modal: {
            ondismiss: () => {
              setBusy(false);
            },
          },
        });
        rzp.open();
        return;
      }

      setBusy(false);
      setStage('demo_checkout');
    } catch (caught) {
      setError(
        caught instanceof AccountError
          ? caught.message
          : caught.message || 'Could not start checkout.',
      );
      setBusy(false);
    }
  }

  async function completeDemoPayment() {
    if (!orderInfo) return;
    setBusy(true);
    const fakePaymentId = `pay_demo_${Math.random().toString(36).slice(2, 10)}`;
    const fakeSignature = `demo_sig_${Math.random().toString(36).slice(2, 12)}`;
    await verifyWithServer({
      orderId: orderInfo.orderId,
      paymentId: fakePaymentId,
      signature: fakeSignature,
      methodLabel: `${method.toUpperCase()} (Sandbox)`,
    });
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-[#01180E]/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && stage !== 'verifying' && onClose?.()}
    >
      <style>{`
        @keyframes payPop {
          0% { opacity: 0; transform: translateY(18px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes payStage {
          0% { opacity: 0; transform: translateY(8px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes confettiBurst {
          0% { opacity: 1; transform: translate(0, 0) scale(0.4) rotate(0deg); }
          80% { opacity: 1; }
          100% { opacity: 0; transform: translate(var(--tx), var(--ty)) scale(0.9) rotate(var(--rot)); }
        }
        .pay-pop { animation: payPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .pay-stage { animation: payStage 0.25s ease-out forwards; }
        .confetti-dot { animation: confettiBurst 1.3s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
      `}</style>

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Trip payment checkout"
        className="pay-pop relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#B89A5A]/30 bg-[#FAF9F5] text-[#012C18] shadow-2xl sm:max-w-[540px] sm:rounded-3xl"
      >
        {/* Top Forest Header + Animated Step Rail */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#022014] via-[#043A25] to-[#075333] px-6 pt-6 pb-5 text-[#FAF9F5]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#E2BD74]">
                <Lock className="h-3 w-3" />
                Encrypted Checkout
              </span>
              <h2 className="mt-1 font-display text-[24px] leading-tight">
                {booking?.trip?.title ?? 'Confirm Your Journey'}
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-[#DDD4C1]/75">
                Ref: {booking?.reference} · {formatDateRange(booking?.startDate, booking?.endDate)}
              </p>
            </div>
            {stage !== 'verifying' && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close payment modal"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 4-Step Animated Progress Rail */}
          <div className="mt-5">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#B89A5A] to-[#E2BD74] transition-all duration-500 ease-out"
                style={{ width: `${((activeStepIndex + 1) / STEPS.length) * 100}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between font-mono text-[10.5px] uppercase tracking-wider">
              {STEPS.map((step, idx) => (
                <span
                  key={step.id}
                  className={
                    idx <= activeStepIndex ? 'font-bold text-[#E2BD74]' : 'text-white/45'
                  }
                >
                  {idx + 1}. {step.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="pay-stage mb-4 rounded-xl border border-[#F2D2C9] bg-[#FDF1EE] px-4 py-3 text-[13px] text-[#A8412C]">
              {error}
            </div>
          )}

          {stage === 'summary' && (
            <div key="summary" className="pay-stage space-y-5">
              <div>
                <span className="block text-[11.5px] font-bold uppercase tracking-wider text-[#5E6B63]">
                  Choose Amount to Pay
                </span>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {depositDue > 0 && depositDue < balance && (
                    <button
                      type="button"
                      onClick={() => setPurpose('advance')}
                      className={`rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] ${
                        purpose === 'advance'
                          ? 'border-[#043A25] bg-[#043A25] text-[#FAF9F5] shadow-md'
                          : 'border-[#DDD4C1] bg-white hover:border-[#043A25]/40'
                      }`}
                    >
                      <span className="block font-mono text-[11px] uppercase tracking-wider opacity-80">
                        Confirm Seat Deposit
                      </span>
                      <span className="mt-1 block font-display text-[22px] leading-none">
                        {formatAmount(depositDue, booking.currency)}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPurpose('balance')}
                    className={`rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] ${
                      purpose === 'balance'
                        ? 'border-[#043A25] bg-[#043A25] text-[#FAF9F5] shadow-md'
                        : 'border-[#DDD4C1] bg-white hover:border-[#043A25]/40'
                    }`}
                  >
                    <span className="block font-mono text-[11px] uppercase tracking-wider opacity-80">
                      {paid > 0 ? 'Remaining Balance' : 'Pay Full Trip'}
                    </span>
                    <span className="mt-1 block font-display text-[22px] leading-none">
                      {formatAmount(balance, booking.currency)}
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-[11.5px] font-bold uppercase tracking-wider text-[#5E6B63]">
                  Select Payment Method
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2.5">
                  {METHODS.map((m) => {
                    const Icon = m.icon;
                    const active = method === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMethod(m.id)}
                        className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] ${
                          active
                            ? 'border-[#075333] bg-[#E8F3EC] ring-2 ring-[#075333]/20'
                            : 'border-[#E3DDCB] bg-white hover:border-[#B89A5A]'
                        }`}
                      >
                        <div
                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors ${
                            active ? 'bg-[#043A25] text-[#E2BD74]' : 'bg-[#F4F1E8] text-[#043A25]'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[13px] font-semibold text-[#012C18]">
                            {m.label}
                          </span>
                          <span className="block truncate text-[11px] text-[#5E6B63]">
                            {m.sub}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                disabled={busy || payableAmount <= 0}
                onClick={startCheckout}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#043A25] to-[#075333] py-4 text-[14px] font-bold text-[#FAF9F5] shadow-lg transition-all hover:-translate-y-0.5 hover:shadow-xl active:scale-[0.99] disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Preparing secure checkout…
                  </>
                ) : (
                  <>
                    <span>Pay {formatAmount(payableAmount, booking.currency)} Securely</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-center text-[11.5px] text-[#5E6B63]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#075333]" />
                256-bit SSL · Instant booking confirmation
              </p>
            </div>
          )}

          {stage === 'demo_checkout' && orderInfo && (
            <div key="demo_checkout" className="pay-stage space-y-5 text-center">
              <div className="rounded-2xl border border-[#B89A5A]/40 bg-[#FFFDF7] p-5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4DC] px-3 py-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#8A5B00]">
                  <Sparkles className="h-3 w-3" />
                  Sandbox Payment Gateway
                </span>
                <p className="mt-3 font-display text-[32px] leading-none text-[#012C18]">
                  {formatAmount(orderInfo.amount, orderInfo.currency)}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#8A9189]">
                  Order: {orderInfo.orderId} · Method: {method.toUpperCase()}
                </p>

                <div className="mx-auto mt-5 flex h-28 w-28 animate-pulse items-center justify-center rounded-2xl border-2 border-dashed border-[#075333]/40 bg-[#E8F3EC]/60 text-[#043A25]">
                  {method === 'upi' ? (
                    <QrCode className="h-14 w-14" />
                  ) : (
                    <CreditCard className="h-12 w-12" />
                  )}
                </div>
                <p className="mt-3 text-[12.5px] text-[#5E6B63]">
                  Simulated gateway for local testing. Add Razorpay keys in <code>.env</code> for
                  live charges.
                </p>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStage('summary')}
                  className="rounded-xl border border-[#DDD4C1] px-4 py-3 text-[13px] font-semibold text-[#5E6B63] hover:bg-[#EFE9DA]"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={completeDemoPayment}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#043A25] py-3 text-[13.5px] font-bold text-[#FAF9F5] shadow-md transition-all hover:bg-[#012C18] active:scale-[0.98]"
                >
                  <Check className="h-4 w-4 text-[#E2BD74]" />
                  Complete Test Payment
                </button>
              </div>
            </div>
          )}

          {stage === 'verifying' && (
            <div key="verifying" className="pay-stage py-12 text-center">
              <div className="mx-auto grid h-20 w-20 animate-spin place-items-center rounded-full border-2 border-[#B89A5A]/40 border-t-[#043A25] bg-[#E8F3EC]">
                <ShieldCheck className="h-8 w-8 text-[#043A25]" />
              </div>
              <h3 className="mt-5 font-display text-[22px] text-[#012C18]">
                Verifying your payment…
              </h3>
              <p className="mt-1.5 text-[13px] text-[#5E6B63]">
                Locking in your seat and generating your trip pass.
              </p>
            </div>
          )}

          {stage === 'success' && (
            <div key="success" className="pay-stage relative py-4 text-center">
              <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
                {CONFETTI.map((c) => (
                  <span
                    key={c.id}
                    style={{
                      backgroundColor: c.color,
                      animationDelay: c.delay,
                      '--tx': c.tx,
                      '--ty': c.ty,
                      '--rot': c.rot,
                    }}
                    className="confetti-dot absolute h-2.5 w-2.5 rounded-sm"
                  />
                ))}
              </div>

              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#043A25] text-[#E2BD74] shadow-lg">
                <Check className="h-8 w-8" strokeWidth={3} />
              </div>

              <h3 className="mt-4 font-display text-[28px] leading-tight text-[#012C18]">
                You&rsquo;re Going to the Mountains!
              </h3>
              <p className="mt-1.5 text-[13.5px] text-[#5E6B63]">
                Your payment is verified and your trip status is updated.
              </p>

              <div className="mt-5 rounded-2xl border border-[#DDD4C1] bg-white p-4 text-left shadow-sm">
                <div className="flex items-center justify-between border-b border-dashed border-[#DDD4C1] pb-3">
                  <div className="flex items-center gap-2">
                    <Mountain className="h-4 w-4 text-[#075333]" />
                    <span className="font-display text-[16px] text-[#012C18]">
                      {booking?.trip?.title}
                    </span>
                  </div>
                  <span className="rounded-full bg-[#E8F3EC] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[#1C5E3A]">
                    VERIFIED
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-[12.5px]">
                  <div>
                    <dt className="text-[#8A9189]">Amount Paid</dt>
                    <dd className="font-mono font-bold text-[#012C18]">
                      {formatAmount(receipt?.amount ?? payableAmount, booking.currency)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#8A9189]">Payment ID</dt>
                    <dd className="truncate font-mono text-[#012C18]">{receipt?.paymentId}</dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="mt-5 w-full rounded-2xl bg-[#043A25] py-3.5 text-[13.5px] font-bold text-[#FAF9F5] shadow-md transition-colors hover:bg-[#012C18]"
              >
                Back to My Trip
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
