import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Play, Radio, Tv, ArrowRight } from 'lucide-react';
import type {
  EpisodeItem,
  LiveChannelItem,
  MovieItem,
  SafeUserAccount,
  SeriesItem,
  SportsEventItem,
  WatchHistoryEntry,
} from './types/platform';
import { apiFetch } from './lib/apiClient';
import { resolveArtwork } from './lib/mediaAssets';
import { StorefrontNavbar, type PlatformSection } from './components/StorefrontNavbar';
import { CinematicHeroSlider, buildHeroSlides } from './components/CinematicHeroSlider';
import { MediaRail, type MediaCardData } from './components/MediaRail';
import { DetailDrawerModal } from './components/DetailDrawerModal';
import { PremiumVideoPlayer, type ActivePlaybackItem } from './components/PremiumVideoPlayer';
import {
  MoviesLibraryView,
  WebSeriesView,
  LiveSportsCenterView,
  LiveTVDirectoryView,
} from './components/CatalogViews';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { PlatformFooter } from './components/PlatformFooter';
import { AccountAuthModal } from './components/AccountAuthModal';
import { SubscriptionPlansView } from './components/SubscriptionPlansView';
import { AdminDashboardModal } from './components/AdminDashboardModal';

interface HomepagePayload {
  featuredMovies: MovieItem[];
  trendingNow: MovieItem[];
  mostWatchedMovies: MovieItem[];
  popularSeries: SeriesItem[];
  recentlyAdded: MovieItem[];
  topRatedMovies: MovieItem[];
  originals: MovieItem[];
  liveSportsNow: SportsEventItem[];
  upcomingSports: SportsEventItem[];
  liveChannels: LiveChannelItem[];
}

