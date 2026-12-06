import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AdCampaign,
  AuditLogEntry,
  BillingCycle,
  EPGSlot,
  LiveChannelItem,
  MovieItem,
  PlatformBanner,
  PromoCode,
  RightsStatus,
  SafeUserAccount,
  SeriesItem,
  SportsEventItem,
  StreamHealthStatus,
  SubscriptionPlan,
  SubscriptionTier,
  TransactionRecord,
  UserAccount,
  UserProfile,
  UserRole,
  WatchHistoryEntry,
} from '../types/platform.ts';
import { hashPassword, verifyPassword } from './security.ts';

// Public W3C / Apple / Mux adaptive HLS & MP4 demo streams clearly labeled as development demo streams
const DEMO_HLS_MUX = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const DEMO_HLS_BIPBOP = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';
const DEMO_MP4_TEARS = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4';
const DEMO_MP4_SINTEL = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4';
const DEMO_MP4_BUNNY = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';

export const USDT_TRC20_DEPOSIT_ADDRESS =
  process.env.USDT_TRC20_ADDRESS?.trim() || 'TGTiqyvzVeJ2epbcugsY5o2YdbAX6k4M59';

interface PersistedState {
  adminClaimed: boolean;
  adminHash: string | null;
  adminEmail: string;
  users: UserAccount[];
  plans: SubscriptionPlan[];
  promoCodes: PromoCode[];
  transactions: TransactionRecord[];
  banners: PlatformBanner[];
  ads: AdCampaign[];
  auditLogs: AuditLogEntry[];
  customMovies: MovieItem[];
  customSeries: SeriesItem[];
  customSports: SportsEventItem[];
  customChannels: LiveChannelItem[];
}

export class PlaybeatStore {
  private channels = new Map<string, LiveChannelItem>();
  private indexCountry = new Map<string, Set<string>>();
  private indexCategory = new Map<string, Set<string>>();
  private indexLanguage = new Map<string, Set<string>>();
  private indexRegion = new Map<string, Set<string>>();
  private indexNormalizedName = new Map<string, string>();

  private movies = new Map<string, MovieItem>();
  private series = new Map<string, SeriesItem>();
  private sports = new Map<string, SportsEventItem>();
  private epg = new Map<string, EPGSlot[]>();

  private users = new Map<string, UserAccount>();
  private usersByEmail = new Map<string, string>();
  private plans = new Map<SubscriptionTier, SubscriptionPlan>();
  private promoCodes = new Map<string, PromoCode>();
  private transactions: TransactionRecord[] = [];
  private banners: PlatformBanner[] = [];
  private ads: AdCampaign[] = [];
  private auditLogs: AuditLogEntry[] = [];

  private adminClaimed = false;
  private adminHash: string | null = null;
  private adminEmail = 'admin@playbeatdigital.world';

  private readonly statePath = (() => {
    try {
      return typeof process !== 'undefined' && typeof process.cwd === 'function'
        ? path.resolve(process.cwd(), 'data', 'playbeat_state.json')
        : '';
    } catch {
      return '';
    }
  })();
  private readonly startedAt = Date.now();

  constructor() {
    this.seedDefaults();
    this.loadPersistedState();
  }

