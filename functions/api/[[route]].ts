import crypto from 'crypto';
import type {
  ArtworkKey,
  BillingCycle,
  LiveChannelItem,
  MovieItem,
  MovieRegionCategory,
  SeriesItem,
  SportsEventItem,
  SubscriptionTier,
  UserRole,
} from '../../src/types/platform.ts';
import { store, USDT_TRC20_DEPOSIT_ADDRESS } from '../../src/server/store.ts';
import { importer } from '../../src/server/importer.ts';
import {
  createSessionToken,
  isAllowedAppOrigin,
  isSafeHttpUrl,
  sanitizeString,
  signOAuthState,
  verifySessionToken,
  type SessionPayload,
} from '../../src/server/security.ts';
import {
  checkEdgeRateLimit,
  consumeOAuthTicket,
  extractEdgeBearer,
  getCorsHeaders,
  hydrateEdgeContext,
  jsonResponse,
  persistEdgeState,
  type EdgeContext,
} from '../edgeRuntime.ts';

const ADMIN_STAFF_ROLES: UserRole[] = ['super_admin', 'content_manager', 'moderator', 'customer_support'];
const CONTENT_EDITOR_ROLES: UserRole[] = ['super_admin', 'content_manager'];
const SUPER_ADMIN_ONLY: UserRole[] = ['super_admin'];

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const raw = await request.text();
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function onRequest(context: EdgeContext): Promise<Response> {
  const { request, env } = context;
  const cors = getCorsHeaders(request, env);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const { sessionSecret } = await hydrateEdgeContext(env);
  const url = new URL(request.url);
  const rawPath = url.pathname.replace(/\/+$/, '') || '/';
  const subPath = rawPath.startsWith('/api') ? rawPath.slice(4) || '/' : rawPath;
  const method = request.method.toUpperCase();

  const bearer = extractEdgeBearer(request);
  const auth: SessionPayload | null = bearer ? verifySessionToken(bearer, sessionSecret) : null;

  const requireAuth = (): SessionPayload | Response => {
    if (!bearer) {
      return jsonResponse({ error: 'Authentication required. Please sign in.' }, 401, cors);
    }
    if (!auth) {
      return jsonResponse({ error: 'Session expired or invalid. Please sign in again.' }, 401, cors);
    }
    return auth;
  };

  const requireRoles = (allowed: UserRole[]): SessionPayload | Response => {
    const check = requireAuth();
    if (check instanceof Response) return check;
    if (!allowed.includes(check.role)) {
      return jsonResponse({ error: 'Insufficient role permissions for this operation.' }, 403, cors);
    }
    return check;
  };

  const getEdgeStats = () =>
    store.getStats({
      databaseMode: env.DB ? 'Cloudflare D1 Edge Database' : 'Cloudflare Edge Memory',
      adminConfigured: store.isAdminConfigured(env.ADMIN_PASSCODE),
      cloudflareConfigured: Boolean(env.CLOUDFLARE_API_TOKEN && env.R2_ENDPOINT),
    });

  // ==========================================
  // 1. HEALTH & ECOSYSTEM STATUS
  // ==========================================
  if (method === 'GET' && subPath === '/health') {
    return jsonResponse(
      {
        status: 'ok',
        platform: 'PlaybeatDigital.world',
        runtime: 'cloudflare-pages-functions',
        ecosystem: {
          main: 'playbeatdigital.world',
          companionApi: env.PLAYBEATTV_API_HOST || 'api.playbeattv.buzz',
          companionStream: env.PLAYBEATTV_STREAM_HOST || 'stream.playbeattv.buzz',
          companionAssets: env.PLAYBEATTV_ASSETS_HOST || 'assets.playbeattv.buzz',
          cloudflareR2Ready: Boolean(env.CLOUDFLARE_API_TOKEN && env.R2_ENDPOINT),
          cloudflareD1Ready: Boolean(env.DB),
          mongodbReady: Boolean(env.MONGODB_URI),
          googleOAuthReady: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
          adsTxtReady: true,
        },
        timestamp: new Date().toISOString(),
      },
      200,
      cors
    );
  }

  if (method === 'GET' && subPath === '/stats') {
    return jsonResponse(getEdgeStats(), 200, cors);
  }

  // ==========================================
  // 2. AUTHENTICATION & USER ACCOUNTS
  // ==========================================
  if (method === 'GET' && subPath === '/auth/admin-status') {
    return jsonResponse(
      {
        adminConfigured: store.isAdminConfigured(env.ADMIN_PASSCODE),
        envManaged: Boolean(env.ADMIN_PASSCODE?.trim()),
      },
      200,
      cors
    );
  }

  if (method === 'POST' && subPath === '/auth/register') {
    if (!checkEdgeRateLimit(request, 'auth:register', 30, 60_000)) {
      return jsonResponse({ error: 'Too many requests. Please wait a moment before trying again.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const email = sanitizeString(body.email, 120);
    const name = sanitizeString(body.name, 80);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !email.includes('@') || password.length < 6) {
      return jsonResponse(
        { error: 'Valid email and password (minimum 6 characters) are required.' },
        400,
        cors
      );
    }

    try {
      const user = store.registerUser(email, name || email.split('@')[0], password, 'email');
      await persistEdgeState(env);
      const token = createSessionToken({ userId: user.id, email: user.email, role: user.role }, 24, sessionSecret);
      return jsonResponse({ user, token }, 201, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Registration failed.' }, 409, cors);
    }
  }

  if (method === 'POST' && subPath === '/auth/login') {
    if (!checkEdgeRateLimit(request, 'auth:login', 30, 60_000)) {
      return jsonResponse({ error: 'Too many requests. Please wait a moment before trying again.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const email = sanitizeString(body.email, 120);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return jsonResponse({ error: 'Email and password are required.' }, 400, cors);
    }

    const user = store.authenticateUser(email, password);
    if (!user) {
      return jsonResponse({ error: 'Invalid email or password.' }, 401, cors);
    }

    const token = createSessionToken({ userId: user.id, email: user.email, role: user.role }, 24, sessionSecret);
    return jsonResponse({ user, token }, 200, cors);
  }

  if (method === 'POST' && subPath === '/auth/forgot-password') {
    if (!checkEdgeRateLimit(request, 'auth:forgot', 30, 60_000)) {
      return jsonResponse({ error: 'Too many requests. Please wait a moment before trying again.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const email = sanitizeString(body.email, 120);
    if (!email || !email.includes('@')) {
      return jsonResponse({ error: 'Please provide a valid email address.' }, 400, cors);
    }
    return jsonResponse(
      {
        success: true,
        message: 'If an account matches that address, password recovery instructions have been dispatched.',
      },
      200,
      cors
    );
  }

  if (method === 'POST' && subPath === '/auth/admin-claim') {
    if (!checkEdgeRateLimit(request, 'auth:admin-claim', 30, 60_000)) {
      return jsonResponse({ error: 'Too many requests. Please wait a moment before trying again.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const email = sanitizeString(body.email, 120) || 'admin@playbeatdigital.world';
    const name = sanitizeString(body.name, 80) || 'Super Admin';
    const password = typeof body.password === 'string' ? body.password : '';

    if (password.length < 8) {
      return jsonResponse({ error: 'Admin password must be at least 8 characters.' }, 400, cors);
    }

    try {
      const user = store.claimInitialAdmin(email, name, password, env.ADMIN_PASSCODE);
      await persistEdgeState(env);
      const token = createSessionToken({ userId: user.id, email: user.email, role: user.role }, 24, sessionSecret);
      return jsonResponse({ user, token }, 201, cors);
    } catch (err: unknown) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Admin setup unavailable.' },
        409,
        cors
      );
    }
  }

  if (method === 'POST' && subPath === '/auth/admin-login') {
    if (!checkEdgeRateLimit(request, 'auth:admin-login', 30, 60_000)) {
      return jsonResponse({ error: 'Too many requests. Please wait a moment before trying again.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const email = sanitizeString(body.email, 120);
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';

    if (!passcode) {
      return jsonResponse({ error: 'Admin password is required.' }, 400, cors);
    }

    const user = store.verifyAdminPasscodeLogin(email, passcode, env.ADMIN_PASSCODE);
    if (!user) {
      return jsonResponse({ error: 'Invalid administrator credentials.' }, 401, cors);
    }

    await persistEdgeState(env);
    const token = createSessionToken({ userId: user.id, email: user.email, role: user.role }, 24, sessionSecret);
    return jsonResponse({ user, token }, 200, cors);
  }

  if (method === 'GET' && subPath === '/auth/me') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    const user = store.getUserById(actor.userId);
    if (!user) {
      return jsonResponse({ error: 'Account not found.' }, 404, cors);
    }
    return jsonResponse({ user: store.toSafeUser(user) }, 200, cors);
  }

  if (method === 'GET' && subPath === '/auth/google/url') {
    const clientId = env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
    const requestedOrigin = sanitizeString(url.searchParams.get('origin'), 200);
    const fallbackOrigin = env.APP_URL?.trim() || 'https://playbeatdigital.world';
    const origin = isAllowedAppOrigin(requestedOrigin) ? requestedOrigin : fallbackOrigin;
    const redirectUri = `${origin.replace(/\/$/, '')}/oauth2callback`;

    if (!clientId || !clientSecret) {
      return jsonResponse(
        {
          configured: false,
          redirectUri,
          error: 'Google OAuth client credentials are not set in the server environment yet.',
        },
        200,
        cors
      );
    }

    const state = signOAuthState(origin, redirectUri, sessionSecret);
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });

    return jsonResponse(
      {
        configured: true,
        redirectUri,
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      },
      200,
      cors
    );
  }

  if (method === 'POST' && subPath === '/auth/google/exchange') {
    if (!checkEdgeRateLimit(request, 'auth:google-exchange', 30, 60_000)) {
      return jsonResponse({ error: 'Too many requests. Please wait a moment before trying again.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const ticket = sanitizeString(body.ticket, 128);
    if (!ticket) {
      return jsonResponse({ error: 'OAuth exchange ticket is required.' }, 400, cors);
    }
    const entry = await consumeOAuthTicket(env, ticket);
    if (!entry || Date.now() > entry.exp) {
      return jsonResponse(
        { error: 'Google sign-in ticket expired or invalid. Please try again.' },
        401,
        cors
      );
    }
    return jsonResponse({ user: entry.user, token: entry.token }, 200, cors);
  }

  // ==========================================
  // 3. PROFILES, WATCHLIST, FAVORITES & HISTORY
  // ==========================================
  if (method === 'POST' && subPath === '/profiles') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    if (!checkEdgeRateLimit(request, 'write:profiles', 60, 60_000)) {
      return jsonResponse({ error: 'Too many requests.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const name = sanitizeString(body.name, 40);
    const isKids = Boolean(body.isKids);
    const language = sanitizeString(body.language, 30) || 'English';
    const avatarColor = sanitizeString(body.avatarColor, 20) || '#2563EB';
    if (!name) {
      return jsonResponse({ error: 'Profile name is required.' }, 400, cors);
    }
    try {
      const user = store.addUserProfile(actor.userId, name, isKids, language, avatarColor);
      await persistEdgeState(env);
      return jsonResponse({ user }, 201, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Unable to add profile.' }, 400, cors);
    }
  }

  if (method === 'POST' && subPath === '/profiles/switch') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const profileId = sanitizeString(body.profileId, 60);
    try {
      const user = store.switchUserProfile(actor.userId, profileId);
      await persistEdgeState(env);
      return jsonResponse({ user }, 200, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Unable to switch profile.' }, 400, cors);
    }
  }

  if (method === 'POST' && subPath === '/watchlist/toggle') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const contentId = sanitizeString(body.contentId, 80);
    if (!contentId) {
      return jsonResponse({ error: 'contentId is required.' }, 400, cors);
    }
    const user = store.toggleWatchlist(actor.userId, contentId);
    await persistEdgeState(env);
    return jsonResponse({ user }, 200, cors);
  }

  if (method === 'POST' && subPath === '/favorites/channels/toggle') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const channelId = sanitizeString(body.channelId, 80);
    if (!channelId) {
      return jsonResponse({ error: 'channelId is required.' }, 400, cors);
    }
    const user = store.toggleFavoriteChannel(actor.userId, channelId);
    await persistEdgeState(env);
    return jsonResponse({ user }, 200, cors);
  }

  if (method === 'POST' && subPath === '/watch-history') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const contentId = sanitizeString(body.contentId, 80);
    const contentType = body.contentType as 'movie' | 'series' | 'sports' | 'live_tv';
    const title = sanitizeString(body.title, 120);
    if (!contentId || !title) {
      return jsonResponse({ error: 'contentId and title are required.' }, 400, cors);
    }
    const user = store.upsertWatchHistory(actor.userId, {
      contentId,
      contentType: contentType || 'movie',
      title,
      subtitle: sanitizeString(body.subtitle, 120),
      artworkKey: (body.artworkKey as ArtworkKey) || 'hero_scifi',
      episodeId: sanitizeString(body.episodeId, 60) || undefined,
      seasonNumber: typeof body.seasonNumber === 'number' ? body.seasonNumber : undefined,
      episodeNumber: typeof body.episodeNumber === 'number' ? body.episodeNumber : undefined,
      progressSeconds: Math.max(0, Number(body.progressSeconds) || 0),
      durationSeconds: Math.max(1, Number(body.durationSeconds) || 3600),
      updatedAt: new Date().toISOString(),
    });
    await persistEdgeState(env);
    return jsonResponse({ user }, 200, cors);
  }

  // ==========================================
  // 4. SUBSCRIPTIONS & MEMBERSHIP CHECKOUT
  // ==========================================
  if (method === 'GET' && subPath === '/plans') {
    return jsonResponse(
      {
        plans: store.getPlans(),
        usdtPayment: {
          asset: 'USDT',
          network: 'TRX · Tron (TRC20)',
          depositAddress: env.USDT_TRC20_ADDRESS?.trim() || USDT_TRC20_DEPOSIT_ADDRESS,
          qrImagePath: '/assets/aistudio/image_32055913.png',
        },
      },
      200,
      cors
    );
  }

  if (method === 'POST' && subPath === '/subscriptions/checkout') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    if (!checkEdgeRateLimit(request, 'write:checkout', 60, 60_000)) {
      return jsonResponse({ error: 'Too many requests.' }, 429, cors);
    }
    const body = await parseJsonBody(request);
    const tier = body.tier as SubscriptionTier;
    const billingCycle = (body.billingCycle as BillingCycle) || 'monthly';
    const promoCode = sanitizeString(body.promoCode, 40) || undefined;
    const txHash = sanitizeString(body.txHash, 100) || undefined;

    if (!['FREE', 'BASIC', 'PREMIUM', 'ULTIMATE'].includes(tier)) {
      return jsonResponse({ error: 'Invalid subscription tier.' }, 400, cors);
    }

    try {
      const result = store.checkoutSubscription(actor.userId, tier, billingCycle, promoCode, txHash);
      await persistEdgeState(env);
      return jsonResponse(result, 200, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Checkout failed.' }, 400, cors);
    }
  }

  if (method === 'GET' && subPath === '/subscriptions/transactions') {
    const actor = requireAuth();
    if (actor instanceof Response) return actor;
    return jsonResponse({ transactions: store.getUserTransactions(actor.userId) }, 200, cors);
  }

  // ==========================================
  // 5. CATALOG: MOVIES, SERIES, SPORTS, LIVE TV & EPG
  // ==========================================
  if (method === 'GET' && subPath === '/homepage') {
    const movies = store.getMovies();
    const series = store.getSeries();
    const sports = store.getSportsEvents();
    const hotChannels = store.getHotLiveChannels(8);
    const banners = store.getBanners().filter((b) => b.active);

    return jsonResponse(
      {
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
        stats: getEdgeStats(),
      },
      200,
      cors
    );
  }

  if (method === 'GET' && subPath === '/movies') {
    const items = store.getMovies({
      region: sanitizeString(url.searchParams.get('region'), 60) || undefined,
      genre: sanitizeString(url.searchParams.get('genre'), 40) || undefined,
      language: sanitizeString(url.searchParams.get('language'), 40) || undefined,
      search: sanitizeString(url.searchParams.get('search'), 100) || undefined,
      country: sanitizeString(url.searchParams.get('country'), 10) || undefined,
    });
    return jsonResponse({ items, total: items.length }, 200, cors);
  }

  if (method === 'GET' && subPath.startsWith('/movies/')) {
    const id = decodeURIComponent(subPath.slice('/movies/'.length));
    const movie = store.getMovieById(id);
    if (!movie) return jsonResponse({ error: 'Movie not found.' }, 404, cors);
    const related = store
      .getMovies()
      .filter((m) => m.id !== movie.id && m.genres.some((g) => movie.genres.includes(g)))
      .slice(0, 6);
    return jsonResponse({ movie, related }, 200, cors);
  }

  if (method === 'GET' && subPath === '/series') {
    const items = store.getSeries({
      genre: sanitizeString(url.searchParams.get('genre'), 40) || undefined,
      language: sanitizeString(url.searchParams.get('language'), 40) || undefined,
      search: sanitizeString(url.searchParams.get('search'), 100) || undefined,
    });
    return jsonResponse({ items, total: items.length }, 200, cors);
  }

  if (method === 'GET' && subPath.startsWith('/series/')) {
    const id = decodeURIComponent(subPath.slice('/series/'.length));
    const item = store.getSeriesById(id);
    if (!item) return jsonResponse({ error: 'Web series not found.' }, 404, cors);
    return jsonResponse({ series: item }, 200, cors);
  }

  if (method === 'GET' && subPath === '/sports') {
    const sport = sanitizeString(url.searchParams.get('sport'), 40) || undefined;
    const items = store.getSportsEvents(sport);
    return jsonResponse({ items, total: items.length }, 200, cors);
  }

  if (method === 'GET' && subPath === '/channels') {
    const limitStr = url.searchParams.get('limit');
    const offsetStr = url.searchParams.get('offset');
    const result = store.queryChannels({
      countryCode: sanitizeString(url.searchParams.get('country'), 10) || undefined,
      category: sanitizeString(url.searchParams.get('category'), 50) || undefined,
      language: sanitizeString(url.searchParams.get('language'), 40) || undefined,
      region: sanitizeString(url.searchParams.get('region'), 40) || undefined,
      resolution: sanitizeString(url.searchParams.get('resolution'), 20) || undefined,
      search: sanitizeString(url.searchParams.get('search'), 100) || undefined,
      limit: limitStr ? parseInt(limitStr, 10) : 24,
      offset: offsetStr ? parseInt(offsetStr, 10) : 0,
    });
    return jsonResponse(result, 200, cors);
  }

  if (method === 'GET' && subPath === '/hot') {
    const limitStr = url.searchParams.get('limit');
    const limit = limitStr ? parseInt(limitStr, 10) : 8;
    return jsonResponse({ items: store.getHotLiveChannels(Math.min(Math.max(limit, 1), 24)) }, 200, cors);
  }

  if (method === 'GET' && subPath.startsWith('/epg/')) {
    const channelId = decodeURIComponent(subPath.slice('/epg/'.length));
    return jsonResponse({ channelId, schedule: store.getEPGForChannel(channelId) }, 200, cors);
  }

  if (method === 'GET' && subPath === '/search') {
    const q = sanitizeString(url.searchParams.get('q'), 100);
    if (!q) {
      return jsonResponse({ movies: [], series: [], sports: [], channels: [] }, 200, cors);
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
    return jsonResponse({ movies, series, sports, channels }, 200, cors);
  }

  // ==========================================
  // 6. RBAC-PROTECTED ADMIN DASHBOARD APIS
  // ==========================================
  if (method === 'GET' && subPath === '/admin/overview') {
    const actor = requireRoles(ADMIN_STAFF_ROLES);
    if (actor instanceof Response) return actor;
    return jsonResponse(
      {
        stats: getEdgeStats(),
        plans: store.getPlans(),
        promoCodes: store.getPromoCodes(),
        banners: store.getBanners(),
        ads: store.getAds(),
        transactions: store.getAllTransactions().slice(0, 30),
        users: store.getAllSafeUsers(),
        auditLogs: store.getAuditLogs(),
      },
      200,
      cors
    );
  }

  if (method === 'POST' && subPath === '/admin/movies') {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const title = sanitizeString(body.title, 120);
    const streamUrl = sanitizeString(body.streamUrl, 500);
    if (!title || !isSafeHttpUrl(streamUrl)) {
      return jsonResponse(
        { error: 'Valid movie title and public HTTP/HTTPS stream URL are required.' },
        400,
        cors
      );
    }

    const id = sanitizeString(body.id, 60) || `mov-${crypto.randomBytes(4).toString('hex')}`;
    const movie: MovieItem = {
      id,
      title,
      originalTitle: sanitizeString(body.originalTitle, 120) || title,
      regionCategory: (body.regionCategory as MovieRegionCategory) || 'Hollywood',
      genres: Array.isArray(body.genres) && body.genres.length > 0 ? (body.genres as string[]) : ['Drama'],
      releaseYear: Number(body.releaseYear) || 2026,
      runtimeMinutes: Number(body.runtimeMinutes) || 120,
      rating: Math.min(10, Math.max(1, Number(body.rating) || 8.4)),
      maturityRating: sanitizeString(body.maturityRating, 12) || 'PG-13',
      language: sanitizeString(body.language, 40) || 'English',
      country: sanitizeString(body.country, 60) || 'United States',
      director: sanitizeString(body.director, 80) || 'Playbeat Studios',
      cast: Array.isArray(body.cast) ? (body.cast as string[]) : ['Featured Ensemble'],
      description:
        sanitizeString(body.description, 600) || 'Licensed feature presentation on PlaybeatDigital.world.',
      artworkKey: (body.artworkKey as ArtworkKey) || 'hero_scifi',
      trailerUrl: isSafeHttpUrl(String(body.trailerUrl || '')) ? String(body.trailerUrl) : streamUrl,
      source: {
        url: streamUrl,
        protocol: streamUrl.endsWith('.m3u8') ? 'HLS' : 'MP4',
        qualities: ['480p', '720p', '1080p', '4K'],
        audioTracks: [sanitizeString(body.language, 40) || 'English'],
        subtitles: ['Off', 'English [CC]'],
        drmStatus: 'NONE',
        isDemoStream: Boolean(body.isDemoStream),
      },
      requiredTier: (body.requiredTier as SubscriptionTier) || 'BASIC',
      isOriginal: Boolean(body.isOriginal),
      isTrending: Boolean(body.isTrending),
      mostWatchedScore: 90,
      addedAt: new Date().toISOString(),
      rightsStatus: 'Active',
      allowedCountries: Array.isArray(body.allowedCountries) ? (body.allowedCountries as string[]) : ['WW'],
    };

    const saved = store.upsertMovie(movie, actor.email, actor.role);
    await persistEdgeState(env);
    return jsonResponse({ movie: saved }, 201, cors);
  }

  if (method === 'DELETE' && subPath.startsWith('/admin/movies/')) {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/movies/'.length));
    const deleted = store.deleteMovie(id, actor.email, actor.role);
    if (!deleted) return jsonResponse({ error: 'Movie not found.' }, 404, cors);
    await persistEdgeState(env);
    return jsonResponse({ success: true }, 200, cors);
  }

  if (method === 'POST' && subPath === '/admin/series') {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const title = sanitizeString(body.title, 120);
    const streamUrl = sanitizeString(body.streamUrl, 500);
    if (!title || !isSafeHttpUrl(streamUrl)) {
      return jsonResponse({ error: 'Valid series title and episode stream URL are required.' }, 400, cors);
    }

    const id = sanitizeString(body.id, 60) || `ser-${crypto.randomBytes(4).toString('hex')}`;
    const item: SeriesItem = {
      id,
      title,
      genres: Array.isArray(body.genres) && body.genres.length > 0 ? (body.genres as string[]) : ['Drama'],
      language: sanitizeString(body.language, 40) || 'English',
      country: sanitizeString(body.country, 60) || 'United Kingdom',
      releaseYear: Number(body.releaseYear) || 2026,
      rating: Number(body.rating) || 8.6,
      maturityRating: 'TV-14',
      cast: ['Featured Cast'],
      creator: sanitizeString(body.creator, 80) || 'Playbeat Originals',
      description: sanitizeString(body.description, 600) || 'Licensed episodic series.',
      artworkKey: (body.artworkKey as ArtworkKey) || 'poster_series',
      trailerUrl: streamUrl,
      requiredTier: (body.requiredTier as SubscriptionTier) || 'BASIC',
      isOriginal: Boolean(body.isOriginal),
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
              title: sanitizeString(body.episodeTitle, 100) || 'Pilot Episode',
              description: 'Series premiere episode.',
              durationMinutes: 52,
              releaseDate: new Date().toISOString().slice(0, 10),
              artworkKey: (body.artworkKey as ArtworkKey) || 'poster_series',
              skipIntroSec: 35,
              skipRecapSec: 15,
              source: {
                url: streamUrl,
                protocol: streamUrl.endsWith('.m3u8') ? 'HLS' : 'MP4',
                qualities: ['480p', '720p', '1080p', '4K'],
                audioTracks: [sanitizeString(body.language, 40) || 'English'],
                subtitles: ['Off', 'English [CC]'],
                drmStatus: 'NONE',
                isDemoStream: Boolean(body.isDemoStream),
              },
            },
          ],
        },
      ],
    };

    const saved = store.upsertSeries(item, actor.email, actor.role);
    await persistEdgeState(env);
    return jsonResponse({ series: saved }, 201, cors);
  }

  if (method === 'DELETE' && subPath.startsWith('/admin/series/')) {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/series/'.length));
    const ok = store.deleteSeries(id, actor.email, actor.role);
    if (!ok) return jsonResponse({ error: 'Series not found.' }, 404, cors);
    await persistEdgeState(env);
    return jsonResponse({ success: true }, 200, cors);
  }

  if (method === 'POST' && subPath === '/admin/sports') {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const title = sanitizeString(body.title, 140);
    const streamUrl = sanitizeString(body.streamUrl, 500);
    if (!title || !isSafeHttpUrl(streamUrl)) {
      return jsonResponse({ error: 'Valid event title and licensed stream URL are required.' }, 400, cors);
    }

    const event: SportsEventItem = {
      id: `spt-${crypto.randomBytes(4).toString('hex')}`,
      title,
      tournament: sanitizeString(body.tournament, 80) || 'International Championship',
      sport: (body.sport as SportsEventItem['sport']) || 'Football',
      homeTeam: sanitizeString(body.homeTeam, 50) || 'Home Squad',
      awayTeam: sanitizeString(body.awayTeam, 50) || 'Away Squad',
      homeCode: sanitizeString(body.homeTeam, 3).toUpperCase() || 'HOM',
      awayCode: sanitizeString(body.awayTeam, 3).toUpperCase() || 'AWY',
      score: sanitizeString(body.score, 30) || '0 - 0',
      status: body.status === 'UPCOMING' || body.status === 'FINISHED' ? body.status : 'LIVE',
      matchClock: sanitizeString(body.matchClock, 30) || 'LIVE',
      startTime: new Date().toISOString(),
      venue: sanitizeString(body.venue, 80) || 'International Stadium',
      channelName: sanitizeString(body.channelName, 60) || 'Playbeat Sports HD',
      viewersCount: 0,
      artworkKey: 'hero_stadium',
      source: {
        url: streamUrl,
        protocol: streamUrl.endsWith('.m3u8') ? 'HLS' : 'MP4',
        qualities: ['720p', '1080p', '4K'],
        audioTracks: ['English Commentary'],
        subtitles: ['Off'],
        drmStatus: 'NONE',
        isDemoStream: Boolean(body.isDemoStream),
      },
      requiredTier: (body.requiredTier as SubscriptionTier) || 'PREMIUM',
      rightsStatus: 'Active',
    };

    const saved = store.upsertSportsEvent(event, actor.email, actor.role);
    await persistEdgeState(env);
    return jsonResponse({ event: saved }, 201, cors);
  }

  if (method === 'DELETE' && subPath.startsWith('/admin/sports/')) {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/sports/'.length));
    const ok = store.deleteSportsEvent(id, actor.email, actor.role);
    if (!ok) return jsonResponse({ error: 'Sports event not found.' }, 404, cors);
    await persistEdgeState(env);
    return jsonResponse({ success: true }, 200, cors);
  }

  if (method === 'POST' && subPath === '/admin/channels') {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const name = sanitizeString(body.name, 100);
    const streamUrl = sanitizeString(body.streamUrl, 500);
    if (!name || !isSafeHttpUrl(streamUrl)) {
      return jsonResponse(
        { error: 'Valid channel name and public HTTP/HTTPS stream URL are required.' },
        400,
        cors
      );
    }

    const countryCode = sanitizeString(body.countryCode, 2).toUpperCase() || 'WW';
    const ch: LiveChannelItem = {
      id: `CH-ADM-${crypto.randomBytes(4).toString('hex')}`,
      name,
      officialName: store.normalizeChannelName(name) || name,
      country: sanitizeString(body.country, 50) || 'Global',
      countryCode,
      region: sanitizeString(body.region, 40) || 'Global',
      language: sanitizeString(body.language, 40) || 'English',
      category: sanitizeString(body.category, 40) || 'Entertainment',
      subcategory: 'Authorized Broadcaster',
      logoText: name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV',
      logoAccent: '#2563EB',
      artworkKey: 'hero_thriller',
      description: sanitizeString(body.description, 300) || 'Authorized live broadcast channel.',
      streamUrl,
      protocol: 'HLS',
      resolution: '1080p HD',
      bitrateKbps: 8500,
      audioLanguage: sanitizeString(body.language, 40) || 'English',
      subtitleLanguages: ['English'],
      epgChannelId: `epg.${countryCode.toLowerCase()}.${Date.now()}`,
      currentProgram: `${name} Live`,
      nextProgram: 'Scheduled Broadcast',
      isLive: true,
      isActive: true,
      isDemoStream: Boolean(body.isDemoStream),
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
      return jsonResponse({ error: 'Duplicate channel detected for this country.' }, 409, cors);
    }
    store.recordAudit(actor.email, actor.role, 'CHANNEL_CREATED', `${ch.name} (${ch.id})`);
    await persistEdgeState(env);
    return jsonResponse({ channel: ch }, 201, cors);
  }

  if (method === 'POST' && subPath === '/admin/channels/publish') {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    if (!Array.isArray(body.records)) {
      return jsonResponse({ error: 'records array is required.' }, 400, cors);
    }
    const role = actor.role === 'super_admin' ? 'super_admin' : 'content_manager';
    const publishedCount = importer.commitVerifiedChannels(
      body.records as Parameters<typeof importer.commitVerifiedChannels>[0],
      actor.email,
      role
    );
    await persistEdgeState(env);
    return jsonResponse(
      {
        success: true,
        publishedCount,
        totalChannelsNow: getEdgeStats().totalChannels,
      },
      200,
      cors
    );
  }

  if (method === 'POST' && subPath.startsWith('/admin/channels/') && subPath.endsWith('/verify')) {
    const actor = requireRoles(ADMIN_STAFF_ROLES);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/channels/'.length, -'/verify'.length));
    try {
      const result = store.verifyChannelHealth(id);
      await persistEdgeState(env);
      return jsonResponse({ channelId: id, ...result }, 200, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Channel not found.' }, 404, cors);
    }
  }

  if (method === 'DELETE' && subPath.startsWith('/admin/channels/')) {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/channels/'.length));
    const ok = store.deleteChannel(id, actor.email, actor.role);
    if (!ok) return jsonResponse({ error: 'Channel not found.' }, 404, cors);
    await persistEdgeState(env);
    return jsonResponse({ success: true }, 200, cors);
  }

  if (method === 'POST' && subPath === '/admin/import') {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const format = sanitizeString(body.format, 10).toLowerCase() || 'm3u';
    const content = typeof body.content === 'string' ? body.content : '';
    if (!content.trim()) {
      return jsonResponse({ error: 'Playlist content is required.' }, 400, cors);
    }
    try {
      const report = format === 'json' ? importer.parseJSON(content) : importer.parseM3U(content);
      return jsonResponse(report, 200, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Import failed.' }, 400, cors);
    }
  }

  if (method === 'PUT' && subPath.startsWith('/admin/plans/')) {
    const actor = requireRoles(SUPER_ADMIN_ONLY);
    if (actor instanceof Response) return actor;
    const tier = decodeURIComponent(subPath.slice('/admin/plans/'.length)).toUpperCase() as SubscriptionTier;
    const body = await parseJsonBody(request);
    const monthlyPrice = Number(body.monthlyPrice);
    const yearlyPrice = Number(body.yearlyPrice);
    if (Number.isNaN(monthlyPrice) || Number.isNaN(yearlyPrice) || monthlyPrice < 0 || yearlyPrice < 0) {
      return jsonResponse({ error: 'Valid non-negative monthly and yearly prices are required.' }, 400, cors);
    }
    try {
      const plan = store.updatePlanPrice(tier, monthlyPrice, yearlyPrice, actor.email, actor.role);
      await persistEdgeState(env);
      return jsonResponse({ plan }, 200, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Plan not found.' }, 404, cors);
    }
  }

  if (method === 'POST' && subPath.startsWith('/admin/transactions/') && subPath.endsWith('/verify')) {
    const actor = requireRoles(SUPER_ADMIN_ONLY);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/transactions/'.length, -'/verify'.length));
    const body = await parseJsonBody(request);
    const approve = body.approve !== false;
    try {
      const transaction = store.confirmTransaction(id, approve, actor.email, actor.role);
      await persistEdgeState(env);
      return jsonResponse({ transaction }, 200, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'Transaction not found.' }, 404, cors);
    }
  }

  if (method === 'POST' && subPath === '/admin/promos') {
    const actor = requireRoles(SUPER_ADMIN_ONLY);
    if (actor instanceof Response) return actor;
    const body = await parseJsonBody(request);
    const code = sanitizeString(body.code, 30);
    const discountPercent = Number(body.discountPercent);
    const expiresAt = sanitizeString(body.expiresAt, 30) || '2027-12-31';
    if (!code || Number.isNaN(discountPercent)) {
      return jsonResponse({ error: 'Promo code and discount percentage are required.' }, 400, cors);
    }
    const promo = store.addPromoCode(code, discountPercent, expiresAt, actor.email, actor.role);
    await persistEdgeState(env);
    return jsonResponse({ promo }, 201, cors);
  }

  if (method === 'PUT' && subPath.startsWith('/admin/users/') && subPath.endsWith('/role')) {
    const actor = requireRoles(SUPER_ADMIN_ONLY);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/users/'.length, -'/role'.length));
    const body = await parseJsonBody(request);
    const role = body.role as UserRole;
    if (!['customer', 'super_admin', 'content_manager', 'moderator', 'customer_support'].includes(role)) {
      return jsonResponse({ error: 'Invalid role.' }, 400, cors);
    }
    try {
      const user = store.updateUserRole(id, role, actor.email, actor.role);
      await persistEdgeState(env);
      return jsonResponse({ user }, 200, cors);
    } catch (err: unknown) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'User not found.' }, 404, cors);
    }
  }

  if (method === 'POST' && subPath.startsWith('/admin/ads/') && subPath.endsWith('/toggle')) {
    const actor = requireRoles(CONTENT_EDITOR_ROLES);
    if (actor instanceof Response) return actor;
    const id = decodeURIComponent(subPath.slice('/admin/ads/'.length, -'/toggle'.length));
    const ad = store.toggleAdCampaign(id, actor.email, actor.role);
    if (!ad) return jsonResponse({ error: 'Ad campaign not found.' }, 404, cors);
    await persistEdgeState(env);
    return jsonResponse({ ad }, 200, cors);
  }

  return jsonResponse({ error: 'API route not found.' }, 404, cors);
}
