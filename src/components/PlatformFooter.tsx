import React, { useState } from 'react';
import { Globe, ShieldCheck, X } from 'lucide-react';
import type { PlatformSection } from './StorefrontNavbar';

interface PlatformFooterProps {
  onNavigate: (section: PlatformSection) => void;
  onOpenAdmin: () => void;
  uiLanguage: string;
  onChangeUiLanguage: (lang: string) => void;
}

type PolicyDocKey = 'privacy' | 'terms' | 'refund' | 'support' | null;

const POLICY_COPY: Record<Exclude<PolicyDocKey, null>, { title: string; body: string[] }> = {
  privacy: {
    title: 'Privacy Policy — PlaybeatDigital.world',
    body: [
      'Playbeat Digital World collects only the account details required to authenticate your profile, sync watch progress, and deliver licensed streams in your permitted region.',
      'Passwords are protected with salted cryptographic hashing on our servers. Session tokens remain strictly in memory and are never shared with unauthorized third parties.',
      'You may request account export or deletion at any time through our Customer Support portal.',
    ],
  },
  terms: {
    title: 'Terms of Service — PlaybeatDigital.world',
    body: [
      'PlaybeatDigital.world publishes exclusively licensed, authorized, or public-domain audiovisual programming alongside clearly marked demonstration streams.',
      'Subscriptions are licensed for personal, non-commercial viewing across the number of simultaneous devices permitted by your selected membership tier.',
      'Attempting to redistribute encrypted feeds, bypass geo-licensing rules, or abuse platform APIs will result in immediate account suspension.',
    ],
  },
  refund: {
    title: 'Subscription Cancellation & Refund Policy',
    body: [
      'You may cancel auto-renewal or switch between FREE, BASIC, PREMIUM, and ULTIMATE plans at any time from your Account Billing panel.',
      'Cancelled plans remain active through the end of the current billing period. Eligible first-time billing refund requests submitted within 7 days are processed back to the original payment method.',
    ],
  },
  support: {
    title: 'Support & Ecosystem Contact',
    body: [
      'Global Helpdesk: support@playbeatdigital.world · Rights & Licensing Desk: licensing@playbeatdigital.world',
      'Connected Playbeat Streaming Network: PlaybeatDigital.world, PlayBeatTV.buzz (api/stream/assets endpoints), PlayBeat.live, and MagXTV.click.',
      'For stream playback troubleshooting, verify your bandwidth or switch to Auto quality inside the adaptive HLS player settings.',
    ],
  },
};

export const PlatformFooter: React.FC<PlatformFooterProps> = ({
  onNavigate,
  onOpenAdmin,
  uiLanguage,
  onChangeUiLanguage,
}) => {
  const [activeDoc, setActiveDoc] = useState<PolicyDocKey>(null);

  return (
    <footer className="border-t border-white/[0.08] bg-[#040710] mt-12">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-12 space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-3">
            <p className="text-xl font-extrabold text-white font-display tracking-tight">
              Playbeat<span className="text-blue-500">Digital</span>
            </p>
            <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
              Your World. Your Entertainment. Unified streaming across Movies, Web Series, Live Sports, and Authorized Live TV.
            </p>
            <p className="text-[11px] text-slate-500 font-mono-tabular">
              playbeatdigital.world · playbeattv.buzz
            </p>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">Browse</h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button onClick={() => onNavigate('movies')} className="hover:text-white cursor-pointer">
                  Global Movies Library
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('series')} className="hover:text-white cursor-pointer">
                  Original Web Series
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('sports')} className="hover:text-white cursor-pointer">
                  Live Sports Center
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('live_tv')} className="hover:text-white cursor-pointer">
                  Live TV & EPG Guide
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('plans')} className="hover:text-white cursor-pointer">
                  Membership Plans
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">Legal & Help</h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button onClick={() => setActiveDoc('support')} className="hover:text-white cursor-pointer">
                  Help Center & Contact
                </button>
              </li>
              <li>
                <button onClick={() => setActiveDoc('privacy')} className="hover:text-white cursor-pointer">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button onClick={() => setActiveDoc('terms')} className="hover:text-white cursor-pointer">
                  Terms of Service
                </button>
              </li>
              <li>
                <button onClick={() => setActiveDoc('refund')} className="hover:text-white cursor-pointer">
                  Refund & Cancellation Policy
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              Language & Governance
            </h4>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={uiLanguage}
                onChange={(e) => onChangeUiLanguage(e.target.value)}
                aria-label="Interface language"
                className="bg-[#0D1324] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              >
                {['English', 'Hindi', 'Bengali', 'Korean', 'Turkish', 'Urdu', 'Spanish', 'Arabic'].map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0D1324] hover:bg-[#15203C] border border-white/10 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-blue-400" />
              Admin & Operations Console
            </button>
          </div>
        </div>

        <div className="pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Playbeat Digital World. All rights reserved.</p>
          <p>Licensed streaming network · Adaptive HLS & multi-CDN ready</p>
        </div>
      </div>

      {/* Policy Modal */}
      {activeDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setActiveDoc(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#0D1324] border border-white/10 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-3">
              <h3 className="text-lg font-bold text-white font-display">{POLICY_COPY[activeDoc].title}</h3>
              <button
                onClick={() => setActiveDoc(null)}
                aria-label="Close policy dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-slate-300 leading-relaxed">
              {POLICY_COPY[activeDoc].body.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
