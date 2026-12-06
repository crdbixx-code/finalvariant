import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  BarChart3,
  Film,
  Tv,
  CreditCard,
  Users,
  Trash2,
  Plus,
  Upload,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import type {
  AdCampaign,
  AuditLogEntry,
  ChannelImportReport,
  LiveChannelItem,
  MovieItem,
  MovieRegionCategory,
  PromoCode,
  SafeUserAccount,
  SeriesItem,
  SportsEventItem,
  SubscriptionPlan,
  TransactionRecord,
  UserRole,
} from '../types/platform';
import { apiFetch, setAuthToken } from '../lib/apiClient';

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: SafeUserAccount | null;
  onAuthChange: (user: SafeUserAccount | null) => void;
  onCatalogMutated: () => void;
}

interface AdminOverviewData {
  stats: {
    totalMovies: number;
    totalSeries: number;
    totalSports: number;
    totalChannels: number;
    onlineChannels: number;
    totalUsers: number;
    paidSubscribers: number;
    totalRevenue: number;
    activeViewers: number;
  };
  plans: SubscriptionPlan[];
  promoCodes: PromoCode[];
  ads: AdCampaign[];
  transactions: TransactionRecord[];
  users: SafeUserAccount[];
  auditLogs: AuditLogEntry[];
}