export default function App() {
  const [activeSection, setActiveSection] = useState<PlatformSection>('home');
  const [homepage, setHomepage] = useState<HomepagePayload | null>(null);
  const [loadingHome, setLoadingHome] = useState(true);
  const [currentUser, setCurrentUser] = useState<SafeUserAccount | null>(null);
  const [guestWatchlist, setGuestWatchlist] = useState<string[]>([]);
  const [guestFavChannels, setGuestFavChannels] = useState<string[]>([]);
  const [uiLanguage, setUiLanguage] = useState('English');

  // Modals & Drawers
  const [detailMovie, setDetailMovie] = useState<MovieItem | null>(null);
  const [detailSeries, setDetailSeries] = useState<SeriesItem | null>(null);
  const [activePlayback, setActivePlayback] = useState<ActivePlaybackItem | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const loadHomepage = useCallback(() => {
    apiFetch<HomepagePayload>('/api/homepage')
      .then((data) => setHomepage(data))
      .catch(() => {})
      .finally(() => setLoadingHome(false));
  }, []);

  useEffect(() => {
    loadHomepage();
  }, [loadHomepage]);

  const handleNavigate = (section: PlatformSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const watchlistIds = currentUser ? currentUser.watchlist : guestWatchlist;
  const favoriteChannelIds = currentUser ? currentUser.favoriteChannels : guestFavChannels;

  const handleToggleWatchlist = async (contentId: string) => {
    if (!currentUser) {
      setGuestWatchlist((prev) =>
        prev.includes(contentId) ? prev.filter((id) => id !== contentId) : [contentId, ...prev]
      );
      return;
    }
    try {
      const res = await apiFetch<{ user: SafeUserAccount }>('/api/watchlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ contentId }),
      });
      setCurrentUser(res.user);
    } catch {
      // Ignore network hiccup cleanly
    }
  };

  const handleToggleFavoriteChannel = async (channelId: string) => {
    if (!currentUser) {
      setGuestFavChannels((prev) =>
        prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [channelId, ...prev]
      );
      return;
    }
    try {
      const res = await apiFetch<{ user: SafeUserAccount }>('/api/favorites/channels/toggle', {
        method: 'POST',
        body: JSON.stringify({ channelId }),
      });
      setCurrentUser(res.user);
    } catch {
      // Ignore
    }
  };

  const handlePlayMovie = useCallback(
    (movie: MovieItem, playTrailer = false) => {
      const existingProgress = currentUser?.watchHistory.find((w) => w.contentId === movie.id)?.progressSeconds;
      setActivePlayback({
        contentId: movie.id,
        contentType: 'movie',
        title: playTrailer ? `${movie.title} — Official Trailer` : movie.title,
        subtitle: `${movie.regionCategory} · ${movie.releaseYear} · ${movie.language}`,
        artworkKey: movie.artworkKey,
        source: playTrailer ? { ...movie.source, url: movie.trailerUrl } : movie.source,
        resumeSeconds: playTrailer ? 0 : existingProgress,
        skipIntroSec: movie.skipIntroSec,
        skipRecapSec: movie.skipRecapSec,
      });
    },
    [currentUser]
  );

  const handlePlayEpisode = useCallback(
    (series: SeriesItem, seasonNumber: number, episode: EpisodeItem) => {
      const seasonObj = series.seasons.find((s) => s.seasonNumber === seasonNumber);
      const nextEpIndex = seasonObj
        ? seasonObj.episodes.findIndex((e) => e.id === episode.id) + 1
        : -1;
      const nextEpisodeObj =
        seasonObj && nextEpIndex > 0 && nextEpIndex < seasonObj.episodes.length
          ? seasonObj.episodes[nextEpIndex]
          : null;

      const existingProgress = currentUser?.watchHistory.find(
        (w) => w.contentId === series.id && w.episodeId === episode.id
      )?.progressSeconds;

      setActivePlayback({
        contentId: series.id,
        contentType: 'series',
        title: `${series.title} · S${seasonNumber}E${episode.episodeNumber}`,
        subtitle: episode.title,
        artworkKey: episode.artworkKey,
        source: episode.source,
        resumeSeconds: existingProgress,
        skipIntroSec: episode.skipIntroSec,
        skipRecapSec: episode.skipRecapSec,
        episodeId: episode.id,
        seasonNumber,
        episodeNumber: episode.episodeNumber,
        nextEpisode: nextEpisodeObj
          ? {
              title: `S${seasonNumber}E${nextEpisodeObj.episodeNumber}: ${nextEpisodeObj.title}`,
              onPlayNext: () => handlePlayEpisode(series, seasonNumber, nextEpisodeObj),
            }
          : undefined,
      });
    },
    [currentUser]
  );

  const handlePlaySports = useCallback((event: SportsEventItem) => {
    setActivePlayback({
      contentId: event.id,
      contentType: 'sports',
      title: event.title,
      subtitle: `${event.tournament} · ${event.channelName} · ${event.score}`,
      artworkKey: event.artworkKey,
      source: event.source,
    });
  }, []);

  const handlePlayChannel = useCallback((ch: LiveChannelItem) => {
    setActivePlayback({
      contentId: ch.id,
      contentType: 'live_tv',
      title: ch.name,
      subtitle: `${ch.country} · ${ch.currentProgram}`,
      artworkKey: ch.artworkKey,
      source: {
        url: ch.streamUrl,
        backupUrl: ch.backupStreamUrl,
        protocol: ch.protocol,
        qualities: ['480p', '720p', '1080p', '4K'],
        audioTracks: [ch.audioLanguage],
        subtitles: ['Off', ...ch.subtitleLanguages],
        drmStatus: 'NONE',
        isDemoStream: ch.isDemoStream,
        demoNotice: ch.isDemoStream ? 'Public HLS Demo Feed' : undefined,
      },
    });
  }, []);

  const handleSavePlaybackProgress = useCallback(
    async (progressSeconds: number, durationSeconds: number) => {
      if (!currentUser || !activePlayback) return;
      try {
        const res = await apiFetch<{ user: SafeUserAccount }>('/api/watch-history', {
          method: 'POST',
          body: JSON.stringify({
            contentId: activePlayback.contentId,
            contentType: activePlayback.contentType,
            title: activePlayback.title,
            subtitle: activePlayback.subtitle,
            artworkKey: activePlayback.artworkKey,
            episodeId: activePlayback.episodeId,
            seasonNumber: activePlayback.seasonNumber,
            episodeNumber: activePlayback.episodeNumber,
            progressSeconds,
            durationSeconds,
          }),
        });
        setCurrentUser(res.user);
      } catch {
        // Ignore silent progress save error
      }
    },
    [currentUser, activePlayback]
  );

  const handleResumeHistory = (entry: WatchHistoryEntry) => {
    if (!homepage) return;
    if (entry.contentType === 'movie') {
      const m = homepage.mostWatchedMovies.find((item) => item.id === entry.contentId);
      if (m) handlePlayMovie(m);
    } else if (entry.contentType === 'series') {
      const s = homepage.popularSeries.find((item) => item.id === entry.contentId);
      if (s) {
        const season = s.seasons.find((sea) => sea.seasonNumber === (entry.seasonNumber || 1)) || s.seasons[0];
        const ep = season?.episodes.find((e) => e.id === entry.episodeId) || season?.episodes[0];
        if (season && ep) handlePlayEpisode(s, season.seasonNumber, ep);
      }
    }
  };

  const toMovieCard = useCallback(
    (m: MovieItem): MediaCardData => ({
      id: m.id,
      title: m.title,
      year: m.releaseYear,
      genre: m.genres[0] || m.regionCategory,
      rating: m.rating,
      quality: m.source.qualities[m.source.qualities.length - 1],
      subtitle: `${m.regionCategory} · ${m.language}`,
      artworkKey: m.artworkKey,
      onPlay: () => handlePlayMovie(m),
      onDetails: () => setDetailMovie(m),
    }),
    [handlePlayMovie]
  );

  const toSeriesCard = useCallback(
    (s: SeriesItem): MediaCardData => ({
      id: s.id,
      title: s.title,
      year: `${s.seasons.length}S`,
      genre: s.genres[0] || 'Series',
      rating: s.rating,
      subtitle: s.hasNewEpisode ? `${s.language} · New Episode` : s.language,
      artworkKey: s.artworkKey,
      onPlay: () => setDetailSeries(s),
      onDetails: () => setDetailSeries(s),
    }),
    []
  );

  const heroSlides = useMemo(() => {
    if (!homepage) return [];
    return buildHeroSlides(
      homepage.featuredMovies,
      homepage.liveSportsNow,
      (m) => handlePlayMovie(m),
      (m) => setDetailMovie(m),
      (sp) => handlePlaySports(sp)
    );
  }, [homepage, handlePlayMovie, handlePlaySports]);

  const continueWatchingCards: MediaCardData[] = useMemo(() => {
    if (!currentUser || currentUser.watchHistory.length === 0) return [];
    return currentUser.watchHistory.map((h) => ({
      id: `${h.contentId}-${h.episodeId || 'cw'}`,
      title: h.title,
      year: h.contentType === 'series' ? 'Series' : 'Movie',
      genre: h.subtitle || 'Resume',
      artworkKey: h.artworkKey,
      progressPercent: Math.round((h.progressSeconds / Math.max(1, h.durationSeconds)) * 100),
      onPlay: () => handleResumeHistory(h),
    }));
  }, [currentUser, homepage]);

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex flex-col">
      <StorefrontNavbar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenAuthOrAccount={() => setAccountOpen(true)}
        currentUser={currentUser}
      />

      <main className="flex-1">
        {activeSection === 'home' && (
          <>
            {loadingHome || !homepage ? (
              <div className="h-[78vh] min-h-[540px] bg-[#080D1C] flex items-center justify-center">
                <p className="text-sm text-slate-400">Loading PlaybeatDigital.world...</p>
              </div>
            ) : (
              <>
                <CinematicHeroSlider
                  slides={heroSlides}
                  watchlistIds={watchlistIds}
                  onToggleWatchlist={handleToggleWatchlist}
                />

                <div className="space-y-2 pb-10">
                  {continueWatchingCards.length > 0 && (
                    <MediaRail
                      title="Continue Watching"
                      subtitle="Pick up right where you paused across your devices"
                      items={continueWatchingCards}
                      watchlistIds={watchlistIds}
                      variant="landscape"
                    />
                  )}

                  {/* Live Sports Now Spotlight Strip */}
                  {homepage.liveSportsNow.length > 0 && (
                    <section className="py-5">
                      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-4">
                        <div className="flex items-end justify-between gap-4">
                          <div>
                            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight font-display">
                              Live Sports Now
                            </h2>
                            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                              Adaptive 60fps stadium broadcasts & live match scores
                            </p>
                          </div>
                          <button
                            onClick={() => handleNavigate('sports')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer shrink-0"
                          >
                            All Sports
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {homepage.liveSportsNow.map((ev) => (
                            <article
                              key={ev.id}
                              onClick={() => handlePlaySports(ev)}
                              className="group rounded-xl overflow-hidden bg-[#0D1324] border border-white/[0.08] hover:border-rose-500/50 transition-all cursor-pointer flex flex-col"
                            >
                              <div className="relative aspect-video bg-black overflow-hidden">
                                <img
                                  src={resolveArtwork(ev.artworkKey)}
                                  alt={ev.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-[#0D1324] via-black/25 to-transparent" />
                                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-rose-400">
                                    <Radio className="w-3.5 h-3.5" />
                                    LIVE · {ev.matchClock}
                                  </span>
                                  <span className="font-mono-tabular font-bold text-white bg-black/70 px-2 py-0.5 rounded">
                                    {ev.homeCode} {ev.score} {ev.awayCode}
                                  </span>
                                </div>
                              </div>
                              <div className="p-4 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <h3 className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors truncate">
                                    {ev.title}
                                  </h3>
                                  <p className="text-xs text-slate-400 truncate mt-0.5">
                                    {ev.sport} · {ev.tournament} · {ev.viewersCount.toLocaleString()} watching
                                  </p>
                                </div>
                                <span className="w-9 h-9 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 text-white flex items-center justify-center shrink-0">
                                  <Play className="w-4 h-4 fill-white ml-0.5" />
                                </span>
                              </div>
                            </article>
                          ))}
                        </div>
                      </div>
                    </section>
                  )}

                  <MediaRail
                    title="Trending Now"
                    subtitle="Most talked-about films on PlaybeatDigital.world"
                    items={homepage.trendingNow.map(toMovieCard)}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                  />

                  <MediaRail
                    title="Original Playbeat Productions"
                    subtitle="Exclusive studio films crafted in 4K UHD"
                    items={homepage.originals.map(toMovieCard)}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                    variant="landscape"
                  />

                  <MediaRail
                    title="Popular Web Series"
                    subtitle="Multi-season thrillers, sci-fi sagas, and global dramas"
                    items={homepage.popularSeries.map(toSeriesCard)}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                  />

                  {/* Live TV Channels Rail */}
                  {homepage.liveChannels.length > 0 && (
                    <section className="py-5">
                      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-4">
                        <div className="flex items-end justify-between gap-4">
                          <div>
                            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight font-display">
                              Live TV Channels
                            </h2>
                            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                              Authorized global broadcasters with live EPG schedules
                            </p>
                          </div>
                          <button
                            onClick={() => handleNavigate('live_tv')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer shrink-0"
                          >
                            Full Directory & EPG
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          {homepage.liveChannels.slice(0, 8).map((ch) => (
                            <button
                              key={ch.id}
                              onClick={() => handlePlayChannel(ch)}
                              className="text-left p-4 rounded-xl bg-[#0D1324] hover:bg-[#131C35] border border-white/[0.08] hover:border-blue-500/50 transition-colors cursor-pointer space-y-3"
                            >
                              <div className="flex items-center gap-3">
                                <span
                                  className="w-10 h-10 rounded-lg flex items-center justify-center text-xs font-extrabold text-white shrink-0"
                                  style={{ backgroundColor: ch.logoAccent || '#2563EB' }}
                                >
                                  {ch.logoText}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-white truncate">{ch.name}</p>
                                  <p className="text-xs text-slate-400 truncate">
                                    {ch.country} · {ch.category} · {ch.resolution}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-xs text-slate-300 pt-2 border-t border-white/[0.06]">
                                <span className="truncate">{ch.currentProgram}</span>
                                <Tv className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </section>
                  )}

                  <MediaRail
                    title="Most Watched Movies"
                    subtitle="Audience favorites across Hollywood, Bollywood, South Indian, Korean, and World Cinema"
                    items={homepage.mostWatchedMovies.map(toMovieCard)}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                  />

                  <MediaRail
                    title="Recently Added"
                    subtitle="Freshly licensed releases added to the vault"
                    items={homepage.recentlyAdded.map(toMovieCard)}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                  />

                  <MediaRail
                    title="Top Rated & Recommended For You"
                    subtitle="Critically acclaimed cinema selected for your profile"
                    items={homepage.topRatedMovies.map(toMovieCard)}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={handleToggleWatchlist}
                  />

                  {/* Upcoming Sports Strip */}
                  {homepage.upcomingSports.length > 0 && (
                    <section className="py-5">
                      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-4">
                        <div className="flex items-end justify-between">
                          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight font-display">
                            Upcoming Sports Events
                          </h2>
                          <button
                            onClick={() => handleNavigate('sports')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                          >
                            View Full Schedule
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {homepage.upcomingSports.map((ev) => (
                            <div
                              key={ev.id}
                              onClick={() => handlePlaySports(ev)}
                              className="p-4 rounded-xl bg-[#0D1324] hover:bg-[#131C35] border border-white/[0.08] cursor-pointer space-y-1.5 transition-colors"
                            >
                              <p className="text-xs font-medium text-blue-400">
                                {ev.sport} · {ev.tournament}
                              </p>
                              <p className="text-sm font-bold text-white">{ev.title}</p>
                              <p className="text-xs text-slate-400 font-mono-tabular">
                                {new Date(ev.startTime).toLocaleDateString([], { month: 'short', day: 'numeric' })} ·{' '}
                                {new Date(ev.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {ev.venue}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {activeSection === 'movies' && (
          <MoviesLibraryView
            onPlayMovie={(m) => handlePlayMovie(m)}
            onDetailsMovie={(m) => setDetailMovie(m)}
            watchlistIds={watchlistIds}
            onToggleWatchlist={handleToggleWatchlist}
          />
        )}

        {activeSection === 'series' && (
          <WebSeriesView
            onSelectSeries={(s) => setDetailSeries(s)}
            watchlistIds={watchlistIds}
            onToggleWatchlist={handleToggleWatchlist}
          />
        )}

        {activeSection === 'sports' && <LiveSportsCenterView onPlaySports={handlePlaySports} />}

        {activeSection === 'live_tv' && (
          <LiveTVDirectoryView
            onPlayChannel={handlePlayChannel}
            favoriteChannelIds={favoriteChannelIds}
            onToggleFavoriteChannel={handleToggleFavoriteChannel}
          />
        )}

        {activeSection === 'plans' && (
          <SubscriptionPlansView
            currentUser={currentUser}
            onUserUpdated={setCurrentUser}
            onRequireSignIn={() => setAccountOpen(true)}
          />
        )}
      </main>

      <PlatformFooter
        onNavigate={handleNavigate}
        onOpenAdmin={() => setAdminOpen(true)}
        uiLanguage={uiLanguage}
        onChangeUiLanguage={setUiLanguage}
      />

      {/* Detail Modal for Movies & Web Series */}
      <DetailDrawerModal
        movie={detailMovie}
        series={detailSeries}
        onClose={() => {
          setDetailMovie(null);
          setDetailSeries(null);
        }}
        onPlayMovie={(m, trailer) => handlePlayMovie(m, trailer)}
        onPlayEpisode={handlePlayEpisode}
        watchlistIds={watchlistIds}
        onToggleWatchlist={handleToggleWatchlist}
        onSelectRelatedMovie={(rel) => {
          setDetailSeries(null);
          setDetailMovie(rel);
        }}
      />

      {/* Full Adaptive HLS / HTML5 Video Player */}
      <PremiumVideoPlayer
        item={activePlayback}
        onClose={() => setActivePlayback(null)}
        onSaveProgress={handleSavePlaybackProgress}
      />

      {/* Global Search */}
      <GlobalSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectMovie={(m) => setDetailMovie(m)}
        onSelectSeries={(s) => setDetailSeries(s)}
        onPlaySports={handlePlaySports}
        onPlayChannel={handlePlayChannel}
      />

      {/* User Account, Profiles & Auth Modal */}
      <AccountAuthModal
        isOpen={accountOpen}
        onClose={() => setAccountOpen(false)}
        currentUser={currentUser}
        onAuthChange={setCurrentUser}
        onOpenAdmin={() => setAdminOpen(true)}
        onNavigateToPlans={() => handleNavigate('plans')}
        onResumeHistoryItem={handleResumeHistory}
      />

      {/* RBAC Admin & Operations Console */}
      <AdminDashboardModal
        isOpen={adminOpen}
        onClose={() => setAdminOpen(false)}
        currentUser={currentUser}
        onAuthChange={setCurrentUser}
        onCatalogMutated={loadHomepage}
      />
    </div>
  );
}
