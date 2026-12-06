import React, { useEffect, useState } from 'react';
import {
  Play,
  Plus,
  Check,
  Info,
  Search,
  Radio,
  Tv,
  Calendar,
  Heart,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import type {
  EPGSlot,
  LiveChannelItem,
  MovieItem,
  MovieRegionCategory,
  SeriesItem,
  SportDiscipline,
  SportsEventItem,
} from '../types/platform';
import { resolveArtwork } from '../lib/mediaAssets';
import { apiFetch } from '../lib/apiClient';

const MOVIE_REGIONS: ('All' | MovieRegionCategory)[] = [
  'All',
  'Hollywood',
  'Bollywood',
  'South Indian',
  'Bengali Movies',
  'Korean Movies',
  'Chinese Movies',
  'Turkish Movies',
  'Pakistani Movies',
  'International Cinema',
];

const MOVIE_GENRES = [
  'All',
  'Action',
  'Comedy',
  'Romance',
  'Thriller',
  'Horror',
  'Sci-Fi',
  'Drama',
  'Documentary',
];

const SPORTS_DISCIPLINES: ('All' | SportDiscipline)[] = [
  'All',
  'Football',
  'Cricket',
  'Basketball',
  'Tennis',
  'Formula 1',
  'UFC & Combat',
  'International',
];

const CHANNEL_CATEGORIES = ['All', 'News', 'Sports', 'Entertainment', 'Movies', 'Kids', 'International'];

// ==========================================
// 1. MOVIES LIBRARY VIEW
// ==========================================
interface MoviesLibraryViewProps {
  onPlayMovie: (m: MovieItem) => void;
  onDetailsMovie: (m: MovieItem) => void;
  watchlistIds: string[];
  onToggleWatchlist: (id: string) => void;
}

export const MoviesLibraryView: React.FC<MoviesLibraryViewProps> = ({
  onPlayMovie,
  onDetailsMovie,
  watchlistIds,
  onToggleWatchlist,
}) => {
  const [region, setRegion] = useState<'All' | MovieRegionCategory>('All');
  const [genre, setGenre] = useState('All');
  const [language, setLanguage] = useState('All');
  const [search, setSearch] = useState('');
  const [movies, setMovies] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (region !== 'All') params.set('region', region);
    if (genre !== 'All') params.set('genre', genre);
    if (language !== 'All') params.set('language', language);
    if (search.trim()) params.set('search', search.trim());

    apiFetch<{ items: MovieItem[] }>(`/api/movies?${params.toString()}`)
      .then((res) => setMovies(res.items || []))
      .catch(() => setMovies([]))
      .finally(() => setLoading(false));
  }, [region, genre, language, search]);

  return (
    <div className="pt-28 lg:pt-24 pb-16 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs font-medium text-blue-400">Global Cinema Vault</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white font-display tracking-tight mt-1">
            Movies Library
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Hollywood, Bollywood, South Indian, Bengali, Korean, Chinese, Turkish, Pakistani, and World Cinema.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter movies, cast, director..."
              className="pl-9 pr-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 w-60"
            />
          </div>
          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            aria-label="Filter by genre"
            className="px-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            {MOVIE_GENRES.map((g) => (
              <option key={g} value={g}>
                {g === 'All' ? 'All Genres' : g}
              </option>
            ))}
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Filter by language"
            className="px-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            {['All', 'English', 'Hindi', 'Tamil', 'Telugu', 'Bengali', 'Korean', 'Mandarin', 'Turkish', 'Urdu'].map((l) => (
              <option key={l} value={l}>
                {l === 'All' ? 'All Languages' : l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Regional Cinema Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {MOVIE_REGIONS.map((r) => (
          <button
            key={r}
            onClick={() => setRegion(r)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              region === r
                ? 'bg-blue-600 text-white'
                : 'bg-[#0D1324] text-slate-300 hover:bg-[#15203C] border border-white/[0.06]'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="rounded-xl bg-[#0D1324] border border-white/[0.06] aspect-[3/4]" />
          ))}
        </div>
      ) : movies.length === 0 ? (
        <div className="rounded-xl bg-[#0D1324] border border-white/[0.08] p-12 text-center space-y-2">
          <p className="text-base font-semibold text-white">No movies match your current filters</p>
          <p className="text-sm text-slate-400">Try clearing the region, genre, or language filter.</p>
          <button
            onClick={() => {
              setRegion('All');
              setGenre('All');
              setLanguage('All');
              setSearch('');
            }}
            className="mt-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          {movies.map((m) => {
            const inList = watchlistIds.includes(m.id);
            return (
              <article
                key={m.id}
                className="group rounded-xl overflow-hidden bg-[#0D1324] border border-white/[0.08] hover:border-blue-500/50 transition-transform duration-200 hover:-translate-y-1 flex flex-col"
              >
                <div
                  onClick={() => onPlayMovie(m)}
                  className="relative aspect-[3/4] bg-[#080C18] overflow-hidden cursor-pointer"
                >
                  <img
                    src={resolveArtwork(m.artworkKey)}
                    alt={m.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D1324] via-transparent to-black/20" />
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
                    <span className="w-11 h-11 rounded-full bg-gradient-to-r from-blue-600 to-rose-600 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-white ml-0.5" />
                    </span>
                  </div>
                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(m.id);
                      }}
                      aria-label={inList ? 'Remove from watchlist' : 'Add to watchlist'}
                      className="w-8 h-8 rounded-lg bg-[#060913]/85 hover:bg-blue-600 text-white border border-white/15 flex items-center justify-center cursor-pointer"
                    >
                      {inList ? <Check className="w-4 h-4 text-blue-400" /> : <Plus className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDetailsMovie(m);
                      }}
                      aria-label="Movie details"
                      className="w-8 h-8 rounded-lg bg-[#060913]/85 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center cursor-pointer"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="p-3.5 space-y-1 cursor-pointer flex-1" onClick={() => onDetailsMovie(m)}>
                  <h3 className="text-sm font-semibold text-white group-hover:text-blue-400 transition-colors truncate">
                    {m.title}
                  </h3>
                  <p className="text-xs text-slate-400 truncate">
                    {m.releaseYear} · {m.genres[0]} · <span className="font-mono-tabular text-slate-200">{m.rating.toFixed(1)}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {m.regionCategory} · {m.language}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ==========================================
