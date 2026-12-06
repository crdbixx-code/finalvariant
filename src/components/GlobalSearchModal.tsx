import React, { useEffect, useState } from 'react';
import { Search, X, Play, Tv, Trophy, Film, Layers } from 'lucide-react';
import type { LiveChannelItem, MovieItem, SeriesItem, SportsEventItem } from '../types/platform';
import { apiFetch } from '../lib/apiClient';
import { resolveArtwork } from '../lib/mediaAssets';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMovie: (m: MovieItem) => void;
  onSelectSeries: (s: SeriesItem) => void;
  onPlaySports: (s: SportsEventItem) => void;
  onPlayChannel: (ch: LiveChannelItem) => void;
}

interface SearchResults {
  movies: MovieItem[];
  series: SeriesItem[];
  sports: SportsEventItem[];
  channels: LiveChannelItem[];
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectMovie,
  onSelectSeries,
  onPlaySports,
  onPlayChannel,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults>({
    movies: [],
    series: [],
    sports: [],
    channels: [],
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ movies: [], series: [], sports: [], channels: [] });
      return;
    }

    const timer = setTimeout(() => {
      setLoading(true);
      apiFetch<SearchResults>(`/api/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => setResults(res))
        .catch(() => setResults({ movies: [], series: [], sports: [], channels: [] }))
        .finally(() => setLoading(false));
    }, 220);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  if (!isOpen) return null;

  const totalCount =
    results.movies.length + results.series.length + results.sports.length + results.channels.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-start justify-center p-4 pt-16 sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-2xl bg-[#0D1324] border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-white/[0.08]">
          <Search className="w-5 h-5 text-blue-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, web series, live sports, channels, actors..."
            className="flex-1 bg-transparent text-white text-base placeholder:text-slate-500 focus:outline-none"
          />
          <button
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {!query.trim() ? (
            <div className="space-y-3 py-6 text-center">
              <p className="text-sm text-slate-400">
                Try searching for Bollywood, Korean, Football, Cricket, Sci-Fi, or BBC News.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {['Sci-Fi', 'Bollywood', 'Korean', 'Football', 'Cricket', 'News'].map((term) => (
                  <button
                    key={term}
                    onClick={() => setQuery(term)}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-blue-600/30 text-xs text-slate-200 cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          ) : loading ? (
            <p className="text-center text-sm text-slate-400 py-8">Searching PlaybeatDigital.world...</p>
          ) : totalCount === 0 ? (
            <p className="text-center text-sm text-slate-400 py-8">
              No titles or channels found for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <>
              {results.movies.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-blue-400" />
                    Movies ({results.movies.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {results.movies.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          onClose();
                          onSelectMovie(m);
                        }}
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#080D1C] hover:bg-[#131E3A] border border-white/[0.06] text-left cursor-pointer"
                      >
                        <img
                          src={resolveArtwork(m.artworkKey)}
                          alt={m.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-14 rounded object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{m.title}</p>
                          <p className="text-xs text-slate-400 truncate">
                            {m.releaseYear} · {m.regionCategory} · {m.rating.toFixed(1)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.series.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-400" />
                    Web Series ({results.series.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {results.series.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          onClose();
                          onSelectSeries(s);
                        }}
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#080D1C] hover:bg-[#131E3A] border border-white/[0.06] text-left cursor-pointer"
                      >
                        <img
                          src={resolveArtwork(s.artworkKey)}
                          alt={s.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-14 rounded object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{s.title}</p>
                          <p className="text-xs text-slate-400 truncate">
                            {s.seasons.length} Season{s.seasons.length > 1 ? 's' : ''} · {s.language}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.sports.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-rose-400" />
                    Live Sports ({results.sports.length})
                  </h3>
                  <div className="space-y-2">
                    {results.sports.map((sp) => (
                      <button
                        key={sp.id}
                        onClick={() => {
                          onClose();
                          onPlaySports(sp);
                        }}
                        className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-[#080D1C] hover:bg-[#131E3A] border border-white/[0.06] text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{sp.title}</p>
                          <p className="text-xs text-slate-400 truncate">
                            {sp.sport} · {sp.tournament} · {sp.status === 'LIVE' ? sp.score : sp.matchClock}
                          </p>
                        </div>
                        <Play className="w-4 h-4 text-blue-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.channels.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                    <Tv className="w-3.5 h-3.5 text-blue-400" />
                    Live TV Channels ({results.channels.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {results.channels.map((ch) => (
                      <button
                        key={ch.id}
                        onClick={() => {
                          onClose();
                          onPlayChannel(ch);
                        }}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#080D1C] hover:bg-[#131E3A] border border-white/[0.06] text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                          <p className="text-xs text-slate-400 truncate">
                            {ch.country} · {ch.category} · {ch.currentProgram}
                          </p>
                        </div>
                        <Play className="w-4 h-4 text-blue-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
