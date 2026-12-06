import React, { useEffect, useState } from 'react';
import { Search, User } from 'lucide-react';
import type { SafeUserAccount } from '../types/platform';

export type PlatformSection = 'home' | 'movies' | 'series' | 'sports' | 'live_tv' | 'plans';

interface StorefrontNavbarProps {
  activeSection: PlatformSection;
  onNavigate: (section: PlatformSection) => void;
  onOpenSearch: () => void;
  onOpenAuthOrAccount: () => void;
  currentUser: SafeUserAccount | null;
}

const NAV_LINKS: { id: PlatformSection; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'movies', label: 'Movies' },
  { id: 'series', label: 'Web Series' },
  { id: 'sports', label: 'Live Sports' },
  { id: 'live_tv', label: 'Live TV' },
  { id: 'plans', label: 'Plans' },
];

export const StorefrontNavbar: React.FC<StorefrontNavbarProps> = ({
  activeSection,
  onNavigate,
  onOpenSearch,
  onOpenAuthOrAccount,
  currentUser,
}) => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const activeProfile = currentUser?.profiles.find((p) => p.id === currentUser.activeProfileId);

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-colors duration-200 ${
        scrolled
          ? 'bg-[#060913]/92 backdrop-blur-xl border-b border-white/[0.08]'
          : 'bg-gradient-to-b from-[#060913]/90 via-[#060913]/50 to-transparent'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          onClick={() => onNavigate('home')}
          className="text-lg sm:text-xl font-extrabold tracking-tight text-white font-display whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          Playbeat<span className="text-blue-500">Digital</span>
        </button>

        {/* Zone 2: Clean single-line text navigation */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Primary Navigation">
          {NAV_LINKS.map((link) => {
            const active = activeSection === link.id;
            return (
              <button
                key={link.id}
                onClick={() => onNavigate(link.id)}
                className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors relative cursor-pointer ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {link.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-gradient-to-r from-blue-500 to-rose-500 rounded-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Search + Primary Account/Sign In Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onOpenSearch}
            aria-label="Global search"
            className="w-10 h-10 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          {currentUser ? (
            <button
              onClick={onOpenAuthOrAccount}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#11192E] hover:bg-[#18223F] border border-white/10 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <span
                className="w-6 h-6 rounded flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                style={{ backgroundColor: activeProfile?.avatarColor || '#2563EB' }}
              >
                {activeProfile?.avatarInitials || 'PB'}
              </span>
              <span className="hidden sm:inline max-w-[100px] truncate">
                {activeProfile?.name || currentUser.name}
              </span>
            </button>
          ) : (
            <button
              onClick={onOpenAuthOrAccount}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-rose-600 hover:from-blue-500 hover:to-rose-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <User className="w-4 h-4" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact single-row mobile navigation (stays strictly under 15% mobile sticky height cap) */}
      <div className="lg:hidden px-4 pb-2.5 flex items-center gap-4 overflow-x-auto no-scrollbar border-b border-white/[0.06] bg-[#060913]/90">
        {NAV_LINKS.map((link) => {
          const active = activeSection === link.id;
          return (
            <button
              key={link.id}
              onClick={() => onNavigate(link.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                active ? 'text-white border-b-2 border-blue-500' : 'text-slate-400'
              }`}
            >
              {link.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
