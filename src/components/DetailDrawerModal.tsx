import React, { useEffect, useState } from 'react';
import { X, Play, Plus, Check, Film } from 'lucide-react';
import type { EpisodeItem, MovieItem, SeriesItem } from '../types/platform';
import { resolveArtwork } from '../lib/mediaAssets';
import { apiFetch } from '../lib/apiClient';

interface DetailDrawerModalProps {
  movie: MovieItem | null;
  series: SeriesItem | null;
  onClose: () => void;
  onPlayMovie: (m: MovieItem, playTrailer?: boolean) => void;
  onPlayEpisode: (series: SeriesItem, seasonNum: number, episode: EpisodeItem) => void;
  watchlistIds: string[];
  onToggleWatchlist: (id: string) => void;
  onSelectRelatedMovie: (m: MovieItem) => void;
}

export const DetailDrawerModal: React.FC<DetailDrawerModalProps> = ({
  movie,
  series,
  onClose,
  onPlayMovie,
  onPlayEpisode,
  watchlistIds,
  onToggleWatchlist,
  onSelectRelatedMovie,
}) => {
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [relatedMovies, setRelatedMovies] = useState<MovieItem[]>([]);

  useEffect(() => {
    setSelectedSeason(1);
    if (!movie) {
      setRelatedMovies([]);
      return;
    }
    apiFetch<{ related: MovieItem[] }>(`/api/movies/${encodeURIComponent(movie.id)}`)
      .then((res) => setRelatedMovies(res.related || []))
      .catch(() => setRelatedMovies([]));
  }, [movie, series]);

  if (!movie && !series) return null;

  const isMovie = Boolean(movie);
  const id = movie ? movie.id : series!.id;
  const title = movie ? movie.title : series!.title;
  const artworkKey = movie ? movie.artworkKey : series!.artworkKey;
  const description = movie ? movie.description : series!.description;
  const inWatchlist = watchlistIds.includes(id);

  const activeSeasonObj = series?.seasons.find((s) => s.seasonNumber === selectedSeason) || series?.seasons[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-2xl bg-[#0D1324] border border-white/10 overflow-hidden shadow-2xl my-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Hero Image */}
        <div className="relative h-64 sm:h-80 w-full shrink-0 overflow-hidden bg-[#060913]">
          <img
            src={resolveArtwork(artworkKey)}
            alt={title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D1324] via-[#0D1324]/45 to-black/30" />
          <button
            onClick={onClose}
            aria-label="Close details"
            className="absolute top-4 right-4 p-2 rounded-lg bg-black/60 hover:bg-black/85 text-white border border-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-5 left-6 right-6 space-y-2">
            <p className="text-xs font-medium text-blue-400">
              {movie ? `${movie.regionCategory} · ${movie.requiredTier} Tier` : `${series!.country} Web Series · ${series!.requiredTier} Tier`}
            </p>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white font-display">{title}</h2>
            <p className="text-xs sm:text-sm text-slate-300">
              {movie
                ? `${movie.releaseYear} · ${Math.floor(movie.runtimeMinutes / 60)}h ${movie.runtimeMinutes % 60}m · ${movie.genres.join(' / ')} · ${movie.rating.toFixed(1)} · ${movie.maturityRating}`
                : `${series!.releaseYear} · ${series!.seasons.length} Season${series!.seasons.length > 1 ? 's' : ''} · ${series!.genres.join(' / ')} · ${series!.rating.toFixed(1)} · ${series!.maturityRating}`}
            </p>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            {isMovie && movie ? (
              <>
                <button
                  onClick={() => {
                    onClose();
                    onPlayMovie(movie, false);
                  }}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-sm font-semibold cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  Watch Movie
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onPlayMovie(movie, true);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium cursor-pointer"
                >
                  <Film className="w-4 h-4" />
                  Play Trailer
                </button>
              </>
            ) : (
              series &&
              activeSeasonObj?.episodes[0] && (
                <button
                  onClick={() => {
                    onClose();
                    onPlayEpisode(series, activeSeasonObj.seasonNumber, activeSeasonObj.episodes[0]);
                  }}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-sm font-semibold cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  Play S{activeSeasonObj.seasonNumber} · E1
                </button>
              )
            )}

            <button
              onClick={() => onToggleWatchlist(id)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#151F3A] hover:bg-[#1C2A4D] border border-white/10 text-white text-sm font-medium cursor-pointer"
            >
              {inWatchlist ? <Check className="w-4 h-4 text-blue-400" /> : <Plus className="w-4 h-4" />}
              {inWatchlist ? 'Saved in Watchlist' : 'Add to Watchlist'}
            </button>
          </div>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">{description}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-400 pt-2 border-t border-white/[0.06]">
            <div className="space-y-1.5">
              <p>
                <span className="text-slate-200 font-medium">Cast: </span>
                {(movie ? movie.cast : series!.cast).join(', ')}
              </p>
              <p>
                <span className="text-slate-200 font-medium">{movie ? 'Director: ' : 'Creator: '}</span>
                {movie ? movie.director : series!.creator}
              </p>
            </div>
            <div className="space-y-1.5">
              <p>
                <span className="text-slate-200 font-medium">Audio: </span>
                {movie
                  ? movie.source.audioTracks.join(', ')
                  : activeSeasonObj?.episodes[0]?.source.audioTracks.join(', ') || series!.language}
              </p>
              <p>
                <span className="text-slate-200 font-medium">Subtitles: </span>
                {movie
                  ? movie.source.subtitles.filter((s) => s !== 'Off').join(', ')
                  : activeSeasonObj?.episodes[0]?.source.subtitles.filter((s) => s !== 'Off').join(', ') || 'English'}
              </p>
            </div>
          </div>

          {/* Series Season & Episodes Selector */}
          {series && activeSeasonObj && (
            <div className="space-y-4 pt-4 border-t border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-bold text-white font-display">Episodes</h3>
                <div className="flex items-center gap-1.5 bg-[#060913] p-1 rounded-lg border border-white/10">
                  {series.seasons.map((s) => (
                    <button
                      key={s.seasonNumber}
                      onClick={() => setSelectedSeason(s.seasonNumber)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                        s.seasonNumber === activeSeasonObj.seasonNumber
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Season {s.seasonNumber}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {activeSeasonObj.episodes.map((ep) => (
                  <div
                    key={ep.id}
                    onClick={() => {
                      onClose();
                      onPlayEpisode(series, activeSeasonObj.seasonNumber, ep);
                    }}
                    className="group flex flex-col sm:flex-row gap-4 p-3 rounded-xl bg-[#080D1C] hover:bg-[#111B33] border border-white/[0.06] hover:border-blue-500/40 transition-colors cursor-pointer"
                  >
                    <div className="relative w-full sm:w-44 aspect-video rounded-lg overflow-hidden shrink-0 bg-black">
                      <img
                        src={resolveArtwork(ep.artworkKey)}
                        alt={ep.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Play className="w-7 h-7 text-white fill-white" />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-white group-hover:text-blue-400 transition-colors">
                          {ep.episodeNumber}. {ep.title}
                        </h4>
                        <span className="text-xs font-mono-tabular text-slate-400 shrink-0">
                          {ep.durationMinutes}m
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{ep.description}</p>
                      <p className="text-[11px] text-slate-500">Released {ep.releaseDate}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Related Movies */}
          {movie && relatedMovies.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-white/[0.08]">
              <h3 className="text-base font-bold text-white font-display">Related Recommendations</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {relatedMovies.slice(0, 3).map((rel) => (
                  <button
                    key={rel.id}
                    onClick={() => onSelectRelatedMovie(rel)}
                    className="text-left p-2.5 rounded-xl bg-[#080D1C] hover:bg-[#131E38] border border-white/[0.06] transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-white truncate">{rel.title}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {rel.releaseYear} · {rel.regionCategory} · {rel.rating.toFixed(1)}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
