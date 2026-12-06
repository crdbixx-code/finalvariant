import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play, Plus, Check, Info } from 'lucide-react';
import type { ArtworkKey } from '../types/platform';
import { resolveArtwork } from '../lib/mediaAssets';

export interface MediaCardData {
  id: string;
  title: string;
  year: number | string;
  genre: string;
  rating?: number;
  quality?: string;
  subtitle?: string;
  artworkKey: ArtworkKey;
  progressPercent?: number;
  isLive?: boolean;
  onPlay: () => void;
  onDetails?: () => void;
}

interface MediaRailProps {
  title: string;
  subtitle?: string;
  items: MediaCardData[];
  watchlistIds: string[];
  onToggleWatchlist?: (id: string) => void;
  variant?: 'poster' | 'landscape';
}

export const MediaRail: React.FC<MediaRailProps> = ({
  title,
  subtitle,
  items,
  watchlistIds,
  onToggleWatchlist,
  variant = 'poster',
}) => {
  const railRef = useRef<HTMLDivElement | null>(null);

  if (items.length === 0) return null;

  const scroll = (dir: 'left' | 'right') => {
    if (!railRef.current) return;
    const dist = railRef.current.clientWidth * 0.78;
    railRef.current.scrollBy({ left: dir === 'left' ? -dist : dist, behavior: 'smooth' });
  };

  const isLandscape = variant === 'landscape';

  return (
    <section className="py-5">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex items-end justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight font-display">
              {title}
            </h2>
            {subtitle && <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{subtitle}</p>}
          </div>

          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => scroll('left')}
              aria-label={`Scroll ${title} left`}
              className="w-8 h-8 rounded-lg bg-[#0D1324] hover:bg-[#16203B] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => scroll('right')}
              aria-label={`Scroll ${title} right`}
              className="w-8 h-8 rounded-lg bg-[#0D1324] hover:bg-[#16203B] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={railRef}
          className="flex items-stretch gap-4 overflow-x-auto no-scrollbar pb-2 scroll-smooth"
        >
          {items.map((item) => {
            const inList = watchlistIds.includes(item.id);
            return (
              <article
                key={item.id}
                className={`group flex-none rounded-xl overflow-hidden bg-[#0D1324] border border-white/[0.08] hover:border-blue-500/50 transition-transform duration-200 hover:-translate-y-1 flex flex-col ${
                  isLandscape ? 'w-[270px] sm:w-[310px]' : 'w-[175px] sm:w-[205px]'
                }`}
              >
                <div
                  onClick={item.onPlay}
                  className={`relative w-full overflow-hidden bg-[#0A0F1F] cursor-pointer ${
                    isLandscape ? 'aspect-video' : 'aspect-[3/4]'
                  }`}
                >
                  <img
                    src={resolveArtwork(item.artworkKey)}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D1324] via-transparent to-black/20 opacity-80" />

                  {/* Hover Play Affordance */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-black/35">
                    <span className="w-11 h-11 rounded-full bg-gradient-to-r from-blue-600 to-rose-600 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-white ml-0.5" />
                    </span>
                  </div>

                  {/* Quick bottom overlay actions */}
                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    {onToggleWatchlist && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(item.id);
                        }}
                        aria-label={inList ? 'Remove from watchlist' : 'Add to watchlist'}
                        className="w-8 h-8 rounded-lg bg-[#060913]/85 hover:bg-blue-600 text-white border border-white/15 flex items-center justify-center cursor-pointer"
                      >
                        {inList ? <Check className="w-4 h-4 text-blue-400" /> : <Plus className="w-4 h-4" />}
                      </button>
                    )}
                    {item.onDetails && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          item.onDetails?.();
                        }}
                        aria-label="More details"
                        className="w-8 h-8 rounded-lg bg-[#060913]/85 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <Info className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress bar for Continue Watching */}
                {typeof item.progressPercent === 'number' && (
                  <div className="w-full h-1 bg-white/10">
                    <div
                      className="h-full bg-gradient-to-r from-blue-500 to-rose-500"
                      style={{ width: `${Math.min(100, Math.max(4, item.progressPercent))}%` }}
                    />
                  </div>
                )}

                <div className="p-3.5 space-y-1 cursor-pointer flex-1" onClick={item.onDetails || item.onPlay}>
                  <h3 className="text-sm font-semibold text-white group-hover:text-blue-400 transition-colors truncate">
                    {item.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                    {item.isLive && <span className="text-rose-400 font-semibold">LIVE</span>}
                    {item.isLive && <span aria-hidden="true">·</span>}
                    <span>{item.year}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{item.genre}</span>
                    {typeof item.rating === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-slate-200">{item.rating.toFixed(1)}</span>
                      </>
                    )}
                  </div>
                  {item.subtitle && (
                    <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
