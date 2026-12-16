export type DthCategory =
  | 'Sports'
  | 'Entertainment'
  | 'Movies'
  | 'News'
  | 'Music'
  | 'Kids'
  | 'Devotional'
  | 'Regional'
  | 'Documentary';

export const DTH_CATEGORIES: DthCategory[] = [
  'Sports',
  'Entertainment',
  'Movies',
  'News',
  'Music',
  'Kids',
  'Devotional',
  'Regional',
  'Documentary',
];

export const CATEGORY_BASE_NUMBERS: Record<DthCategory, number> = {
  Sports: 1,
  Entertainment: 101,
  Movies: 201,
  News: 301,
  Music: 401,
  Kids: 501,
  Devotional: 601,
  Regional: 701,
  Documentary: 801,
};

export type VerificationReason =
  | 'feeds_api_hin'
  | 'tvg_language_hin'
  | 'hin_playlist'
  | 'audio_track_hin'
  | 'manual_verified'
  | 'unverified'
  | 'non_hindi_excluded';

export type StreamHealthStatus =
  | 'untested'
  | 'checking'
  | 'playable'
  | 'temp_offline'
  | 'unsupported';

export interface StreamCandidate {
  url: string;
  userAgent?: string;
  qualityLabel?: string;
}

export interface Channel {
  id: string; // Stable ID e.g. tvg-id or deterministic hash
  tvgId: string;
  channelNumber: number; // Unique global DTH channel number
  autoChannelNumber: number; // Original automatic DTH number
  name: string;
  logoUrl: string;
  streamUrl: string;
  userAgent?: string;
  alternateStreams: StreamCandidate[];
  category: DthCategory;
  sourceCategory: string;
  sourceName: string;
  languages: string[];
  verificationStatus: 'verified' | 'unverified';
  verificationReason: VerificationReason;
  format?: string;
  streamType: 'HLS' | 'MPEG-TS' | 'MP4';
  healthStatus?: StreamHealthStatus;
  lastLatencyMs?: number;
}

export interface StreamSource {
  name: string;
  streamUrl: string;
}

export interface ChannelDatasetStats {
  totalSourceStreams: number;
  uniqueFeeds: number;
  verifiedHindiCount: number;
  unverifiedCount: number;
  excludedNonHindiCount: number;
  unsupportedCount: number;
  tempOfflineCount: number;
  epgUrl: string;
  fetchedAt: number;
}

export interface ChannelsApiResponse {
  sources: StreamSource[];
  verifiedChannels: Channel[];
  unverifiedChannels: Channel[];
  stats: ChannelDatasetStats;
}

export interface StreamProbeResult {
  id: string;
  url: string;
  status: StreamHealthStatus;
  httpStatus?: number;
  latencyMs: number;
  streamType: 'HLS' | 'MPEG-TS' | 'MP4' | 'UNKNOWN';
  resolution?: string;
  codecs?: string;
  audioLanguages?: string[];
  error?: string;
  checkedAt: number;
}

export interface EpgProgramme {
  channelId: string;
  title: string;
  description?: string;
  category?: string;
  start: number; // epoch ms
  stop: number; // epoch ms
}

export interface FavouriteGroup {
  id: string;
  name: string;
  channelIds: string[];
}

export interface CustomPlaylistSource {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
}

export interface UserSettings {
  autoResumeLastChannel: boolean;
  defaultStartupChannelId: string | null;
  preferProxyPlayback: boolean;
  epgUrl: string;
  pinHash: string; // SHA-256 or salted hash of 4-digit PIN (never plain text)
  recoveryHint: string;
  hiddenCategories: DthCategory[];
  sleepTimerMinutes: number | null;
}

export interface KpIptvBackupV1 {
  schemaVersion: 1;
  appName: 'KP IPTV';
  exportedAt: string;
  channelNumberOverrides: Record<string, number>;
  channelCategoryOverrides: Record<string, DthCategory>;
  manuallyVerifiedIds: string[];
  favouriteGroups: FavouriteGroup[];
  lockedChannelIds: string[];
  lockedCategories: DthCategory[];
  lastWatchedChannelId: string | null;
  recentChannelIds: string[];
  customPlaylists: CustomPlaylistSource[];
  settings: Omit<UserSettings, 'pinHash'>;
}

export interface PlayerDiagnostics {
  channelId: string | null;
  channelName: string;
  playbackState: 'idle' | 'connecting' | 'buffering' | 'playing' | 'reconnecting' | 'failed';
  streamType: string;
  usingProxy: boolean;
  resolution: string;
  videoCodec: string;
  audioCodec: string;
  bitrateKbps: number | null;
  bufferingDurationMs: number;
  lastError: string | null;
  audioTracks: Array<{ id: number; name: string; lang: string }>;
  currentAudioTrack: number;
  subtitleTracks: Array<{ id: number; name: string; lang: string }>;
  currentSubtitleTrack: number;
  aspectRatio: 'contain' | '16:9' | 'cover';
}
