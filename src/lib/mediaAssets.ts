import heroScifi from '../assets/images/hero_scifi_odyssey_1796321231607.jpg';
import heroThriller from '../assets/images/hero_spy_thriller_1796321232721.jpg';
import heroStadium from '../assets/images/hero_live_stadium_1796321232572.jpg';
import posterSeries from '../assets/images/poster_original_series_1796321234129.jpg';
import posterHeritage from '../assets/images/poster_heritage_drama_1796321234892.jpg';
import posterNoir from '../assets/images/poster_noir_thriller_1796321236120.jpg';
import type { ArtworkKey } from '../types/platform';

export const ARTWORK_MAP: Record<ArtworkKey, string> = {
  hero_scifi: heroScifi,
  hero_thriller: heroThriller,
  hero_stadium: heroStadium,
  poster_series: posterSeries,
  poster_heritage: posterHeritage,
  poster_noir: posterNoir,
};

export function resolveArtwork(key: ArtworkKey | undefined): string {
  if (!key || !(key in ARTWORK_MAP)) {
    return heroScifi;
  }
  return ARTWORK_MAP[key];
}
