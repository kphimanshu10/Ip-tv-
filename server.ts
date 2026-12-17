import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import type {
  Channel,
  ChannelDatasetStats,
  ChannelsApiResponse,
  DthCategory,
  EpgProgramme,
  StreamCandidate,
  StreamProbeResult,
  StreamSource,
  VerificationReason,
} from './src/types/iptv.ts';
import { CATEGORY_BASE_NUMBERS, DTH_CATEGORIES } from './src/types/iptv.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Primary source repository: https://github.com/kananinirav/Indian-IPTV-App.git
const STREAMS_CATALOG_URL =
  'https://raw.githubusercontent.com/kananinirav/Indian-IPTV-App/refs/heads/master/data/streams.csv';
const HINDI_M3U_URL = 'https://iptv-org.github.io/iptv/languages/hin.m3u';
const IPTV_ORG_INDEX_M3U_URL = 'https://iptv-org.github.io/iptv/index.m3u';
const INDIA_COUNTRIES_M3U_URL = 'https://iptv-org.github.io/iptv/countries/in.m3u';
const DISCOVERY_SOURCE_A_HINDI_URL =
  'https://raw.githubusercontent.com/wizakorhd/iptv/main/playlist-hindi.m3u';
const DISCOVERY_SOURCE_B_INDIA_ACTIVE_URL =
  'https://raw.githubusercontent.com/gnaidu05/iptv/main/playlists/india-active.m3u';
const DISCOVERY_SOURCE_C_INDIA_HTTP_URL =
  'https://raw.githubusercontent.com/gnaidu05/iptv/main/playlists/india-active-http.m3u';
const DISCOVERY_SOURCE_F_TOP_HINDI_URL =
  'https://raw.githubusercontent.com/wizakorhd/iptv/main/playlist-top.m3u';
const DISCOVERY_SOURCE_G_HINDI_PUNJABI_URL =
  'https://raw.githubusercontent.com/deep2772/Hindi_Punjabi-iptv-playlist/refs/heads/main/Hindi_Punjabi_Merged.m3u';
const API_CHANNELS_URL = 'https://iptv-org.github.io/api/channels.json';
const API_FEEDS_URL = 'https://iptv-org.github.io/api/feeds.json';
const API_LOGOS_URL = 'https://iptv-org.github.io/api/logos.json';
const ABIDR_GIST_M3U_URL =
  'https://gist.githubusercontent.com/abidr/b1f537c511d1f1df965d7f3ff0f2ec36/raw';
const DD_SPORTS_1_0_URL =
  'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8';
const DD_SPORTS_LOGO_URL =
  'https://dtil.tmsimg.com/assets/s158255_ld_h15_aa.png?lock=720x540';

const SPORTS_ALLOWLIST_IDS = new Set([
  'ddsports.in',
  'cricketgold.au',
  'willowsports.us',
  'pickleballnow.in',
  'starsportskhel.in',
  'kabaddi24x7.in',
]);

const EXTRA_SPORTS_CHANNELS: Array<{
  key: string;
  tvgId: string;
  name: string;
  logo: string;
  url: string;
  qualityLabel: string;
}> = [
  {
    key: 'cricketgold.au',
    tvgId: 'CricketGold.au@SD',
    name: 'Cricket Gold',
    logo: 'https://resources.cricket-australia.pulselive.com/cricket-australia/photo/2025/07/25/836eddae-4329-4542-ad17-dcd37e9d951a/Cricket-Gold-1920x1080_noBG.png',
    url: 'https://streams2.sofast.tv/ptnr-yupptv/title-cricketgold/v1/master/611d79b11b77e2f571934fd80ca1413453772ac7/b2048bb8-1686-4432-aa50-647245383e0c/manifest.m3u8',
    qualityLabel: '1080p',
  },
  {
    key: 'willowsports.us',
    tvgId: 'WillowSports.us@SD',
    name: 'Willow Sports',
    logo: 'https://provider-static.plex.tv/epg/cms/production/acf3d1d8-c53e-49ca-86e9-0d9410b106b4/Willow_Sports_dark_Background_1500_1000_color.png',
    url: 'https://d36r8jifhgsk5j.cloudfront.net/Willow_TV.m3u8',
    qualityLabel: '1080p',
  },
  {
    key: 'pickleballnow.in',
    tvgId: 'PickleballNow.in@SD',
    name: 'Pickleball Now',
    logo: 'https://jiotvimages.cdn.jio.com/dare_images/images/Pickleball_Now.png',
    url: 'https://distro-timesgroup.vgcdn.net/vglive-sk-843549/playlist.m3u8',
    qualityLabel: '720p',
  },
];

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface IptvOrgChannel {
  id: string;
  name: string;
  alt_names?: string[];
  network?: string | null;
  country?: string;
  categories?: string[];
  is_nsfw?: boolean;
  closed?: string | null;
}

interface IptvOrgFeed {
  channel: string;
  id: string;
  name: string;
  languages?: string[];
  format?: string | null;
}

interface IptvOrgLogo {
  channel: string;
  feed?: string | null;
  in_use?: boolean;
  url: string;
}

interface CachedDataset {
  data: ChannelsApiResponse;
  expiresAt: number;
}

interface CachedEpg {
  programmesByChannel: Record<string, EpgProgramme[]>;
  expiresAt: number;
}

let datasetCache: CachedDataset | null = null;
let datasetBuildPromise: Promise<ChannelsApiResponse> | null = null;
const probeCache = new Map<string, { result: StreamProbeResult; expiresAt: number }>();
const epgCache = new Map<string, CachedEpg>();

const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const EPG_CACHE_TTL_MS = 1000 * 60 * 60 * 2; // 2 hours

function isSafeExternalUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 12000
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseExtInfAttributes(line: string): {
  attrs: Record<string, string>;
  displayName: string;
} {
  const attrs: Record<string, string> = {};
  // Split metadata and display name at the last comma outside quotes
  let inQuotes = false;
  let commaIndex = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ',' && !inQuotes) commaIndex = i;
  }
  const metaPart = commaIndex >= 0 ? line.slice(0, commaIndex) : line;
  const displayName = commaIndex >= 0 ? line.slice(commaIndex + 1).trim() : '';

  const attrRegex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(metaPart)) !== null) {
    attrs[match[1].toLowerCase()] = match[2].trim();
  }
  return { attrs, displayName };
}

