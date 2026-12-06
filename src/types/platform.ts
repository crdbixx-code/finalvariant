export type ArtworkKey =
  | 'hero_scifi'
  | 'hero_thriller'
  | 'hero_stadium'
  | 'poster_series'
  | 'poster_heritage'
  | 'poster_noir';

export type SubscriptionTier = 'FREE' | 'BASIC' | 'PREMIUM' | 'ULTIMATE';
export type BillingCycle = 'monthly' | 'yearly';
export type UserRole = 'customer' | 'super_admin' | 'content_manager' | 'moderator' | 'customer_support';
export type StreamHealthStatus = 'ONLINE' | 'DEGRADED' | 'OFFLINE' | 'UNVERIFIED';
export type RightsStatus = 'Pending' | 'Verified' | 'Active' | 'Expiring Soon' | 'Expired' | 'Restricted' | 'Suspended';

export type MovieRegionCategory =
  | 'Hollywood'
  | 'Bollywood'
  | 'South Indian'
  | 'Bengali Movies'
  | 'Korean Movies'
  | 'Chinese Movies'
  | 'Turkish Movies'
  | 'Pakistani Movies'
  | 'International Cinema';

export interface MediaPlaybackSource {
  url: string;
  protocol: 'HLS' | 'DASH' | 'MP4';
  qualities: ('360p' | '480p' | '720p' | '1080p' | '4K')[];
  audioTracks: string[];
  subtitles: string[];
  backupUrl?: string;
  drmStatus: 'NONE' | 'WIDEVINE' | 'FAIRPLAY';
  isDemoStream: boolean;
  demoNotice?: string;
}

export interface MovieItem {
  id: string;
  title: string;
  originalTitle: string;
  regionCategory: MovieRegionCategory;
  genres: string[];
  releaseYear: number;
  runtimeMinutes: number;
  rating: number;
  maturityRating: string;
  language: string;
  country: string;
  director: string;
  cast: string[];
  description: string;
  artworkKey: ArtworkKey;
  posterUrl?: string;
  backdropUrl?: string;
  trailerUrl: string;
  source: MediaPlaybackSource;
  requiredTier: SubscriptionTier;
  isFeatured?: boolean;
  isOriginal?: boolean;
  isTrending?: boolean;
  mostWatchedScore: number;
  addedAt: string;
  rightsStatus: RightsStatus;
  allowedCountries: string[];
  skipIntroSec?: number;
  skipRecapSec?: number;
}

export interface EpisodeItem {
  id: string;
  episodeNumber: number;
  title: string;
  description: string;
  durationMinutes: number;
  releaseDate: string;
  artworkKey: ArtworkKey;
  source: MediaPlaybackSource;
  skipIntroSec: number;
  skipRecapSec: number;
}

export interface SeasonItem {
  seasonNumber: number;
  title: string;
  releaseYear: number;
  episodes: EpisodeItem[];
}

export interface SeriesItem {
  id: string;
  title: string;
  genres: string[];
  language: string;
  country: string;
  releaseYear: number;
  rating: number;
  maturityRating: string;
  cast: string[];
  creator: string;
  description: string;
  artworkKey: ArtworkKey;
  posterUrl?: string;
  backdropUrl?: string;
  trailerUrl: string;
  requiredTier: SubscriptionTier;
  isOriginal?: boolean;
  isTrending?: boolean;
  hasNewEpisode?: boolean;
  addedAt: string;
  rightsStatus: RightsStatus;
  allowedCountries: string[];
  seasons: SeasonItem[];
}

export type SportDiscipline =
  | 'Football'
  | 'Cricket'
  | 'Basketball'
  | 'Tennis'
  | 'Formula 1'
  | 'UFC & Combat'
  | 'International';

export interface SportsEventItem {
  id: string;
  title: string;
  tournament: string;
  sport: SportDiscipline;
  homeTeam: string;
  awayTeam: string;
  homeCode: string;
  awayCode: string;
  score: string;
  status: 'LIVE' | 'UPCOMING' | 'FINISHED';
  matchClock: string;
  startTime: string;
  venue: string;
  channelName: string;
  viewersCount: number;
  artworkKey: ArtworkKey;
  source: MediaPlaybackSource;
  requiredTier: SubscriptionTier;
  rightsStatus: RightsStatus;
  isFeatured?: boolean;
}

export interface EPGSlot {
  id: string;
  channelId: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  genre: string;
  status: 'PAST' | 'LIVE' | 'NEXT' | 'UPCOMING';
}

