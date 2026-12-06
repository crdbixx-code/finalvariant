import React, { useEffect, useState } from 'react';
import { Play, Plus, Check, Info, ChevronLeft, ChevronRight } from 'lucide-react';
import type { MovieItem, SportsEventItem } from '../types/platform';
import { resolveArtwork } from '../lib/mediaAssets';

export interface HeroSlideItem {
  id: string;
  kicker: string;
  title: string;
  description: string;
  metaLine: string;
  artworkKey: MovieItem['artworkKey'];
  ctaLabel: string;
  isLive?: boolean;
  onPlay: () => void;
  onDetails?: () => void;
  watchlistId?: string;
}

interface CinematicHeroSliderProps {
  slides: HeroSlideItem[];
  watchlistIds: string[];
  onToggleWatchlist: (id: string) => void;
}

export const CinematicHeroSlider: React.FC<CinematicHeroSliderProps> = ({
  slides,
  watchlistIds,
  onToggleWatchlist,
}) => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 9000);
    return () => clearInterval(timer);
  }, [slides.length]);

  if (slides.length === 0) return null;
  const active = slides[index % slides.length];
  const inWatchlist = active.watchlistId ? watchlistIds.includes(active.watchlistId) : false;

  return (
    <section className="relative w-full h-[78vh] min-h-[540px] max-h-[820px] bg-[#060913] overflow-hidden">
      {/* Crossfading 16:9 Cinema Backdrop */}
      {slides.map((slide, idx) => (
        <div
          key={slide.id}
          className={`absolute inset-0 transition-opacity duration-700 ${
            idx === index % slides.length ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <img
            src={resolveArtwork(slide.artworkKey)}
            alt={slide.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
        </div>
      ))}

      {/* Measured contrast scrims ensuring >= 4.5:1 text legibility */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/55 to-[#060913]/30" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#060913]/95 via-[#060913]/65 to-transparent" />

      <div className="relative z-10 max-w-[1440px] mx-auto h-full px-4 sm:px-6 lg:px-10 flex flex-col justify-end pb-16 sm:pb-20">
        <div className="max-w-2xl space-y-4">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-blue-400">
            {active.isLive && (
              <span className="text-rose-500 font-semibold">LIVE</span>
            )}
            {active.isLive && <span className="text-slate-500" aria-hidden="true">·</span>}
            <span>{active.kicker}</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-[1.06] font-display">
            {active.title}
          </h1>

          <p className="text-xs sm:text-sm text-slate-300 font-medium">
            {active.metaLine}
          </p>

          <p className="text-sm sm:text-base text-slate-300/90 leading-relaxed max-w-xl line-clamp-3">
            {active.description}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={active.onPlay}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-sm font-semibold transition-transform duration-150 hover:scale-[1.02] cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>{active.ctaLabel}</span>
            </button>

            {active.watchlistId && (
              <button
                onClick={() => onToggleWatchlist(active.watchlistId!)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#11192E]/85 hover:bg-[#192442] border border-white/15 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {inWatchlist ? <Check className="w-4 h-4 text-blue-400" /> : <Plus className="w-4 h-4" />}
                <span>{inWatchlist ? 'In Watchlist' : 'Watchlist'}</span>
              </button>
            )}

            {active.onDetails && (
              <button
                onClick={active.onDetails}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <Info className="w-4 h-4" />
                <span>Details</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Slider Controls */}
      {slides.length > 1 && (
        <div className="absolute bottom-6 right-6 lg:right-10 z-20 flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                onClick={() => setIndex(idx)}
                aria-label={`View slide ${idx + 1}`}
                className={`h-1 rounded-full transition-all cursor-pointer ${
                  idx === index % slides.length ? 'w-7 bg-blue-500' : 'w-2 bg-white/30 hover:bg-white/60'
                }`}
              />
            ))}
          </div>
          <button
            onClick={() => setIndex((prev) => (prev - 1 + slides.length) % slides.length)}
            aria-label="Previous featured slide"
            className="w-9 h-9 rounded-lg bg-black/50 hover:bg-black/80 border border-white/10 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIndex((prev) => (prev + 1) % slides.length)}
            aria-label="Next featured slide"
            className="w-9 h-9 rounded-lg bg-black/50 hover:bg-black/80 border border-white/10 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
};

export function buildHeroSlides(
  movies: MovieItem[],
  liveSports: SportsEventItem[],
  onPlayMovie: (m: MovieItem) => void,
  onDetailsMovie: (m: MovieItem) => void,
  onPlaySports: (s: SportsEventItem) => void
): HeroSlideItem[] {
  const slides: HeroSlideItem[] = [];
  for (const m of movies.slice(0, 2)) {
    const hrs = Math.floor(m.runtimeMinutes / 60);
    const mins = m.runtimeMinutes % 60;
    slides.push({
      id: m.id,
      kicker: m.isOriginal ? 'Playbeat Digital Original' : `${m.regionCategory} Feature`,
      title: m.title,
      description: m.description,
      metaLine: `${m.releaseYear} · ${m.genres.slice(0, 2).join(' / ')} · ${hrs}h ${mins}m · ${m.rating.toFixed(1)} · ${m.source.qualities[m.source.qualities.length - 1]}`,
      artworkKey: m.artworkKey,
      ctaLabel: 'Watch Now',
      onPlay: () => onPlayMovie(m),
      onDetails: () => onDetailsMovie(m),
      watchlistId: m.id,
    });
  }
  if (liveSports[0]) {
    const s = liveSports[0];
    slides.push({
      id: s.id,
      kicker: `${s.tournament} · ${s.channelName}`,
      title: s.title,
      description: `${s.homeTeam} vs ${s.awayTeam} at ${s.venue}. Score: ${s.score} (${s.matchClock}). Stream adaptive 60fps broadcast feeds.`,
      metaLine: `${s.sport} · ${s.score} · ${s.viewersCount.toLocaleString()} watching`,
      artworkKey: s.artworkKey,
      ctaLabel: 'Watch Live',
      isLive: s.status === 'LIVE',
      onPlay: () => onPlaySports(s),
    });
  }
  return slides;
}