function cleanChannelDisplayName(rawName: string): string {
  return rawName
    .replace(/^(?:IN|UK|USA):\s*/i, '')
    .replace(/[ᶠᴴᴰˢᵁ⁴ᴷᴮᴵᵀ]+/g, '')
    .replace(/\s*\((?:2160p|1080p|720p|576p|540p|480p|360p|240p|4K|UHD|FHD|HD|SD|VPN|UK Time|US Pacific Time)\)/gi, '')
    .replace(/\s*\[(?:Geo-blocked|Not 24\/7)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeChannelIdentityName(name: string): string {
  return cleanChannelDisplayName(name)
    .toLowerCase()
    .replace(/\b(4k|uhd|hdr|fhd|hd|sd|live)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeChannelDedupeKey(name: string): string {
  return normalizeChannelIdentityName(name)
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

function parseQualityScore(
  rawName: string,
  feedFormat?: string | null,
  tvgId?: string
): { score: number; label: string } {
  const combined = `${rawName} ${feedFormat || ''} ${tvgId || ''}`.toLowerCase();
  if (/2160|4k|uhd|⁴ᴷ|ᵁᴴᴰ/.test(combined)) return { score: 2160, label: '4K' };
  if (/1080|fhd|ᶠᴴᴰ/.test(combined)) return { score: 1080, label: '1080p' };
  if (/720/.test(combined)) return { score: 720, label: '720p' };
  if (/\bhd\b|@hd|ᴴᴰ/.test(combined)) return { score: 1080, label: 'HD' };
  if (/576/.test(combined)) return { score: 576, label: '576p' };
  if (/540/.test(combined)) return { score: 540, label: '540p' };
  if (/480/.test(combined)) return { score: 480, label: '480p' };
  if (/360/.test(combined)) return { score: 360, label: '360p' };
  if (/240/.test(combined)) return { score: 240, label: '240p' };
  if (/\bsd\b|@sd|ˢᴰ/.test(combined)) return { score: 576, label: 'SD' };
  return { score: 500, label: feedFormat || 'Auto' };
}

function detectStreamType(url: string): 'HLS' | 'MPEG-TS' | 'MP4' {
  const lower = url.toLowerCase();
  if (lower.includes('.mp4')) return 'MP4';
  if (lower.endsWith('.ts') || lower.includes('.ts?')) return 'MPEG-TS';
  return 'HLS';
}

function mapToDthCategory(
  apiCategories: string[] = [],
  groupTitle = '',
  sourceName = '',
  channelName = ''
): { category: DthCategory; sourceCategory: string } {
  const cleanedGroupTitle = groupTitle
    .replace(/^(?:hindi|english\s*\(india\))\s*-\s*/i, '')
    .replace(/\s*\(\d+\)\s*$/g, '')
    .trim();

  const rawCats = [
    ...apiCategories.map((c) => c.toLowerCase().trim()),
    ...cleanedGroupTitle
      .split(/[;,|/]/)
      .map((c) => c.toLowerCase().trim())
      .filter(Boolean),
  ];

  const sourceCategory = apiCategories[0] || cleanedGroupTitle || sourceName || 'General';

  const hasAny = (keywords: string[]) =>
    rawCats.some((c) => keywords.some((k) => c === k || c.includes(k)));

  if (hasAny(['sports', 'sport', 'cricket']) || sourceName.toLowerCase() === 'sports') {
    return { category: 'Sports', sourceCategory };
  }
  if (hasAny(['movies', 'movie', 'cinema', 'film'])) {
    return { category: 'Movies', sourceCategory };
  }
  if (hasAny(['news', 'business', 'legislative', 'weather'])) {
    return { category: 'News', sourceCategory };
  }
  if (hasAny(['music', 'song'])) {
    return { category: 'Music', sourceCategory };
  }
  if (hasAny(['kids', 'animation', 'cartoon', 'children'])) {
    return { category: 'Kids', sourceCategory };
  }
  if (hasAny(['religious', 'devotional', 'spiritual', 'faith'])) {
    return { category: 'Devotional', sourceCategory };
  }
  if (hasAny(['documentary', 'education', 'science', 'history'])) {
    return { category: 'Documentary', sourceCategory };
  }
  if (hasAny(['entertainment', 'general', 'comedy', 'classic', 'series', 'family', 'drama'])) {
    return { category: 'Entertainment', sourceCategory };
  }
  if (hasAny(['culture', 'lifestyle', 'cooking', 'travel', 'regional', 'auto', 'shop'])) {
    return { category: 'Regional', sourceCategory };
  }

  // Fallback inference only when playlist group-title & API categories are completely missing
  const lowerName = channelName.toLowerCase();
  if (/(news|samachar|khabar|aaj tak|abp|ndtv|tv9|zeenews|bharat|bbc|channel 24|jamuna|desh tv|nagorik)/.test(lowerName)) {
    return { category: 'News', sourceCategory: sourceCategory || 'News' };
  }
  if (/(movies|movie|cinema|talkies|goldmines|filmy|b4u movies|bollywood|hollywood|filmrise|mgm|screamfest|sony action|jalsha movie)/.test(lowerName)) {
    return { category: 'Movies', sourceCategory: sourceCategory || 'Movies' };
  }
  if (/(music|9xm|jalwa|tashan|mastiii|hits|beats|b4u music|dil se)/.test(lowerName)) {
    return { category: 'Music', sourceCategory: sourceCategory || 'Music' };
  }
  if (/(aastha|sanskar|satsang|bhakti|sharnam|aadinath|adhyatm|ishwar|ved|peace)/.test(lowerName)) {
    return { category: 'Devotional', sourceCategory: sourceCategory || 'Devotional' };
  }
  if (/(sports|sport|cricket|star sports|sony ten|sony six|dd sports|eurosport|espn)/.test(lowerName)) {
    return { category: 'Sports', sourceCategory: sourceCategory || 'Sports' };
  }
  if (/(kids|cartoon|sonic|pogo|nick|hungama|chintu|disney|duronto)/.test(lowerName)) {
    return { category: 'Kids', sourceCategory: sourceCategory || 'Kids' };
  }
  if (/(nasa|national geographic|discovery|history|science)/.test(lowerName)) {
    return { category: 'Documentary', sourceCategory: sourceCategory || 'Documentary' };
  }
  if (/(sony tv|sony sab|sony crime|sony christmas|warner tv|star jalsha|colour|maasranga|deepto|ntv|etv|ananda|5aab)/.test(lowerName)) {
    return { category: 'Entertainment', sourceCategory: sourceCategory || 'Entertainment' };
  }

  return { category: 'Regional', sourceCategory: sourceCategory || 'Regional' };
}

interface ParsedM3uEntry {
  tvgId: string;
  tvgLogo: string;
  tvgChno: number | null;
  tvgLanguage: string;
  groupTitle: string;
  name: string;
  rawName: string;
  streamUrl: string;
  userAgent?: string;
  sourceName: string;
}

function parseM3uPlaylist(
  text: string,
  sourceName: string
): { entries: ParsedM3uEntry[]; epgUrl: string } {
  const lines = text.split(/\r?\n/);
  let epgUrl = '';
  const entries: ParsedM3uEntry[] = [];

  let currentAttrs: Record<string, string> | null = null;
  let currentName = '';
  let currentUserAgent: string | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTM3U')) {
      const match = line.match(/(?:x-tvg-url|url-tvg)="([^"]+)"/i);
      if (match) {
        epgUrl = match[1].split(',')[0].trim();
      }
      continue;
    }

    if (line.startsWith('#EXTINF:')) {
      const parsed = parseExtInfAttributes(line);
      currentAttrs = parsed.attrs;
      currentName = parsed.displayName;
      currentUserAgent = parsed.attrs['http-user-agent'] || undefined;
      continue;
    }

    if (line.startsWith('#EXTVLCOPT:http-user-agent=')) {
      currentUserAgent = line.slice('#EXTVLCOPT:http-user-agent='.length).trim();
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    const parsedUrl = isSafeExternalUrl(line);
    if (parsedUrl && currentAttrs) {
      const rawChno = currentAttrs['tvg-chno'] || '';
      const chnoNum = /^\d{1,5}$/.test(rawChno) ? parseInt(rawChno, 10) : null;
      const rawDisplayName = currentName || currentAttrs['tvg-name'] || 'Unknown Channel';
      entries.push({
        tvgId: currentAttrs['tvg-id'] || '',
        tvgLogo: currentAttrs['tvg-logo'] || '',
        tvgChno: chnoNum && chnoNum > 0 ? chnoNum : null,
        tvgLanguage: (currentAttrs['tvg-language'] || '').toLowerCase(),
        groupTitle: currentAttrs['group-title'] || '',
        name: cleanChannelDisplayName(rawDisplayName),
        rawName: rawDisplayName,
        streamUrl: parsedUrl.toString(),
        userAgent: currentUserAgent,
        sourceName,
      });
    }

    currentAttrs = null;
    currentName = '';
    currentUserAgent = undefined;
  }

  return { entries, epgUrl };
}

async function fetchCatalogSources(): Promise<StreamSource[]> {
  try {
    const res = await fetchWithTimeout(STREAMS_CATALOG_URL, {}, 10000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const csv = await res.text();
    const sources: StreamSource[] = [];
    for (const raw of csv.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.toLowerCase().startsWith('name,')) continue;
      const commaIdx = line.indexOf(',');
      if (commaIdx === -1) continue;
      const name = line.slice(0, commaIdx).trim();
      const streamUrl = line.slice(commaIdx + 1).trim();
      if (name && isSafeExternalUrl(streamUrl)) {
        sources.push({ name, streamUrl });
      }
    }
    if (sources.length > 0) return sources;
  } catch (err) {
    console.warn('Fallback to primary Indian-IPTV-App stream sources:', err);
  }
  return [
    {
      name: 'Indian TV',
      streamUrl: 'https://raw.githubusercontent.com/iptv-org/iptv/refs/heads/master/streams/in.m3u',
    },
    {
      name: 'Sports',
      streamUrl: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
    },
  ];
}

function isHindiLanguageCode(code: string): boolean {
  const c = code.trim().toLowerCase();
  return c === 'hin' || c === 'hi' || c === 'hindi' || c.includes('hindi');
}

async function buildDataset(
  extraPlaylists: Array<{ name: string; url: string }> = []
): Promise<ChannelsApiResponse> {
  const sources = await fetchCatalogSources();

  // Fetch metadata APIs + Hindi verified playlist + Country IN playlist (with logos & group-title)
  const [channelsRes, feedsRes, logosRes, hinM3uRes, inCountriesM3uRes] = await Promise.all([
    fetchWithTimeout(API_CHANNELS_URL, {}, 15000).then((r) => (r.ok ? r.json() : [])),
    fetchWithTimeout(API_FEEDS_URL, {}, 15000).then((r) => (r.ok ? r.json() : [])),
    fetchWithTimeout(API_LOGOS_URL, {}, 15000).then((r) => (r.ok ? r.json() : [])),
    fetchWithTimeout(HINDI_M3U_URL, {}, 15000).then((r) => (r.ok ? r.text() : '')),
    fetchWithTimeout(INDIA_COUNTRIES_M3U_URL, {}, 15000).then((r) => (r.ok ? r.text() : '')),
  ]);

  const apiChannels = channelsRes as IptvOrgChannel[];
  const apiFeeds = feedsRes as IptvOrgFeed[];
  const apiLogos = logosRes as IptvOrgLogo[];

  const channelMap = new Map<string, IptvOrgChannel>();
  for (const c of apiChannels) {
    channelMap.set(c.id, c);
  }

  const feedMap = new Map<string, IptvOrgFeed>();
  for (const f of apiFeeds) {
    feedMap.set(`${f.channel}@${f.id}`, f);
  }

  const logoMap = new Map<string, string>();
  for (const l of apiLogos) {
    if (!l.url) continue;
    const key = l.feed ? `${l.channel}@${l.feed}` : l.channel;
    if (!logoMap.has(key) || l.in_use) {
      logoMap.set(key, l.url);
    }
    if (!logoMap.has(l.channel)) {
      logoMap.set(l.channel, l.url);
    }
  }

  // Build official Hindi vs Non-Hindi channel indexes from iptv-org API for strict discovery verification
  const channelLangsByBaseId = new Map<string, Set<string>>();
  for (const f of apiFeeds) {
    const base = f.channel.toLowerCase();
    if (!channelLangsByBaseId.has(base)) channelLangsByBaseId.set(base, new Set());
    for (const lang of f.languages || []) {
      channelLangsByBaseId.get(base)!.add(lang.toLowerCase());
    }
  }

  const hinCanonicalByDedupe = new Map<string, string>();
  const nonHinDedupeSet = new Set<string>();
  for (const ch of apiChannels) {
    if (ch.is_nsfw || ch.closed) continue;
    const base = ch.id.toLowerCase();
    const langs = channelLangsByBaseId.get(base);
    if (!langs || langs.size === 0) continue;

    const hasHin = Array.from(langs).some(isHindiLanguageCode);
    const hasEnglishOrForeign = Array.from(langs).some((l) => !isHindiLanguageCode(l));
    const names = [ch.name, ...(ch.alt_names || [])];

    if (hasHin && (!hasEnglishOrForeign || ch.country === 'IN')) {
      for (const n of names) {
        const dk = normalizeChannelDedupeKey(n);
        if (dk && !hinCanonicalByDedupe.has(dk)) {
          hinCanonicalByDedupe.set(dk, base);
        }
      }
      const slugKey = normalizeChannelDedupeKey(base.replace(/\.(in|us|uk|pk|ca|ae)$/, ''));
      if (slugKey && !hinCanonicalByDedupe.has(slugKey)) {
        hinCanonicalByDedupe.set(slugKey, base);
      }
    } else if (!hasHin) {
      for (const n of names) {
        const dk = normalizeChannelDedupeKey(n);
        if (dk) nonHinDedupeSet.add(dk);
      }
    }
  }

  // Track verified Hindi tvg-ids from iptv-org's hin.m3u (Source D)
  const hinPlaylistParsed = parseM3uPlaylist(hinM3uRes, 'Hindi Verified Feed');
  const hinTvgIds = new Set<string>();
  const hinStreamUrls = new Set<string>();
  for (const entry of hinPlaylistParsed.entries) {
    if (entry.tvgId) {
      hinTvgIds.add(entry.tvgId);
      const dk = normalizeChannelDedupeKey(entry.name);
      const base = entry.tvgId.split('@')[0].toLowerCase();
      if (dk && !hinCanonicalByDedupe.has(dk)) {
        hinCanonicalByDedupe.set(dk, base);
      }
    }
    hinStreamUrls.add(entry.streamUrl);
  }

  // Country M3U (Source E) enriches logos & group-title for entries from streams/in.m3u
  const inCountriesParsed = parseM3uPlaylist(inCountriesM3uRes, 'India Directory');
  const countryMetaByUrl = new Map<string, ParsedM3uEntry>();
  const countryMetaByTvgId = new Map<string, ParsedM3uEntry>();
  for (const e of inCountriesParsed.entries) {
    countryMetaByUrl.set(e.streamUrl, e);
    if (e.tvgId && !countryMetaByTvgId.has(e.tvgId)) {
      countryMetaByTvgId.set(e.tvgId, e);
    }
  }

  // Fetch Indian-IPTV-App streams + Sources A..G + iptv-org index.m3u + Abidr Gist + custom playlists
  // Sources A, B, C, E, F, G are strictly treated as discovery sources (never auto-approved).
  const playlistJobs: Array<{ name: string; url: string; isDiscovery: boolean }> = [
    ...sources.map((s) => ({ name: s.name, url: s.streamUrl, isDiscovery: false })),
    { name: 'Hindi Verified (Source D)', url: HINDI_M3U_URL, isDiscovery: false },
    { name: 'India Directory (Source E)', url: INDIA_COUNTRIES_M3U_URL, isDiscovery: true },
    { name: 'Discovery A (Hindi)', url: DISCOVERY_SOURCE_A_HINDI_URL, isDiscovery: true },
    { name: 'Discovery B (India Active)', url: DISCOVERY_SOURCE_B_INDIA_ACTIVE_URL, isDiscovery: true },
    { name: 'Discovery C (India HTTP)', url: DISCOVERY_SOURCE_C_INDIA_HTTP_URL, isDiscovery: true },
    { name: 'Discovery F (Top Hindi)', url: DISCOVERY_SOURCE_F_TOP_HINDI_URL, isDiscovery: true },
    { name: 'Discovery G (Hindi/Punjabi)', url: DISCOVERY_SOURCE_G_HINDI_PUNJABI_URL, isDiscovery: true },
    { name: 'IPTV-Org Index', url: IPTV_ORG_INDEX_M3U_URL, isDiscovery: true },
    { name: 'Abidr Gist', url: ABIDR_GIST_M3U_URL, isDiscovery: false },
    ...extraPlaylists
      .filter((p) => isSafeExternalUrl(p.url) !== null)
      .map((p) => ({ name: p.name, url: p.url, isDiscovery: true })),
  ];

  const fetchedPlaylists = await Promise.all(
    playlistJobs.map(async (job) => {
      try {
        const res = await fetchWithTimeout(job.url, {}, 15000);
        if (!res.ok) {
          return {
            name: job.name,
            isDiscovery: job.isDiscovery,
            entries: [] as ParsedM3uEntry[],
            epgUrl: '',
          };
        }
        const text = await res.text();
        const parsed = parseM3uPlaylist(text, job.name);
        return { name: job.name, isDiscovery: job.isDiscovery, ...parsed };
      } catch {
        return {
          name: job.name,
          isDiscovery: job.isDiscovery,
          entries: [] as ParsedM3uEntry[],
          epgUrl: '',
        };
      }
    })
  );

  let discoveredEpgUrl = hinPlaylistParsed.epgUrl || inCountriesParsed.epgUrl || '';
  for (const pl of fetchedPlaylists) {
    if (pl.epgUrl && !discoveredEpgUrl) {
      discoveredEpgUrl = pl.epgUrl;
    }
  }

  let totalSourceStreams = 0;
  let excludedNonHindiCount = 0;
  let unsupportedCount = 0;

  const REGIONAL_EXCLUDE_REGEX =
    /\b(punjabi|punjab|marathi|gujarati|gujarat|bengali|bangla|tamil|telugu|malayalam|kannada|odia|oriya|assamese|kashmiri|sindhi|konkani|nepali|urdu|arabia|arabic|spanish|portuguese|chinese|russian|english|bhojpuri)\b/i;

  // Deduplicate strictly by canonical channel ID & normalized dedupe key
  const verifiedGrouped = new Map<
    string,
    {
      entry: ParsedM3uEntry;
      candidates: StreamCandidate[];
      reason: VerificationReason;
      languages: string[];
      apiChannel?: IptvOrgChannel;
      apiFeed?: IptvOrgFeed;
    }
  >();

  const unverifiedGrouped = new Map<
    string,
    {
      entry: ParsedM3uEntry;
      candidates: StreamCandidate[];
      reason: VerificationReason;
      languages: string[];
      apiChannel?: IptvOrgChannel;
      apiFeed?: IptvOrgFeed;
    }
  >();

  const seenStreamUrls = new Set<string>();

  for (const pl of fetchedPlaylists) {
    for (const rawEntry of pl.entries) {
      totalSourceStreams++;

      // Skip permanently expired Akamai token links (e.g. exp=1594424839 from 2020)
      const expMatch = rawEntry.streamUrl.match(/hdnea=exp=(\d+)/i);
      if (expMatch && parseInt(expMatch[1], 10) * 1000 < Date.now() - 86400000) {
        unsupportedCount++;
        continue;
      }

      const urlKey = rawEntry.streamUrl;
      const countryMeta =
        countryMetaByUrl.get(urlKey) ||
        (rawEntry.tvgId ? countryMetaByTvgId.get(rawEntry.tvgId) : undefined);

      const entry: ParsedM3uEntry = {
        ...rawEntry,
        // Ignore arbitrary tvg-chno values from discovery playlists so DTH category numbering stays intact
        tvgChno: pl.isDiscovery ? null : rawEntry.tvgChno,
        tvgLogo: rawEntry.tvgLogo || countryMeta?.tvgLogo || '',
        groupTitle: rawEntry.groupTitle || countryMeta?.groupTitle || '',
      };

      // Preserve DD Sports 1.0 as its own dedicated Sports channel rather than merging into DD Sports HD
      const isDdSports10 = entry.streamUrl === DD_SPORTS_1_0_URL;
      if (isDdSports10) {
        entry.name = 'DD Sports 1.0';
        entry.tvgLogo = entry.tvgLogo || DD_SPORTS_LOGO_URL;
        entry.groupTitle = 'Sports';
      }

      const [baseChannelId, feedSuffix] = entry.tvgId.split('@');
      const normalizedFeedSuffix = (feedSuffix || '').toLowerCase();
      const isDistinctFeedEdition = ['uk', 'nepal', 'plus2', 'us'].includes(normalizedFeedSuffix);

      const nameDedupeKey = normalizeChannelDedupeKey(entry.name);
      const slugDedupeKey = baseChannelId
        ? normalizeChannelDedupeKey(baseChannelId.replace(/\.(in|us|uk|pk|ca|ae)$/, ''))
        : '';

      const apiChannelByExact = baseChannelId ? channelMap.get(baseChannelId) : undefined;
      const canonicalHinId =
        hinCanonicalByDedupe.get(nameDedupeKey) || hinCanonicalByDedupe.get(slugDedupeKey);
      const apiChannel = apiChannelByExact;
      const apiFeed = entry.tvgId ? feedMap.get(entry.tvgId) : undefined;

      // Exclude NSFW or explicitly closed channels
      if (apiChannel?.is_nsfw || apiChannel?.closed) {
        unsupportedCount++;
        continue;
      }

      // Determine Language Verification strictly (discovery sources are never auto-approved)
      const feedLangs = (apiFeed?.languages || []).map((l) => l.toLowerCase());
      const baseIdLangs = baseChannelId
        ? Array.from(channelLangsByBaseId.get(baseChannelId.toLowerCase()) || [])
        : [];
      const tvgLangs = entry.tvgLanguage
        ? entry.tvgLanguage
            .split(/[;,/]/)
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)
        : [];

      const effectiveFeedLangs = feedLangs.length > 0 ? feedLangs : baseIdLangs;
      const allKnownLangs = Array.from(new Set([...effectiveFeedLangs, ...tvgLangs]));

      let verificationStatus: 'verified' | 'unverified' | 'excluded' = 'unverified';
      let reason: VerificationReason = 'unverified';

      const normalizedBaseId = (baseChannelId || '').toLowerCase();
      const isAllowedSportsChannel = SPORTS_ALLOWLIST_IDS.has(normalizedBaseId);
      const hasExplicitRegionalKeyword = REGIONAL_EXCLUDE_REGEX.test(entry.name);

      if (isDdSports10) {
        verificationStatus = 'verified';
        reason = 'feeds_api_hin';
      } else if (tvgLangs.some(isHindiLanguageCode)) {
        verificationStatus = 'verified';
        reason = 'tvg_language_hin';
      } else if (effectiveFeedLangs.some(isHindiLanguageCode)) {
        verificationStatus = 'verified';
        reason = 'feeds_api_hin';
      } else if (
        (entry.tvgId && hinTvgIds.has(entry.tvgId)) ||
        hinStreamUrls.has(entry.streamUrl) ||
        entry.sourceName === 'Hindi Verified (Source D)'
      ) {
        verificationStatus = 'verified';
        reason = 'hin_playlist';
      } else if (entry.sourceName === 'Abidr Gist' || isAllowedSportsChannel) {
        verificationStatus = 'verified';
        reason = 'manual_verified';
      } else if (allKnownLangs.length > 0) {
        // Explicit non-Hindi language metadata (e.g., eng, tam, tel, mar, ben, pan, mal, kan)
        verificationStatus = 'excluded';
        reason = 'non_hindi_excluded';
      } else if (hasExplicitRegionalKeyword || nonHinDedupeSet.has(nameDedupeKey)) {
        // Discovery channel matches non-Hindi/Punjabi/regional channel (e.g. News18 Punjab, Gujarat First)
        verificationStatus = 'excluded';
        reason = 'non_hindi_excluded';
      } else if (canonicalHinId) {
        // Discovery channel with slug/missing @SD tvg-id verified against official iptv-org Hindi catalog
        verificationStatus = 'verified';
        reason = 'feeds_api_hin';
      } else {
        // Discovery channel with no verified Hindi metadata -> unverified (never auto-approved)
        verificationStatus = 'unverified';
        reason = 'unverified';
      }

      if (verificationStatus === 'excluded') {
        excludedNonHindiCount++;
        continue;
      }

      if (isAllowedSportsChannel && !entry.groupTitle) {
        entry.groupTitle = 'Sports';
      }

      const baseChannelKey = isDdSports10
        ? 'ddsports.in@1.0'
        : canonicalHinId && (!baseChannelId || !baseChannelId.includes('.'))
        ? canonicalHinId
        : baseChannelId && baseChannelId.includes('.')
        ? isDistinctFeedEdition
          ? `${baseChannelId.toLowerCase()}@${normalizedFeedSuffix}`
          : baseChannelId.toLowerCase()
        : nameDedupeKey
        ? `name:${nameDedupeKey}`
        : `name:${normalizeChannelIdentityName(entry.name)}`;

      const qualityInfo = parseQualityScore(entry.rawName, apiFeed?.format, entry.tvgId);

      const candidate: StreamCandidate & {
        _score: number;
        _tvgId: string;
        _primarySource: number;
      } = {
        url: entry.streamUrl,
        userAgent: entry.userAgent,
        qualityLabel: isDdSports10 ? '1080p' : qualityInfo.label,
        _score: isDdSports10 ? 1080 : qualityInfo.score,
        _tvgId: entry.tvgId,
        _primarySource: entry.sourceName === 'Abidr Gist' ? 0 : pl.isDiscovery ? 1 : 2,
      };

      const targetMap = verificationStatus === 'verified' ? verifiedGrouped : unverifiedGrouped;
      // Strict zero-duplicate lookup by key OR normalized dedupe key (catches "& TV" vs "&TV", "zee-tv" vs "Zee TV")
      let existingKey = targetMap.has(baseChannelKey) ? baseChannelKey : '';
      if (!existingKey && !isDdSports10 && !isDistinctFeedEdition && nameDedupeKey) {
        for (const [k, v] of targetMap.entries()) {
          if (
            k !== 'ddsports.in@1.0' &&
            !k.includes('@') &&
            normalizeChannelDedupeKey(v.entry.name) === nameDedupeKey
          ) {
            existingKey = k;
            break;
          }
        }
      }

      const existing = existingKey ? targetMap.get(existingKey) : undefined;
      if (existing) {
        const existingCandidates = existing.candidates as Array<
          StreamCandidate & { _score?: number; _tvgId?: string; _primarySource?: number }
        >;
        if (!existingCandidates.some((c) => c.url === candidate.url)) {
          existingCandidates.push(candidate);
        }
        // Upgrade metadata only from non-Abidr / non-discovery primary sources or higher-quality variants
        const bestExistingScore = Math.max(
          ...existingCandidates.map((c) => c._score ?? 0)
        );
        if (
          entry.sourceName !== 'Abidr Gist' &&
          !pl.isDiscovery &&
          qualityInfo.score >= bestExistingScore
        ) {
          if (entry.tvgId) existing.entry.tvgId = entry.tvgId;
          if (entry.tvgLogo) existing.entry.tvgLogo = entry.tvgLogo;
          if (entry.groupTitle) existing.entry.groupTitle = entry.groupTitle;
          if (apiFeed) existing.apiFeed = apiFeed;
          if (apiChannel) existing.apiChannel = apiChannel;
          existing.entry.name =
            cleanChannelDisplayName(entry.name)
              .replace(/\s+\b(HD|SD|4K HDR|4K|FHD)\b$/i, '')
              .trim() || entry.name;
        } else {
          // Fill in missing logo/groupTitle from discovery if primary had none
          if (!existing.entry.tvgLogo && entry.tvgLogo) {
            existing.entry.tvgLogo = entry.tvgLogo;
          }
          if (!existing.entry.groupTitle && entry.groupTitle) {
            existing.entry.groupTitle = entry.groupTitle;
          }
        }
        existing.languages = Array.from(
          new Set([...existing.languages, ...allKnownLangs])
        );
      } else {
        if (seenStreamUrls.has(urlKey) && targetMap === unverifiedGrouped) {
          continue;
        }
        seenStreamUrls.add(urlKey);
        const cleaned = cleanChannelDisplayName(entry.name);
        const cleanBaseEntry: ParsedM3uEntry = {
          ...entry,
          name:
            entry.name === 'DD Sports 1.0'
              ? 'DD Sports 1.0'
              : cleaned.replace(/\s+\b(HD|SD|4K HDR|4K|FHD)\b$/i, '').trim() || cleaned,
        };
        targetMap.set(baseChannelKey, {
          entry: cleanBaseEntry,
          candidates: [candidate],
          reason,
          languages: allKnownLangs.length > 0 ? allKnownLangs : ['hin'],
          apiChannel,
          apiFeed,
        });
      }
    }
  }

  // Ensure DD Sports 1.0 & curated live Indian/Cricket sports channels are always present
  if (!verifiedGrouped.has('ddsports.in@1.0')) {
    verifiedGrouped.set('ddsports.in@1.0', {
      entry: {
        tvgId: 'DDSports.in@SD',
        tvgLogo: DD_SPORTS_LOGO_URL,
        tvgChno: null,
        tvgLanguage: 'hin',
        groupTitle: 'Sports',
        name: 'DD Sports 1.0',
        rawName: 'DD Sports 1.0 (1080p)',
        streamUrl: DD_SPORTS_1_0_URL,
        sourceName: 'Indian TV',
      },
      candidates: [
        {
          url: DD_SPORTS_1_0_URL,
          qualityLabel: '1080p',
          _score: 1080,
          _primarySource: 1,
        } as StreamCandidate & { _score: number; _primarySource: number },
      ],
      reason: 'feeds_api_hin',
      languages: ['hin'],
    });
  }

  for (const sp of EXTRA_SPORTS_CHANNELS) {
    if (!verifiedGrouped.has(sp.key)) {
      verifiedGrouped.set(sp.key, {
        entry: {
          tvgId: sp.tvgId,
          tvgLogo: sp.logo,
          tvgChno: null,
          tvgLanguage: 'hin',
          groupTitle: 'Sports',
          name: sp.name,
          rawName: `${sp.name} (${sp.qualityLabel})`,
          streamUrl: sp.url,
          sourceName: 'Sports',
        },
        candidates: [
          {
            url: sp.url,
            qualityLabel: sp.qualityLabel,
            _score: sp.qualityLabel === '1080p' ? 1080 : 720,
            _primarySource: 1,
          } as StreamCandidate & { _score: number; _primarySource: number },
        ],
        reason: 'manual_verified',
        languages: ['hin'],
      });
    }
  }

  // Probe every verified candidate stream concurrently (bounded workers) and remove
  // any channel whose server is not playing (403, 404, 5xx, timeout, or invalid M3U8).
  const candidateJobs: Array<{
    channelId: string;
    candidate: StreamCandidate & { _score?: number; _tvgId?: string; _primarySource?: number };
  }> = [];

  for (const [channelId, group] of verifiedGrouped.entries()) {
    for (const c of group.candidates) {
      candidateJobs.push({
        channelId,
        candidate: c as StreamCandidate & {
          _score?: number;
          _tvgId?: string;
          _primarySource?: number;
        },
      });
    }
  }

  const probeConcurrency = 36;
  const probeResults = new Map<string, StreamProbeResult>();
  let jobCursor = 0;

  await Promise.all(
    Array.from({ length: Math.min(probeConcurrency, candidateJobs.length || 1) }, async () => {
      while (jobCursor < candidateJobs.length) {
        const idx = jobCursor++;
        const job = candidateJobs[idx];
        const url = job.candidate.url;
        if (!probeResults.has(url)) {
          const result = await probeStream(job.channelId, url, job.candidate.userAgent, false, 4000);
          probeResults.set(url, result);
        }
      }
    })
  );

  let removedTempOffline = 0;
  let removedUnsupported = 0;

  for (const [channelId, group] of Array.from(verifiedGrouped.entries())) {
    const playableCandidates = group.candidates.filter((c) => {
      const res = probeResults.get(c.url);
      return res?.status === 'playable';
    });

    if (playableCandidates.length === 0) {
      const firstProbe = probeResults.get(group.candidates[0]?.url || '');
      if (firstProbe?.status === 'temp_offline') {
        removedTempOffline++;
      } else {
        removedUnsupported++;
      }
      verifiedGrouped.delete(channelId);
    } else {
      group.candidates = playableCandidates;
    }
  }

  // Helper to convert grouped map into deterministically numbered DTH Channels
  const buildOrderedChannels = (
    grouped: typeof verifiedGrouped,
    status: 'verified' | 'unverified'
  ): Channel[] => {
    const items = Array.from(grouped.entries()).map(([id, group]) => {
      const [baseId] = group.entry.tvgId.split('@');
      const logoUrl =
        group.entry.tvgLogo ||
        (group.entry.tvgId ? logoMap.get(group.entry.tvgId) : undefined) ||
        (baseId ? logoMap.get(baseId) : undefined) ||
        '';

      const { category, sourceCategory } = mapToDthCategory(
        group.apiChannel?.categories || [],
        group.entry.groupTitle,
        group.entry.sourceName,
        group.entry.name
      );

      // Rank candidates by measured latency, CDN stability, and effective HD quality
      // so fast CDN mirrors load first and high-buffering origins fall back as mirrors.
      const getStreamPriority = (c: StreamCandidate & { _score?: number; _primarySource?: number }) => {
        const probe = probeResults.get(c.url);
        const latencyMs = probe?.latencyMs ?? 1200;
        const lowerUrl = c.url.toLowerCase();
        const isFastCdn =
          /cloudfront\.net|akamaized\.net|amagi\.tv|sofast\.tv|smartplaytv\.in|vgcdn\.net|fastly\.net|jio\.com|yupptv/.test(
            lowerUrl
          );
        const isHttps = lowerUrl.startsWith('https://');
        // Reward fast response & CDN; heavily penalize slow >1800ms origin servers
        const latencyScore =
          latencyMs <= 450
            ? 500
            : latencyMs <= 1000
              ? 300
              : latencyMs <= 1600
                ? 100
                : -Math.min(1200, Math.round((latencyMs - 1200) * 0.6));
        const cdnBonus = isFastCdn ? 350 : isHttps ? 120 : 0;
        const qualityBonus = Math.min(c._score ?? 500, 1080) >= 720 ? 180 : 0;
        const srcBonus = (c._primarySource ?? 1) * 40;
        return latencyScore + cdnBonus + qualityBonus + srcBonus;
      };

      const scored = (
        group.candidates as Array<StreamCandidate & { _score?: number; _primarySource?: number }>
      ).sort((a, b) => getStreamPriority(b) - getStreamPriority(a));

      // Play fastest low-buffering feed first, retaining all working backup servers as failover mirrors
      const orderedStreams: StreamCandidate[] = scored.map(
        ({ url, userAgent, qualityLabel }) => ({
          url,
          userAgent,
          qualityLabel,
        })
      );

      const primary = orderedStreams[0];

      return {
        id,
        tvgId: group.entry.tvgId || id,
        tvgChno: group.entry.tvgChno,
        name: group.entry.name,
        logoUrl,
        streamUrl: primary.url,
        userAgent: primary.userAgent,
        alternateStreams: orderedStreams,
        category,
        sourceCategory,
        sourceName: group.entry.sourceName,
        languages: group.languages,
        verificationStatus: status,
        verificationReason: group.reason,
        format: primary.qualityLabel || group.apiFeed?.format || undefined,
        streamType: detectStreamType(primary.url),
      };
    });

    // Sort deterministically by category order then alphabetically by name (never random)
    items.sort((a, b) => {
      const catDiff = DTH_CATEGORIES.indexOf(a.category) - DTH_CATEGORIES.indexOf(b.category);
      if (catDiff !== 0) return catDiff;
      return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    });

    // Smart DTH Channel Numbering Engine
    const usedNumbers = new Set<number>();
    const categoryCounters: Record<DthCategory, number> = { ...CATEGORY_BASE_NUMBERS };

    const allocateCategoryNumber = (cat: DthCategory): number => {
      let num = categoryCounters[cat];
      while (usedNumbers.has(num)) {
        num++;
      }
      usedNumbers.add(num);
      categoryCounters[cat] = num + 1;
      return num;
    };

    // First honor valid unique LCN / tvg-chno if present
    const assignedNumbers = new Map<string, number>();
    for (const item of items) {
      if (status === 'verified' && item.tvgChno && !usedNumbers.has(item.tvgChno)) {
        usedNumbers.add(item.tvgChno);
        assignedNumbers.set(item.id, item.tvgChno);
      }
    }

    // Assign category-based numbers for remaining items
    return items.map((item) => {
      const num =
        status === 'verified'
          ? assignedNumbers.get(item.id) ?? allocateCategoryNumber(item.category)
          : allocateCategoryNumber(item.category) + 5000;
      return {
        id: item.id,
        tvgId: item.tvgId,
        channelNumber: num,
        autoChannelNumber: num,
        name: item.name,
        logoUrl: item.logoUrl,
        streamUrl: item.streamUrl,
        userAgent: item.userAgent,
        alternateStreams: item.alternateStreams,
        category: item.category,
        sourceCategory: item.sourceCategory,
        sourceName: item.sourceName,
        languages: item.languages,
        verificationStatus: item.verificationStatus,
        verificationReason: item.verificationReason,
        format: item.format,
        streamType: item.streamType,
        healthStatus: 'untested',
      };
    });
  };

  const verifiedChannels = buildOrderedChannels(verifiedGrouped, 'verified').sort(
    (a, b) => a.channelNumber - b.channelNumber
  );
  const unverifiedChannels = buildOrderedChannels(unverifiedGrouped, 'unverified').sort(
    (a, b) => a.channelNumber - b.channelNumber
  );

  // Count live probe statuses (including removed non-playing channels in stats)
  let tempOfflineCount = removedTempOffline;
  let probeUnsupportedCount = removedUnsupported;
  for (const ch of verifiedChannels) {
    const cached = probeCache.get(ch.streamUrl);
    if (cached && cached.expiresAt > Date.now()) {
      ch.healthStatus = cached.result.status;
      ch.lastLatencyMs = cached.result.latencyMs;
      if (cached.result.status === 'temp_offline') tempOfflineCount++;
      if (cached.result.status === 'unsupported') probeUnsupportedCount++;
    }
  }

  const stats: ChannelDatasetStats = {
    totalSourceStreams,
    uniqueFeeds: verifiedChannels.length + unverifiedChannels.length,
    verifiedHindiCount: verifiedChannels.length,
    unverifiedCount: unverifiedChannels.length,
    excludedNonHindiCount,
    unsupportedCount: unsupportedCount + probeUnsupportedCount,
    tempOfflineCount,
    epgUrl: discoveredEpgUrl || 'https://epg.kanya.io/us/guide.xml.gz',
    fetchedAt: Date.now(),
  };

  return {
    sources,
    verifiedChannels,
    unverifiedChannels,
    stats,
  };
}

async function probeStream(
  id: string,
  url: string,
  userAgent?: string,
  force = false,
  timeoutMs = 5000
): Promise<StreamProbeResult> {
  const cached = probeCache.get(url);
  if (!force && cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, id };
  }

  const parsed = isSafeExternalUrl(url);
  if (!parsed) {
    return {
      id,
      url,
      status: 'unsupported',
      latencyMs: 0,
      streamType: 'UNKNOWN',
      error: 'Invalid or restricted stream URL',
      checkedAt: Date.now(),
    };
  }

  const startedAt = Date.now();
  try {
    const res = await fetchWithTimeout(
      parsed.toString(),
      {
        method: 'GET',
        headers: {
          'User-Agent': userAgent || DEFAULT_USER_AGENT,
          Accept: '*/*',
        },
      },
      timeoutMs
    );

    const latencyMs = Date.now() - startedAt;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (res.status >= 500 || res.status === 429 || res.status === 408) {
      const result: StreamProbeResult = {
        id,
        url,
        status: 'temp_offline',
        httpStatus: res.status,
        latencyMs,
        streamType: detectStreamType(url),
        error: `Upstream temporary error (HTTP ${res.status})`,
        checkedAt: Date.now(),
      };
      probeCache.set(url, { result, expiresAt: Date.now() + 1000 * 60 * 15 });
      return result;
    }

    if (!res.ok) {
      const result: StreamProbeResult = {
        id,
        url,
        status: 'unsupported',
        httpStatus: res.status,
        latencyMs,
        streamType: detectStreamType(url),
        error: `Stream unavailable (HTTP ${res.status})`,
        checkedAt: Date.now(),
      };
      probeCache.set(url, { result, expiresAt: Date.now() + CACHE_TTL_MS });
      return result;
    }

    // Read small prefix to validate M3U8 manifest & extract codecs/resolution/audio languages
    const reader = res.body?.getReader();
    let sampleText = '';
    if (reader) {
      let bytesRead = 0;
      while (bytesRead < 16384) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        bytesRead += value.byteLength;
        sampleText += new TextDecoder().decode(value, { stream: true });
      }
      await reader.cancel().catch(() => {});
    }

    const isM3u8 =
      sampleText.includes('#EXTM3U') ||
      contentType.includes('mpegurl') ||
      url.toLowerCase().includes('.m3u8');

    if (isM3u8 && !sampleText.includes('#EXTM3U')) {
      const result: StreamProbeResult = {
        id,
        url,
        status: 'unsupported',
        httpStatus: res.status,
        latencyMs,
        streamType: 'UNKNOWN',
        error: 'Response is not a valid M3U8 playlist',
        checkedAt: Date.now(),
      };
      probeCache.set(url, { result, expiresAt: Date.now() + CACHE_TTL_MS });
      return result;
    }

    // Parse resolution, codecs, and audio track languages from HLS manifest
    let resolution: string | undefined;
    let codecs: string | undefined;
    const audioLanguages: string[] = [];

    if (isM3u8) {
      const resMatch = sampleText.match(/RESOLUTION=(\d+x\d+)/i);
      if (resMatch) resolution = resMatch[1];

      const codecMatch = sampleText.match(/CODECS="([^"]+)"/i);
      if (codecMatch) codecs = codecMatch[1];

      const audioMatches = sampleText.matchAll(
        /#EXT-X-MEDIA:[^\n]*TYPE=AUDIO[^\n]*LANGUAGE="([^"]+)"/gi
      );
      for (const m of audioMatches) {
        if (m[1]) audioLanguages.push(m[1].toLowerCase());
      }
    }

    const result: StreamProbeResult = {
      id,
      url,
      status: 'playable',
      httpStatus: res.status,
      latencyMs,
      streamType: isM3u8 ? 'HLS' : detectStreamType(url),
      resolution,
      codecs,
      audioLanguages: Array.from(new Set(audioLanguages)),
      checkedAt: Date.now(),
    };
    probeCache.set(url, { result, expiresAt: Date.now() + CACHE_TTL_MS });
    return result;
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : 'Network probe failed';
    const isTimeoutOrNet =
      message.toLowerCase().includes('abort') ||
      message.toLowerCase().includes('timeout') ||
      message.toLowerCase().includes('fetch') ||
      message.toLowerCase().includes('econnreset') ||
      message.toLowerCase().includes('etimedout');

    const result: StreamProbeResult = {
      id,
      url,
      status: isTimeoutOrNet ? 'temp_offline' : 'unsupported',
      latencyMs,
      streamType: detectStreamType(url),
      error: message.includes('abort') ? 'Connection timed out (5s)' : message,
      checkedAt: Date.now(),
    };
    probeCache.set(url, { result, expiresAt: Date.now() + 1000 * 60 * 15 });
    return result;
  }
}