export interface LiveChannelItem {
  id: string;
  name: string;
  officialName: string;
  country: string;
  countryCode: string;
  region: string;
  language: string;
  category: string;
  subcategory: string;
  logoText: string;
  logoAccent: string;
  artworkKey: ArtworkKey;
  description: string;
  streamUrl: string;
  backupStreamUrl?: string;
  protocol: 'HLS' | 'DASH' | 'MP4';
  resolution: '4K UHD' | '1080p HD' | '720p HD' | 'SD';
  bitrateKbps: number;
  audioLanguage: string;
  subtitleLanguages: string[];
  epgChannelId: string;
  currentProgram: string;
  nextProgram: string;
  isLive: boolean;
  isActive: boolean;
  isDemoStream: boolean;
  rightsStatus: RightsStatus;
  licenseStartDate: string;
  licenseExpirationDate: string;
  providerId: string;
  providerName: string;
  streamHealth: StreamHealthStatus;
  responseTimeMs: number;
  httpStatus: number;
  lastCheckedAt: string;
  failureCount: number;
  currentViewers: number;
  playbackStarts: number;
  favoritesCount: number;
  trendingScore: number;
  allowedCountries: string[];
}

export interface SubscriptionPlan {
  tier: SubscriptionTier;
  name: string;
  tagline: string;
  monthlyPrice: number;
  yearlyPrice: number;
  maxQuality: string;
  maxDevices: number;
  hasAds: boolean;
  includesLiveSports: boolean;
  includesOriginals: boolean;
  features: string[];
}

export interface PromoCode {
  code: string;
  discountPercent: number;
  active: boolean;
  expiresAt: string;
  usageCount: number;
}

export interface UserProfile {
  id: string;
  name: string;
  avatarColor: string;
  avatarInitials: string;
  isKids: boolean;
  language: string;
}

export interface WatchHistoryEntry {
  contentId: string;
  contentType: 'movie' | 'series' | 'sports' | 'live_tv';
  title: string;
  subtitle?: string;
  artworkKey: ArtworkKey;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  progressSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  userEmail: string;
  planTier: SubscriptionTier;
  billingCycle: BillingCycle;
  amount: number;
  currency: string;
  promoCode?: string;
  paymentMethod?: 'usdt_trc20' | 'free';
  txHash?: string;
  network?: 'TRC20';
  depositAddress?: string;
  status: 'PAID' | 'REFUNDED' | 'PENDING';
  createdAt: string;
}

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  emailVerified: boolean;
  authProvider: 'email' | 'google' | 'google_demo';
  subscriptionTier: SubscriptionTier;
  billingCycle: BillingCycle;
  autoRenew: boolean;
  subscriptionExpiresAt: string | null;
  profiles: UserProfile[];
  activeProfileId: string;
  watchlist: string[];
  favoriteChannels: string[];
  watchHistory: WatchHistoryEntry[];
  createdAt: string;
}

export interface SafeUserAccount {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified: boolean;
  authProvider: 'email' | 'google' | 'google_demo';
  subscriptionTier: SubscriptionTier;
  billingCycle: BillingCycle;
  autoRenew: boolean;
  subscriptionExpiresAt: string | null;
  profiles: UserProfile[];
  activeProfileId: string;
  watchlist: string[];
  favoriteChannels: string[];
  watchHistory: WatchHistoryEntry[];
  createdAt: string;
}

export interface PlatformBanner {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetContentId: string;
  targetType: 'movie' | 'series' | 'sports';
  artworkKey: ArtworkKey;
  active: boolean;
}

export interface AdCampaign {
  id: string;
  title: string;
  placement: 'pre_roll' | 'mid_roll' | 'banner';
  targetTier: 'FREE';
  active: boolean;
  impressions: number;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  target: string;
  createdAt: string;
}

export interface ChannelImportReport {
  id: string;
  importedAt: string;
  sourceType: 'M3U' | 'M3U8' | 'JSON';
  totalRecords: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  logoMissingCount: number;
  epgMissingCount: number;
  status: 'PENDING_REVIEW' | 'PUBLISHED';
  records: Array<{
    channelName: string;
    normalizedName: string;
    streamUrl: string;
    country: string;
    countryCode: string;
    category: string;
    language: string;
    validationStatus: 'VALID' | 'DUPLICATE' | 'INVALID';
    notes: string;
  }>;
}
