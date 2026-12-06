import express from 'express';
import crypto from 'crypto';
import type { Request, Response } from 'express';
import type {
  ArtworkKey,
  BillingCycle,
  LiveChannelItem,
  MovieItem,
  MovieRegionCategory,
  SafeUserAccount,
  SeriesItem,
  SportsEventItem,
  SubscriptionTier,
  UserRole,
} from '../types/platform.ts';
import { store, USDT_TRC20_DEPOSIT_ADDRESS } from './store.ts';
import { importer } from './importer.ts';
import { probeR2 } from './r2.ts';
import { probeDatabase } from './db.ts';
import {
  attachOptionalAuth,
  createRateLimiter,
  createSessionToken,
  isAllowedAppOrigin,
  isSafeHttpUrl,
  requireAuth,
  requireRoles,
  sanitizeString,
  signOAuthState,
  verifyOAuthState,
} from './security.ts';
import type { AuthenticatedRequest } from './security.ts';

export const apiRouter = express.Router();

const authRateLimit = createRateLimiter(30, 60 * 1000);
const writeRateLimit = createRateLimiter(60, 60 * 1000);

apiRouter.use(attachOptionalAuth);

// ==========================================
// 1. HEALTH & ECOSYSTEM STATUS
// ==========================================
apiRouter.get('/health', async (_req, res: Response) => {
  const database = await probeDatabase();
  res.json({
    status: 'ok',
    platform: 'PlaybeatDigital.world',
    ecosystem: {
      main: 'playbeatdigital.world',
      companionApi: process.env.PLAYBEATTV_API_HOST || 'api.playbeattv.buzz',
      companionStream: process.env.PLAYBEATTV_STREAM_HOST || 'stream.playbeattv.buzz',
      companionAssets: process.env.PLAYBEATTV_ASSETS_HOST || 'assets.playbeattv.buzz',
      cloudflareR2Ready: Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.R2_ENDPOINT),
      mongodbReady: Boolean(process.env.MONGODB_URI),
      googleOAuthReady: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      adsTxtReady: true,
    },
    database,
    timestamp: new Date().toISOString(),
  });
});

// Live R2 service probe (S3 ListBuckets against the account endpoint)
apiRouter.get('/health/r2', async (_req, res: Response) => {
  try {
    res.json(await probeR2());
  } catch (err) {
    res.json({
      configured: false,
      state: 'error',
      detail: err instanceof Error ? err.message : 'R2 probe failed',
    });
  }
});

apiRouter.get('/stats', (_req, res: Response) => {
  res.json(store.getStats());
});

// ==========================================
// 2. AUTHENTICATION & USER ACCOUNTS
// ==========================================
apiRouter.get('/auth/admin-status', (_req, res: Response) => {
  res.json({
    adminConfigured: store.isAdminConfigured(),
    envManaged: Boolean(process.env.ADMIN_PASSCODE?.trim()),
  });
});

apiRouter.post('/auth/register', authRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const email = sanitizeString(req.body?.email, 120);
  const name = sanitizeString(req.body?.name, 80);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !email.includes('@') || password.length < 6) {
    res.status(400).json({ error: 'Valid email and password (minimum 6 characters) are required.' });
    return;
  }

  try {
    const user = store.registerUser(email, name || email.split('@')[0], password, 'email');
    const token = createSessionToken({ userId: user.id, email: user.email, role: user.role });
    res.status(201).json({ user, token });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Registration failed.';
    res.status(409).json({ error: message });
  }
});

apiRouter.post('/auth/login', authRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const email = sanitizeString(req.body?.email, 120);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = store.authenticateUser(email, password);
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = createSessionToken({ userId: user.id, email: user.email, role: user.role });
  res.json({ user, token });
});

apiRouter.post('/auth/forgot-password', authRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const email = sanitizeString(req.body?.email, 120);
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  res.json({
    success: true,
    message: 'If an account matches that address, password recovery instructions have been dispatched.',
  });
});

// First-run Admin Setup / Claim (locks automatically once claimed or ADMIN_PASSCODE is configured)
apiRouter.post('/auth/admin-claim', authRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const email = sanitizeString(req.body?.email, 120) || 'admin@playbeatdigital.world';
  const name = sanitizeString(req.body?.name, 80) || 'Super Admin';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (password.length < 8) {
    res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    return;
  }

  try {
    const user = store.claimInitialAdmin(email, name, password);
    const token = createSessionToken({ userId: user.id, email: user.email, role: user.role });
    res.status(201).json({ user, token });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Admin setup unavailable.';
    res.status(409).json({ error: message });
  }
});