function parseXmltvDate(raw: string): number {
  // Format: YYYYMMDDHHMMSS +0530
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/);
  if (!m) return 0;
  const [, y, mo, d, h, mi, s, tz] = m;
  const isoTz = tz ? `${tz.slice(0, 3)}:${tz.slice(3)}` : 'Z';
  const parsed = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${isoTz}`);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseXmltvProgrammes(
  xml: string,
  allowedChannelIds: Set<string>
): Record<string, EpgProgramme[]> {
  const now = Date.now();
  const minWindow = now - 1000 * 60 * 60 * 2;
  const maxWindow = now + 1000 * 60 * 60 * 12;
  const result: Record<string, EpgProgramme[]> = {};

  const progRegex =
    /<programme\s+([^>]*?)>([\s\S]*?)<\/programme>/gi;
  let match: RegExpExecArray | null;
  while ((match = progRegex.exec(xml)) !== null) {
    const attrsStr = match[1];
    const body = match[2];

    const chMatch = attrsStr.match(/channel="([^"]+)"/i);
    if (!chMatch) continue;
    const channelId = chMatch[1].trim();
    if (allowedChannelIds.size > 0 && !allowedChannelIds.has(channelId)) {
      continue;
    }

    const startMatch = attrsStr.match(/start="([^"]+)"/i);
    const stopMatch = attrsStr.match(/stop="([^"]+)"/i);
    if (!startMatch || !stopMatch) continue;

    const start = parseXmltvDate(startMatch[1]);
    const stop = parseXmltvDate(stopMatch[1]);
    if (!start || !stop || stop < minWindow || start > maxWindow) continue;

    const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = body.match(/<desc[^>]*>([\s\S]*?)<\/desc>/i);
    const catMatch = body.match(/<category[^>]*>([\s\S]*?)<\/category>/i);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : 'Live Broadcast';
    const description = descMatch ? decodeXmlEntities(descMatch[1].trim()) : undefined;
    const category = catMatch ? decodeXmlEntities(catMatch[1].trim()) : undefined;

    if (!result[channelId]) result[channelId] = [];
    result[channelId].push({
      channelId,
      title,
      description,
      category,
      start,
      stop,
    });
  }

  for (const list of Object.values(result)) {
    list.sort((a, b) => a.start - b.start);
  }
  return result;
}

function rewriteM3u8Manifest(content: string, baseUrl: string, ua?: string): string {
  const makeProxyUrl = (target: string): string => {
    try {
      const resolved = new URL(target, baseUrl).toString();
      const uaParam = ua ? `&ua=${encodeURIComponent(ua)}` : '';
      return `/api/stream-proxy?url=${encodeURIComponent(resolved)}${uaParam}`;
    } catch {
      return target;
    }
  };

  return content
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." attributes inside #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, etc.
        return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${makeProxyUrl(uri)}"`);
      }
      return makeProxyUrl(trimmed);
    })
    .join('\n');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  const getOrBuildDataset = async (forceRefresh = false): Promise<ChannelsApiResponse> => {
    if (!forceRefresh && datasetCache && datasetCache.expiresAt > Date.now()) {
      return datasetCache.data;
    }
    if (!forceRefresh && datasetBuildPromise) {
      return datasetBuildPromise;
    }
    const task = buildDataset().then((data) => {
      datasetCache = {
        data,
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      return data;
    });
    if (!forceRefresh) {
      datasetBuildPromise = task;
    }
    try {
      return await task;
    } finally {
      if (datasetBuildPromise === task) {
        datasetBuildPromise = null;
      }
    }
  };

  app.get('/api/channels', async (req: Request, res: Response) => {
    try {
      const forceRefresh = req.query.refresh === '1';
      const data = await getOrBuildDataset(forceRefresh);
      res.json(data);
    } catch (err) {
      console.error('Failed to load IPTV dataset:', err);
      res.status(502).json({
        error: 'Unable to fetch channels from Indian-IPTV-App source repository.',
      });
    }
  });

  app.post('/api/channels/refresh', async (req: Request, res: Response) => {
    try {
      const customPlaylists = Array.isArray(req.body?.customPlaylists)
        ? (req.body.customPlaylists as Array<{ name: string; url: string }>)
        : [];
      const data = await buildDataset(customPlaylists);
      if (customPlaylists.length === 0) {
        datasetCache = {
          data,
          expiresAt: Date.now() + CACHE_TTL_MS,
        };
      }
      res.json(data);
    } catch (err) {
      console.error('Refresh error:', err);
      res.status(502).json({ error: 'Failed to refresh playlists' });
    }
  });

  app.post('/api/probe', async (req: Request, res: Response) => {
    try {
      const force = Boolean(req.body?.force);
      if (Array.isArray(req.body?.urls)) {
        const items = req.body.urls.slice(0, 25) as Array<{
          id: string;
          url: string;
          userAgent?: string;
        }>;
        const results = await Promise.all(
          items.map((item) => probeStream(item.id, item.url, item.userAgent, force))
        );
        return res.json({ results });
      }

      const { id = 'single', url, userAgent } = req.body || {};
      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: 'Missing url' });
      }
      const result = await probeStream(id, url, userAgent, force);
      return res.json({ result });
    } catch (err) {
      console.error('Probe error:', err);
      res.status(500).json({ error: 'Stream probe failed' });
    }
  });

  app.get('/api/epg', async (req: Request, res: Response) => {
    try {
      const rawUrl =
        typeof req.query.url === 'string' && req.query.url.trim()
          ? req.query.url.trim()
          : datasetCache?.data.stats.epgUrl || 'https://epg.kanya.io/us/guide.xml.gz';

      const parsed = isSafeExternalUrl(rawUrl);
      if (!parsed) {
        return res.status(400).json({ error: 'Invalid EPG URL' });
      }

      const cacheKey = parsed.toString();
      const cached = epgCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json({ epgUrl: cacheKey, programmesByChannel: cached.programmesByChannel });
      }

      const response = await fetchWithTimeout(cacheKey, {}, 15000);
      if (!response.ok) {
        return res.json({ epgUrl: cacheKey, programmesByChannel: {} });
      }

      const arrayBuf = await response.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      let xmlText = '';
      if (cacheKey.endsWith('.gz') || (buf[0] === 0x1f && buf[1] === 0x8b)) {
        xmlText = zlib.gunzipSync(buf).toString('utf-8');
      } else {
        xmlText = buf.toString('utf-8');
      }

      const channelIds = new Set<string>();
      if (datasetCache?.data) {
        for (const c of datasetCache.data.verifiedChannels) {
          if (c.tvgId) channelIds.add(c.tvgId);
        }
      }

      const programmesByChannel = parseXmltvProgrammes(xmlText, channelIds);
      epgCache.set(cacheKey, {
        programmesByChannel,
        expiresAt: Date.now() + EPG_CACHE_TTL_MS,
      });

      res.json({ epgUrl: cacheKey, programmesByChannel });
    } catch (err) {
      console.warn('EPG load skipped or unavailable:', err);
      res.json({ epgUrl: '', programmesByChannel: {} });
    }
  });

  app.get('/api/stream-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const customUa = typeof req.query.ua === 'string' ? req.query.ua : undefined;

    const parsed = isSafeExternalUrl(rawUrl);
    if (!parsed) {
      return res.status(400).json({ error: 'Invalid stream URL' });
    }

    const controller = new AbortController();
    const connectTimer = setTimeout(() => controller.abort(), 12000);
    req.on('close', () => {
      clearTimeout(connectTimer);
      controller.abort();
    });

    try {
      const upstream = await fetch(parsed.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': customUa || DEFAULT_USER_AGENT,
          Accept: '*/*',
        },
        signal: controller.signal,
      });
      clearTimeout(connectTimer);

      if (!upstream.ok) {
        return res.status(upstream.status).send(`Upstream returned ${upstream.status}`);
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      const lowerUrl = parsed.pathname.toLowerCase();
      const looksLikeM3u8 =
        lowerUrl.endsWith('.m3u8') ||
        lowerUrl.endsWith('.m3u') ||
        contentType.includes('mpegurl');

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-store');

      if (looksLikeM3u8) {
        const text = await upstream.text();
        if (text.trimStart().startsWith('#EXTM3U')) {
          const rewritten = rewriteM3u8Manifest(text, upstream.url || parsed.toString(), customUa);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
          return res.send(rewritten);
        }
        res.setHeader('Content-Type', contentType || 'text/plain');
        return res.send(text);
      }

      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }

      if (!upstream.body) {
        return res.status(502).end();
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (!controller.signal.aborted && !res.headersSent) {
        const msg = err instanceof Error ? err.message : 'Proxy error';
        res.status(502).json({ error: msg });
      }
    }
  });

  // Expose Flutter + Android 9 TV upgraded source file tree & file viewer
  app.get('/api/flutter-source', (req: Request, res: Response) => {
    const flutterRoot = path.join(__dirname, 'kp_iptv_flutter');
    if (!fs.existsSync(flutterRoot)) {
      return res.json({ exists: false, files: [] });
    }
    const requestedFile = typeof req.query.file === 'string' ? req.query.file : '';
    if (requestedFile) {
      const resolved = path.resolve(flutterRoot, requestedFile);
      if (!resolved.startsWith(flutterRoot) || !fs.existsSync(resolved)) {
        return res.status(404).json({ error: 'File not found' });
      }
      return res.json({ file: requestedFile, content: fs.readFileSync(resolved, 'utf-8') });
    }

    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else out.push(path.relative(flutterRoot, full));
      }
      return out.sort();
    };
    res.json({ exists: true, files: walk(flutterRoot) });
  });

  // Pure-Node PKZIP archive builder (CRC32 + deflateRaw) for Android 9 TV APK build bundle
  const buildZipArchive = (
    entries: Array<{ archivePath: string; data: Buffer; executable?: boolean }>
  ): Buffer => {
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
    const crc32 = (buf: Buffer): number => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) {
        c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      }
      return (c ^ 0xffffffff) >>> 0;
    };

    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBuf = Buffer.from(entry.archivePath.replace(/\\/g, '/'), 'utf8');
      const raw = entry.data;
      const deflated = zlib.deflateRawSync(raw, { level: 6 });
      const useDeflate = deflated.length < raw.length;
      const compressed = useDeflate ? deflated : raw;
      const method = useDeflate ? 8 : 0;
      const crc = crc32(raw);

      // Local File Header (30 bytes + filename)
      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4); // version needed: 2.0
      localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
      localHeader.writeUInt16LE(method, 8);
      localHeader.writeUInt16LE(dosTime, 10);
      localHeader.writeUInt16LE(dosDate, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(compressed.length, 18);
      localHeader.writeUInt32LE(raw.length, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);

      localParts.push(localHeader, nameBuf, compressed);

      // Central Directory Header (46 bytes + filename)
      const centralHeader = Buffer.alloc(46);
      const unixMode = entry.executable ? 0o100755 : 0o100644;
      centralHeader.writeUInt32LE(0x02014b50, 0);
      centralHeader.writeUInt16LE((3 << 8) | 20, 4); // Unix + v2.0
      centralHeader.writeUInt16LE(20, 6);
      centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
      centralHeader.writeUInt16LE(method, 10);
      centralHeader.writeUInt16LE(dosTime, 12);
      centralHeader.writeUInt16LE(dosDate, 14);
      centralHeader.writeUInt32LE(crc, 16);
      centralHeader.writeUInt32LE(compressed.length, 20);
      centralHeader.writeUInt32LE(raw.length, 24);
      centralHeader.writeUInt16LE(nameBuf.length, 28);
      centralHeader.writeUInt16LE(0, 30);
      centralHeader.writeUInt16LE(0, 32);
      centralHeader.writeUInt16LE(0, 34);
      centralHeader.writeUInt16LE(0, 36);
      centralHeader.writeUInt32LE((unixMode << 16) >>> 0, 38);
      centralHeader.writeUInt32LE(offset >>> 0, 42);

      centralParts.push(centralHeader, nameBuf);
      offset += localHeader.length + nameBuf.length + compressed.length;
    }

    const centralBuf = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralBuf.length, 12);
    eocd.writeUInt32LE(offset >>> 0, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralBuf, eocd]);
  };

  app.get('/api/download-flutter-bundle.zip', (_req: Request, res: Response) => {
    try {
      const flutterRoot = path.join(__dirname, 'kp_iptv_flutter');
      if (!fs.existsSync(flutterRoot)) {
        return res.status(404).json({ error: 'Android TV source folder not found' });
      }

      const skipDirs = new Set(['build', '.dart_tool', '.gradle', '.idea']);
      const entries: Array<{ archivePath: string; data: Buffer; executable?: boolean }> = [];

      const collect = (dir: string) => {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          if (item.isDirectory()) {
            if (!skipDirs.has(item.name)) {
              collect(path.join(dir, item.name));
            }
          } else {
            const full = path.join(dir, item.name);
            const rel = path.relative(flutterRoot, full).replace(/\\/g, '/');
            const isExec = rel.endsWith('.sh') || path.basename(rel) === 'gradlew';
            entries.push({
              archivePath: `kp-iptv-android9-tv/${rel}`,
              data: fs.readFileSync(full),
              executable: isExec,
            });
          }
        }
      };

      collect(flutterRoot);

      const workflowPath = path.join(__dirname, '.github/workflows/build-kp-iptv-apk.yml');
      if (fs.existsSync(workflowPath)) {
        entries.push({
          archivePath: 'kp-iptv-android9-tv/.github/workflows/build-kp-iptv-apk.yml',
          data: fs.readFileSync(workflowPath),
        });
      }

      const zipBuf = buildZipArchive(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="kp-iptv-android9-tv-source.zip"'
      );
      res.setHeader('Content-Length', String(zipBuf.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(zipBuf);
    } catch (err) {
      console.error('Failed to package Android TV ZIP bundle:', err);
      res.status(500).json({ error: 'Failed to create Android TV build ZIP bundle' });
    }
  });

  if (IS_PROD) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KP IPTV DTH Server running at http://0.0.0.0:${PORT}`);
    getOrBuildDataset().catch((err) => {
      console.warn('Initial dataset warm-up deferred:', err);
    });
  });
}

startServer();
