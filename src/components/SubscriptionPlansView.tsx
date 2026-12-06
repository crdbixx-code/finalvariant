import React, { useEffect, useState } from 'react';
import { Check, Tag, ShieldCheck, Copy, X, QrCode } from 'lucide-react';
import type {
  BillingCycle,
  SafeUserAccount,
  SubscriptionPlan,
  SubscriptionTier,
  TransactionRecord,
} from '../types/platform';
import { apiFetch } from '../lib/apiClient';

interface SubscriptionPlansViewProps {
  currentUser: SafeUserAccount | null;
  onUserUpdated: (user: SafeUserAccount) => void;
  onRequireSignIn: () => void;
}

interface UsdtPaymentConfig {
  asset: string;
  network: string;
  depositAddress: string;
  qrImagePath: string;
}

export const SubscriptionPlansView: React.FC<SubscriptionPlansViewProps> = ({
  currentUser,
  onUserUpdated,
  onRequireSignIn,
}) => {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [usdtConfig, setUsdtConfig] = useState<UsdtPaymentConfig>({
    asset: 'USDT',
    network: 'TRX · Tron (TRC20)',
    depositAddress: 'TGTiqyvzVeJ2epbcugsY5o2YdbAX6k4M59',
    qrImagePath: '/assets/aistudio/image_32055913.png',
  });
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [promoCode, setPromoCode] = useState('');
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlan | null>(null);
  const [txHash, setTxHash] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadPlans = () => {
    apiFetch<{ plans: SubscriptionPlan[]; usdtPayment?: UsdtPaymentConfig }>('/api/plans')
      .then((res) => {
        setPlans(res.plans || []);
        if (res.usdtPayment) setUsdtConfig(res.usdtPayment);
      })
      .catch(() => setPlans([]));
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setFeedback(null);

    if (plan.tier === 'FREE' || (billingCycle === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice) === 0) {
      setBusy(true);
      try {
        const res = await apiFetch<{ user: SafeUserAccount; transaction: TransactionRecord }>(
          '/api/subscriptions/checkout',
          {
            method: 'POST',
            body: JSON.stringify({
              tier: plan.tier,
              billingCycle,
              promoCode: promoCode.trim() || undefined,
            }),
          }
        );
        onUserUpdated(res.user);
        setFeedback({
          type: 'success',
          text: `Switched to ${plan.name} plan (${res.transaction.id}).`,
        });
      } catch (err: unknown) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to switch plan.',
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    setTxHash('');
    setCheckoutPlan(plan);
  };

  const handleSubmitUsdtPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: SafeUserAccount; transaction: TransactionRecord }>(
        '/api/subscriptions/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            tier: checkoutPlan.tier,
            billingCycle,
            promoCode: promoCode.trim() || undefined,
            txHash: txHash.trim(),
          }),
        }
      );
      onUserUpdated(res.user);
      setFeedback({
        type: 'success',
        text: `USDT (TRC20) deposit submitted for ${checkoutPlan.name} (${res.transaction.amount.toFixed(2)} USDT · Receipt ${res.transaction.id}). Your All Access pass activates once the transfer is confirmed in the Operations Console.`,
      });
      setCheckoutPlan(null);
      setTxHash('');
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Payment submission failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(usdtConfig.depositAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be restricted in some environments
    }
  };

  const payableAmount = checkoutPlan
    ? billingCycle === 'yearly'
      ? checkoutPlan.yearlyPrice
      : checkoutPlan.monthlyPrice
    : 0;

  return (
    <div className="pt-28 lg:pt-24 pb-16 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <p className="text-xs font-semibold text-blue-400">PlaybeatDigital.world Membership</p>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white font-display tracking-tight">
          All Access — $4.99 / Month
        </h1>
        <p className="text-sm sm:text-base text-slate-400">
          Stream 4K UHD Movies, Web Series, Live Sports, and Authorized Live TV. Pay seamlessly via Binance USDT (Tron TRC20).
        </p>

        {/* Billing Cycle Toggle + Promo Input */}
        <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
          <div className="inline-flex items-center bg-[#0D1324] p-1 rounded-xl border border-white/10">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                billingCycle === 'monthly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Monthly Billing
            </button>
            <button
              onClick={() => setBillingCycle('yearly')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                billingCycle === 'yearly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Yearly Billing · Save 16%
            </button>
          </div>

          <div className="relative flex items-center">
            <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3" />
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="Promo code (e.g. PLAYBEAT25)"
              className="pl-8 pr-3 py-2 rounded-xl bg-[#0D1324] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 w-56"
            />
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`max-w-3xl mx-auto p-4 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-blue-600/15 border-blue-500/40 text-blue-200'
              : 'bg-rose-600/15 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {plans.map((plan) => {
          const isCurrent = currentUser?.subscriptionTier === plan.tier;
          const isHighlight = plan.tier === 'ULTIMATE';
          const price = billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;

          return (
            <div
              key={plan.tier}
              className={`rounded-2xl p-6 flex flex-col justify-between border transition-colors ${
                isHighlight
                  ? 'bg-gradient-to-b from-[#132043] to-[#0D1324] border-blue-500/70 shadow-xl'
                  : 'bg-[#0D1324] border-white/[0.08]'
              }`}
            >
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-blue-400">{plan.tier}</span>
                    {isHighlight && <span className="text-rose-400 font-semibold">Best Value</span>}
                  </div>
                  <h2 className="text-2xl font-bold text-white font-display">{plan.name}</h2>
                  <p className="text-xs text-slate-400">{plan.tagline}</p>
                </div>

                <div className="pb-4 border-b border-white/[0.08]">
                  <span className="text-4xl font-extrabold text-white font-mono-tabular">
                    ${price.toFixed(2)}
                  </span>
                  <span className="text-xs text-slate-400 ml-1">
                    / {billingCycle === 'yearly' ? 'year' : 'month'}
                  </span>
                </div>

                <ul className="space-y-2.5 text-xs text-slate-300">
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Up to {plan.maxQuality} resolution</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>{plan.maxDevices} simultaneous device{plan.maxDevices > 1 ? 's' : ''}</span>
                  </li>
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                disabled={busy || isCurrent}
                onClick={() => handleSelectPlan(plan)}
                className={`mt-6 w-full py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                  isCurrent
                    ? 'bg-white/10 text-slate-300'
                    : isHighlight
                    ? 'bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                }`}
              >
                {isCurrent
                  ? 'Current Plan'
                  : currentUser
                  ? `Get ${plan.name}`
                  : `Choose ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Binance USDT TRC20 Quick Banner */}
      <div className="rounded-xl bg-[#0D1324] border border-white/[0.08] p-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0" />
          <span>
            USDT ({usdtConfig.network}) supported · Deposit Address:{' '}
            <span className="font-mono-tabular text-slate-200">{usdtConfig.depositAddress}</span>
          </span>
        </div>
        <button
          onClick={() => {
            const allAccess = plans.find((p) => p.tier === 'ULTIMATE') || plans[plans.length - 1];
            if (allAccess) handleSelectPlan(allAccess);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.06] hover:bg-blue-600 text-slate-200 hover:text-white font-semibold transition-colors cursor-pointer"
        >
          <QrCode className="w-4 h-4" />
          Pay $4.99 USDT (TRC20)
        </button>
      </div>

      {/* Binance USDT (Tron TRC20) Deposit Modal */}
      {checkoutPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setCheckoutPlan(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0D1324] border border-white/10 shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <div>
                <p className="text-xs text-blue-400 font-semibold">Binance USDT Deposit</p>
                <h3 className="text-lg font-bold text-white font-display">
                  {checkoutPlan.name} · ${payableAmount.toFixed(2)} USDT
                </h3>
              </div>
              <button
                onClick={() => setCheckoutPlan(null)}
                aria-label="Close payment modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitUsdtPayment} className="p-5 space-y-4">
              <div className="bg-white rounded-xl p-3 flex flex-col items-center">
                <img
                  src={usdtConfig.qrImagePath}
                  alt="Deposit USDT to Binance TRC20 QR Code"
                  className="w-48 h-auto rounded-lg object-contain"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Network</span>
                  <span className="font-semibold text-white">{usdtConfig.network}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Amount Due</span>
                  <span className="font-mono-tabular font-bold text-blue-400">
                    {payableAmount.toFixed(2)} USDT ({billingCycle})
                  </span>
                </div>
                <div className="pt-1 border-t border-white/[0.06] space-y-1">
                  <span className="text-slate-400 block">TRC20 Deposit Address</span>
                  <div className="flex items-center justify-between gap-2 bg-[#060913] px-2.5 py-2 rounded-lg border border-white/10">
                    <span className="font-mono-tabular text-[11px] text-white break-all">
                      {usdtConfig.depositAddress}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyAddress}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white text-[11px] font-medium shrink-0 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1.5">
                  TRON Transaction Hash (TxID) after sending USDT
                </label>
                <input
                  type="text"
                  required
                  minLength={16}
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder="Paste your 64-character TRC20 TxID..."
                  className="w-full px-3 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-xs font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Submitting Transfer...' : 'Submit TxID & Activate Request'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