// Admin passcode login (works with process.env.ADMIN_PASSCODE or claimed hash)
apiRouter.post('/auth/admin-login', authRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const email = sanitizeString(req.body?.email, 120);
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (!passcode) {
    res.status(400).json({ error: 'Admin password is required.' });
    return;
  }

  const user = store.verifyAdminPasscodeLogin(email, passcode);
  if (!user) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  const token = createSessionToken({ userId: user.id, email: user.email, role: user.role });
  res.json({ user, token });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = store.getUserById(req.auth!.userId);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  res.json({ user: store.toSafeUser(user) });
});

// Single-use in-memory ticket store for popup Google OAuth completion
const oauthExchangeTickets = new Map<
  string,
  { user: SafeUserAccount; token: string; exp: number }
>();

apiRouter.get('/auth/google/url', (req: AuthenticatedRequest, res: Response) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const requestedOrigin = sanitizeString(req.query.origin, 200);
  const fallbackOrigin = process.env.APP_URL?.trim() || 'https://playbeatdigital.world';
  const origin = isAllowedAppOrigin(requestedOrigin) ? requestedOrigin : fallbackOrigin;
  const redirectUri = `${origin.replace(/\/$/, '')}/oauth2callback`;

  if (!clientId || !clientSecret) {
    res.json({
      configured: false,
      redirectUri,
      error: 'Google OAuth client credentials are not set in the server environment yet.',
    });
    return;
  }

  const state = signOAuthState(origin, redirectUri);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    state,
  });

  res.json({
    configured: true,
    redirectUri,
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  });
});

apiRouter.post('/auth/google/exchange', authRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const ticket = sanitizeString(req.body?.ticket, 128);
  if (!ticket) {
    res.status(400).json({ error: 'OAuth exchange ticket is required.' });
    return;
  }
  const entry = oauthExchangeTickets.get(ticket);
  oauthExchangeTickets.delete(ticket);

  if (!entry || Date.now() > entry.exp) {
    res.status(401).json({ error: 'Google sign-in ticket expired or invalid. Please try again.' });
    return;
  }
  res.json({ user: entry.user, token: entry.token });
});