const ADMIN_ROLES: UserRole[] = ['super_admin', 'content_manager', 'moderator', 'customer_support'];

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onAuthChange,
  onCatalogMutated,
}) => {
  const [adminConfigured, setAdminConfigured] = useState<boolean | null>(null);
  const [claimEmail, setClaimEmail] = useState('admin@playbeatdigital.world');
  const [claimName, setClaimName] = useState('Super Admin');
  const [claimPassword, setClaimPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('admin@playbeatdigital.world');
  const [loginPasscode, setLoginPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [tab, setTab] = useState<'overview' | 'movies' | 'live' | 'monetization' | 'users'>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [movies, setMovies] = useState<MovieItem[]>([]);
  const [series, setSeries] = useState<SeriesItem[]>([]);
  const [sports, setSports] = useState<SportsEventItem[]>([]);
  const [channels, setChannels] = useState<LiveChannelItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Movie form
  const [movieTitle, setMovieTitle] = useState('');
  const [movieRegion, setMovieRegion] = useState<MovieRegionCategory>('Hollywood');
  const [movieUrl, setMovieUrl] = useState('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');

  // Add Channel form
  const [chName, setChName] = useState('');
  const [chCountry, setChCountry] = useState('US');
  const [chCategory, setChCategory] = useState('Entertainment');
  const [chUrl, setChUrl] = useState('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');

  // M3U / JSON Importer state
  const [importFormat, setImportFormat] = useState<'m3u' | 'json'>('m3u');
  const [importPayload, setImportPayload] = useState('');
  const [importReport, setImportReport] = useState<ChannelImportReport | null>(null);

  // Plan price drafts
  const [priceDrafts, setPriceDrafts] = useState<Record<string, { monthly: string; yearly: string }>>({});
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoDiscountInput, setPromoDiscountInput] = useState('20');

  const isAdminStaff = Boolean(currentUser && ADMIN_ROLES.includes(currentUser.role));

  const loadAdminData = async () => {
    try {
      const [ov, movRes, serRes, sptRes, chRes] = await Promise.all([
        apiFetch<AdminOverviewData>('/api/admin/overview'),
        apiFetch<{ items: MovieItem[] }>('/api/movies'),
        apiFetch<{ items: SeriesItem[] }>('/api/series'),
        apiFetch<{ items: SportsEventItem[] }>('/api/sports'),
        apiFetch<{ items: LiveChannelItem[] }>('/api/channels?limit=40'),
      ]);
      setOverview(ov);
      setMovies(movRes.items || []);
      setSeries(serRes.items || []);
      setSports(sptRes.items || []);
      setChannels(chRes.items || []);

      const drafts: Record<string, { monthly: string; yearly: string }> = {};
      for (const p of ov.plans) {
        drafts[p.tier] = { monthly: String(p.monthlyPrice), yearly: String(p.yearlyPrice) };
      }
      setPriceDrafts(drafts);
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Unable to load admin metrics.');
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setAuthError(null);
    setNotice(null);
    if (!isAdminStaff) {
      apiFetch<{ adminConfigured: boolean }>('/api/auth/admin-status')
        .then((res) => setAdminConfigured(res.adminConfigured))
        .catch(() => setAdminConfigured(false));
    } else {
      loadAdminData();
    }
  }, [isOpen, isAdminStaff]);

  if (!isOpen) return null;

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ user: SafeUserAccount; token: string }>('/api/auth/admin-claim', {
        method: 'POST',
        body: JSON.stringify({ email: claimEmail, name: claimName, password: claimPassword }),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
      setClaimPassword('');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ user: SafeUserAccount; token: string }>('/api/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, passcode: loginPasscode }),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
      setLoginPasscode('');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Invalid admin credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiFetch('/api/admin/movies', {
        method: 'POST',
        body: JSON.stringify({
          title: movieTitle,
          regionCategory: movieRegion,
          streamUrl: movieUrl,
          isDemoStream: movieUrl.includes('mux.dev'),
        }),
      });
      setMovieTitle('');
      setNotice('Movie added to PlaybeatDigital.world catalog.');
      onCatalogMutated();
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Failed to create movie.');
    }
  };

  const handleDeleteMovie = async (id: string) => {
    try {
      await apiFetch(`/api/admin/movies/${encodeURIComponent(id)}`, { method: 'DELETE' });
      onCatalogMutated();
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Failed to remove movie.');
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiFetch('/api/admin/channels', {
        method: 'POST',
        body: JSON.stringify({
          name: chName,
          countryCode: chCountry,
          category: chCategory,
          streamUrl: chUrl,
          isDemoStream: chUrl.includes('mux.dev'),
        }),
      });
      setChName('');
      setNotice('Authorized Live TV channel published.');
      onCatalogMutated();
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Failed to create channel.');
    }
  };

  const handleVerifyChannel = async (id: string) => {
    try {
      const res = await apiFetch<{ status: string; responseTimeMs: number }>(
        `/api/admin/channels/${encodeURIComponent(id)}/verify`,
        { method: 'POST' }
      );
      setNotice(`Channel ${id} verified: ${res.status} (${res.responseTimeMs}ms).`);
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleParseImport = async () => {
    if (!importPayload.trim()) return;
    setNotice(null);
    try {
      const report = await apiFetch<ChannelImportReport>('/api/admin/import', {
        method: 'POST',
        body: JSON.stringify({ format: importFormat, content: importPayload }),
      });
      setImportReport(report);
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Import parsing failed.');
    }
  };

  const handlePublishImport = async () => {
    if (!importReport) return;
    try {
      const res = await apiFetch<{ publishedCount: number }>('/api/admin/channels/publish', {
        method: 'POST',
        body: JSON.stringify({ records: importReport.records }),
      });
      setNotice(`Published ${res.publishedCount} verified channels into Live TV directory.`);
      setImportReport(null);
      setImportPayload('');
      onCatalogMutated();
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Publish failed.');
    }
  };

  const handleSavePlanPrice = async (tier: string) => {
    const draft = priceDrafts[tier];
    if (!draft) return;
    try {
      await apiFetch(`/api/admin/plans/${encodeURIComponent(tier)}`, {
        method: 'PUT',
        body: JSON.stringify({
          monthlyPrice: Number(draft.monthly),
          yearlyPrice: Number(draft.yearly),
        }),
      });
      setNotice(`Updated ${tier} pricing live across storefront.`);
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Price update failed.');
    }
  };

  const handleVerifyTransaction = async (txId: string, approve: boolean) => {
    try {
      await apiFetch(`/api/admin/transactions/${encodeURIComponent(txId)}/verify`, {
        method: 'POST',
        body: JSON.stringify({ approve }),
      });
      setNotice(approve ? 'USDT transfer confirmed and subscription activated.' : 'USDT transfer marked rejected.');
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Transaction verification failed.');
    }
  };

  const handleAddPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/promos', {
        method: 'POST',
        body: JSON.stringify({ code: promoCodeInput, discountPercent: Number(promoDiscountInput) }),
      });
      setPromoCodeInput('');
      setNotice('Promo code created.');
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Failed to add promo code.');
    }
  };

  const handleToggleAd = async (id: string) => {
    try {
      await apiFetch(`/api/admin/ads/${encodeURIComponent(id)}/toggle`, { method: 'POST' });
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Failed to toggle ad campaign.');
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      setNotice('User role updated.');
      loadAdminData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl rounded-2xl bg-[#0D1324] border border-white/10 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#080D1C]">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white font-display">
                Playbeat Digital World — Operations & Admin Console
              </h2>
              <p className="text-xs text-slate-400">
                Centralized governance across PlaybeatDigital.world, PlayBeatTV.buzz, PlayBeat.live & MagXTV.click
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close admin console"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Gate if not staff */}
        {!isAdminStaff ? (
          <div className="p-6 sm:p-10 max-w-md mx-auto w-full space-y-5">
            {adminConfigured === false ? (
              <form onSubmit={handleClaimAdmin} className="space-y-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-blue-400">First-Run Security Setup</p>
                  <h3 className="text-xl font-bold text-white font-display">Claim Super Admin Access</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Set the initial Super Admin password for this deployment. Once claimed, this setup screen locks permanently.
                  </p>
                </div>
                {authError && (
                  <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                    {authError}
                  </div>
                )}
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Admin Email</label>
                  <input
                    type="email"
                    required
                    value={claimEmail}
                    onChange={(e) => setClaimEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Admin Name</label>
                  <input
                    type="text"
                    required
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Super Admin Password (min 8 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    placeholder="Choose a strong admin password"
                    className="w-full px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 text-white text-sm font-semibold cursor-pointer"
                >
                  {busy ? 'Configuring...' : 'Create Super Admin Account'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-blue-400">Protected Staff Portal</p>
                  <h3 className="text-xl font-bold text-white font-display">Administrator Sign In</h3>
                  <p className="text-xs text-slate-400">
                    Authenticate with your claimed Super Admin password or configured server ADMIN_PASSCODE.
                  </p>
                </div>
                {authError && (
                  <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                    {authError}
                  </div>
                )}
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Staff Email</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Admin Password / Passcode</label>
                  <input
                    type="password"
                    required
                    value={loginPasscode}
                    onChange={(e) => setLoginPasscode(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
                >
                  {busy ? 'Verifying...' : 'Enter Operations Console'}
                </button>
              </form>
            )}
          </div>
        ) : (
          /* Authenticated Admin Workspace */
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Navigation Tabs */}
            <div className="px-6 py-3 border-b border-white/[0.08] flex items-center gap-2 overflow-x-auto no-scrollbar bg-[#090F20]">
              {[
                { id: 'overview' as const, label: 'Analytics & Ecosystem', icon: BarChart3 },
                { id: 'movies' as const, label: 'Movies & Series', icon: Film },
                { id: 'live' as const, label: 'Live TV, Sports & M3U', icon: Tv },
                { id: 'monetization' as const, label: 'Pricing, Promos & Ads', icon: CreditCard },
                { id: 'users' as const, label: 'Users, Roles & Audit', icon: Users },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {notice && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-blue-600/15 border border-blue-500/40 text-xs text-blue-200 flex items-center justify-between">
                <span>{notice}</span>
                <button onClick={() => setNotice(null)} className="text-slate-300 hover:text-white cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              {/* TAB 1: OVERVIEW */}
              {tab === 'overview' && overview && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: 'Active Viewers', value: overview.stats.activeViewers.toLocaleString() },
                      { label: 'Authorized Channels', value: `${overview.stats.onlineChannels} / ${overview.stats.totalChannels}` },
                      { label: 'VOD Titles', value: `${overview.stats.totalMovies} Movies · ${overview.stats.totalSeries} Series` },
                      { label: 'Total Revenue', value: `$${overview.stats.totalRevenue.toFixed(2)}` },
                    ].map((kpi) => (
                      <div key={kpi.label} className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08]">
                        <p className="text-xs text-slate-400">{kpi.label}</p>
                        <p className="text-xl font-bold text-white font-mono-tabular mt-1">{kpi.value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Multi-Platform Ecosystem Endpoints */}
                  <div className="rounded-xl bg-[#080D1C] border border-white/[0.08] p-4 space-y-3">
                    <h3 className="text-sm font-bold text-white">Unified Streaming Network Endpoints</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-[#0D1324] border border-white/[0.06]">
                        <p className="text-blue-400 font-semibold">PlaybeatDigital.world</p>
                        <p className="text-slate-400 mt-0.5">Primary Global OTT Storefront, Subscriptions & RBAC</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#0D1324] border border-white/[0.06]">
                        <p className="text-blue-400 font-semibold">PlayBeatTV.buzz</p>
                        <p className="text-slate-400 mt-0.5">api · stream · assets endpoints (Cloudflare R2/CDN ready)</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#0D1324] border border-white/[0.06]">
                        <p className="text-blue-400 font-semibold">PlayBeat.live & MagXTV.click</p>
                        <p className="text-slate-400 mt-0.5">Shared monitoring ledger & centralized live channel registry</p>
                      </div>
                    </div>
                  </div>

                  {/* API Services & Integrations — live status */}
                  <ApiServicesCard />

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-[#080D1C] border border-white/[0.08] p-4 space-y-2.5">
                      <h3 className="text-sm font-bold text-white">Recent Transactions</h3>
                      {overview.transactions.length === 0 ? (
                        <p className="text-xs text-slate-500">No subscription checkouts recorded yet.</p>
                      ) : (
                        overview.transactions.slice(0, 6).map((tx) => (
                          <div key={tx.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.04]">
                            <span className="text-slate-300 truncate">{tx.userEmail} · {tx.planTier}</span>
                            <span className="font-mono-tabular text-white">${tx.amount.toFixed(2)}</span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="rounded-xl bg-[#080D1C] border border-white/[0.08] p-4 space-y-2.5">
                      <h3 className="text-sm font-bold text-white">Recent Audit Trail</h3>
                      {overview.auditLogs.length === 0 ? (
                        <p className="text-xs text-slate-500">No administrative actions logged yet.</p>
                      ) : (
                        overview.auditLogs.slice(0, 6).map((log) => (
                          <div key={log.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.04]">
                            <span className="text-slate-300 truncate">{log.action} · {log.target}</span>
                            <span className="text-slate-500 shrink-0">{log.actorRole}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* TAB 2: MOVIES & SERIES */}
              {tab === 'movies' && (
                <div className="space-y-6">
                  <form onSubmit={handleCreateMovie} className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <Plus className="w-4 h-4 text-blue-400" />
                      Add Licensed Movie to Catalog
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        value={movieTitle}
                        onChange={(e) => setMovieTitle(e.target.value)}
                        placeholder="Movie title"
                        className="px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      />
                      <select
                        value={movieRegion}
                        onChange={(e) => setMovieRegion(e.target.value as MovieRegionCategory)}
                        className="px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      >
                        {[
                          'Hollywood',
                          'Bollywood',
                          'South Indian',
                          'Bengali Movies',
                          'Korean Movies',
                          'Chinese Movies',
                          'Turkish Movies',
                          'Pakistani Movies',
                          'International Cinema',
                        ].map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <input
                        type="url"
                        required
                        value={movieUrl}
                        onChange={(e) => setMovieUrl(e.target.value)}
                        placeholder="HLS/MP4 stream URL"
                        className="px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Publish Movie
                    </button>
                  </form>

                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-white">Published Movies ({movies.length})</h3>
                    <div className="divide-y divide-white/[0.06] rounded-xl bg-[#080D1C] border border-white/[0.08]">
                      {movies.map((m) => (
                        <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                          <div className="min-w-0">
                            <p className="text-white font-semibold truncate">{m.title}</p>
                            <p className="text-slate-400 truncate">
                              {m.regionCategory} · {m.releaseYear} · {m.requiredTier} · {m.rightsStatus}
                            </p>
                          </div>
                          <button
                            onClick={() => handleDeleteMovie(m.id)}
                            aria-label={`Delete ${m.title}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-white">Web Series ({series.length})</h3>
                    <div className="divide-y divide-white/[0.06] rounded-xl bg-[#080D1C] border border-white/[0.08]">
                      {series.map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                          <div>
                            <p className="text-white font-semibold">{s.title}</p>
                            <p className="text-slate-400">
                              {s.seasons.length} Season(s) · {s.language} · {s.requiredTier}
                            </p>
                          </div>
                          <span className="text-slate-500 font-mono-tabular">{s.id}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: LIVE TV, SPORTS & M3U IMPORTER */}
              {tab === 'live' && (
                <div className="space-y-6">
                  {/* Add single Live Channel */}
                  <form onSubmit={handleCreateChannel} className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3">
                    <h3 className="text-sm font-bold text-white">Add Authorized Live TV Channel</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={chName}
                        onChange={(e) => setChName(e.target.value)}
                        placeholder="Channel name"
                        className="px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      />
                      <input
                        type="text"
                        required
                        maxLength={2}
                        value={chCountry}
                        onChange={(e) => setChCountry(e.target.value.toUpperCase())}
                        placeholder="Country (US, GB, BD...)"
                        className="px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      />
                      <select
                        value={chCategory}
                        onChange={(e) => setChCategory(e.target.value)}
                        className="px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      >
                        {['News', 'Sports', 'Entertainment', 'Movies', 'Kids', 'International'].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        type="url"
                        required
                        value={chUrl}
                        onChange={(e) => setChUrl(e.target.value)}
                        placeholder="HLS stream URL"
                        className="px-3 py-2 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Add Channel
                    </button>
                  </form>

                  {/* M3U / JSON Bulk Importer */}
                  <div className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Upload className="w-4 h-4 text-blue-400" />
                        Authorized M3U / M3U8 / JSON Channel Importer
                      </h3>
                      <div className="flex items-center gap-1.5">
                        {(['m3u', 'json'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            onClick={() => setImportFormat(fmt)}
                            className={`px-3 py-1 rounded text-xs uppercase font-medium cursor-pointer ${
                              importFormat === fmt ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-400'
                            }`}
                          >
                            {fmt}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={importPayload}
                      onChange={(e) => setImportPayload(e.target.value)}
                      placeholder={
                        importFormat === 'm3u'
                          ? '#EXTM3U\n#EXTINF:-1 tvg-country="GB" group-title="News",Authorized World News HD\nhttps://example.com/stream.m3u8'
                          : '[{"name":"Authorized Cinema HD","country":"US","category":"Movies","streamUrl":"https://example.com/live.m3u8"}]'
                      }
                      className="w-full p-3 rounded-lg bg-[#060913] border border-white/10 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-blue-500"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleParseImport}
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Validate & Deduplicate Playlist
                      </button>
                      {importReport && importReport.validCount > 0 && (
                        <button
                          onClick={handlePublishImport}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Publish {importReport.validCount} Valid Channels
                        </button>
                      )}
                    </div>
                    {importReport && (
                      <p className="text-xs text-slate-300 font-mono-tabular">
                        Scanned {importReport.totalRecords} · Valid: {importReport.validCount} · Duplicates: {importReport.duplicateCount} · Invalid: {importReport.invalidCount}
                      </p>
                    )}
                  </div>

                  {/* Active Channel Health Monitor */}
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-white">
                      Active Channels ({channels.length}) & Live Sports ({sports.length})
                    </h3>
                    <div className="divide-y divide-white/[0.06] rounded-xl bg-[#080D1C] border border-white/[0.08] max-h-64 overflow-y-auto">
                      {channels.slice(0, 15).map((ch) => (
                        <div key={ch.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="text-white font-semibold truncate">{ch.name}</p>
                            <p className="text-slate-400 truncate">
                              {ch.country} · {ch.category} · {ch.streamHealth} ({ch.responseTimeMs}ms)
                            </p>
                          </div>
                          <button
                            onClick={() => handleVerifyChannel(ch.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-blue-600 text-white text-[11px] cursor-pointer shrink-0"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Check
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: MONETIZATION, PRICING, PROMOS & ADS */}
              {tab === 'monetization' && overview && (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-white">Editable Subscription Tier Pricing (Super Admin)</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {overview.plans.map((p) => (
                        <div key={p.tier} className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3">
                          <p className="text-sm font-bold text-white">{p.name}</p>
                          <div className="space-y-2 text-xs">
                            <label className="block text-slate-400">
                              Monthly ($ USD)
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={priceDrafts[p.tier]?.monthly ?? p.monthlyPrice}
                                onChange={(e) =>
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [p.tier]: { ...prev[p.tier], monthly: e.target.value },
                                  }))
                                }
                                className="mt-1 w-full px-2.5 py-1.5 rounded bg-[#060913] border border-white/10 text-white font-mono-tabular"
                              />
                            </label>
                            <label className="block text-slate-400">
                              Yearly ($ USD)
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={priceDrafts[p.tier]?.yearly ?? p.yearlyPrice}
                                onChange={(e) =>
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [p.tier]: { ...prev[p.tier], yearly: e.target.value },
                                  }))
                                }
                                className="mt-1 w-full px-2.5 py-1.5 rounded bg-[#060913] border border-white/10 text-white font-mono-tabular"
                              />
                            </label>
                          </div>
                          <button
                            onClick={() => handleSavePlanPrice(p.tier)}
                            className="w-full py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                          >
                            Save Pricing
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Pending / Recent USDT TRC20 Payments */}
                  <div className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3">
                    <h3 className="text-sm font-bold text-white">
                      USDT (Tron TRC20) Payment Verification Queue ({overview.transactions.length})
                    </h3>
                    {overview.transactions.length === 0 ? (
                      <p className="text-xs text-slate-500">No USDT or subscription checkout transactions yet.</p>
                    ) : (
                      <div className="divide-y divide-white/[0.06]">
                        {overview.transactions.map((tx) => (
                          <div key={tx.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                            <div className="min-w-0">
                              <p className="text-white font-semibold truncate">
                                {tx.userEmail} · {tx.planTier} ({tx.billingCycle}) ·{' '}
                                <span className="font-mono-tabular">{tx.amount.toFixed(2)} {tx.currency}</span>
                              </p>
                              <p className="text-slate-400 truncate font-mono-tabular">
                                Status: {tx.status}
                                {tx.txHash ? ` · TxID: ${tx.txHash}` : ` · ${tx.id}`}
                              </p>
                            </div>
                            {tx.status === 'PENDING' ? (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  onClick={() => handleVerifyTransaction(tx.id, true)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Confirm & Activate
                                </button>
                                <button
                                  onClick={() => handleVerifyTransaction(tx.id, false)}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-xs font-semibold cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-slate-400 shrink-0">{tx.status}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3">
                      <h3 className="text-sm font-bold text-white">Promo & Discount Codes</h3>
                      <form onSubmit={handleAddPromo} className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={promoCodeInput}
                          onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                          placeholder="CODE (e.g. LAUNCH30)"
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                        />
                        <input
                          type="number"
                          min="5"
                          max="90"
                          value={promoDiscountInput}
                          onChange={(e) => setPromoDiscountInput(e.target.value)}
                          className="w-20 px-2 py-1.5 rounded-lg bg-[#060913] border border-white/10 text-xs text-white font-mono-tabular"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Add
                        </button>
                      </form>
                      <div className="space-y-1.5 text-xs">
                        {overview.promoCodes.map((pr) => (
                          <div key={pr.code} className="flex items-center justify-between py-1.5 border-b border-white/[0.04]">
                            <span className="font-mono-tabular text-white font-semibold">{pr.code}</span>
                            <span className="text-slate-400">
                              {pr.discountPercent}% off · Used {pr.usageCount}x
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-[#080D1C] border border-white/[0.08] space-y-3">
                      <h3 className="text-sm font-bold text-white">Free-Tier Ad Campaigns</h3>
                      <div className="space-y-2 text-xs">
                        {overview.ads.map((ad) => (
                          <div key={ad.id} className="flex items-center justify-between p-2.5 rounded-lg bg-[#0D1324] border border-white/[0.06]">
                            <div>
                              <p className="text-white font-semibold">{ad.title}</p>
                              <p className="text-slate-400">
                                {ad.placement} · {ad.impressions.toLocaleString()} impressions
                              </p>
                            </div>
                            <button
                              onClick={() => handleToggleAd(ad.id)}
                              className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                                ad.active ? 'bg-blue-600 text-white' : 'bg-white/10 text-slate-400'
                              }`}
                            >
                              {ad.active ? 'Active' : 'Paused'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: USERS & RBAC ROLES */}
              {tab === 'users' && overview && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-white">
                    Registered Users & Role-Based Access Control ({overview.users.length})
                  </h3>
                  <div className="divide-y divide-white/[0.06] rounded-xl bg-[#080D1C] border border-white/[0.08]">
                    {overview.users.map((u) => (
                      <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div>
                          <p className="text-white font-semibold">{u.name}</p>
                          <p className="text-slate-400">
                            {u.email} · {u.subscriptionTier} Plan
                          </p>
                        </div>
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          aria-label={`Role for ${u.email}`}
                          className="px-3 py-1.5 rounded-lg bg-[#060913] border border-white/10 text-xs text-white"
                        >
                          {(['customer', 'super_admin', 'content_manager', 'moderator', 'customer_support'] as UserRole[]).map(
                            (r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================
   API Services & Integrations — live status card
   Reads /api/health (public) and surfaces each backend
   service readiness in the dashboard Overview tab.
   ========================================== */

interface HealthEcosystem {
  main: string;
  companionApi: string;
  companionStream: string;
  companionAssets: string;
  cloudflareR2Ready: boolean;
  mongodbReady: boolean;
  googleOAuthReady: boolean;
  adsTxtReady: boolean;
}

interface HealthPayload {
  status: string;
  platform: string;
  ecosystem: HealthEcosystem;
  database?: { configured: boolean; connected: boolean; engine?: string; latencyMs?: number; error?: string };
  timestamp: string;
}

interface R2ProbeResult {
  configured: boolean;
  state: 'active' | 'pending_activation' | 'invalid_credentials' | 'unreachable' | 'error' | 'not_configured';
  detail?: string;
  buckets?: string[];
}

function ApiServicesCard() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [r2, setR2] = useState<R2ProbeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    apiFetch<HealthPayload>('/api/health')
      .then((h) => alive && setHealth(h))
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'API unreachable'));
    apiFetch<R2ProbeResult>('/api/health/r2')
      .then((p) => alive && setR2(p))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const eco = health?.ecosystem;
  type Tone = 'ok' | 'warn' | 'bad' | 'idle';
  type Service = { label: string; ready: boolean | null; note: string; badge: string; tone: Tone };

  const r2Row: Service = (() => {
    const configured = eco ? eco.cloudflareR2Ready : false;
    if (!configured) return { label: 'Cloudflare R2 Storage', ready: false, note: 'R2_ENDPOINT + R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY secrets', badge: 'NOT CONFIGURED', tone: 'warn' as Tone };
    const s = r2?.state;
    if (!s) return { label: 'Cloudflare R2 Storage', ready: null, note: 'probing S3 endpoint…', badge: '—', tone: 'idle' as Tone };
    if (s === 'active') return { label: 'Cloudflare R2 Storage', ready: true, note: r2?.buckets?.length ? `live bucket API · ${r2.buckets.length} bucket(s)` : 'live bucket API verified', badge: 'ENABLED', tone: 'ok' as Tone };
    if (s === 'pending_activation') return { label: 'Cloudflare R2 Storage', ready: false, note: r2?.detail || 'activate R2 in the Cloudflare dashboard (one-time)', badge: 'PENDING ACTIVATION', tone: 'warn' as Tone };
    if (s === 'invalid_credentials') return { label: 'Cloudflare R2 Storage', ready: false, note: r2?.detail || 'S3 credentials rejected', badge: 'CREDENTIALS REJECTED', tone: 'bad' as Tone };
    if (s === 'unreachable') return { label: 'Cloudflare R2 Storage', ready: false, note: r2?.detail || 'S3 endpoint unreachable', badge: 'UNREACHABLE', tone: 'bad' as Tone };
    return { label: 'Cloudflare R2 Storage', ready: false, note: r2?.detail || 'probe error', badge: 'ERROR', tone: 'bad' as Tone };
  })();

  const dbRow: Service = (() => {
    const d = health?.database;
    const label = 'Production Database (Neon Postgres)';
    if (!d) return { label, ready: null, note: 'probing…', badge: '—', tone: 'idle' as Tone };
    if (!d.configured) return { label, ready: false, note: 'DATABASE_URL — Neon pooled connection string', badge: 'NOT CONFIGURED', tone: 'warn' as Tone };
    if (d.connected) return { label, ready: true, note: d.latencyMs != null ? `SELECT 1 ok · ${d.latencyMs}ms · pb_platform_state` : 'SELECT 1 ok · pb_platform_state', badge: 'LIVE', tone: 'ok' as Tone };
    return { label, ready: false, note: d.error || 'connection failed', badge: 'DB ERROR', tone: 'bad' as Tone };
  })();

  const services: Service[] = [
    { label: 'REST API Server', ready: health ? health.status === 'ok' : null, note: '/api/* routes (auth, catalog, transactions, admin)', badge: 'ENABLED', tone: 'ok' },
    dbRow,
    { label: 'Google OAuth Sign-In', ready: eco ? eco.googleOAuthReady : null, note: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET secrets', badge: 'ENABLED', tone: 'ok' },
    r2Row,
    { label: 'MongoDB Persistence', ready: eco ? eco.mongodbReady : null, note: 'MONGODB_URI secret (falls back to in-memory store)', badge: 'NOT CONFIGURED', tone: 'warn' },
    { label: 'ads.txt', ready: eco ? eco.adsTxtReady : null, note: 'Monetization authorization file served', badge: 'ENABLED', tone: 'ok' },
  ];
  // derive badge/tone from readiness for the env-flag rows (R2 and DB rows are explicit)
  for (const row of services) {
    if (row === r2Row || row === dbRow) continue;
    if (row.ready === false) {
      row.badge = 'NOT CONFIGURED';
      row.tone = 'warn';
    } else if (row.ready === null) {
      row.badge = '—';
      row.tone = 'idle';
    }
  }

  const toneClass: Record<Tone, string> = {
    ok: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
    warn: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
    bad: 'text-rose-300 border-rose-500/30 bg-rose-500/10',
    idle: 'text-slate-400 border-white/10 bg-white/[0.04]',
  };
  const dotClass: Record<Tone, string> = {
    ok: 'bg-emerald-400',
    warn: 'bg-amber-400',
    bad: 'bg-rose-400',
    idle: 'bg-slate-600',
  };

  return (
    <div className="rounded-xl bg-[#080D1C] border border-white/[0.08] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white">API Services & Integrations</h3>
        <span className="text-[10px] text-slate-500 font-mono-tabular">
          {health ? `live · ${new Date(health.timestamp).toLocaleTimeString()}` : error ? 'offline' : 'checking…'}
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
        {services.map((s) => (
          <div key={s.label} className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[#0D1324] border border-white/[0.06]">
            <span aria-hidden className={`h-2 w-2 rounded-full shrink-0 ${dotClass[s.tone]}`} />
            <div className="min-w-0">
              <p className="text-white font-semibold truncate">{s.label}</p>
              <p className="text-slate-500 truncate">{s.note}</p>
            </div>
            <span className={`ml-auto shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${toneClass[s.tone]}`}>
              {s.badge}
            </span>
          </div>
        ))}
        {eco && (
          <div className="p-2.5 rounded-lg bg-[#0D1324] border border-white/[0.06] md:col-span-2">
            <p className="text-slate-400">
              Companion endpoints: <span className="text-blue-300">{eco.companionApi}</span> ·{' '}
              <span className="text-blue-300">{eco.companionStream}</span> ·{' '}
              <span className="text-blue-300">{eco.companionAssets}</span>
            </p>
          </div>
        )}
      </div>
      {r2?.state === 'pending_activation' && (
        <p className="text-[11px] text-amber-300/80">
          R2 one-time activation: dash.cloudflare.com → R2 → “Activate R2” (requires a billing method on file). This card turns green automatically once active.
        </p>
      )}
      {error && <p className="text-[11px] text-amber-300/80">API service unreachable: {error}</p>}
    </div>
  );
}