// 2. WEB SERIES VIEW
// ==========================================
interface WebSeriesViewProps {
  onSelectSeries: (s: SeriesItem) => void;
  watchlistIds: string[];
  onToggleWatchlist: (id: string) => void;
}

export const WebSeriesView: React.FC<WebSeriesViewProps> = ({
  onSelectSeries,
  watchlistIds,
  onToggleWatchlist,
}) => {
  const [genre, setGenre] = useState('All');
  const [language, setLanguage] = useState('All');
  const [search, setSearch] = useState('');
  const [seriesList, setSeriesList] = useState<SeriesItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (genre !== 'All') params.set('genre', genre);
    if (language !== 'All') params.set('language', language);
    if (search.trim()) params.set('search', search.trim());

    apiFetch<{ items: SeriesItem[] }>(`/api/series?${params.toString()}`)
      .then((res) => setSeriesList(res.items || []))
      .catch(() => setSeriesList([]))
      .finally(() => setLoading(false));
  }, [genre, language, search]);

  return (
    <div className="pt-28 lg:pt-24 pb-16 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs font-medium text-blue-400">Episodic Originals & Global Drama</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white font-display tracking-tight mt-1">
            Web Series
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Multi-season box sets with next-episode autoplay, skip intro, and synced continue watching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search series or creator..."
              className="pl-9 pr-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 w-56"
            />
          </div>
          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            aria-label="Filter series by genre"
            className="px-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            {['All', 'Sci-Fi', 'Thriller', 'Crime', 'Drama', 'Mystery', 'Action'].map((g) => (
              <option key={g} value={g}>
                {g === 'All' ? 'All Genres' : g}
              </option>
            ))}
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Filter series by language"
            className="px-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            {['All', 'English', 'Korean', 'Hindi', 'Turkish', 'Bengali'].map((l) => (
              <option key={l} value={l}>
                {l === 'All' ? 'All Languages' : l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-xl bg-[#0D1324] border border-white/[0.06] h-72" />
          ))}
        </div>
      ) : seriesList.length === 0 ? (
        <div className="rounded-xl bg-[#0D1324] border border-white/[0.08] p-12 text-center">
          <p className="text-base font-semibold text-white">No series match your selection</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {seriesList.map((s) => {
            const totalEpisodes = s.seasons.reduce((acc, sea) => acc + sea.episodes.length, 0);
            const inList = watchlistIds.includes(s.id);
            return (
              <article
                key={s.id}
                onClick={() => onSelectSeries(s)}
                className="group rounded-2xl overflow-hidden bg-[#0D1324] border border-white/[0.08] hover:border-blue-500/50 transition-all cursor-pointer flex flex-col"
              >
                <div className="relative aspect-video bg-[#080C18] overflow-hidden">
                  <img
                    src={resolveArtwork(s.artworkKey)}
                    alt={s.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D1324] via-transparent to-black/25" />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(s.id);
                    }}
                    aria-label={inList ? 'Remove series from watchlist' : 'Add series to watchlist'}
                    className="absolute top-3 right-3 w-9 h-9 rounded-lg bg-[#060913]/80 hover:bg-blue-600 text-white border border-white/15 flex items-center justify-center cursor-pointer"
                  >
                    {inList ? <Check className="w-4 h-4 text-blue-400" /> : <Plus className="w-4 h-4" />}
                  </button>
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        {s.seasons.length} Season{s.seasons.length > 1 ? 's' : ''} · {totalEpisodes} Episodes
                      </span>
                      {s.hasNewEpisode && (
                        <span className="text-blue-400 font-semibold">New Episode</span>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-white group-hover:text-blue-400 transition-colors font-display">
                      {s.title}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {s.releaseYear} · {s.genres.join(' / ')} · {s.language} ·{' '}
                      <span className="font-mono-tabular text-slate-200">{s.rating.toFixed(1)}</span>
                    </p>
                    <p className="text-xs text-slate-400/90 line-clamp-2 pt-1">{s.description}</p>
                  </div>
                  <div className="pt-2 flex items-center justify-between text-xs font-medium text-blue-400">
                    <span>Explore Seasons & Episodes</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ==========================================
// 3. LIVE SPORTS CENTER VIEW
// ==========================================
interface LiveSportsCenterViewProps {
  onPlaySports: (s: SportsEventItem) => void;
}

export const LiveSportsCenterView: React.FC<LiveSportsCenterViewProps> = ({ onPlaySports }) => {
  const [discipline, setDiscipline] = useState<'All' | SportDiscipline>('All');
  const [events, setEvents] = useState<SportsEventItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = discipline !== 'All' ? `?sport=${encodeURIComponent(discipline)}` : '';
    apiFetch<{ items: SportsEventItem[] }>(`/api/sports${qs}`)
      .then((res) => setEvents(res.items || []))
      .catch(() => setEvents([]))
      .finally(() => setLoading(false));
  }, [discipline]);

  const liveNow = events.filter((e) => e.status === 'LIVE');
  const upcoming = events.filter((e) => e.status === 'UPCOMING');

  return (
    <div className="pt-28 lg:pt-24 pb-16 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs font-medium text-rose-400">Playbeat Sports Arena</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white font-display tracking-tight mt-1">
            Live Sports Center
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            60fps adaptive streams for Football, Cricket, Basketball, Tennis, Formula 1, and Combat Sports.
          </p>
        </div>
      </div>

      {/* Discipline Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {SPORTS_DISCIPLINES.map((d) => (
          <button
            key={d}
            onClick={() => setDiscipline(d)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              discipline === d
                ? 'bg-gradient-to-r from-blue-600 to-rose-600 text-white'
                : 'bg-[#0D1324] text-slate-300 hover:bg-[#15203C] border border-white/[0.06]'
            }`}
          >
            {d}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="h-56 rounded-2xl bg-[#0D1324]" />
          <div className="h-56 rounded-2xl bg-[#0D1324]" />
        </div>
      ) : (
        <>
          {/* Live Now Section */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white font-display">Live Now</h2>
              <span className="text-xs font-mono-tabular text-slate-400">{liveNow.length} Active Broadcasts</span>
            </div>

            {liveNow.length === 0 ? (
              <div className="rounded-xl bg-[#0D1324] border border-white/[0.08] p-8 text-center text-sm text-slate-400">
                No live broadcasts in {discipline} right now. Check upcoming fixtures below.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {liveNow.map((ev) => (
                  <article
                    key={ev.id}
                    className="rounded-2xl overflow-hidden bg-[#0D1324] border border-white/[0.08] hover:border-rose-500/40 transition-colors flex flex-col sm:flex-row"
                  >
                    <div
                      onClick={() => onPlaySports(ev)}
                      className="relative sm:w-52 aspect-video sm:aspect-auto bg-black overflow-hidden cursor-pointer shrink-0"
                    >
                      <img
                        src={resolveArtwork(ev.artworkKey)}
                        alt={ev.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                        <span className="w-11 h-11 rounded-full bg-gradient-to-r from-blue-600 to-rose-600 text-white flex items-center justify-center">
                          <Play className="w-5 h-5 fill-white ml-0.5" />
                        </span>
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-rose-400">
                            <Radio className="w-3.5 h-3.5" />
                            LIVE · {ev.matchClock}
                          </span>
                          <span className="text-slate-400 font-mono-tabular">
                            {ev.viewersCount.toLocaleString()} watching
                          </span>
                        </div>
                        <p className="text-xs text-blue-400 font-medium">
                          {ev.sport} · {ev.tournament}
                        </p>
                        <h3 className="text-lg font-bold text-white font-display">{ev.title}</h3>
                        <p className="text-xs text-slate-400">
                          {ev.venue} · {ev.channelName}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/[0.06]">
                        <div className="text-sm font-mono-tabular font-bold text-white">
                          {ev.homeCode} <span className="text-blue-400 mx-1.5">{ev.score}</span> {ev.awayCode}
                        </div>
                        <button
                          onClick={() => onPlaySports(ev)}
                          className="px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          Watch Live
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Upcoming Matches */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white font-display">Upcoming Schedule</h2>
              <span className="text-xs font-mono-tabular text-slate-400">{upcoming.length} Scheduled</span>
            </div>

            {upcoming.length === 0 ? (
              <div className="rounded-xl bg-[#0D1324] border border-white/[0.08] p-8 text-center text-sm text-slate-400">
                No upcoming fixtures listed for {discipline}.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {upcoming.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl bg-[#0D1324] border border-white/[0.08] p-5 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="text-blue-400 font-medium">{ev.sport}</span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(ev.startTime).toLocaleDateString([], { month: 'short', day: 'numeric' })} ·{' '}
                          {new Date(ev.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-white">{ev.title}</h3>
                      <p className="text-xs text-slate-400">
                        {ev.tournament} · {ev.venue}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                      <span className="text-xs text-slate-400">{ev.channelName}</span>
                      <button
                        onClick={() => onPlaySports(ev)}
                        className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-blue-600 text-white text-xs font-medium transition-colors cursor-pointer"
                      >
                        Preview Feed
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

// ==========================================
// 4. LIVE TV DIRECTORY & EPG VIEW
// ==========================================
interface LiveTVDirectoryViewProps {
  onPlayChannel: (ch: LiveChannelItem) => void;
  favoriteChannelIds: string[];
  onToggleFavoriteChannel: (channelId: string) => void;
}

export const LiveTVDirectoryView: React.FC<LiveTVDirectoryViewProps> = ({
  onPlayChannel,
  favoriteChannelIds,
  onToggleFavoriteChannel,
}) => {
  const [category, setCategory] = useState('All');
  const [country, setCountry] = useState('');
  const [language, setLanguage] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [channels, setChannels] = useState<LiveChannelItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedEpgChannel, setSelectedEpgChannel] = useState<LiveChannelItem | null>(null);
  const [epgSlots, setEpgSlots] = useState<EPGSlot[]>([]);

  const PAGE_SIZE = 24;

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (category !== 'All') params.set('category', category);
    if (country) params.set('country', country);
    if (language) params.set('language', language);
    if (search.trim()) params.set('search', search.trim());
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(page * PAGE_SIZE));

    apiFetch<{ items: LiveChannelItem[]; total: number }>(`/api/channels?${params.toString()}`)
      .then((res) => {
        setChannels(res.items || []);
        setTotal(res.total || 0);
      })
      .catch(() => {
        setChannels([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [category, country, language, search, page]);

  useEffect(() => {
    setPage(0);
  }, [category, country, language, search]);

  const openEpg = (ch: LiveChannelItem) => {
    setSelectedEpgChannel(ch);
    apiFetch<{ schedule: EPGSlot[] }>(`/api/epg/${encodeURIComponent(ch.id)}`)
      .then((res) => setEpgSlots(res.schedule || []))
      .catch(() => setEpgSlots([]));
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="pt-28 lg:pt-24 pb-16 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs font-medium text-blue-400">Authorized Broadcast Network</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white font-display tracking-tight mt-1">
            Live TV & EPG Guide
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Browse verified international broadcasters with live Electronic Program Guide schedules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search channels or programs..."
              className="pl-9 pr-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 w-56"
            />
          </div>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            aria-label="Filter channels by country"
            className="px-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="">All Countries</option>
            <option value="US">United States</option>
            <option value="GB">United Kingdom</option>
            <option value="IN">India</option>
            <option value="BD">Bangladesh</option>
            <option value="PK">Pakistan</option>
            <option value="KR">South Korea</option>
            <option value="TR">Turkey</option>
            <option value="QA">Qatar</option>
            <option value="DE">Germany</option>
            <option value="FR">France</option>
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Filter channels by language"
            className="px-3 py-2 rounded-lg bg-[#0D1324] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="">All Languages</option>
            {['English', 'Hindi', 'Bengali', 'Urdu', 'Korean', 'Turkish', 'Arabic', 'French', 'German'].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {CHANNEL_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0D1324] text-slate-300 hover:bg-[#15203C] border border-white/[0.06]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <span className="text-xs font-mono-tabular text-slate-400">
          {total.toLocaleString()} Authorized Channels
        </span>
      </div>

      {/* Interactive EPG Panel when a channel is inspected */}
      {selectedEpgChannel && (
        <div className="rounded-2xl bg-[#0D1324] border border-blue-500/30 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
            <div>
              <p className="text-xs text-blue-400 font-medium">Electronic Program Guide</p>
              <h3 className="text-lg font-bold text-white font-display">
                {selectedEpgChannel.name} · {selectedEpgChannel.country}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onPlayChannel(selectedEpgChannel)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                Watch Live
              </button>
              <button
                onClick={() => setSelectedEpgChannel(null)}
                className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-slate-200 cursor-pointer"
              >
                Close EPG
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {epgSlots.map((slot) => (
              <div
                key={slot.id}
                className={`p-3.5 rounded-xl border ${
                  slot.status === 'LIVE'
                    ? 'bg-blue-600/15 border-blue-500/40'
                    : 'bg-[#080D1C] border-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
                  <span className={slot.status === 'LIVE' ? 'text-rose-400 font-semibold' : ''}>
                    {slot.status}
                  </span>
                  <span>
                    {new Date(slot.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white mt-1.5 truncate">{slot.title}</p>
                <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{slot.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Channel Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-[#0D1324]" />
          ))}
        </div>
      ) : channels.length === 0 ? (
        <div className="rounded-xl bg-[#0D1324] border border-white/[0.08] p-12 text-center text-sm text-slate-400">
          No live channels match your search criteria.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {channels.map((ch) => {
            const isFav = favoriteChannelIds.includes(ch.id);
            return (
              <article
                key={ch.id}
                className="rounded-xl bg-[#0D1324] border border-white/[0.08] hover:border-blue-500/50 p-4 flex flex-col justify-between space-y-4 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center text-xs font-extrabold text-white tracking-wider shrink-0 border border-white/10"
                      style={{ backgroundColor: ch.logoAccent || '#2563EB' }}
                    >
                      {ch.logoText}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white truncate">{ch.name}</h3>
                      <p className="text-xs text-slate-400 truncate">
                        {ch.country} · {ch.category} · {ch.resolution}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => onToggleFavoriteChannel(ch.id)}
                    aria-label={isFav ? 'Remove channel from favorites' : 'Favorite channel'}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      isFav ? 'text-rose-400 bg-rose-500/10' : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-400' : ''}`} />
                  </button>
                </div>

                <div className="space-y-1 text-xs border-t border-white/[0.06] pt-3">
                  <p className="text-slate-200 font-medium truncate">
                    <span className="text-rose-400 font-semibold mr-1.5">ON NOW</span>
                    {ch.currentProgram}
                  </p>
                  <p className="text-slate-500 truncate flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    Next: {ch.nextProgram}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onPlayChannel(ch)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Tv className="w-3.5 h-3.5" />
                    Watch Live
                  </button>
                  <button
                    onClick={() => openEpg(ch)}
                    className="px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    EPG
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 border-t border-white/[0.08]">
          <span className="text-xs text-slate-400 font-mono-tabular">
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0D1324] border border-white/10 text-xs text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <button
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0D1324] border border-white/10 text-xs text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