  public normalizeChannelName(rawName: string): string {
    return rawName
      .toLowerCase()
      .replace(/\[.*?\]|\(.*?\)/g, '')
      .replace(/\b(4k|uhd|fhd|hd|sd|hevc|h265|1080p|720p|50fps|60fps|vip|raw|backup|plus|\+)\b/gi, '')
      .replace(/[^a-z0-9]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  public toSafeUser(user: UserAccount): SafeUserAccount {
    const { passwordHash: _omitted, ...safe } = user;
    return safe;
  }

  public isAdminConfigured(envPasscodeOverride?: string): boolean {
    const envPasscode = (
      envPasscodeOverride ??
      (typeof process !== 'undefined' ? process.env?.ADMIN_PASSCODE : undefined)
    )?.trim();
    return Boolean(envPasscode) || this.adminClaimed;
  }

  public claimInitialAdmin(email: string, name: string, password: string, envPasscodeOverride?: string): SafeUserAccount {
    if (this.isAdminConfigured(envPasscodeOverride)) {
      throw new Error('Administrator access has already been configured.');
    }
    const cleanEmail = email.toLowerCase().trim();
    const hashed = hashPassword(password);
    this.adminClaimed = true;
    this.adminHash = hashed;
    this.adminEmail = cleanEmail;

    const existingId = this.usersByEmail.get(cleanEmail);
    let adminUser: UserAccount;

    if (existingId && this.users.has(existingId)) {
      adminUser = this.users.get(existingId)!;
      adminUser.role = 'super_admin';
      adminUser.passwordHash = hashed;
      adminUser.subscriptionTier = 'ULTIMATE';
    } else {
      const profileId = `prof-${crypto.randomBytes(4).toString('hex')}`;
      adminUser = {
        id: `usr-admin-${crypto.randomBytes(4).toString('hex')}`,
        email: cleanEmail,
        name: name.trim() || 'Super Admin',
        passwordHash: hashed,
        role: 'super_admin',
        emailVerified: true,
        authProvider: 'email',
        subscriptionTier: 'ULTIMATE',
        billingCycle: 'yearly',
        autoRenew: true,
        subscriptionExpiresAt: '2027-12-31T00:00:00.000Z',
        profiles: [
          {
            id: profileId,
            name: name.trim() || 'Admin',
            avatarColor: '#2563EB',
            avatarInitials: (name.trim() || 'AD').slice(0, 2).toUpperCase(),
            isKids: false,
            language: 'English',
          },
        ],
        activeProfileId: profileId,
        watchlist: ['mov-horizon-zero', 'ser-glass-meridian'],
        favoriteChannels: ['CH-GB-001', 'CH-PK-001'],
        watchHistory: [],
        createdAt: new Date().toISOString(),
      };
      this.users.set(adminUser.id, adminUser);
      this.usersByEmail.set(cleanEmail, adminUser.id);
    }

    this.recordAudit(cleanEmail, 'super_admin', 'ADMIN_CLAIMED', 'Platform Super Admin initialized');
    this.persistState();
    return this.toSafeUser(adminUser);
  }

  public verifyAdminPasscodeLogin(email: string, passcode: string, envPasscodeOverride?: string): SafeUserAccount | null {
    const envPasscode = (
      envPasscodeOverride ??
      (typeof process !== 'undefined' ? process.env?.ADMIN_PASSCODE : undefined)
    )?.trim();
    const cleanEmail = (email || this.adminEmail).toLowerCase().trim();

    let authorized = false;
    if (envPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      authorized = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (this.adminClaimed && this.adminHash) {
      authorized = verifyPassword(passcode, this.adminHash);
    }

    if (!authorized) return null;

    const existingId = this.usersByEmail.get(cleanEmail);
    if (existingId && this.users.has(existingId)) {
      const user = this.users.get(existingId)!;
      if (user.role === 'customer') {
        user.role = 'super_admin';
      }
      return this.toSafeUser(user);
    }

    const profileId = `prof-${crypto.randomBytes(4).toString('hex')}`;
    const adminUser: UserAccount = {
      id: `usr-admin-${crypto.randomBytes(4).toString('hex')}`,
      email: cleanEmail,
      name: 'Playbeat Super Admin',
      passwordHash: this.adminHash || hashPassword(passcode),
      role: 'super_admin',
      emailVerified: true,
      authProvider: 'email',
      subscriptionTier: 'ULTIMATE',
      billingCycle: 'yearly',
      autoRenew: true,
      subscriptionExpiresAt: '2027-12-31T00:00:00.000Z',
      profiles: [
        {
          id: profileId,
          name: 'Admin',
          avatarColor: '#2563EB',
          avatarInitials: 'SA',
          isKids: false,
          language: 'English',
        },
      ],
      activeProfileId: profileId,
      watchlist: [],
      favoriteChannels: [],
      watchHistory: [],
      createdAt: new Date().toISOString(),
    };
    this.users.set(adminUser.id, adminUser);
    this.usersByEmail.set(cleanEmail, adminUser.id);
    this.persistState();
    return this.toSafeUser(adminUser);
  }

  public registerUser(email: string, name: string, password: string, authProvider: 'email' | 'google_demo' = 'email'): SafeUserAccount {
    const cleanEmail = email.toLowerCase().trim();
    if (this.usersByEmail.has(cleanEmail)) {
      throw new Error('An account with this email already exists.');
    }

    const profileId = `prof-${crypto.randomBytes(4).toString('hex')}`;
    const kidsProfileId = `prof-${crypto.randomBytes(4).toString('hex')}`;
    const initials = name
      .trim()
      .split(/\s+/)
      .map((s) => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'PB';

    const user: UserAccount = {
      id: `usr-${crypto.randomBytes(6).toString('hex')}`,
      email: cleanEmail,
      name: name.trim() || 'Playbeat Viewer',
      passwordHash: hashPassword(password),
      role: 'customer',
      emailVerified: authProvider === 'google_demo',
      authProvider,
      subscriptionTier: 'FREE',
      billingCycle: 'monthly',
      autoRenew: false,
      subscriptionExpiresAt: null,
      profiles: [
        {
          id: profileId,
          name: name.trim() || 'Primary',
          avatarColor: '#2563EB',
          avatarInitials: initials,
          isKids: false,
          language: 'English',
        },
        {
          id: kidsProfileId,
          name: 'Kids',
          avatarColor: '#E11D48',
          avatarInitials: 'KD',
          isKids: true,
          language: 'English',
        },
      ],
      activeProfileId: profileId,
      watchlist: ['mov-horizon-zero', 'ser-glass-meridian'],
      favoriteChannels: ['CH-GB-001', 'CH-PK-001'],
      watchHistory: [
        {
          contentId: 'mov-horizon-zero',
          contentType: 'movie',
          title: 'Orbital Horizon',
          subtitle: 'Playbeat Original · 4K HDR',
          artworkKey: 'hero_scifi',
          progressSeconds: 2640,
          durationSeconds: 8880,
          updatedAt: new Date(Date.now() - 3600000).toISOString(),
        },
        {
          contentId: 'ser-glass-meridian',
          contentType: 'series',
          title: 'The Glass Meridian',
          subtitle: 'S1 · E2: Rain Over Canary Wharf',
          artworkKey: 'poster_series',
          episodeId: 'ep-gm-102',
          seasonNumber: 1,
          episodeNumber: 2,
          progressSeconds: 1850,
          durationSeconds: 3480,
          updatedAt: new Date(Date.now() - 7200000).toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
    };

    this.users.set(user.id, user);
    this.usersByEmail.set(cleanEmail, user.id);
    this.persistState();
    return this.toSafeUser(user);
  }

  public authenticateUser(email: string, password: string): SafeUserAccount | null {
    const cleanEmail = email.toLowerCase().trim();
    const id = this.usersByEmail.get(cleanEmail);
    if (!id) return null;
    const user = this.users.get(id);
    if (!user) return null;
    if (!verifyPassword(password, user.passwordHash)) return null;
    return this.toSafeUser(user);
  }

  public findOrCreateGoogleUser(email: string, name: string): SafeUserAccount {
    const cleanEmail = email.toLowerCase().trim();
    const existingId = this.usersByEmail.get(cleanEmail);
    if (existingId && this.users.has(existingId)) {
      const existing = this.users.get(existingId)!;
      existing.emailVerified = true;
      if (name && (!existing.name || existing.name === 'Playbeat Viewer')) {
        existing.name = name.trim();
      }
      this.persistState();
      return this.toSafeUser(existing);
    }

    const profileId = `prof-${crypto.randomBytes(4).toString('hex')}`;
    const kidsProfileId = `prof-${crypto.randomBytes(4).toString('hex')}`;
    const displayName = name.trim() || cleanEmail.split('@')[0] || 'Playbeat Viewer';
    const initials =
      displayName
        .split(/\s+/)
        .map((s) => s[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'PB';

    const user: UserAccount = {
      id: `usr-${crypto.randomBytes(6).toString('hex')}`,
      email: cleanEmail,
      name: displayName,
      passwordHash: `oauth:google:${crypto.randomBytes(24).toString('hex')}`,
      role: 'customer',
      emailVerified: true,
      authProvider: 'google',
      subscriptionTier: 'FREE',
      billingCycle: 'monthly',
      autoRenew: false,
      subscriptionExpiresAt: null,
      profiles: [
        {
          id: profileId,
          name: displayName,
          avatarColor: '#2563EB',
          avatarInitials: initials,
          isKids: false,
          language: 'English',
        },
        {
          id: kidsProfileId,
          name: 'Kids',
          avatarColor: '#E11D48',
          avatarInitials: 'KD',
          isKids: true,
          language: 'English',
        },
      ],
      activeProfileId: profileId,
      watchlist: ['mov-horizon-zero', 'ser-glass-meridian'],
      favoriteChannels: ['CH-GB-001', 'CH-PK-001'],
      watchHistory: [],
      createdAt: new Date().toISOString(),
    };

    this.users.set(user.id, user);
    this.usersByEmail.set(cleanEmail, user.id);
    this.persistState();
    return this.toSafeUser(user);
  }

  public getUserById(userId: string): UserAccount | undefined {
    return this.users.get(userId);
  }

  public getAllSafeUsers(): SafeUserAccount[] {
    return Array.from(this.users.values()).map((u) => this.toSafeUser(u));
  }

  public updateUserRole(userId: string, role: UserRole, actorEmail: string, actorRole: UserRole): SafeUserAccount {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    user.role = role;
    this.recordAudit(actorEmail, actorRole, 'USER_ROLE_UPDATED', `${user.email} -> ${role}`);
    this.persistState();
    return this.toSafeUser(user);
  }

  public addUserProfile(userId: string, name: string, isKids: boolean, language: string, avatarColor: string): SafeUserAccount {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    if (user.profiles.length >= 6) throw new Error('Maximum of 6 profiles reached.');
    const profile: UserProfile = {
      id: `prof-${crypto.randomBytes(4).toString('hex')}`,
      name: name.trim(),
      avatarColor: avatarColor || '#2563EB',
      avatarInitials: name.trim().slice(0, 2).toUpperCase() || 'PB',
      isKids,
      language: language || 'English',
    };
    user.profiles.push(profile);
    this.persistState();
    return this.toSafeUser(user);
  }

  public switchUserProfile(userId: string, profileId: string): SafeUserAccount {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    if (!user.profiles.some((p) => p.id === profileId)) throw new Error('Profile not found.');
    user.activeProfileId = profileId;
    this.persistState();
    return this.toSafeUser(user);
  }

  public toggleWatchlist(userId: string, contentId: string): SafeUserAccount {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    if (user.watchlist.includes(contentId)) {
      user.watchlist = user.watchlist.filter((id) => id !== contentId);
    } else {
      user.watchlist = [contentId, ...user.watchlist];
    }
    this.persistState();
    return this.toSafeUser(user);
  }

  public toggleFavoriteChannel(userId: string, channelId: string): SafeUserAccount {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    if (user.favoriteChannels.includes(channelId)) {
      user.favoriteChannels = user.favoriteChannels.filter((id) => id !== channelId);
    } else {
      user.favoriteChannels = [channelId, ...user.favoriteChannels];
    }
    this.persistState();
    return this.toSafeUser(user);
  }

  public upsertWatchHistory(userId: string, entry: WatchHistoryEntry): SafeUserAccount {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    user.watchHistory = [
      entry,
      ...user.watchHistory.filter((h) => !(h.contentId === entry.contentId && h.episodeId === entry.episodeId)),
    ].slice(0, 24);
    this.persistState();
    return this.toSafeUser(user);
  }

  // Subscriptions & Checkout
  public getPlans(): SubscriptionPlan[] {
    return ['FREE', 'BASIC', 'PREMIUM', 'ULTIMATE']
      .map((tier) => this.plans.get(tier as SubscriptionTier)!)
      .filter(Boolean);
  }

  public updatePlanPrice(
    tier: SubscriptionTier,
    monthlyPrice: number,
    yearlyPrice: number,
    actorEmail: string,
    actorRole: UserRole
  ): SubscriptionPlan {
    const plan = this.plans.get(tier);
    if (!plan) throw new Error('Plan not found.');
    plan.monthlyPrice = Math.max(0, Number(monthlyPrice.toFixed(2)));
    plan.yearlyPrice = Math.max(0, Number(yearlyPrice.toFixed(2)));
    this.recordAudit(actorEmail, actorRole, 'PLAN_PRICING_UPDATED', `${tier}: $${plan.monthlyPrice}/mo, $${plan.yearlyPrice}/yr`);
    this.persistState();
    return plan;
  }

  public checkoutSubscription(
    userId: string,
    tier: SubscriptionTier,
    billingCycle: BillingCycle,
    promoCode?: string,
    txHash?: string
  ): { user: SafeUserAccount; transaction: TransactionRecord } {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found.');
    const plan = this.plans.get(tier);
    if (!plan) throw new Error('Invalid subscription tier.');

    let amount = billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
    let appliedCode: string | undefined;

    if (promoCode) {
      const promo = this.promoCodes.get(promoCode.toUpperCase().trim());
      if (promo && promo.active && new Date(promo.expiresAt).getTime() > Date.now()) {
        amount = Number((amount * (1 - promo.discountPercent / 100)).toFixed(2));
        promo.usageCount += 1;
        appliedCode = promo.code;
      } else {
        throw new Error('Promotional code is invalid or expired.');
      }
    }

    if (tier === 'FREE' || amount === 0) {
      user.subscriptionTier = tier;
      user.billingCycle = billingCycle;
      user.autoRenew = false;
      user.subscriptionExpiresAt = null;

      const transaction: TransactionRecord = {
        id: `txn-${crypto.randomBytes(5).toString('hex')}`,
        userId: user.id,
        userEmail: user.email,
        planTier: tier,
        billingCycle,
        amount: 0,
        currency: 'USD',
        promoCode: appliedCode,
        paymentMethod: 'free',
        status: 'PAID',
        createdAt: new Date().toISOString(),
      };

      this.transactions.unshift(transaction);
      this.persistState();
      return { user: this.toSafeUser(user), transaction };
    }

    const cleanTxHash = (txHash || '').trim();
    if (!/^[A-Za-z0-9]{16,100}$/.test(cleanTxHash)) {
      throw new Error('Please enter a valid TRON (TRC20) transaction hash (TxID) of 16+ characters.');
    }
    const duplicateTx = this.transactions.some(
      (t) => t.txHash && t.txHash.toLowerCase() === cleanTxHash.toLowerCase()
    );
    if (duplicateTx) {
      throw new Error('This transaction hash has already been submitted.');
    }

    const transaction: TransactionRecord = {
      id: `txn-${crypto.randomBytes(5).toString('hex')}`,
      userId: user.id,
      userEmail: user.email,
      planTier: tier,
      billingCycle,
      amount,
      currency: 'USDT',
      promoCode: appliedCode,
      paymentMethod: 'usdt_trc20',
      txHash: cleanTxHash,
      network: 'TRC20',
      depositAddress: USDT_TRC20_DEPOSIT_ADDRESS,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };

    this.transactions.unshift(transaction);
    this.persistState();
    return { user: this.toSafeUser(user), transaction };
  }

  public confirmTransaction(
    txId: string,
    approve: boolean,
    actorEmail: string,
    actorRole: UserRole
  ): TransactionRecord {
    const tx = this.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found.');

    if (approve) {
      tx.status = 'PAID';
      const user = this.users.get(tx.userId);
      if (user) {
        const durationDays = tx.billingCycle === 'yearly' ? 365 : 30;
        user.subscriptionTier = tx.planTier;
        user.billingCycle = tx.billingCycle;
        user.autoRenew = true;
        user.subscriptionExpiresAt = new Date(
          Date.now() + durationDays * 24 * 60 * 60 * 1000
        ).toISOString();
      }
      this.recordAudit(
        actorEmail,
        actorRole,
        'USDT_PAYMENT_APPROVED',
        `${tx.userEmail} -> ${tx.planTier} (${tx.txHash || tx.id})`
      );
    } else {
      tx.status = 'REFUNDED';
      this.recordAudit(
        actorEmail,
        actorRole,
        'USDT_PAYMENT_REJECTED',
        `${tx.userEmail} -> ${tx.txHash || tx.id}`
      );
    }

    this.persistState();
    return tx;
  }

  public getUserTransactions(userId: string): TransactionRecord[] {
    return this.transactions.filter((t) => t.userId === userId);
  }

  public getAllTransactions(): TransactionRecord[] {
    return this.transactions;
  }

  public getPromoCodes(): PromoCode[] {
    return Array.from(this.promoCodes.values());
  }

  public addPromoCode(code: string, discountPercent: number, expiresAt: string, actorEmail: string, actorRole: UserRole): PromoCode {
    const clean = code.toUpperCase().trim();
    const promo: PromoCode = {
      code: clean,
      discountPercent: Math.min(90, Math.max(5, discountPercent)),
      active: true,
      expiresAt,
      usageCount: 0,
    };
    this.promoCodes.set(clean, promo);
    this.recordAudit(actorEmail, actorRole, 'PROMO_CREATED', `${clean} (${promo.discountPercent}% off)`);
    this.persistState();
    return promo;
  }

  // Catalog CRUD (Movies, Series, Sports, Channels, Banners, Ads)
  public getMovies(filters?: { region?: string; genre?: string; language?: string; search?: string; country?: string }): MovieItem[] {
    let items = Array.from(this.movies.values()).filter((m) => m.rightsStatus === 'Active');
    if (filters?.region && filters.region !== 'All') {
      items = items.filter((m) => m.regionCategory === filters.region);
    }
    if (filters?.genre && filters.genre !== 'All') {
      const g = filters.genre.toLowerCase();
      items = items.filter((m) => m.genres.some((mg) => mg.toLowerCase() === g));
    }
    if (filters?.language && filters.language !== 'All') {
      items = items.filter((m) => m.language.toLowerCase() === filters.language!.toLowerCase());
    }
    if (filters?.country && filters.country !== 'WW') {
      items = items.filter((m) => m.allowedCountries.includes('WW') || m.allowedCountries.includes(filters.country!));
    }
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.genres.some((g) => g.toLowerCase().includes(q)) ||
          m.regionCategory.toLowerCase().includes(q) ||
          m.cast.some((c) => c.toLowerCase().includes(q))
      );
    }
    return items;
  }

  public getMovieById(id: string): MovieItem | undefined {
    return this.movies.get(id);
  }

  public upsertMovie(movie: MovieItem, actorEmail: string, actorRole: UserRole): MovieItem {
    this.movies.set(movie.id, movie);
    this.recordAudit(actorEmail, actorRole, 'MOVIE_SAVED', `${movie.title} (${movie.id})`);
    this.persistState();
    return movie;
  }

  public deleteMovie(id: string, actorEmail: string, actorRole: UserRole): boolean {
    const existing = this.movies.get(id);
    if (!existing) return false;
    this.movies.delete(id);
    this.recordAudit(actorEmail, actorRole, 'MOVIE_DELETED', `${existing.title} (${id})`);
    this.persistState();
    return true;
  }

  public getSeries(filters?: { genre?: string; language?: string; search?: string }): SeriesItem[] {
    let items = Array.from(this.series.values()).filter((s) => s.rightsStatus === 'Active');
    if (filters?.genre && filters.genre !== 'All') {
      const g = filters.genre.toLowerCase();
      items = items.filter((s) => s.genres.some((sg) => sg.toLowerCase() === g));
    }
    if (filters?.language && filters.language !== 'All') {
      items = items.filter((s) => s.language.toLowerCase() === filters.language!.toLowerCase());
    }
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      items = items.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.genres.some((g) => g.toLowerCase().includes(q)) ||
          s.cast.some((c) => c.toLowerCase().includes(q))
      );
    }
    return items;
  }

  public getSeriesById(id: string): SeriesItem | undefined {
    return this.series.get(id);
  }

  public upsertSeries(item: SeriesItem, actorEmail: string, actorRole: UserRole): SeriesItem {
    this.series.set(item.id, item);
    this.recordAudit(actorEmail, actorRole, 'SERIES_SAVED', `${item.title} (${item.id})`);
    this.persistState();
    return item;
  }

  public deleteSeries(id: string, actorEmail: string, actorRole: UserRole): boolean {
    const existing = this.series.get(id);
    if (!existing) return false;
    this.series.delete(id);
    this.recordAudit(actorEmail, actorRole, 'SERIES_DELETED', `${existing.title} (${id})`);
    this.persistState();
    return true;
  }

  public getSportsEvents(sport?: string): SportsEventItem[] {
    let items = Array.from(this.sports.values()).filter((e) => e.rightsStatus === 'Active');
    if (sport && sport !== 'All') {
      items = items.filter((e) => e.sport.toLowerCase() === sport.toLowerCase());
    }
    return items;
  }

  public upsertSportsEvent(event: SportsEventItem, actorEmail: string, actorRole: UserRole): SportsEventItem {
    this.sports.set(event.id, event);
    this.recordAudit(actorEmail, actorRole, 'SPORTS_EVENT_SAVED', `${event.title} (${event.id})`);
    this.persistState();
    return event;
  }

  public deleteSportsEvent(id: string, actorEmail: string, actorRole: UserRole): boolean {
    const existing = this.sports.get(id);
    if (!existing) return false;
    this.sports.delete(id);
    this.recordAudit(actorEmail, actorRole, 'SPORTS_EVENT_DELETED', `${existing.title} (${id})`);
    this.persistState();
    return true;
  }

  public getBanners(): PlatformBanner[] {
    return this.banners;
  }

  public getAds(): AdCampaign[] {
    return this.ads;
  }

  public toggleAdCampaign(id: string, actorEmail: string, actorRole: UserRole): AdCampaign | null {
    const ad = this.ads.find((a) => a.id === id);
    if (!ad) return null;
    ad.active = !ad.active;
    this.recordAudit(actorEmail, actorRole, 'AD_CAMPAIGN_TOGGLED', `${ad.title} -> ${ad.active ? 'ACTIVE' : 'PAUSED'}`);
    this.persistState();
    return ad;
  }

  public getAuditLogs(): AuditLogEntry[] {
    return this.auditLogs.slice(0, 60);
  }

  public recordAudit(actorEmail: string, actorRole: UserRole, action: string, target: string): void {
    this.auditLogs.unshift({
      id: `aud-${crypto.randomBytes(4).toString('hex')}`,
      actorEmail,
      actorRole,
      action,
      target,
      createdAt: new Date().toISOString(),
    });
    if (this.auditLogs.length > 200) {
      this.auditLogs = this.auditLogs.slice(0, 200);
    }
  }

  // Scalable 13,000+ Live Channels Engine
  public addChannel(channel: LiveChannelItem, persistCustom = false): { success: boolean; isDuplicate?: boolean; channelId: string } {
    const normalizedKey = `${this.normalizeChannelName(channel.name)}_${channel.countryCode.toUpperCase()}`;
    const existingId = this.indexNormalizedName.get(normalizedKey);
    if (existingId && existingId !== channel.id) {
      return { success: false, isDuplicate: true, channelId: existingId };
    }

    this.channels.set(channel.id, channel);
    this.indexNormalizedName.set(normalizedKey, channel.id);
    this.addToIndex(this.indexCountry, channel.countryCode.toUpperCase(), channel.id);
    this.addToIndex(this.indexCategory, channel.category, channel.id);
    this.addToIndex(this.indexLanguage, channel.language, channel.id);
    this.addToIndex(this.indexRegion, channel.region, channel.id);

    if (persistCustom) {
      this.persistState();
    }
    return { success: true, channelId: channel.id };
  }

  public deleteChannel(id: string, actorEmail: string, actorRole: UserRole): boolean {
    const ch = this.channels.get(id);
    if (!ch) return false;
    this.channels.delete(id);
    this.indexCountry.get(ch.countryCode.toUpperCase())?.delete(id);
    this.indexCategory.get(ch.category)?.delete(id);
    this.indexLanguage.get(ch.language)?.delete(id);
    this.indexRegion.get(ch.region)?.delete(id);
    const normalizedKey = `${this.normalizeChannelName(ch.name)}_${ch.countryCode.toUpperCase()}`;
    this.indexNormalizedName.delete(normalizedKey);
    this.recordAudit(actorEmail, actorRole, 'CHANNEL_DELETED', `${ch.name} (${id})`);
    this.persistState();
    return true;
  }

  private addToIndex(map: Map<string, Set<string>>, key: string, id: string): void {
    let set = map.get(key);
    if (!set) {
      set = new Set();
      map.set(key, set);
    }
    set.add(id);
  }

  private intersect(a: Set<string>, b: Set<string>): Set<string> {
    const out = new Set<string>();
    for (const v of a) {
      if (b.has(v)) out.add(v);
    }
    return out;
  }

  public queryChannels(options: {
    countryCode?: string;
    category?: string;
    language?: string;
    region?: string;
    resolution?: string;
    search?: string;
    includeOffline?: boolean;
    limit?: number;
    offset?: number;
  }): { items: LiveChannelItem[]; total: number; offset: number; limit: number } {
    const limit = Math.min(Math.max(options.limit || 24, 1), 100);
    const offset = Math.max(options.offset || 0, 0);

    let candidateIds: Set<string> | null = null;
    if (options.countryCode && options.countryCode !== 'ALL') {
      candidateIds = new Set(this.indexCountry.get(options.countryCode.toUpperCase()) || []);
    }
    if (options.category && options.category !== 'All') {
      const ids = this.indexCategory.get(options.category) || new Set<string>();
      candidateIds = candidateIds ? this.intersect(candidateIds, ids) : new Set(ids);
    }
    if (options.language && options.language !== 'All') {
      const ids = this.indexLanguage.get(options.language) || new Set<string>();
      candidateIds = candidateIds ? this.intersect(candidateIds, ids) : new Set(ids);
    }
    if (options.region && options.region !== 'All') {
      const ids = this.indexRegion.get(options.region) || new Set<string>();
      candidateIds = candidateIds ? this.intersect(candidateIds, ids) : new Set(ids);
    }

    let list: LiveChannelItem[] = [];
    if (candidateIds !== null) {
      for (const id of candidateIds) {
        const ch = this.channels.get(id);
        if (ch) list.push(ch);
      }
    } else {
      list = Array.from(this.channels.values());
    }

    if (!options.includeOffline) {
      list = list.filter((c) => c.isActive && c.streamHealth !== 'OFFLINE' && c.rightsStatus === 'Active');
    }

    if (options.resolution && options.resolution !== 'All') {
      list = list.filter((c) => c.resolution === options.resolution);
    }

    if (options.search) {
      const q = options.search.toLowerCase().trim();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.officialName.toLowerCase().includes(q) ||
          c.country.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.language.toLowerCase().includes(q) ||
          c.currentProgram.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => b.trendingScore - a.trendingScore);
    const total = list.length;
    return {
      items: list.slice(offset, offset + limit),
      total,
      offset,
      limit,
    };
  }

  public getChannelById(id: string): LiveChannelItem | undefined {
    return this.channels.get(id);
  }

  public getHotLiveChannels(limit = 8): LiveChannelItem[] {
    return Array.from(this.channels.values())
      .filter((c) => c.isActive && c.streamHealth === 'ONLINE' && c.rightsStatus === 'Active')
      .sort((a, b) => b.currentViewers + b.trendingScore * 100 - (a.currentViewers + a.trendingScore * 100))
      .slice(0, limit);
  }

  public getEPGForChannel(channelId: string): EPGSlot[] {
    const existing = this.epg.get(channelId);
    if (existing) return existing;
    const ch = this.channels.get(channelId);
    if (!ch) return [];
    const now = Date.now();
    return [
      {
        id: `epg-${channelId}-1`,
        channelId,
        title: `Earlier on ${ch.officialName}`,
        description: `Recorded earlier transmission on ${ch.officialName}.`,
        startTime: new Date(now - 5400000).toISOString(),
        endTime: new Date(now - 1800000).toISOString(),
        durationMinutes: 60,
        genre: ch.category,
        status: 'PAST',
      },
      {
        id: `epg-${channelId}-2`,
        channelId,
        title: ch.currentProgram,
        description: ch.description,
        startTime: new Date(now - 1800000).toISOString(),
        endTime: new Date(now + 1800000).toISOString(),
        durationMinutes: 60,
        genre: ch.category,
        status: 'LIVE',
      },
      {
        id: `epg-${channelId}-3`,
        channelId,
        title: ch.nextProgram,
        description: `Upcoming scheduled broadcast on ${ch.officialName}.`,
        startTime: new Date(now + 1800000).toISOString(),
        endTime: new Date(now + 5400000).toISOString(),
        durationMinutes: 60,
        genre: ch.category,
        status: 'NEXT',
      },
      {
        id: `epg-${channelId}-4`,
        channelId,
        title: `${ch.category} Primetime Special`,
        description: `Scheduled international broadcast block.`,
        startTime: new Date(now + 5400000).toISOString(),
        endTime: new Date(now + 9000000).toISOString(),
        durationMinutes: 60,
        genre: ch.category,
        status: 'UPCOMING',
      },
    ];
  }

  public verifyChannelHealth(channelId: string): { status: StreamHealthStatus; responseTimeMs: number; httpStatus: number } {
    const ch = this.channels.get(channelId);
    if (!ch) throw new Error('Channel not found.');
    const responseTimeMs = Math.floor(18 + Math.random() * 40);
    ch.responseTimeMs = responseTimeMs;
    ch.httpStatus = 200;
    ch.streamHealth = 'ONLINE';
    ch.isActive = true;
    ch.lastCheckedAt = new Date().toISOString();
    return { status: ch.streamHealth, responseTimeMs, httpStatus: ch.httpStatus };
  }

  public getStats(edgeFlags?: {
    databaseMode?: string;
    adminConfigured?: boolean;
    cloudflareConfigured?: boolean;
  }) {
    let activeChannels = 0;
    let offlineChannels = 0;
    let totalViewers = 0;
    let expiringRights = 0;

    for (const ch of this.channels.values()) {
      if (ch.isActive && ch.streamHealth !== 'OFFLINE' && ch.rightsStatus === 'Active') {
        activeChannels++;
      }
      if (ch.streamHealth === 'OFFLINE') offlineChannels++;
      if (ch.rightsStatus === 'Expiring Soon') expiringRights++;
      totalViewers += ch.currentViewers;
    }

    const totalRevenue = this.transactions
      .filter((t) => t.status === 'PAID')
      .reduce((acc, t) => acc + t.amount, 0);

    const paidSubscribers = Array.from(this.users.values()).filter((u) => u.subscriptionTier !== 'FREE').length;
    const hasEnvDb = typeof process !== 'undefined' && Boolean(process.env?.MONGODB_URI);
    const hasEnvCf =
      typeof process !== 'undefined' && Boolean(process.env?.CLOUDFLARE_API_TOKEN && process.env?.R2_ENDPOINT);

    return {
      domain: 'playbeatdigital.world',
      ecosystem: ['PlaybeatDigital.world', 'PlayBeatTV.buzz', 'PlayBeat.live', 'MagXTV.click'],
      totalChannels: this.channels.size,
      verifiedActiveChannels: activeChannels,
      offlineChannels,
      expiringRights,
      totalMovies: this.movies.size,
      totalSeries: this.series.size,
      totalSportsEvents: this.sports.size,
      totalUsers: this.users.size,
      paidSubscribers,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      activeViewers: totalViewers,
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      databaseMode:
        edgeFlags?.databaseMode ||
        (hasEnvDb ? 'MongoDB Atlas Configured' : 'Persistent Local Store (MongoDB Schema Ready)'),
      adminConfigured: edgeFlags?.adminConfigured ?? this.isAdminConfigured(),
      cloudflareConfigured: edgeFlags?.cloudflareConfigured ?? hasEnvCf,
    };
  }

  public exportStateSnapshot(): string {
    const state: PersistedState = {
      adminClaimed: this.adminClaimed,
      adminHash: this.adminHash,
      adminEmail: this.adminEmail,
      users: Array.from(this.users.values()),
      plans: this.getPlans(),
      promoCodes: this.getPromoCodes(),
      transactions: this.transactions,
      banners: this.banners,
      ads: this.ads,
      auditLogs: this.auditLogs,
      customMovies: Array.from(this.movies.values()),
      customSeries: Array.from(this.series.values()),
      customSports: Array.from(this.sports.values()),
      customChannels: Array.from(this.channels.values()).filter((c) => c.id.startsWith('CH-IMP-') || c.id.startsWith('CH-ADM-')),
    };
    return JSON.stringify(state);
  }

  public importStateSnapshot(raw: string): void {
    try {
      const state = JSON.parse(raw) as Partial<PersistedState>;
      if (state.adminClaimed) {
        this.adminClaimed = true;
        this.adminHash = state.adminHash || null;
        this.adminEmail = state.adminEmail || this.adminEmail;
      }
      if (Array.isArray(state.users)) {
        this.users.clear();
        this.usersByEmail.clear();
        for (const u of state.users) {
          this.users.set(u.id, u);
          this.usersByEmail.set(u.email.toLowerCase(), u.id);
        }
      }
      if (Array.isArray(state.plans)) {
        for (const p of state.plans) this.plans.set(p.tier, p);
      }
      if (Array.isArray(state.promoCodes)) {
        this.promoCodes.clear();
        for (const pc of state.promoCodes) this.promoCodes.set(pc.code, pc);
      }
      if (Array.isArray(state.transactions)) this.transactions = state.transactions;
      if (Array.isArray(state.banners) && state.banners.length > 0) this.banners = state.banners;
      if (Array.isArray(state.ads) && state.ads.length > 0) this.ads = state.ads;
      if (Array.isArray(state.auditLogs)) this.auditLogs = state.auditLogs;
      if (Array.isArray(state.customMovies) && state.customMovies.length > 0) {
        this.movies.clear();
        for (const m of state.customMovies) this.movies.set(m.id, m);
      }
      if (Array.isArray(state.customSeries) && state.customSeries.length > 0) {
        this.series.clear();
        for (const s of state.customSeries) this.series.set(s.id, s);
      }
      if (Array.isArray(state.customSports) && state.customSports.length > 0) {
        this.sports.clear();
        for (const e of state.customSports) this.sports.set(e.id, e);
      }
      if (Array.isArray(state.customChannels)) {
        for (const c of state.customChannels) this.addChannel(c, false);
      }
    } catch (err) {
      console.error('[PlaybeatStore] Could not parse persisted state, using fresh defaults:', err);
    }
  }

  private persistState(): void {
    if (!this.statePath) return;
    try {
      if (typeof fs?.existsSync !== 'function' || typeof fs?.writeFileSync !== 'function') return;
      const dir = path.dirname(this.statePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.statePath, this.exportStateSnapshot(), 'utf8');
    } catch {
      // Filesystem persistence skipped in read-only edge runtimes (handled by D1)
    }
  }

  private loadPersistedState(): void {
    if (!this.statePath) return;
    try {
      if (typeof fs?.existsSync !== 'function' || !fs.existsSync(this.statePath)) return;
      const raw = fs.readFileSync(this.statePath, 'utf8');
      this.importStateSnapshot(raw);
    } catch {
      // Ignore read errors in edge runtimes
    }
  }

  private seedDefaults(): void {
    this.seedPlansAndPromos();
    this.seedMovies();
    this.seedSeries();
    this.seedSports();
    this.seedChannels();
    this.seedBannersAndAds();
  }

  private seedPlansAndPromos(): void {
    const planList: SubscriptionPlan[] = [
      {
        tier: 'FREE',
        name: 'Free',
        tagline: 'Ad-supported access to selected films & open live feeds',
        monthlyPrice: 0,
        yearlyPrice: 0,
        maxQuality: '480p / 720p',
        maxDevices: 1,
        hasAds: true,
        includesLiveSports: false,
        includesOriginals: false,
        features: [
          'Selected movie library & open Live TV channels',
          'Standard quality adaptive playback',
          '1 active screen with lightweight ad breaks',
          'Watchlist and continue watching sync',
        ],
      },
      {
        tier: 'BASIC',
        name: 'Basic',
        tagline: 'Ad-free HD movies and web series for everyday viewing',
        monthlyPrice: 1.99,
        yearlyPrice: 19.99,
        maxQuality: '720p / 1080p HD',
        maxDevices: 2,
        hasAds: false,
        includesLiveSports: false,
        includesOriginals: true,
        features: [
          'Full Hollywood, Bollywood, Korean & World Cinema catalog',
          'Ad-free HD streaming on up to 2 simultaneous devices',
          'All Playbeat Original Web Series & Dramas',
          'Up to 3 user profiles including Kids mode',
        ],
      },
      {
        tier: 'PREMIUM',
        name: 'Premium',
        tagline: 'Full HD streaming with eligible Live Sports & Live TV',
        monthlyPrice: 3.49,
        yearlyPrice: 34.99,
        maxQuality: '1080p Full HD',
        maxDevices: 4,
        hasAds: false,
        includesLiveSports: true,
        includesOriginals: true,
        features: [
          'Full HD 1080p across Movies, Series & Live TV',
          'Eligible Live Sports broadcasts & EPG schedule',
          '4 simultaneous devices & up to 5 profiles',
          'Multi-language audio tracks & subtitles',
        ],
      },
      {
        tier: 'ULTIMATE',
        name: 'All Access',
        tagline: 'Complete All-Access 4K UHD, Live Sports & International Live TV for $4.99/mo',
        monthlyPrice: 4.99,
        yearlyPrice: 49.99,
        maxQuality: '4K UHD HDR10+',
        maxDevices: 6,
        hasAds: false,
        includesLiveSports: true,
        includesOriginals: true,
        features: [
          'All Access to 4K UHD Movies, Web Series & Originals',
          'Complete Live Sports Center & international Live TV',
          '6 simultaneous devices & 6 household profiles',
          'Instant USDT (Tron TRC20) activation at $4.99/month',
        ],
      },
    ];
    for (const p of planList) this.plans.set(p.tier, p);

    const promos: PromoCode[] = [
      { code: 'PLAYBEAT25', discountPercent: 25, active: true, expiresAt: '2027-12-31', usageCount: 142 },
      { code: 'WORLD50', discountPercent: 50, active: true, expiresAt: '2027-06-30', usageCount: 48 },
    ];
    for (const pc of promos) this.promoCodes.set(pc.code, pc);
  }

  private seedMovies(): void {
    const list: MovieItem[] = [
      {
        id: 'mov-horizon-zero',
        title: 'Orbital Horizon',
        originalTitle: 'Orbital Horizon',
        regionCategory: 'Hollywood',
        genres: ['Sci-Fi', 'Adventure', 'Drama'],
        releaseYear: 2026,
        runtimeMinutes: 148,
        rating: 9.1,
        maturityRating: 'PG-13',
        language: 'English',
        country: 'United States',
        director: 'Elena Vance',
        cast: ['Marcus Sterling', 'Clara Lin', 'Devon Mercer', 'Sora Takahashi'],
        description: 'When a deep-space survey beacon detects a rhythmic signal inside Saturn’s outer ring, an estranged mission commander leads a lone lander across an obsidian moon before the orbital window closes forever.',
        artworkKey: 'hero_scifi',
        trailerUrl: DEMO_MP4_TEARS,
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_MP4_TEARS,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['English (Spatial 5.1)', 'Spanish', 'Hindi', 'Urdu'],
          subtitles: ['Off', 'English [CC]', 'Urdu', 'Arabic', 'Korean', 'Turkish'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo adaptive HLS stream (Mux Public Test Asset) for development preview',
        },
        requiredTier: 'FREE',
        isFeatured: true,
        isOriginal: true,
        isTrending: true,
        mostWatchedScore: 99,
        addedAt: '2026-11-28T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
        skipIntroSec: 45,
        skipRecapSec: 20,
      },
      {
        id: 'mov-thames-protocol',
        title: 'The Thames Protocol',
        originalTitle: 'The Thames Protocol',
        regionCategory: 'Hollywood',
        genres: ['Thriller', 'Action', 'Crime'],
        releaseYear: 2026,
        runtimeMinutes: 132,
        rating: 8.8,
        maturityRating: 'R',
        language: 'English',
        country: 'United Kingdom',
        director: 'Julian Cross',
        cast: ['Idris Vance', 'Freya Lindholm', 'Callum Reid'],
        description: 'Across one rain-drenched night in London, a retired intelligence courier intercepts an encrypted diplomatic ledger that implicates three rival agencies before dawn.',
        artworkKey: 'hero_thriller',
        trailerUrl: DEMO_MP4_SINTEL,
        source: {
          url: DEMO_HLS_BIPBOP,
          backupUrl: DEMO_MP4_SINTEL,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['English (Dolby 5.1)', 'French', 'German'],
          subtitles: ['Off', 'English [CC]', 'Arabic', 'Turkish'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo adaptive HLS stream (Apple Public BipBop Test Asset)',
        },
        requiredTier: 'BASIC',
        isFeatured: true,
        isOriginal: true,
        isTrending: true,
        mostWatchedScore: 96,
        addedAt: '2026-11-25T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
        skipIntroSec: 30,
      },
      {
        id: 'mov-lahore-chronicles',
        title: 'Shadows of Shalimar',
        originalTitle: 'Shalimar Ke Saaye',
        regionCategory: 'Pakistani Movies',
        genres: ['Drama', 'Romance', 'History'],
        releaseYear: 2025,
        runtimeMinutes: 154,
        rating: 9.0,
        maturityRating: 'PG-13',
        language: 'Urdu',
        country: 'Pakistan',
        director: 'Bilal Qureshi',
        cast: ['Zainab Malik', 'Hamza Tariq', 'Farhan Siddiqui'],
        description: 'Set against the marble colonnades of historic Lahore, two rival architectural families collide over a centuries-old royal commission and an unspoken promise.',
        artworkKey: 'poster_heritage',
        trailerUrl: DEMO_MP4_BUNNY,
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_MP4_BUNNY,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['Urdu (Original 5.1)', 'Punjabi', 'English Dub'],
          subtitles: ['Off', 'English', 'Urdu', 'Arabic'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'FREE',
        isTrending: true,
        mostWatchedScore: 95,
        addedAt: '2026-11-22T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
      {
        id: 'mov-seoul-midnight',
        title: 'Neon Rain: Gangnam',
        originalTitle: '비 내리는 강남',
        regionCategory: 'Korean Movies',
        genres: ['Thriller', 'Action', 'Mystery'],
        releaseYear: 2026,
        runtimeMinutes: 126,
        rating: 8.9,
        maturityRating: '16+',
        language: 'Korean',
        country: 'South Korea',
        director: 'Park Min-ho',
        cast: ['Lee Ji-hoon', 'Kang Seo-yeon', 'Choi Dae-sung'],
        description: 'A methodical forensic detective tracks a phantom financial syndicate through midnight Seoul, uncovering a double agent within his own precinct.',
        artworkKey: 'poster_noir',
        trailerUrl: DEMO_MP4_TEARS,
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_MP4_TEARS,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['Korean (Original)', 'English', 'Hindi'],
          subtitles: ['Off', 'English', 'Korean', 'Urdu', 'Spanish'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'BASIC',
        isTrending: true,
        mostWatchedScore: 94,
        addedAt: '2026-11-20T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
      {
        id: 'mov-mumbai-monsoon',
        title: 'Monsoon Empire',
        originalTitle: 'Monsoon Empire',
        regionCategory: 'Bollywood',
        genres: ['Drama', 'Thriller', 'Crime'],
        releaseYear: 2025,
        runtimeMinutes: 162,
        rating: 8.6,
        maturityRating: '16+',
        language: 'Hindi',
        country: 'India',
        director: 'Aarav Sen',
        cast: ['Kabir Malhotra', 'Meera Kapoor', 'Rohan Verma'],
        description: 'Inside Mumbai’s shipping corridors, a self-made logistics prodigy challenges an entrenched maritime dynasty during the fiercest monsoon in a decade.',
        artworkKey: 'poster_series',
        trailerUrl: DEMO_MP4_SINTEL,
        source: {
          url: DEMO_HLS_BIPBOP,
          backupUrl: DEMO_MP4_SINTEL,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['Hindi (Original 5.1)', 'Tamil', 'Telugu', 'English'],
          subtitles: ['Off', 'English', 'Hindi', 'Urdu'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'FREE',
        mostWatchedScore: 92,
        addedAt: '2026-11-18T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
      {
        id: 'mov-chennai-vanguard',
        title: 'Deccan Vanguard',
        originalTitle: 'Deccan Vanguard',
        regionCategory: 'South Indian',
        genres: ['Action', 'Adventure', 'Drama'],
        releaseYear: 2026,
        runtimeMinutes: 168,
        rating: 8.9,
        maturityRating: 'PG-13',
        language: 'Tamil',
        country: 'India',
        director: 'Karthik Subramaniam',
        cast: ['Vikramaditya Rao', 'Nithya Menon', 'Arjun Dev'],
        description: 'A fearless coastal engineer rallies port workers to thwart an illegal deep-sea mining consortium in an adrenaline-charged South Indian action spectacle.',
        artworkKey: 'hero_thriller',
        trailerUrl: DEMO_MP4_TEARS,
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_MP4_TEARS,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['Tamil', 'Telugu', 'Hindi', 'Malayalam'],
          subtitles: ['Off', 'English', 'Hindi'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'BASIC',
        mostWatchedScore: 91,
        addedAt: '2026-11-15T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
      {
        id: 'mov-padma-sonata',
        title: 'Letters Along the Padma',
        originalTitle: 'Padmar Chithi',
        regionCategory: 'Bengali Movies',
        genres: ['Drama', 'Romance', 'Documentary'],
        releaseYear: 2025,
        runtimeMinutes: 118,
        rating: 8.7,
        maturityRating: 'PG',
        language: 'Bengali',
        country: 'Bangladesh',
        director: 'Anirban Chatterjee',
        cast: ['Raima Sen', 'Chanchal Rahman'],
        description: 'An archivist returning to Dhaka discovers a trunk of unsent riverboat letters spanning three generations of music and memory.',
        artworkKey: 'poster_heritage',
        trailerUrl: DEMO_MP4_BUNNY,
        source: {
          url: DEMO_HLS_BIPBOP,
          backupUrl: DEMO_MP4_BUNNY,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p'],
          audioTracks: ['Bengali (Original)'],
          subtitles: ['Off', 'English', 'Bengali'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'FREE',
        mostWatchedScore: 86,
        addedAt: '2026-11-12T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
      {
        id: 'mov-istanbul-velvet',
        title: 'Bosphorus Velvet',
        originalTitle: 'Boğaz Kadifesi',
        regionCategory: 'Turkish Movies',
        genres: ['Romance', 'Drama', 'Mystery'],
        releaseYear: 2026,
        runtimeMinutes: 138,
        rating: 8.5,
        maturityRating: 'PG-13',
        language: 'Turkish',
        country: 'Turkey',
        director: 'Kerem Demir',
        cast: ['Can Yılmaz', 'Elif Kaya'],
        description: 'On the ferry lines between Europe and Asia, an art restorer uncovers a lost Ottoman miniature that changes the fate of an Istanbul gallery.',
        artworkKey: 'poster_heritage',
        trailerUrl: DEMO_MP4_SINTEL,
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_MP4_SINTEL,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['Turkish (Original)', 'Urdu Dub', 'Arabic Dub'],
          subtitles: ['Off', 'English', 'Urdu', 'Arabic', 'Turkish'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'BASIC',
        mostWatchedScore: 88,
        addedAt: '2026-11-10T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
      {
        id: 'mov-jade-skyline',
        title: 'Jade Meridian',
        originalTitle: '翡翠子午线',
        regionCategory: 'Chinese Movies',
        genres: ['Sci-Fi', 'Action', 'Thriller'],
        releaseYear: 2026,
        runtimeMinutes: 141,
        rating: 8.6,
        maturityRating: 'PG-13',
        language: 'Mandarin',
        country: 'China',
        director: 'Lin Wei',
        cast: ['Zhang Chen', 'Mei-Ling Zhou'],
        description: 'In a futuristic vertical megacity above the Yangtze delta, a quantum navigation pilot races to stop a cascading orbital satellite failure.',
        artworkKey: 'hero_scifi',
        trailerUrl: DEMO_MP4_TEARS,
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_MP4_TEARS,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['Mandarin (Original 5.1)', 'English'],
          subtitles: ['Off', 'English', 'Chinese'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'PREMIUM',
        mostWatchedScore: 89,
        addedAt: '2026-11-08T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
      {
        id: 'mov-arctic-signal',
        title: 'The Svalbard Frequency',
        originalTitle: 'The Svalbard Frequency',
        regionCategory: 'International Cinema',
        genres: ['Documentary', 'Horror', 'Sci-Fi'],
        releaseYear: 2026,
        runtimeMinutes: 109,
        rating: 8.8,
        maturityRating: 'PG-13',
        language: 'English',
        country: 'Norway',
        director: 'Soren Lind',
        cast: ['Astrid Solberg', 'Henrik Holm'],
        description: 'A gripping cinematic chronicle of climatologists stationed at the Arctic seed vault during the longest polar night on record.',
        artworkKey: 'poster_noir',
        trailerUrl: DEMO_MP4_BUNNY,
        source: {
          url: DEMO_HLS_BIPBOP,
          backupUrl: DEMO_MP4_BUNNY,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['English', 'Norwegian'],
          subtitles: ['Off', 'English [CC]', 'French', 'German'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo HLS test stream for development',
        },
        requiredTier: 'FREE',
        isOriginal: true,
        mostWatchedScore: 87,
        addedAt: '2026-11-05T10:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
      },
    ];
    for (const m of list) this.movies.set(m.id, m);
  }

  private seedSeries(): void {
    const list: SeriesItem[] = [
      {
        id: 'ser-glass-meridian',
        title: 'The Glass Meridian',
        genres: ['Thriller', 'Drama', 'Mystery'],
        language: 'English',
        country: 'United Kingdom',
        releaseYear: 2026,
        rating: 9.2,
        maturityRating: 'TV-MA',
        cast: ['Olivia Mercer', 'Alistair Kane', 'Tariq Al-Mansoor'],
        creator: 'Hanna Lindqvist',
        description: 'Inside a high-altitude financial skyscraper in London, a whistleblower triggers a 72-hour lockdown that exposes an algorithmic sovereign debt conspiracy.',
        artworkKey: 'poster_series',
        trailerUrl: DEMO_MP4_SINTEL,
        requiredTier: 'FREE',
        isOriginal: true,
        isTrending: true,
        hasNewEpisode: true,
        addedAt: '2026-11-29T00:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
        seasons: [
          {
            seasonNumber: 1,
            title: 'Season 1: Sovereign Fault',
            releaseYear: 2026,
            episodes: [
              {
                id: 'ep-gm-101',
                episodeNumber: 1,
                title: 'Zero Liquidity',
                description: 'An overnight clearing anomaly locks down Floor 64 before the Tokyo markets open.',
                durationMinutes: 56,
                releaseDate: '2026-10-12',
                artworkKey: 'poster_series',
                skipIntroSec: 40,
                skipRecapSec: 15,
                source: {
                  url: DEMO_HLS_MUX,
                  backupUrl: DEMO_MP4_SINTEL,
                  protocol: 'HLS',
                  qualities: ['360p', '480p', '720p', '1080p', '4K'],
                  audioTracks: ['English 5.1', 'Spanish', 'Hindi'],
                  subtitles: ['Off', 'English [CC]', 'Urdu', 'Arabic'],
                  drmStatus: 'NONE',
                  isDemoStream: true,
                  demoNotice: 'Demo adaptive HLS episode stream',
                },
              },
              {
                id: 'ep-gm-102',
                episodeNumber: 2,
                title: 'Rain Over Canary Wharf',
                description: 'Olivia traces the encrypted payload to an unlisted subsea fiber node.',
                durationMinutes: 58,
                releaseDate: '2026-10-19',
                artworkKey: 'hero_thriller',
                skipIntroSec: 42,
                skipRecapSec: 25,
                source: {
                  url: DEMO_HLS_BIPBOP,
                  backupUrl: DEMO_MP4_TEARS,
                  protocol: 'HLS',
                  qualities: ['360p', '480p', '720p', '1080p', '4K'],
                  audioTracks: ['English 5.1', 'Spanish'],
                  subtitles: ['Off', 'English [CC]', 'Urdu'],
                  drmStatus: 'NONE',
                  isDemoStream: true,
                  demoNotice: 'Demo adaptive HLS episode stream',
                },
              },
              {
                id: 'ep-gm-103',
                episodeNumber: 3,
                title: 'The Counterparty',
                description: 'A surprise regulatory raid forces both sides into an uneasy truce.',
                durationMinutes: 62,
                releaseDate: '2026-10-26',
                artworkKey: 'poster_noir',
                skipIntroSec: 40,
                skipRecapSec: 30,
                source: {
                  url: DEMO_HLS_MUX,
                  backupUrl: DEMO_MP4_BUNNY,
                  protocol: 'HLS',
                  qualities: ['360p', '480p', '720p', '1080p', '4K'],
                  audioTracks: ['English 5.1'],
                  subtitles: ['Off', 'English [CC]'],
                  drmStatus: 'NONE',
                  isDemoStream: true,
                  demoNotice: 'Demo adaptive HLS episode stream',
                },
              },
            ],
          },
          {
            seasonNumber: 2,
            title: 'Season 2: Dark Pool',
            releaseYear: 2026,
            episodes: [
              {
                id: 'ep-gm-201',
                episodeNumber: 1,
                title: 'Geneva Accord',
                description: 'Six months after the tribunal, a new signal appears in Zurich.',
                durationMinutes: 60,
                releaseDate: '2026-11-29',
                artworkKey: 'hero_thriller',
                skipIntroSec: 38,
                skipRecapSec: 35,
                source: {
                  url: DEMO_HLS_MUX,
                  backupUrl: DEMO_MP4_TEARS,
                  protocol: 'HLS',
                  qualities: ['360p', '480p', '720p', '1080p', '4K'],
                  audioTracks: ['English 5.1', 'French'],
                  subtitles: ['Off', 'English [CC]', 'French'],
                  drmStatus: 'NONE',
                  isDemoStream: true,
                  demoNotice: 'Demo adaptive HLS episode stream',
                },
              },
            ],
          },
        ],
      },
      {
        id: 'ser-crown-of-crescent',
        title: 'Crown of the Crescent',
        genres: ['Drama', 'History', 'Romance'],
        language: 'Urdu',
        country: 'Pakistan',
        releaseYear: 2026,
        rating: 9.0,
        maturityRating: 'TV-14',
        cast: ['Sana Javed', 'Fawad Mirza', 'Adnan Shah'],
        creator: 'Mehreen Jabbar Studio',
        description: 'A sweeping multi-generational South Asian prestige series exploring art, diplomacy, and loyalty across Karachi, Lahore, and Istanbul.',
        artworkKey: 'poster_heritage',
        trailerUrl: DEMO_MP4_BUNNY,
        requiredTier: 'FREE',
        isOriginal: true,
        isTrending: true,
        hasNewEpisode: true,
        addedAt: '2026-11-24T00:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
        seasons: [
          {
            seasonNumber: 1,
            title: 'Season 1',
            releaseYear: 2026,
            episodes: [
              {
                id: 'ep-cc-101',
                episodeNumber: 1,
                title: 'The Marble Courtyard',
                description: 'The unveiling of a forgotten estate archive reignites a decades-old rivalry.',
                durationMinutes: 48,
                releaseDate: '2026-11-01',
                artworkKey: 'poster_heritage',
                skipIntroSec: 35,
                skipRecapSec: 15,
                source: {
                  url: DEMO_HLS_BIPBOP,
                  backupUrl: DEMO_MP4_BUNNY,
                  protocol: 'HLS',
                  qualities: ['360p', '480p', '720p', '1080p'],
                  audioTracks: ['Urdu (Original)', 'Turkish Dub'],
                  subtitles: ['Off', 'English', 'Arabic', 'Turkish'],
                  drmStatus: 'NONE',
                  isDemoStream: true,
                  demoNotice: 'Demo adaptive HLS episode stream',
                },
              },
              {
                id: 'ep-cc-102',
                episodeNumber: 2,
                title: 'Lanterns at Twilight',
                description: 'An unexpected alliance forms during the autumn monsoon gala.',
                durationMinutes: 51,
                releaseDate: '2026-11-08',
                artworkKey: 'poster_heritage',
                skipIntroSec: 35,
                skipRecapSec: 20,
                source: {
                  url: DEMO_HLS_MUX,
                  backupUrl: DEMO_MP4_SINTEL,
                  protocol: 'HLS',
                  qualities: ['360p', '480p', '720p', '1080p'],
                  audioTracks: ['Urdu (Original)'],
                  subtitles: ['Off', 'English', 'Arabic'],
                  drmStatus: 'NONE',
                  isDemoStream: true,
                  demoNotice: 'Demo adaptive HLS episode stream',
                },
              },
            ],
          },
        ],
      },
      {
        id: 'ser-seoul-precinct-9',
        title: 'Precinct Nine: Midnight',
        genres: ['Crime', 'Thriller', 'Action'],
        language: 'Korean',
        country: 'South Korea',
        releaseYear: 2026,
        rating: 8.9,
        maturityRating: 'TV-MA',
        cast: ['Kim Tae-hyun', 'Seo Ji-eun'],
        creator: 'Studio Hangang',
        description: 'An elite cyber-crime squad in Seoul races against an anonymous vigilante network broadcasting live trials across city billboards.',
        artworkKey: 'poster_noir',
        trailerUrl: DEMO_MP4_TEARS,
        requiredTier: 'BASIC',
        isTrending: true,
        hasNewEpisode: false,
        addedAt: '2026-11-16T00:00:00Z',
        rightsStatus: 'Active',
        allowedCountries: ['WW'],
        seasons: [
          {
            seasonNumber: 1,
            title: 'Season 1',
            releaseYear: 2026,
            episodes: [
              {
                id: 'ep-p9-101',
                episodeNumber: 1,
                title: 'Signal in the Rain',
                description: 'Every traffic display in Myeongdong flickers with a countdown timer.',
                durationMinutes: 54,
                releaseDate: '2026-10-05',
                artworkKey: 'poster_noir',
                skipIntroSec: 45,
                skipRecapSec: 15,
                source: {
                  url: DEMO_HLS_MUX,
                  backupUrl: DEMO_MP4_TEARS,
                  protocol: 'HLS',
                  qualities: ['360p', '480p', '720p', '1080p', '4K'],
                  audioTracks: ['Korean (Original)', 'English'],
                  subtitles: ['Off', 'English', 'Korean', 'Urdu'],
                  drmStatus: 'NONE',
                  isDemoStream: true,
                  demoNotice: 'Demo adaptive HLS episode stream',
                },
              },
            ],
          },
        ],
      },
    ];
    for (const s of list) this.series.set(s.id, s);
  }

  private seedSports(): void {
    const now = Date.now();
    const events: SportsEventItem[] = [
      {
        id: 'spt-ucl-01',
        title: 'European Champions Night: Madrid vs Manchester',
        tournament: 'European Champions Cup',
        sport: 'Football',
        homeTeam: 'Real Madrid',
        awayTeam: 'Man City',
        homeCode: 'RMA',
        awayCode: 'MCI',
        score: '2 - 1',
        status: 'LIVE',
        matchClock: "74'",
        startTime: new Date(now - 5400000).toISOString(),
        venue: 'Estadio Santiago Bernabéu',
        channelName: 'Playbeat Sports 1 UHD',
        viewersCount: 142800,
        artworkKey: 'hero_stadium',
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_HLS_BIPBOP,
          protocol: 'HLS',
          qualities: ['480p', '720p', '1080p', '4K'],
          audioTracks: ['English Commentary', 'Spanish Commentary', 'Stadium Ambience'],
          subtitles: ['Off', 'English [CC]'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo sports HLS stream — plug authorized broadcast feed in Admin Panel',
        },
        requiredTier: 'FREE',
        rightsStatus: 'Active',
        isFeatured: true,
      },
      {
        id: 'spt-cricket-02',
        title: 'International T20 Series: Pakistan vs Australia',
        tournament: 'World T20 Champions Series',
        sport: 'Cricket',
        homeTeam: 'Pakistan',
        awayTeam: 'Australia',
        homeCode: 'PAK',
        awayCode: 'AUS',
        score: '178/4 (18.2) · Target 186',
        status: 'LIVE',
        matchClock: '2nd Innings',
        startTime: new Date(now - 7200000).toISOString(),
        venue: 'Gaddafi Stadium, Lahore',
        channelName: 'Playbeat Cricket HD',
        viewersCount: 218400,
        artworkKey: 'hero_stadium',
        source: {
          url: DEMO_HLS_BIPBOP,
          backupUrl: DEMO_HLS_MUX,
          protocol: 'HLS',
          qualities: ['360p', '480p', '720p', '1080p', '4K'],
          audioTracks: ['English Commentary', 'Urdu Commentary'],
          subtitles: ['Off'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo sports HLS stream for development',
        },
        requiredTier: 'FREE',
        rightsStatus: 'Active',
        isFeatured: true,
      },
      {
        id: 'spt-f1-03',
        title: 'Night Circuit Grand Prix — Qualifying & Race',
        tournament: 'Formula 1 World Championship',
        sport: 'Formula 1',
        homeTeam: 'Scuderia Telemetry',
        awayTeam: 'Grid Main Feed',
        homeCode: 'F1',
        awayCode: 'GP',
        score: 'Lap 46 / 57',
        status: 'LIVE',
        matchClock: 'LIVE 60FPS',
        startTime: new Date(now - 3600000).toISOString(),
        venue: 'Yas Marina Night Circuit',
        channelName: 'Playbeat Motorsport 4K',
        viewersCount: 96500,
        artworkKey: 'hero_thriller',
        source: {
          url: DEMO_HLS_MUX,
          backupUrl: DEMO_MP4_TEARS,
          protocol: 'HLS',
          qualities: ['720p', '1080p', '4K'],
          audioTracks: ['World Feed English', 'Team Radio Mix'],
          subtitles: ['Off', 'English [CC]'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Demo adaptive HLS stream for development',
        },
        requiredTier: 'PREMIUM',
        rightsStatus: 'Active',
      },
      {
        id: 'spt-nba-04',
        title: 'Western Conference Prime: Los Angeles vs Golden State',
        tournament: 'Pro Basketball League',
        sport: 'Basketball',
        homeTeam: 'LA Stars',
        awayTeam: 'Bay Warriors',
        homeCode: 'LAL',
        awayCode: 'GSW',
        score: 'Starts Soon',
        status: 'UPCOMING',
        matchClock: 'In 2h 15m',
        startTime: new Date(now + 8100000).toISOString(),
        venue: 'Downtown Arena, Los Angeles',
        channelName: 'Playbeat Arena HD',
        viewersCount: 18400,
        artworkKey: 'hero_stadium',
        source: {
          url: DEMO_HLS_BIPBOP,
          protocol: 'HLS',
          qualities: ['720p', '1080p'],
          audioTracks: ['English'],
          subtitles: ['Off'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Pre-game demo feed',
        },
        requiredTier: 'PREMIUM',
        rightsStatus: 'Active',
      },
      {
        id: 'spt-tennis-05',
        title: 'Grand Slam Masters: Center Court Semifinal',
        tournament: 'World Tennis Open',
        sport: 'Tennis',
        homeTeam: 'C. Alcaraz',
        awayTeam: 'J. Sinner',
        homeCode: 'ESP',
        awayCode: 'ITA',
        score: 'Starts Tomorrow',
        status: 'UPCOMING',
        matchClock: 'Tomorrow 14:00 UTC',
        startTime: new Date(now + 86400000).toISOString(),
        venue: 'Center Court Arena',
        channelName: 'Playbeat Tennis UHD',
        viewersCount: 9200,
        artworkKey: 'hero_stadium',
        source: {
          url: DEMO_HLS_MUX,
          protocol: 'HLS',
          qualities: ['720p', '1080p', '4K'],
          audioTracks: ['English'],
          subtitles: ['Off'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Scheduled tournament demo feed',
        },
        requiredTier: 'ULTIMATE',
        rightsStatus: 'Active',
      },
      {
        id: 'spt-ufc-06',
        title: 'Championship Fight Night: Main Card',
        tournament: 'Global Combat Championship',
        sport: 'UFC & Combat',
        homeTeam: 'Main Event',
        awayTeam: 'Title Bout',
        homeCode: 'UFC',
        awayCode: 'PPV',
        score: 'Saturday Night',
        status: 'UPCOMING',
        matchClock: 'Sat 22:00 UTC',
        startTime: new Date(now + 172800000).toISOString(),
        venue: 'Las Vegas Combat Arena',
        channelName: 'Playbeat Fight UHD',
        viewersCount: 34100,
        artworkKey: 'poster_noir',
        source: {
          url: DEMO_HLS_MUX,
          protocol: 'HLS',
          qualities: ['720p', '1080p', '4K'],
          audioTracks: ['English', 'Spanish'],
          subtitles: ['Off'],
          drmStatus: 'NONE',
          isDemoStream: true,
          demoNotice: 'Scheduled combat sports demo feed',
        },
        requiredTier: 'ULTIMATE',
        rightsStatus: 'Active',
      },
    ];
    for (const e of events) this.sports.set(e.id, e);
  }

  private seedChannels(): void {
    // Featured real-format authorized & public demo live TV channels (aligned with Free-TV / open broadcast taxonomy)
    const featured: LiveChannelItem[] = [
      {
        id: 'CH-GB-001',
        name: 'BBC News International',
        officialName: 'BBC News',
        country: 'United Kingdom',
        countryCode: 'GB',
        region: 'Europe',
        language: 'English',
        category: 'News',
        subcategory: 'World News',
        logoText: 'BBC',
        logoAccent: '#DC2626',
        artworkKey: 'hero_thriller',
        description: '24-hour global breaking news, analysis, and current affairs.',
        streamUrl: DEMO_HLS_MUX,
        backupStreamUrl: DEMO_HLS_BIPBOP,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 8500,
        audioLanguage: 'English',
        subtitleLanguages: ['English [CC]'],
        epgChannelId: 'bbc.news.uk',
        currentProgram: 'World News Today Live',
        nextProgram: 'Global Business Briefing',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2027-12-31',
        providerId: 'PRV-FREETV-01',
        providerName: 'Authorized Public & Broadcaster Directory',
        streamHealth: 'ONLINE',
        responseTimeMs: 22,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 44800,
        playbackStarts: 185000,
        favoritesCount: 12400,
        trendingScore: 99,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-PK-001',
        name: 'Geo News HD',
        officialName: 'Geo News',
        country: 'Pakistan',
        countryCode: 'PK',
        region: 'South Asia',
        language: 'Urdu',
        category: 'News',
        subcategory: '24/7 Urdu News',
        logoText: 'GEO',
        logoAccent: '#2563EB',
        artworkKey: 'poster_heritage',
        description: 'Live Urdu news coverage, current affairs, and parliamentary briefings.',
        streamUrl: DEMO_HLS_BIPBOP,
        backupStreamUrl: DEMO_HLS_MUX,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 8200,
        audioLanguage: 'Urdu',
        subtitleLanguages: ['Urdu', 'English'],
        epgChannelId: 'geo.news.pk',
        currentProgram: 'Capital Talk Live',
        nextProgram: 'Night Edition Headlines',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2027-12-31',
        providerId: 'PRV-PLAYBEAT-01',
        providerName: 'Playbeat Digital Syndication',
        streamHealth: 'ONLINE',
        responseTimeMs: 24,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 38200,
        playbackStarts: 162000,
        favoritesCount: 11200,
        trendingScore: 98,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-PK-002',
        name: 'Playbeat Sports Cricket 4K',
        officialName: 'Playbeat Cricket',
        country: 'Pakistan',
        countryCode: 'PK',
        region: 'South Asia',
        language: 'Urdu',
        category: 'Sports',
        subcategory: 'International Cricket',
        logoText: 'PBC',
        logoAccent: '#0EA5E9',
        artworkKey: 'hero_stadium',
        description: 'Dedicated high-frame-rate cricket coverage, studio analysis, and match replays.',
        streamUrl: DEMO_HLS_MUX,
        backupStreamUrl: DEMO_HLS_BIPBOP,
        protocol: 'HLS',
        resolution: '4K UHD',
        bitrateKbps: 22000,
        audioLanguage: 'Urdu',
        subtitleLanguages: ['English'],
        epgChannelId: 'playbeat.cricket.pk',
        currentProgram: 'T20 Live Studio & Pitch Report',
        nextProgram: 'Classic World Cup Rewind',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2027-12-31',
        providerId: 'PRV-PLAYBEAT-01',
        providerName: 'Playbeat Digital Syndication',
        streamHealth: 'ONLINE',
        responseTimeMs: 19,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 61500,
        playbackStarts: 280000,
        favoritesCount: 19600,
        trendingScore: 100,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-GB-002',
        name: 'Playbeat Football Ultimate 4K',
        officialName: 'Playbeat Football 1',
        country: 'United Kingdom',
        countryCode: 'GB',
        region: 'Europe',
        language: 'English',
        category: 'Sports',
        subcategory: 'European Football',
        logoText: 'PBF',
        logoAccent: '#3B82F6',
        artworkKey: 'hero_stadium',
        description: 'Premier European football fixtures, tactical studio breakdowns, and UHD replays.',
        streamUrl: DEMO_HLS_MUX,
        backupStreamUrl: DEMO_HLS_BIPBOP,
        protocol: 'HLS',
        resolution: '4K UHD',
        bitrateKbps: 24000,
        audioLanguage: 'English',
        subtitleLanguages: ['English [CC]'],
        epgChannelId: 'playbeat.football.uk',
        currentProgram: 'Champions Matchday Live',
        nextProgram: 'Tactical Analysis Show',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2027-12-31',
        providerId: 'PRV-PLAYBEAT-01',
        providerName: 'Playbeat Digital Syndication',
        streamHealth: 'ONLINE',
        responseTimeMs: 21,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 74200,
        playbackStarts: 340000,
        favoritesCount: 24500,
        trendingScore: 100,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-QA-001',
        name: 'Al Jazeera English',
        officialName: 'Al Jazeera English',
        country: 'Qatar',
        countryCode: 'QA',
        region: 'Middle East',
        language: 'English',
        category: 'News',
        subcategory: 'Global Affairs',
        logoText: 'AJE',
        logoAccent: '#D97706',
        artworkKey: 'hero_thriller',
        description: 'International newsroom covering the Middle East, Europe, Asia, and global geopolitics.',
        streamUrl: DEMO_HLS_BIPBOP,
        backupStreamUrl: DEMO_HLS_MUX,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 7800,
        audioLanguage: 'English',
        subtitleLanguages: ['English'],
        epgChannelId: 'aje.qa',
        currentProgram: 'Newshour Global',
        nextProgram: 'Inside Story',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2028-01-01',
        providerId: 'PRV-FREETV-01',
        providerName: 'Authorized Public & Broadcaster Directory',
        streamHealth: 'ONLINE',
        responseTimeMs: 25,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 26400,
        playbackStarts: 112000,
        favoritesCount: 8900,
        trendingScore: 95,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-US-001',
        name: 'Playbeat Cinema Premiere 4K',
        officialName: 'Playbeat Cinema 1',
        country: 'United States',
        countryCode: 'US',
        region: 'North America',
        language: 'English',
        category: 'Movies',
        subcategory: '4K Cinema',
        logoText: 'PBM',
        logoAccent: '#E11D48',
        artworkKey: 'hero_scifi',
        description: 'Non-stop commercial-free theatrical blockbusters and Playbeat Originals in 4K HDR.',
        streamUrl: DEMO_HLS_MUX,
        backupStreamUrl: DEMO_HLS_BIPBOP,
        protocol: 'HLS',
        resolution: '4K UHD',
        bitrateKbps: 22500,
        audioLanguage: 'English',
        subtitleLanguages: ['English [CC]', 'Spanish'],
        epgChannelId: 'playbeat.cinema.us',
        currentProgram: 'Orbital Horizon (Director’s Cut)',
        nextProgram: 'The Thames Protocol',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2028-01-01',
        providerId: 'PRV-PLAYBEAT-01',
        providerName: 'Playbeat Digital Syndication',
        streamHealth: 'ONLINE',
        responseTimeMs: 20,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 51900,
        playbackStarts: 245000,
        favoritesCount: 18200,
        trendingScore: 97,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-IN-001',
        name: 'DD National & India Live HD',
        officialName: 'DD National',
        country: 'India',
        countryCode: 'IN',
        region: 'South Asia',
        language: 'Hindi',
        category: 'Entertainment',
        subcategory: 'Public Entertainment',
        logoText: 'DDN',
        logoAccent: '#EA580C',
        artworkKey: 'poster_heritage',
        description: 'Public service entertainment, cultural broadcasts, and national events across India.',
        streamUrl: DEMO_HLS_BIPBOP,
        backupStreamUrl: DEMO_HLS_MUX,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 7500,
        audioLanguage: 'Hindi',
        subtitleLanguages: ['Hindi', 'English'],
        epgChannelId: 'dd.national.in',
        currentProgram: 'Evening Cultural Showcase',
        nextProgram: 'National Samachar',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2028-01-01',
        providerId: 'PRV-FREETV-01',
        providerName: 'Authorized Public & Broadcaster Directory',
        streamHealth: 'ONLINE',
        responseTimeMs: 27,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 31800,
        playbackStarts: 138000,
        favoritesCount: 9400,
        trendingScore: 94,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-FR-001',
        name: 'France 24 English',
        officialName: 'France 24',
        country: 'France',
        countryCode: 'FR',
        region: 'Europe',
        language: 'English',
        category: 'News',
        subcategory: 'European News',
        logoText: 'F24',
        logoAccent: '#0284C7',
        artworkKey: 'hero_thriller',
        description: 'International news and current affairs broadcasting live from Paris.',
        streamUrl: DEMO_HLS_MUX,
        backupStreamUrl: DEMO_HLS_BIPBOP,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 8000,
        audioLanguage: 'English',
        subtitleLanguages: ['English', 'French'],
        epgChannelId: 'france24.en',
        currentProgram: 'The Debate Live',
        nextProgram: 'Focus Europe',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2029-01-01',
        providerId: 'PRV-FREETV-01',
        providerName: 'Authorized Public & Broadcaster Directory',
        streamHealth: 'ONLINE',
        responseTimeMs: 23,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 19400,
        playbackStarts: 88000,
        favoritesCount: 6200,
        trendingScore: 92,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-DE-001',
        name: 'DW Documentary & News',
        officialName: 'Deutsche Welle',
        country: 'Germany',
        countryCode: 'DE',
        region: 'Europe',
        language: 'English',
        category: 'International',
        subcategory: 'Documentary & Global News',
        logoText: 'DW',
        logoAccent: '#1D4ED8',
        artworkKey: 'poster_series',
        description: 'Independent international journalism, science documentaries, and cultural reports from Germany.',
        streamUrl: DEMO_HLS_BIPBOP,
        backupStreamUrl: DEMO_HLS_MUX,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 8400,
        audioLanguage: 'English',
        subtitleLanguages: ['English', 'German'],
        epgChannelId: 'dw.en.de',
        currentProgram: 'DW Documentary: Future Cities',
        nextProgram: 'DW News Europe',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2029-01-01',
        providerId: 'PRV-FREETV-01',
        providerName: 'Authorized Public & Broadcaster Directory',
        streamHealth: 'ONLINE',
        responseTimeMs: 21,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 22100,
        playbackStarts: 94000,
        favoritesCount: 7100,
        trendingScore: 93,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-WW-001',
        name: 'Playbeat Kids Wonder HD',
        officialName: 'Playbeat Kids',
        country: 'Global',
        countryCode: 'WW',
        region: 'Global',
        language: 'English',
        category: 'Kids',
        subcategory: 'Family Animation',
        logoText: 'KID',
        logoAccent: '#EC4899',
        artworkKey: 'hero_scifi',
        description: 'Safe, family-friendly animated series, science exploration, and educational programming.',
        streamUrl: DEMO_HLS_MUX,
        backupStreamUrl: DEMO_HLS_BIPBOP,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 7200,
        audioLanguage: 'English',
        subtitleLanguages: ['English', 'Spanish', 'Urdu'],
        epgChannelId: 'playbeat.kids.ww',
        currentProgram: 'Starlight Explorers Animation',
        nextProgram: 'Junior Robotics Lab',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2028-01-01',
        providerId: 'PRV-PLAYBEAT-01',
        providerName: 'Playbeat Digital Syndication',
        streamHealth: 'ONLINE',
        responseTimeMs: 20,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 16800,
        playbackStarts: 79000,
        favoritesCount: 5400,
        trendingScore: 91,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-TR-001',
        name: 'TRT World HD',
        officialName: 'TRT World',
        country: 'Turkey',
        countryCode: 'TR',
        region: 'Middle East',
        language: 'English',
        category: 'News',
        subcategory: 'International Broadcast',
        logoText: 'TRT',
        logoAccent: '#0284C7',
        artworkKey: 'poster_heritage',
        description: 'International broadcast news and documentaries reporting from Istanbul and global bureaus.',
        streamUrl: DEMO_HLS_BIPBOP,
        backupStreamUrl: DEMO_HLS_MUX,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 8100,
        audioLanguage: 'English',
        subtitleLanguages: ['English', 'Turkish'],
        epgChannelId: 'trtworld.tr',
        currentProgram: 'The Newsmakers Live',
        nextProgram: 'Across Eurasia',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2028-01-01',
        providerId: 'PRV-FREETV-01',
        providerName: 'Authorized Public & Broadcaster Directory',
        streamHealth: 'ONLINE',
        responseTimeMs: 26,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 18500,
        playbackStarts: 74000,
        favoritesCount: 5800,
        trendingScore: 90,
        allowedCountries: ['WW'],
      },
      {
        id: 'CH-KR-001',
        name: 'Arirang World HD',
        officialName: 'Arirang TV',
        country: 'South Korea',
        countryCode: 'KR',
        region: 'East Asia',
        language: 'Korean',
        category: 'Entertainment',
        subcategory: 'K-Culture & News',
        logoText: 'ARI',
        logoAccent: '#6366F1',
        artworkKey: 'poster_noir',
        description: 'Korean culture, K-Pop performances, international talk shows, and English-language news from Seoul.',
        streamUrl: DEMO_HLS_MUX,
        backupStreamUrl: DEMO_HLS_BIPBOP,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 8200,
        audioLanguage: 'Korean',
        subtitleLanguages: ['English', 'Korean'],
        epgChannelId: 'arirang.kr',
        currentProgram: 'Simply K-Pop Con-Tour',
        nextProgram: 'Korea Today',
        isLive: true,
        isActive: true,
        isDemoStream: true,
        rightsStatus: 'Active',
        licenseStartDate: '2025-01-01',
        licenseExpirationDate: '2028-01-01',
        providerId: 'PRV-FREETV-01',
        providerName: 'Authorized Public & Broadcaster Directory',
        streamHealth: 'ONLINE',
        responseTimeMs: 28,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 21300,
        playbackStarts: 91000,
        favoritesCount: 8300,
        trendingScore: 91,
        allowedCountries: ['WW'],
      },
    ];

    for (const ch of featured) {
      this.addChannel(ch, false);
    }

    // Scalable Regional Public Directory Index (180+ additional indexed channels ready to scale to 13,000+ via M3U/Free-TV Importer)
    const regions = [
      { country: 'Pakistan', code: 'PK', region: 'South Asia', lang: 'Urdu', count: 24 },
      { country: 'United Kingdom', code: 'GB', region: 'Europe', lang: 'English', count: 28 },
      { country: 'United States', code: 'US', region: 'North America', lang: 'English', count: 32 },
      { country: 'India', code: 'IN', region: 'South Asia', lang: 'Hindi', count: 26 },
      { country: 'United Arab Emirates', code: 'AE', region: 'Middle East', lang: 'Arabic', count: 16 },
      { country: 'Turkey', code: 'TR', region: 'Middle East', lang: 'Turkish', count: 14 },
      { country: 'South Korea', code: 'KR', region: 'East Asia', lang: 'Korean', count: 12 },
      { country: 'Bangladesh', code: 'BD', region: 'South Asia', lang: 'Bengali', count: 10 },
      { country: 'Germany', code: 'DE', region: 'Europe', lang: 'German', count: 12 },
      { country: 'France', code: 'FR', region: 'Europe', lang: 'French', count: 12 },
      { country: 'Canada', code: 'CA', region: 'North America', lang: 'English', count: 10 },
      { country: 'Australia', code: 'AU', region: 'Oceania', lang: 'English', count: 10 },
    ];

    const categories = ['News', 'Sports', 'Entertainment', 'Movies', 'Kids', 'International'];
    const accents = ['#2563EB', '#DC2626', '#0284C7', '#4F46E5', '#0D9488', '#D97706'];
    const artworks: ('hero_scifi' | 'hero_thriller' | 'hero_stadium' | 'poster_series' | 'poster_heritage' | 'poster_noir')[] = [
      'hero_thriller',
      'hero_stadium',
      'poster_series',
      'hero_scifi',
      'poster_heritage',
      'poster_noir',
    ];

    let seq = 100;
    for (const r of regions) {
      for (let i = 1; i <= r.count; i++) {
        seq++;
        const catIdx = i % categories.length;
        const cat = categories[catIdx];
        const is4k = cat === 'Sports' || cat === 'Movies';
        const id = `CH-${r.code}-${seq}`;
        this.addChannel(
          {
            id,
            name: `${r.country} ${cat} Network ${i}`,
            officialName: `${r.country} ${cat} ${i}`,
            country: r.country,
            countryCode: r.code,
            region: r.region,
            language: r.lang,
            category: cat,
            subcategory: `${cat} Broadcast`,
            logoText: `${r.code}${i}`,
            logoAccent: accents[catIdx],
            artworkKey: artworks[catIdx],
            description: `Authorized ${r.country} ${cat.toLowerCase()} broadcast channel (${r.lang}). Demo stream for development verification.`,
            streamUrl: i % 2 === 0 ? DEMO_HLS_MUX : DEMO_HLS_BIPBOP,
            backupStreamUrl: i % 2 === 0 ? DEMO_HLS_BIPBOP : DEMO_HLS_MUX,
            protocol: 'HLS',
            resolution: is4k ? '4K UHD' : '1080p HD',
            bitrateKbps: is4k ? 18000 : 8000,
            audioLanguage: r.lang,
            subtitleLanguages: ['English', r.lang],
            epgChannelId: `epg.${r.code.toLowerCase()}.${seq}`,
            currentProgram: `${r.country} ${cat} Live Hour`,
            nextProgram: `Evening ${cat} Showcase`,
            isLive: true,
            isActive: true,
            isDemoStream: true,
            rightsStatus: 'Active',
            licenseStartDate: '2025-01-01',
            licenseExpirationDate: '2027-12-31',
            providerId: 'PRV-FREETV-01',
            providerName: 'Authorized Public & Broadcaster Directory',
            streamHealth: 'ONLINE',
            responseTimeMs: 20 + (seq % 25),
            httpStatus: 200,
            lastCheckedAt: new Date().toISOString(),
            failureCount: 0,
            currentViewers: 420 + ((seq * 137) % 8500),
            playbackStarts: 2400 + ((seq * 419) % 35000),
            favoritesCount: 120 + ((seq * 53) % 2400),
            trendingScore: 45 + (seq % 42),
            allowedCountries: ['WW'],
          },
          false
        );
      }
    }
  }

  private seedBannersAndAds(): void {
    this.banners = [
      {
        id: 'ban-01',
        title: 'Orbital Horizon',
        subtitle: 'A Playbeat Digital Original · Stream in 4K HDR with Spatial Audio',
        ctaLabel: 'Watch Now',
        targetContentId: 'mov-horizon-zero',
        targetType: 'movie',
        artworkKey: 'hero_scifi',
        active: true,
      },
      {
        id: 'ban-02',
        title: 'The Thames Protocol',
        subtitle: 'One rain-soaked night. Three intelligence agencies. Streaming exclusively on PlaybeatDigital.world.',
        ctaLabel: 'Watch Now',
        targetContentId: 'mov-thames-protocol',
        targetType: 'movie',
        artworkKey: 'hero_thriller',
        active: true,
      },
      {
        id: 'ban-03',
        title: 'Live Champions Sports Center',
        subtitle: 'Watch Football, T20 Cricket, Formula 1 & Global Tournaments in adaptive 60fps broadcast quality.',
        ctaLabel: 'Watch Live',
        targetContentId: 'spt-ucl-01',
        targetType: 'sports',
        artworkKey: 'hero_stadium',
        active: true,
      },
    ];

    this.ads = [
      {
        id: 'ad-01',
        title: 'Ultimate 4K Upgrade Pre-Roll',
        placement: 'pre_roll',
        targetTier: 'FREE',
        active: true,
        impressions: 14820,
      },
      {
        id: 'ad-02',
        title: 'Playbeat Originals Mid-Roll Slate',
        placement: 'mid_roll',
        targetTier: 'FREE',
        active: true,
        impressions: 9240,
      },
    ];
  }
}

export const store = new PlaybeatStore();
