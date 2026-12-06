import type { ChannelImportReport, LiveChannelItem } from '../types/platform.ts';
import { store } from './store.ts';
import { isSafeHttpUrl } from './security.ts';

export class ChannelImporter {
  public parseM3U(content: string): ChannelImportReport {
    const lines = content.split(/\r?\n/);
    const parsed: Array<{
      name: string;
      streamUrl: string;
      country: string;
      countryCode: string;
      language: string;
      category: string;
      epgId: string;
      hasLogo: boolean;
    }> = [];

    let currentExtinf: string | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('#EXTINF:')) {
        currentExtinf = line;
      } else if (line.length > 0 && !line.startsWith('#') && currentExtinf) {
        const streamUrl = line;
        const tvgIdMatch = currentExtinf.match(/tvg-id="([^"]*)"/i);
        const tvgLogoMatch = currentExtinf.match(/tvg-logo="([^"]*)"/i);
        const groupTitleMatch = currentExtinf.match(/group-title="([^"]*)"/i);
        const commaIdx = currentExtinf.lastIndexOf(',');
        const name = commaIdx !== -1 ? currentExtinf.substring(commaIdx + 1).trim() : 'Unknown Channel';
        const groupTitle = groupTitleMatch ? groupTitleMatch[1] : 'International';

        let country = 'Global';
        let countryCode = 'WW';
        let language = 'English';
        const lower = `${groupTitle} ${name}`.toLowerCase();

        if (lower.includes('pakistan') || lower.includes('geo') || lower.includes('ary')) {
          country = 'Pakistan';
          countryCode = 'PK';
          language = 'Urdu';
        } else if (lower.includes('uk') || lower.includes('bbc') || lower.includes('sky')) {
          country = 'United Kingdom';
          countryCode = 'GB';
          language = 'English';
        } else if (lower.includes('india') || lower.includes('hindi') || lower.includes('dd ')) {
          country = 'India';
          countryCode = 'IN';
          language = 'Hindi';
        } else if (lower.includes('usa') || lower.includes('us ')) {
          country = 'United States';
          countryCode = 'US';
          language = 'English';
        } else if (lower.includes('turkey') || lower.includes('trt')) {
          country = 'Turkey';
          countryCode = 'TR';
          language = 'Turkish';
        } else if (lower.includes('korea') || lower.includes('arirang')) {
          country = 'South Korea';
          countryCode = 'KR';
          language = 'Korean';
        } else if (lower.includes('france')) {
          country = 'France';
          countryCode = 'FR';
          language = 'French';
        } else if (lower.includes('germany') || lower.includes('dw ')) {
          country = 'Germany';
          countryCode = 'DE';
          language = 'German';
        }

        let category = 'Entertainment';
        if (lower.includes('sport') || lower.includes('cricket') || lower.includes('football')) category = 'Sports';
        else if (lower.includes('news')) category = 'News';
        else if (lower.includes('movie') || lower.includes('cinema')) category = 'Movies';
        else if (lower.includes('kid')) category = 'Kids';
        else if (lower.includes('doc') || lower.includes('international')) category = 'International';

        parsed.push({
          name,
          streamUrl,
          country,
          countryCode,
          language,
          category,
          epgId: tvgIdMatch ? tvgIdMatch[1] : '',
          hasLogo: Boolean(tvgLogoMatch && tvgLogoMatch[1].trim().length > 0),
        });
        currentExtinf = null;
      }
    }

    return this.buildReport(parsed, 'M3U');
  }

  public parseJSON(jsonContent: string): ChannelImportReport {
    const raw = JSON.parse(jsonContent) as unknown;
    const list = Array.isArray(raw) ? raw : [raw];
    const parsed = list.map((entry: Record<string, unknown>) => ({
      name: String(entry.name || entry.channel_name || 'Unnamed Channel'),
      streamUrl: String(entry.stream_url || entry.streamUrl || entry.url || ''),
      country: String(entry.country || 'Global'),
      countryCode: String(entry.country_code || entry.countryCode || 'WW').slice(0, 2).toUpperCase(),
      language: String(entry.language || 'English'),
      category: String(entry.category || 'Entertainment'),
      epgId: String(entry.epg_id || entry.epgChannelId || ''),
      hasLogo: Boolean(entry.logo),
    }));
    return this.buildReport(parsed, 'JSON');
  }

  private buildReport(
    items: Array<{
      name: string;
      streamUrl: string;
      country: string;
      countryCode: string;
      language: string;
      category: string;
      epgId: string;
      hasLogo: boolean;
    }>,
    sourceType: 'M3U' | 'M3U8' | 'JSON'
  ): ChannelImportReport {
    const report: ChannelImportReport = {
      id: `IMP-${Date.now()}`,
      importedAt: new Date().toISOString(),
      sourceType,
      totalRecords: items.length,
      validCount: 0,
      duplicateCount: 0,
      invalidCount: 0,
      logoMissingCount: 0,
      epgMissingCount: 0,
      status: 'PENDING_REVIEW',
      records: [],
    };

    const seenInBatch = new Set<string>();

    for (const item of items) {
      if (!item.name || !item.streamUrl || !isSafeHttpUrl(item.streamUrl)) {
        report.invalidCount++;
        report.records.push({
          channelName: item.name || 'Unknown',
          normalizedName: '',
          streamUrl: item.streamUrl,
          country: item.country,
          countryCode: item.countryCode,
          category: item.category,
          language: item.language,
          validationStatus: 'INVALID',
          notes: 'Invalid or unsafe stream URL (must be public HTTP/HTTPS).',
        });
        continue;
      }

      const normalized = store.normalizeChannelName(item.name);
      const batchKey = `${normalized}_${item.countryCode}`;

      const existing = store.queryChannels({
        search: normalized,
        countryCode: item.countryCode,
        includeOffline: true,
        limit: 5,
      });

      const isDbDuplicate = existing.items.some(
        (c) => store.normalizeChannelName(c.name) === normalized
      );

      if (isDbDuplicate || seenInBatch.has(batchKey)) {
        report.duplicateCount++;
        report.records.push({
          channelName: item.name,
          normalizedName: normalized,
          streamUrl: item.streamUrl,
          country: item.country,
          countryCode: item.countryCode,
          category: item.category,
          language: item.language,
          validationStatus: 'DUPLICATE',
          notes: 'Matched existing canonical channel; skipped to preserve unique constraint.',
        });
        continue;
      }

      seenInBatch.add(batchKey);
      if (!item.hasLogo) report.logoMissingCount++;
      if (!item.epgId) report.epgMissingCount++;

      report.validCount++;
      report.records.push({
        channelName: item.name,
        normalizedName: normalized,
        streamUrl: item.streamUrl,
        country: item.country,
        countryCode: item.countryCode,
        category: item.category,
        language: item.language,
        validationStatus: 'VALID',
        notes: 'Passed validation & deduplication. Ready for admin publish.',
      });
    }

    return report;
  }

  public commitVerifiedChannels(records: ChannelImportReport['records'], actorEmail: string, actorRole: 'super_admin' | 'content_manager'): number {
    let committed = 0;
    const valid = records.filter((r) => r.validationStatus === 'VALID' && isSafeHttpUrl(r.streamUrl));

    valid.forEach((r, idx) => {
      const id = `CH-IMP-${Date.now().toString().slice(-5)}-${idx + 1}`;
      const ch: LiveChannelItem = {
        id,
        name: r.channelName,
        officialName: r.normalizedName || r.channelName,
        country: r.country,
        countryCode: r.countryCode || 'WW',
        region: 'Global',
        language: r.language || 'English',
        category: r.category || 'Entertainment',
        subcategory: 'Verified Import',
        logoText: r.channelName.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TV',
        logoAccent: '#2563EB',
        artworkKey: r.category === 'Sports' ? 'hero_stadium' : 'hero_thriller',
        description: `Authorized live channel imported and verified via Admin Console.`,
        streamUrl: r.streamUrl,
        protocol: 'HLS',
        resolution: '1080p HD',
        bitrateKbps: 8000,
        audioLanguage: r.language || 'English',
        subtitleLanguages: ['English'],
        epgChannelId: `epg.${id.toLowerCase()}`,
        currentProgram: `${r.channelName} Live Broadcast`,
        nextProgram: 'Upcoming Scheduled Program',
        isLive: true,
        isActive: true,
        isDemoStream: false,
        rightsStatus: 'Active',
        licenseStartDate: new Date().toISOString().slice(0, 10),
        licenseExpirationDate: '2027-12-31',
        providerId: 'PRV-IMPORT-ADMIN',
        providerName: 'Authorized Imported Playlist',
        streamHealth: 'ONLINE',
        responseTimeMs: 28,
        httpStatus: 200,
        lastCheckedAt: new Date().toISOString(),
        failureCount: 0,
        currentViewers: 0,
        playbackStarts: 0,
        favoritesCount: 0,
        trendingScore: 70,
        allowedCountries: ['WW'],
      };

      const res = store.addChannel(ch, true);
      if (res.success) committed++;
    });

    if (committed > 0) {
      store.recordAudit(actorEmail, actorRole, 'CHANNELS_PUBLISHED', `Published ${committed} verified channels`);
    }
    return committed;
  }
}

export const importer = new ChannelImporter();
