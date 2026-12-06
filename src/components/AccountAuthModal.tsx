import React, { useEffect, useState } from 'react';
import {
  X,
  UserPlus,
  LogOut,
  Users,
  Bookmark,
  History,
  CreditCard,
  ShieldCheck,
  Play,
  Check,
} from 'lucide-react';
import type { SafeUserAccount, TransactionRecord, WatchHistoryEntry } from '../types/platform';
import { apiFetch, setAuthToken } from '../lib/apiClient';
import { resolveArtwork } from '../lib/mediaAssets';

interface AccountAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: SafeUserAccount | null;
  onAuthChange: (user: SafeUserAccount | null) => void;
  onOpenAdmin: () => void;
  onNavigateToPlans: () => void;
  onResumeHistoryItem: (entry: WatchHistoryEntry) => void;
}

const AVATAR_COLORS = ['#2563EB', '#E11D48', '#0D9488', '#7C3AED', '#D97706', '#475569'];

export const AccountAuthModal: React.FC<AccountAuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onAuthChange,
  onOpenAdmin,
  onNavigateToPlans,
  onResumeHistoryItem,
}) => {
  // Auth state
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Account panel state
  const [accountTab, setAccountTab] = useState<'profiles' | 'watchlist' | 'history' | 'billing'>('profiles');
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileKids, setNewProfileKids] = useState(false);
  const [newProfileColor, setNewProfileColor] = useState(AVATAR_COLORS[0]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);

  useEffect(() => {
    if (!isOpen || !currentUser || accountTab !== 'billing') return;
    apiFetch<{ transactions: TransactionRecord[] }>('/api/subscriptions/transactions')
      .then((res) => setTransactions(res.transactions || []))
      .catch(() => setTransactions([]));
  }, [isOpen, currentUser, accountTab]);

  useEffect(() => {
    if (!isOpen || currentUser) return;
    const handleMessage = async (event: MessageEvent) => {
      try {
        const parsedOrigin = new URL(event.origin);
        const host = parsedOrigin.hostname.toLowerCase();
        const trustedHost =
          host === 'playbeatdigital.world' ||
          host === 'www.playbeatdigital.world' ||
          host === 'playbeattv.buzz' ||
          host === 'www.playbeattv.buzz' ||
          host === 'playbeat.live' ||
          host === 'www.playbeat.live' ||
          host === 'magxtv.click' ||
          host.endsWith('.run.app') ||
          host === 'localhost';
        if (!trustedHost) return;
      } catch {
        return;
      }

      if (event.data?.type === 'PLAYBEAT_GOOGLE_AUTH_TICKET' && typeof event.data?.ticket === 'string') {
        setBusy(true);
        setErrorMsg(null);
        try {
          const exchanged = await apiFetch<{ user: SafeUserAccount; token: string }>('/api/auth/google/exchange', {
            method: 'POST',
            body: JSON.stringify({ ticket: event.data.ticket }),
          });
          setAuthToken(exchanged.token);
          onAuthChange(exchanged.user);
        } catch (err: unknown) {
          setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
        } finally {
          setBusy(false);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, currentUser, onAuthChange]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ user: SafeUserAccount; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
      setPassword('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ user: SafeUserAccount; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, name, password }),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
      setPassword('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setStatusMsg(res.message);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Recovery request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ configured: boolean; url?: string; redirectUri?: string; error?: string }>(
        `/api/auth/google/url?origin=${encodeURIComponent(window.location.origin)}`
      );
      if (!res.configured || !res.url) {
        setErrorMsg(
          `Google Sign-In requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server environment secrets (Callback URI: ${res.redirectUri || `${window.location.origin}/oauth2callback`}).`
        );
        return;
      }
      const popup = window.open(res.url, 'playbeat_google_oauth', 'width=540,height=660');
      if (!popup) {
        setErrorMsg('Please allow popups in your browser to sign in with Google.');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Google Sign-In.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ user: SafeUserAccount }>('/api/profiles', {
        method: 'POST',
        body: JSON.stringify({
          name: newProfileName.trim(),
          isKids: newProfileKids,
          avatarColor: newProfileColor,
        }),
      });
      onAuthChange(res.user);
      setNewProfileName('');
      setNewProfileKids(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchProfile = async (profileId: string) => {
    try {
      const res = await apiFetch<{ user: SafeUserAccount }>('/api/profiles/switch', {
        method: 'POST',
        body: JSON.stringify({ profileId }),
      });
      onAuthChange(res.user);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to switch profile.');
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    onAuthChange(null);
    onClose();
  };

  const isStaff =
    currentUser &&
    ['super_admin', 'content_manager', 'moderator', 'customer_support'].includes(currentUser.role);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#0D1324] border border-white/10 shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-lg font-bold text-white font-display">
              {currentUser ? 'Account & Household Profiles' : 'PlaybeatDigital.world Account'}
            </h2>
            <p className="text-xs text-slate-400">
              {currentUser
                ? `${currentUser.email} · ${currentUser.subscriptionTier} Plan`
                : 'Sign in to sync profiles, watchlist, continue watching, and subscriptions.'}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close account modal"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {!currentUser ? (
            <>
              <div className="flex items-center gap-2 bg-[#060913] p-1 rounded-xl border border-white/[0.08]">
                <button
                  onClick={() => {
                    setAuthTab('login');
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    authTab === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  onClick={() => {
                    setAuthTab('register');
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    authTab === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
                <button
                  onClick={() => {
                    setAuthTab('forgot');
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    authTab === 'forgot' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Reset Password
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {errorMsg}
                </div>
              )}
              {statusMsg && (
                <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs text-blue-300">
                  {statusMsg}
                </div>
              )}

              {authTab !== 'forgot' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleSignIn}
                    className="w-full py-2.5 px-4 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span className="font-bold text-blue-600">G</span>
                    <span>Continue with Google</span>
                  </button>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="h-px flex-1 bg-white/[0.08]" />
                    <span>or continue with email</span>
                    <span className="h-px flex-1 bg-white/[0.08]" />
                  </div>
                </div>
              )}

              {authTab === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="text-xs text-slate-300 block mb-1.5">Email Address</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 block mb-1.5">Password</label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Signing in...' : 'Sign In'}
                  </button>
                </form>
              )}

              {authTab === 'register' && (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <label className="text-xs text-slate-300 block mb-1.5">Full Name</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Jordan Patel"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 block mb-1.5">Email Address</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 block mb-1.5">Password (min 6 characters)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a secure password"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Creating Account...' : 'Create Free Account'}
                  </button>
                </form>
              )}

              {authTab === 'forgot' && (
                <form onSubmit={handleForgot} className="space-y-4">
                  <div>
                    <label className="text-xs text-slate-300 block mb-1.5">Registered Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#060913] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Sending...' : 'Send Recovery Link'}
                  </button>
                </form>
              )}

              <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between text-xs text-slate-400">
                <span>Platform Operator or Content Staff?</span>
                <button
                  onClick={() => {
                    onClose();
                    onOpenAdmin();
                  }}
                  className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Open Admin Console
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Logged-in Account Tabs */}
              <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3">
                {[
                  { id: 'profiles' as const, label: 'Profiles', icon: Users },
                  { id: 'watchlist' as const, label: `Watchlist (${currentUser.watchlist.length})`, icon: Bookmark },
                  { id: 'history' as const, label: `History (${currentUser.watchHistory.length})`, icon: History },
                  { id: 'billing' as const, label: 'Subscription & Billing', icon: CreditCard },
                ].map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setAccountTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                        accountTab === tab.id
                          ? 'bg-blue-600 text-white'
                          : 'bg-[#080D1C] text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {errorMsg}
                </div>
              )}

              {accountTab === 'profiles' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {currentUser.profiles.map((prof) => {
                      const active = prof.id === currentUser.activeProfileId;
                      return (
                        <button
                          key={prof.id}
                          onClick={() => handleSwitchProfile(prof.id)}
                          className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-blue-600/15 border-blue-500/50'
                              : 'bg-[#080D1C] border-white/[0.06] hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className="w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold text-white"
                              style={{ backgroundColor: prof.avatarColor }}
                            >
                              {prof.avatarInitials}
                            </span>
                            <div>
                              <p className="text-sm font-semibold text-white">{prof.name}</p>
                              <p className="text-xs text-slate-400">
                                {prof.isKids ? 'Kids Profile' : 'Standard'} · {prof.language}
                              </p>
                            </div>
                          </div>
                          {active && <Check className="w-4 h-4 text-blue-400" />}
                        </button>
                      );
                    })}
                  </div>

                  {currentUser.profiles.length < 5 && (
                    <form
                      onSubmit={handleAddProfile}
                      className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3"
                    >
                      <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5 text-blue-400" />
                        Add Household Profile ({currentUser.profiles.length}/5)
                      </p>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <input
                          type="text"
                          required
                          value={newProfileName}
                          onChange={(e) => setNewProfileName(e.target.value)}
                          placeholder="Profile name"
                          className="flex-1 px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newProfileKids}
                            onChange={(e) => setNewProfileKids(e.target.checked)}
                            className="accent-blue-600"
                          />
                          Kids mode
                        </label>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {AVATAR_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setNewProfileColor(c)}
                              aria-label={`Choose color ${c}`}
                              className={`w-6 h-6 rounded-md cursor-pointer ${
                                newProfileColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#080D1C]' : ''
                              }`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          Add Profile
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {accountTab === 'watchlist' && (
                <div className="space-y-2.5">
                  {currentUser.watchlist.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-6">
                      Your watchlist is empty. Tap the + icon on any movie or series to save it here.
                    </p>
                  ) : (
                    <p className="text-xs text-slate-300">
                      Saved Title IDs ({currentUser.watchlist.length}): {currentUser.watchlist.join(', ')}
                    </p>
                  )}
                </div>
              )}

              {accountTab === 'history' && (
                <div className="space-y-2.5">
                  {currentUser.watchHistory.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-6">
                      No watch history recorded yet. Start streaming any title to track your progress.
                    </p>
                  ) : (
                    currentUser.watchHistory.map((item) => {
                      const pct = Math.min(100, Math.round((item.progressSeconds / Math.max(1, item.durationSeconds)) * 100));
                      return (
                        <div
                          key={`${item.contentId}-${item.episodeId || 'main'}`}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#080D1C] border border-white/[0.06]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={resolveArtwork(item.artworkKey)}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-16 h-10 rounded object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{item.title}</p>
                              <p className="text-xs text-slate-400 truncate">
                                {item.subtitle || item.contentType} · {pct}% watched
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              onClose();
                              onResumeHistoryItem(item);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer shrink-0"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            Resume
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {accountTab === 'billing' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-400">Active Membership</p>
                      <p className="text-lg font-bold text-white font-display">
                        {currentUser.subscriptionTier} Plan ({currentUser.billingCycle})
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Auto-renewal: {currentUser.autoRenew ? 'Enabled' : 'Disabled'}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        onClose();
                        onNavigateToPlans();
                      }}
                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Change Plan
                    </button>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-300">Payment History</h4>
                    {transactions.length === 0 ? (
                      <p className="text-xs text-slate-500">No billing transactions on file.</p>
                    ) : (
                      transactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between p-3 rounded-lg bg-[#080D1C] border border-white/[0.06] text-xs"
                        >
                          <div>
                            <p className="text-white font-medium">
                              {tx.planTier} ({tx.billingCycle})
                              {tx.promoCode ? ` · Promo ${tx.promoCode}` : ''}
                              <span
                                className={`ml-2 text-[11px] font-semibold ${
                                  tx.status === 'PAID'
                                    ? 'text-emerald-400'
                                    : tx.status === 'PENDING'
                                    ? 'text-amber-300'
                                    : 'text-rose-400'
                                }`}
                              >
                                {tx.status}
                              </span>
                            </p>
                            <p className="text-slate-500 truncate max-w-xs">
                              {new Date(tx.createdAt).toLocaleDateString()} · {tx.txHash ? `TxID ${tx.txHash}` : tx.id}
                            </p>
                          </div>
                          <span className="font-mono-tabular font-semibold text-white">
                            ${tx.amount.toFixed(2)} {tx.currency}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                {isStaff ? (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenAdmin();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:text-white text-xs font-semibold cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Open Admin Dashboard ({currentUser.role})
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Signed in as {currentUser.role}</span>
                )}

                <button
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-rose-600/20 text-slate-200 hover:text-rose-300 text-xs font-medium cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