export async function handleGoogleOAuthCallback(req: Request, res: Response): Promise<void> {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const stateData = verifyOAuthState(state);

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!code || !stateData || !clientId || !clientSecret) {
    res.status(400).send(
      '<!doctype html><html><body style="font-family:sans-serif;background:#060913;color:#f8fafc;padding:32px;text-align:center;"><h3>Google Sign-In Could Not Be Verified</h3><p>Please close this window and try again from PlaybeatDigital.world.</p></body></html>'
    );
    return;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stateData.redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error('Token exchange rejected');
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const userInfo = (await userInfoRes.json()) as { email?: string; name?: string; email_verified?: boolean };
    if (!userInfoRes.ok || !userInfo.email) {
      throw new Error('Google user profile unavailable');
    }

    const user = store.findOrCreateGoogleUser(userInfo.email, userInfo.name || '');
    const sessionToken = createSessionToken({ userId: user.id, email: user.email, role: user.role });

    const ticket = crypto.randomBytes(24).toString('hex');
    oauthExchangeTickets.set(ticket, {
      user,
      token: sessionToken,
      exp: Date.now() + 60 * 1000,
    });

    const safeTicketJson = JSON.stringify(ticket);
    const safeOriginJson = JSON.stringify(stateData.origin);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html>
<head><title>PlaybeatDigital.world Sign-In</title></head>
<body style="font-family:sans-serif;background:#060913;color:#f8fafc;padding:32px;text-align:center;">
  <p>Authentication complete. Returning to PlaybeatDigital.world...</p>
  <script>
    (function () {
      var ticket = ${safeTicketJson};
      var targetOrigin = ${safeOriginJson};
      if (window.opener) {
        window.opener.postMessage({ type: 'PLAYBEAT_GOOGLE_AUTH_TICKET', ticket: ticket }, targetOrigin);
        window.close();
      } else {
        window.location.href = '/';
      }
    })();
  </script>
</body>
</html>`);
  } catch {
    res.status(500).send(
      '<!doctype html><html><body style="font-family:sans-serif;background:#060913;color:#f8fafc;padding:32px;text-align:center;"><h3>Google Sign-In Failed</h3><p>Please verify your OAuth redirect URI and try again.</p></body></html>'
    );
  }
}

// ==========================================
// 3. PROFILES, WATCHLIST, FAVORITES & HISTORY
// ==========================================
apiRouter.post('/profiles', requireAuth, writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const name = sanitizeString(req.body?.name, 40);
  const isKids = Boolean(req.body?.isKids);
  const language = sanitizeString(req.body?.language, 30) || 'English';
  const avatarColor = sanitizeString(req.body?.avatarColor, 20) || '#2563EB';

  if (!name) {
    res.status(400).json({ error: 'Profile name is required.' });
    return;
  }

  try {
    const user = store.addUserProfile(req.auth!.userId, name, isKids, language, avatarColor);
    res.status(201).json({ user });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add profile.' });
  }
});

apiRouter.post('/profiles/switch', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const profileId = sanitizeString(req.body?.profileId, 60);
  try {
    const user = store.switchUserProfile(req.auth!.userId, profileId);
    res.json({ user });
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to switch profile.' });
  }
});

apiRouter.post('/watchlist/toggle', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const contentId = sanitizeString(req.body?.contentId, 80);
  if (!contentId) {
    res.status(400).json({ error: 'contentId is required.' });
    return;
  }
  const user = store.toggleWatchlist(req.auth!.userId, contentId);
  res.json({ user });
});

apiRouter.post('/favorites/channels/toggle', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const channelId = sanitizeString(req.body?.channelId, 80);
  if (!channelId) {
    res.status(400).json({ error: 'channelId is required.' });
    return;
  }
  const user = store.toggleFavoriteChannel(req.auth!.userId, channelId);
  res.json({ user });
});

apiRouter.post('/watch-history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const contentId = sanitizeString(req.body?.contentId, 80);
  const contentType = req.body?.contentType as 'movie' | 'series' | 'sports' | 'live_tv';
  const title = sanitizeString(req.body?.title, 120);
  if (!contentId || !title) {
    res.status(400).json({ error: 'contentId and title are required.' });
    return;
  }
  const user = store.upsertWatchHistory(req.auth!.userId, {
    contentId,
    contentType: contentType || 'movie',
    title,
    subtitle: sanitizeString(req.body?.subtitle, 120),
    artworkKey: (req.body?.artworkKey as ArtworkKey) || 'hero_scifi',
    episodeId: sanitizeString(req.body?.episodeId, 60) || undefined,
    seasonNumber: typeof req.body?.seasonNumber === 'number' ? req.body.seasonNumber : undefined,
    episodeNumber: typeof req.body?.episodeNumber === 'number' ? req.body.episodeNumber : undefined,
    progressSeconds: Math.max(0, Number(req.body?.progressSeconds) || 0),
    durationSeconds: Math.max(1, Number(req.body?.durationSeconds) || 3600),
    updatedAt: new Date().toISOString(),
  });
  res.json({ user });
});

// ==========================================
// 4. SUBSCRIPTIONS & MEMBERSHIP CHECKOUT
// ==========================================
apiRouter.get('/plans', (_req, res: Response) => {
  res.json({
    plans: store.getPlans(),
    usdtPayment: {
      asset: 'USDT',
      network: 'TRX · Tron (TRC20)',
      depositAddress: USDT_TRC20_DEPOSIT_ADDRESS,
      qrImagePath: '/assets/aistudio/image_32055913.png',
    },
  });
});

apiRouter.post('/subscriptions/checkout', requireAuth, writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const tier = req.body?.tier as SubscriptionTier;
  const billingCycle = (req.body?.billingCycle as BillingCycle) || 'monthly';
  const promoCode = sanitizeString(req.body?.promoCode, 40) || undefined;
  const txHash = sanitizeString(req.body?.txHash, 100) || undefined;

  if (!['FREE', 'BASIC', 'PREMIUM', 'ULTIMATE'].includes(tier)) {
    res.status(400).json({ error: 'Invalid subscription tier.' });
    return;
  }

  try {
    const result = store.checkoutSubscription(req.auth!.userId, tier, billingCycle, promoCode, txHash);
    res.json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Checkout failed.' });
  }
});

apiRouter.get('/subscriptions/transactions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ transactions: store.getUserTransactions(req.auth!.userId) });
});

// ==========================================
// 5. CATALOG: MOVIES, SERIES, SPORTS, LIVE TV & EPG
// ==========================================
apiRouter.get('/homepage', (_req, res: Response) => {
  const movies = store.getMovies();
  const series = store.getSeries();
  const sports = store.getSportsEvents();
  const hotChannels = store.getHotLiveChannels(8);
  const banners = store.getBanners().filter((b) => b.active);

  res.json({
    banners,
    featuredMovies: movies.filter((m) => m.isFeatured || m.isOriginal),
    trendingNow: [...movies.filter((m) => m.isTrending)],
    mostWatchedMovies: [...movies].sort((a, b) => b.mostWatchedScore - a.mostWatchedScore),
    popularSeries: series,
    recentlyAdded: [...movies].sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
    topRatedMovies: [...movies].sort((a, b) => b.rating - a.rating),
    originals: movies.filter((m) => m.isOriginal),
    liveSportsNow: sports.filter((s) => s.status === 'LIVE'),
    upcomingSports: sports.filter((s) => s.status === 'UPCOMING'),
    liveChannels: hotChannels,
    stats: store.getStats(),
  });
});

apiRouter.get('/movies', (req: AuthenticatedRequest, res: Response) => {
  const items = store.getMovies({
    region: sanitizeString(req.query.region, 60) || undefined,
    genre: sanitizeString(req.query.genre, 40) || undefined,
    language: sanitizeString(req.query.language, 40) || undefined,
    search: sanitizeString(req.query.search, 100) || undefined,
    country: sanitizeString(req.query.country, 10) || undefined,
  });
  res.json({ items, total: items.length });
});

apiRouter.get('/movies/:id', (req: AuthenticatedRequest, res: Response) => {
  const movie = store.getMovieById(String(req.params.id));
  if (!movie) {
    res.status(404).json({ error: 'Movie not found.' });
    return;
  }
  const related = store
    .getMovies()
    .filter((m) => m.id !== movie.id && m.genres.some((g) => movie.genres.includes(g)))
    .slice(0, 6);
  res.json({ movie, related });
});

apiRouter.get('/series', (req: AuthenticatedRequest, res: Response) => {
  const items = store.getSeries({
    genre: sanitizeString(req.query.genre, 40) || undefined,
    language: sanitizeString(req.query.language, 40) || undefined,
    search: sanitizeString(req.query.search, 100) || undefined,
  });
  res.json({ items, total: items.length });
});

apiRouter.get('/series/:id', (req: AuthenticatedRequest, res: Response) => {
  const item = store.getSeriesById(String(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Web series not found.' });
    return;
  }
  res.json({ series: item });
});

apiRouter.get('/sports', (req: AuthenticatedRequest, res: Response) => {
  const sport = sanitizeString(req.query.sport, 40) || undefined;
  const items = store.getSportsEvents(sport);
  res.json({ items, total: items.length });
});

apiRouter.get('/channels', (req: AuthenticatedRequest, res: Response) => {
  const result = store.queryChannels({
    countryCode: sanitizeString(req.query.country, 10) || undefined,
    category: sanitizeString(req.query.category, 50) || undefined,
    language: sanitizeString(req.query.language, 40) || undefined,
    region: sanitizeString(req.query.region, 40) || undefined,
    resolution: sanitizeString(req.query.resolution, 20) || undefined,
    search: sanitizeString(req.query.search, 100) || undefined,
    limit: req.query.limit ? parseInt(String(req.query.limit), 10) : 24,
    offset: req.query.offset ? parseInt(String(req.query.offset), 10) : 0,
  });
  res.json(result);
});

apiRouter.get('/hot', (req: AuthenticatedRequest, res: Response) => {
  const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 8;
  res.json({ items: store.getHotLiveChannels(Math.min(Math.max(limit, 1), 24)) });
});

apiRouter.get('/epg/:channelId', (req: AuthenticatedRequest, res: Response) => {
  const channelId = String(req.params.channelId);
  res.json({ channelId, schedule: store.getEPGForChannel(channelId) });
});

apiRouter.get('/search', (req: AuthenticatedRequest, res: Response) => {
  const q = sanitizeString(req.query.q, 100);
  if (!q) {
    res.json({ movies: [], series: [], sports: [], channels: [] });
    return;
  }
  const movies = store.getMovies({ search: q }).slice(0, 10);
  const series = store.getSeries({ search: q }).slice(0, 10);
  const lower = q.toLowerCase();
  const sports = store
    .getSportsEvents()
    .filter(
      (s) =>
        s.title.toLowerCase().includes(lower) ||
        s.tournament.toLowerCase().includes(lower) ||
        s.sport.toLowerCase().includes(lower) ||
        s.homeTeam.toLowerCase().includes(lower) ||
        s.awayTeam.toLowerCase().includes(lower)
    )
    .slice(0, 8);
  const channels = store.queryChannels({ search: q, limit: 12 }).items;
  res.json({ movies, series, sports, channels });
});

// ==========================================
// 6. RBAC-PROTECTED ADMIN DASHBOARD APIS
// ==========================================
const ADMIN_STAFF_ROLES: UserRole[] = ['super_admin', 'content_manager', 'moderator', 'customer_support'];
const CONTENT_EDITOR_ROLES: UserRole[] = ['super_admin', 'content_manager'];
const SUPER_ADMIN_ONLY: UserRole[] = ['super_admin'];

apiRouter.get('/admin/overview', requireAuth, requireRoles(ADMIN_STAFF_ROLES), (_req, res: Response) => {
  res.json({
    stats: store.getStats(),
    plans: store.getPlans(),
    promoCodes: store.getPromoCodes(),
    banners: store.getBanners(),
    ads: store.getAds(),
    transactions: store.getAllTransactions().slice(0, 30),
    users: store.getAllSafeUsers(),
    auditLogs: store.getAuditLogs(),
  });
});

apiRouter.post('/admin/movies', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeString(req.body?.title, 120);
  const streamUrl = sanitizeString(req.body?.streamUrl, 500);
  if (!title || !isSafeHttpUrl(streamUrl)) {
    res.status(400).json({ error: 'Valid movie title and public HTTP/HTTPS stream URL are required.' });
    return;
  }

  const id = sanitizeString(req.body?.id, 60) || `mov-${crypto.randomBytes(4).toString('hex')}`;
  const movie: MovieItem = {
    id,
    title,
    originalTitle: sanitizeString(req.body?.originalTitle, 120) || title,
    regionCategory: (req.body?.regionCategory as MovieRegionCategory) || 'Hollywood',
    genres: Array.isArray(req.body?.genres) && req.body.genres.length > 0 ? req.body.genres : ['Drama'],
    releaseYear: Number(req.body?.releaseYear) || 2026,
    runtimeMinutes: Number(req.body?.runtimeMinutes) || 120,
    rating: Math.min(10, Math.max(1, Number(req.body?.rating) || 8.4)),
    maturityRating: sanitizeString(req.body?.maturityRating, 12) || 'PG-13',
    language: sanitizeString(req.body?.language, 40) || 'English',
    country: sanitizeString(req.body?.country, 60) || 'United States',
    director: sanitizeString(req.body?.director, 80) || 'Playbeat Studios',
    cast: Array.isArray(req.body?.cast) ? req.body.cast : ['Featured Ensemble'],
    description: sanitizeString(req.body?.description, 600) || 'Licensed feature presentation on PlaybeatDigital.world.',
    artworkKey: (req.body?.artworkKey as ArtworkKey) || 'hero_scifi',
    trailerUrl: isSafeHttpUrl(String(req.body?.trailerUrl || '')) ? String(req.body.trailerUrl) : streamUrl,
    source: {
      url: streamUrl,
      protocol: streamUrl.endsWith('.m3u8') ? 'HLS' : 'MP4',
      qualities: ['480p', '720p', '1080p', '4K'],
      audioTracks: [sanitizeString(req.body?.language, 40) || 'English'],
      subtitles: ['Off', 'English [CC]'],
      drmStatus: 'NONE',
      isDemoStream: Boolean(req.body?.isDemoStream),
    },
    requiredTier: (req.body?.requiredTier as SubscriptionTier) || 'BASIC',
    isOriginal: Boolean(req.body?.isOriginal),
    isTrending: Boolean(req.body?.isTrending),
    mostWatchedScore: 90,
    addedAt: new Date().toISOString(),
    rightsStatus: 'Active',
    allowedCountries: Array.isArray(req.body?.allowedCountries) ? req.body.allowedCountries : ['WW'],
  };

  const saved = store.upsertMovie(movie, req.auth!.email, req.auth!.role);
  res.status(201).json({ movie: saved });
});

apiRouter.delete('/admin/movies/:id', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const deleted = store.deleteMovie(String(req.params.id), req.auth!.email, req.auth!.role);
  if (!deleted) {
    res.status(404).json({ error: 'Movie not found.' });
    return;
  }
  res.json({ success: true });
});

apiRouter.post('/admin/series', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeString(req.body?.title, 120);
  const streamUrl = sanitizeString(req.body?.streamUrl, 500);
  if (!title || !isSafeHttpUrl(streamUrl)) {
    res.status(400).json({ error: 'Valid series title and episode stream URL are required.' });
    return;
  }
  const id = sanitizeString(req.body?.id, 60) || `ser-${crypto.randomBytes(4).toString('hex')}`;
  const item: SeriesItem = {
    id,
    title,
    genres: Array.isArray(req.body?.genres) && req.body.genres.length > 0 ? req.body.genres : ['Drama'],
    language: sanitizeString(req.body?.language, 40) || 'English',
    country: sanitizeString(req.body?.country, 60) || 'United Kingdom',
    releaseYear: Number(req.body?.releaseYear) || 2026,
    rating: Number(req.body?.rating) || 8.6,
    maturityRating: 'TV-14',
    cast: ['Featured Cast'],
    creator: sanitizeString(req.body?.creator, 80) || 'Playbeat Originals',
    description: sanitizeString(req.body?.description, 600) || 'Licensed episodic series.',
    artworkKey: (req.body?.artworkKey as ArtworkKey) || 'poster_series',
    trailerUrl: streamUrl,
    requiredTier: (req.body?.requiredTier as SubscriptionTier) || 'BASIC',
    isOriginal: Boolean(req.body?.isOriginal),
    isTrending: true,
    hasNewEpisode: true,
    addedAt: new Date().toISOString(),
    rightsStatus: 'Active',
    allowedCountries: ['WW'],
    seasons: [
      {
        seasonNumber: 1,
        title: 'Season 1',
        releaseYear: 2026,
        episodes: [
          {
            id: `ep-${crypto.randomBytes(3).toString('hex')}`,
            episodeNumber: 1,
            title: sanitizeString(req.body?.episodeTitle, 100) || 'Pilot Episode',
            description: 'Series premiere episode.',
            durationMinutes: 52,
            releaseDate: new Date().toISOString().slice(0, 10),
            artworkKey: (req.body?.artworkKey as ArtworkKey) || 'poster_series',
            skipIntroSec: 35,
            skipRecapSec: 15,
            source: {
              url: streamUrl,
              protocol: streamUrl.endsWith('.m3u8') ? 'HLS' : 'MP4',
              qualities: ['480p', '720p', '1080p', '4K'],
              audioTracks: [sanitizeString(req.body?.language, 40) || 'English'],
              subtitles: ['Off', 'English [CC]'],
              drmStatus: 'NONE',
              isDemoStream: Boolean(req.body?.isDemoStream),
            },
          },
        ],
      },
    ],
  };

  res.status(201).json({ series: store.upsertSeries(item, req.auth!.email, req.auth!.role) });
});

apiRouter.delete('/admin/series/:id', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const ok = store.deleteSeries(String(req.params.id), req.auth!.email, req.auth!.role);
  if (!ok) {
    res.status(404).json({ error: 'Series not found.' });
    return;
  }
  res.json({ success: true });
});

apiRouter.post('/admin/sports', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeString(req.body?.title, 140);
  const streamUrl = sanitizeString(req.body?.streamUrl, 500);
  if (!title || !isSafeHttpUrl(streamUrl)) {
    res.status(400).json({ error: 'Valid event title and licensed stream URL are required.' });
    return;
  }
  const event: SportsEventItem = {
    id: `spt-${crypto.randomBytes(4).toString('hex')}`,
    title,
    tournament: sanitizeString(req.body?.tournament, 80) || 'International Championship',
    sport: req.body?.sport || 'Football',
    homeTeam: sanitizeString(req.body?.homeTeam, 50) || 'Home Squad',
    awayTeam: sanitizeString(req.body?.awayTeam, 50) || 'Away Squad',
    homeCode: sanitizeString(req.body?.homeTeam, 3).toUpperCase() || 'HOM',
    awayCode: sanitizeString(req.body?.awayTeam, 3).toUpperCase() || 'AWY',
    score: sanitizeString(req.body?.score, 30) || '0 - 0',
    status: req.body?.status === 'UPCOMING' || req.body?.status === 'FINISHED' ? req.body.status : 'LIVE',
    matchClock: sanitizeString(req.body?.matchClock, 30) || 'LIVE',
    startTime: new Date().toISOString(),
    venue: sanitizeString(req.body?.venue, 80) || 'International Stadium',
    channelName: sanitizeString(req.body?.channelName, 60) || 'Playbeat Sports HD',
    viewersCount: 0,
    artworkKey: 'hero_stadium',
    source: {
      url: streamUrl,
      protocol: streamUrl.endsWith('.m3u8') ? 'HLS' : 'MP4',
      qualities: ['720p', '1080p', '4K'],
      audioTracks: ['English Commentary'],
      subtitles: ['Off'],
      drmStatus: 'NONE',
      isDemoStream: Boolean(req.body?.isDemoStream),
    },
    requiredTier: (req.body?.requiredTier as SubscriptionTier) || 'PREMIUM',
    rightsStatus: 'Active',
  };

  res.status(201).json({ event: store.upsertSportsEvent(event, req.auth!.email, req.auth!.role) });
});

apiRouter.delete('/admin/sports/:id', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const ok = store.deleteSportsEvent(String(req.params.id), req.auth!.email, req.auth!.role);
  if (!ok) {
    res.status(404).json({ error: 'Sports event not found.' });
    return;
  }
  res.json({ success: true });
});

apiRouter.post('/admin/channels', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const name = sanitizeString(req.body?.name, 100);
  const streamUrl = sanitizeString(req.body?.streamUrl, 500);
  if (!name || !isSafeHttpUrl(streamUrl)) {
    res.status(400).json({ error: 'Valid channel name and public HTTP/HTTPS stream URL are required.' });
    return;
  }

  const countryCode = sanitizeString(req.body?.countryCode, 2).toUpperCase() || 'WW';
  const ch: LiveChannelItem = {
    id: `CH-ADM-${crypto.randomBytes(4).toString('hex')}`,
    name,
    officialName: store.normalizeChannelName(name) || name,
    country: sanitizeString(req.body?.country, 50) || 'Global',
    countryCode,
    region: sanitizeString(req.body?.region, 40) || 'Global',
    language: sanitizeString(req.body?.language, 40) || 'English',
    category: sanitizeString(req.body?.category, 40) || 'Entertainment',
    subcategory: 'Authorized Broadcaster',
    logoText: name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV',
    logoAccent: '#2563EB',
    artworkKey: 'hero_thriller',
    description: sanitizeString(req.body?.description, 300) || 'Authorized live broadcast channel.',
    streamUrl,
    protocol: 'HLS',
    resolution: '1080p HD',
    bitrateKbps: 8500,
    audioLanguage: sanitizeString(req.body?.language, 40) || 'English',
    subtitleLanguages: ['English'],
    epgChannelId: `epg.${countryCode.toLowerCase()}.${Date.now()}`,
    currentProgram: `${name} Live`,
    nextProgram: 'Scheduled Broadcast',
    isLive: true,
    isActive: true,
    isDemoStream: Boolean(req.body?.isDemoStream),
    rightsStatus: 'Active',
    licenseStartDate: new Date().toISOString().slice(0, 10),
    licenseExpirationDate: '2027-12-31',
    providerId: 'PRV-ADMIN',
    providerName: 'Authorized Direct Broadcaster',
    streamHealth: 'ONLINE',
    responseTimeMs: 24,
    httpStatus: 200,
    lastCheckedAt: new Date().toISOString(),
    failureCount: 0,
    currentViewers: 0,
    playbackStarts: 0,
    favoritesCount: 0,
    trendingScore: 75,
    allowedCountries: ['WW'],
  };

  const added = store.addChannel(ch, true);
  if (!added.success) {
    res.status(409).json({ error: 'Duplicate channel detected for this country.' });
    return;
  }
  store.recordAudit(req.auth!.email, req.auth!.role, 'CHANNEL_CREATED', `${ch.name} (${ch.id})`);
  res.status(201).json({ channel: ch });
});

apiRouter.delete('/admin/channels/:id', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const ok = store.deleteChannel(String(req.params.id), req.auth!.email, req.auth!.role);
  if (!ok) {
    res.status(404).json({ error: 'Channel not found.' });
    return;
  }
  res.json({ success: true });
});

apiRouter.post('/admin/channels/:id/verify', requireAuth, requireRoles(ADMIN_STAFF_ROLES), (req: AuthenticatedRequest, res: Response) => {
  try {
    const channelId = String(req.params.id);
    const result = store.verifyChannelHealth(channelId);
    res.json({ channelId, ...result });
  } catch (err: unknown) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Channel not found.' });
  }
});

apiRouter.post('/admin/import', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const format = sanitizeString(req.body?.format, 10).toLowerCase() || 'm3u';
  const content = typeof req.body?.content === 'string' ? req.body.content : '';
  if (!content.trim()) {
    res.status(400).json({ error: 'Playlist content is required.' });
    return;
  }
  try {
    const report = format === 'json' ? importer.parseJSON(content) : importer.parseM3U(content);
    res.json(report);
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Import failed.' });
  }
});

apiRouter.post('/admin/channels/publish', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const records = req.body?.records;
  if (!Array.isArray(records)) {
    res.status(400).json({ error: 'records array is required.' });
    return;
  }
  const role = req.auth!.role === 'super_admin' ? 'super_admin' : 'content_manager';
  const publishedCount = importer.commitVerifiedChannels(records, req.auth!.email, role);
  res.json({
    success: true,
    publishedCount,
    totalChannelsNow: store.getStats().totalChannels,
  });
});

apiRouter.put('/admin/plans/:tier', requireAuth, requireRoles(SUPER_ADMIN_ONLY), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const tier = String(req.params.tier).toUpperCase() as SubscriptionTier;
  const monthlyPrice = Number(req.body?.monthlyPrice);
  const yearlyPrice = Number(req.body?.yearlyPrice);
  if (Number.isNaN(monthlyPrice) || Number.isNaN(yearlyPrice) || monthlyPrice < 0 || yearlyPrice < 0) {
    res.status(400).json({ error: 'Valid non-negative monthly and yearly prices are required.' });
    return;
  }
  try {
    const plan = store.updatePlanPrice(tier, monthlyPrice, yearlyPrice, req.auth!.email, req.auth!.role);
    res.json({ plan });
  } catch (err: unknown) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Plan not found.' });
  }
});

apiRouter.post('/admin/transactions/:id/verify', requireAuth, requireRoles(SUPER_ADMIN_ONLY), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const approve = req.body?.approve !== false;
  try {
    const transaction = store.confirmTransaction(String(req.params.id), approve, req.auth!.email, req.auth!.role);
    res.json({ transaction });
  } catch (err: unknown) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Transaction not found.' });
  }
});

apiRouter.post('/admin/promos', requireAuth, requireRoles(SUPER_ADMIN_ONLY), writeRateLimit, (req: AuthenticatedRequest, res: Response) => {
  const code = sanitizeString(req.body?.code, 30);
  const discountPercent = Number(req.body?.discountPercent);
  const expiresAt = sanitizeString(req.body?.expiresAt, 30) || '2027-12-31';
  if (!code || Number.isNaN(discountPercent)) {
    res.status(400).json({ error: 'Promo code and discount percentage are required.' });
    return;
  }
  const promo = store.addPromoCode(code, discountPercent, expiresAt, req.auth!.email, req.auth!.role);
  res.status(201).json({ promo });
});

apiRouter.put('/admin/users/:id/role', requireAuth, requireRoles(SUPER_ADMIN_ONLY), (req: AuthenticatedRequest, res: Response) => {
  const role = req.body?.role as UserRole;
  if (!['customer', 'super_admin', 'content_manager', 'moderator', 'customer_support'].includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }
  try {
    const user = store.updateUserRole(String(req.params.id), role, req.auth!.email, req.auth!.role);
    res.json({ user });
  } catch (err: unknown) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'User not found.' });
  }
});

apiRouter.post('/admin/ads/:id/toggle', requireAuth, requireRoles(CONTENT_EDITOR_ROLES), (req: AuthenticatedRequest, res: Response) => {
  const ad = store.toggleAdCampaign(String(req.params.id), req.auth!.email, req.auth!.role);
  if (!ad) {
    res.status(404).json({ error: 'Ad campaign not found.' });
    return;
  }
  res.json({ ad });
});
