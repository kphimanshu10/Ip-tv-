import {
  CATEGORY_BASE_NUMBERS,
  Channel,
  ChannelsApiResponse,
  CustomPlaylistSource,
  DTH_CATEGORIES,
  DthCategory,
  FavouriteGroup,
  KpIptvBackupV1,
  UserSettings,
} from '../types/iptv';

const STORAGE_KEYS = {
  STATE: 'kp_iptv_user_state_v1',
  DATASET_CACHE: 'kp_iptv_dataset_cache_v1',
};

export const DEFAULT_RECOVERY_CODE = 'KP-9028';

export interface PersistedUserState {
  channelNumberOverrides: Record<string, number>;
  channelCategoryOverrides: Record<string, DthCategory>;
  manuallyVerifiedIds: string[];
  favouriteGroups: FavouriteGroup[];
  lockedChannelIds: string[];
  lockedCategories: DthCategory[];
  lastWatchedChannelId: string | null;
  recentChannelIds: string[];
  customPlaylists: CustomPlaylistSource[];
  settings: UserSettings;
}

// Deterministic non-reversible PIN digest (avoids storing plain-text PIN)
export async function hashPin(pin: string): Promise<string> {
  const salted = `kp-iptv-pin-v1:${pin.trim()}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(salted);
    const buf = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Synchronous fallback hash
  let h = 2166136261;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

// Precomputed SHA-256 of "kp-iptv-pin-v1:0000" checked dynamically at runtime if needed
export function getDefaultUserState(defaultPinHash: string): PersistedUserState {
  return {
    channelNumberOverrides: {},
    channelCategoryOverrides: {},
    manuallyVerifiedIds: [],
    favouriteGroups: [
      {
        id: 'fav-default',
        name: 'My Favourites',
        channelIds: [],
      },
    ],
    lockedChannelIds: [],
    lockedCategories: [],
    lastWatchedChannelId: null,
    recentChannelIds: [],
    customPlaylists: [],
    settings: {
      autoResumeLastChannel: true,
      defaultStartupChannelId: null,
      preferProxyPlayback: true,
      epgUrl: '',
      pinHash: defaultPinHash,
      recoveryHint: 'Default PIN is 0000. Recovery code: KP-9028',
      hiddenCategories: [],
      sleepTimerMinutes: null,
    },
  };
}

export function loadPersistedState(defaultPinHash: string): PersistedUserState {
  const fallback = getDefaultUserState(defaultPinHash);
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STATE);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedUserState>;
    return {
      ...fallback,
      ...parsed,
      favouriteGroups:
        Array.isArray(parsed.favouriteGroups) && parsed.favouriteGroups.length > 0
          ? parsed.favouriteGroups
          : fallback.favouriteGroups,
      settings: {
        ...fallback.settings,
        ...(parsed.settings || {}),
        pinHash: parsed.settings?.pinHash || defaultPinHash,
      },
    };
  } catch {
    return fallback;
  }
}

export function savePersistedState(state: PersistedUserState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(state));
  } catch {
    // Ignore storage quota warnings
  }
}

export function loadCachedDataset(): ChannelsApiResponse | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DATASET_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChannelsApiResponse;
    if (!parsed || !Array.isArray(parsed.verifiedChannels)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedDataset(data: ChannelsApiResponse): void {
  try {
    localStorage.setItem(STORAGE_KEYS.DATASET_CACHE, JSON.stringify(data));
  } catch {
    // Dataset can be large; ignore if localStorage quota exceeded
  }
}

export function clearCachedDataset(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.DATASET_CACHE);
  } catch {
    // Ignore
  }
}

export function formatChannelNumber(num: number): string {
  return String(num).padStart(3, '0');
}

/**
 * Applies user overrides (manual Hindi verification, category reassignments, and
 * manual channel numbering) while ensuring every channel retains a unique global number.
 */
export function buildEffectiveChannels(
  rawVerified: Channel[],
  rawUnverified: Channel[],
  state: PersistedUserState
): Channel[] {
  const manualSet = new Set(state.manuallyVerifiedIds);
  const promoted = rawUnverified
    .filter((ch) => manualSet.has(ch.id))
    .map((ch) => ({
      ...ch,
      verificationStatus: 'verified' as const,
      verificationReason: 'manual_verified' as const,
    }));

  const combined = [...rawVerified, ...promoted].map((ch) => {
    const overriddenCategory = state.channelCategoryOverrides[ch.id] || ch.category;
    return {
      ...ch,
      category: overriddenCategory,
    };
  });

  // Sort deterministically by category order + name before number resolution
  combined.sort((a, b) => {
    const catDiff = DTH_CATEGORIES.indexOf(a.category) - DTH_CATEGORIES.indexOf(b.category);
    if (catDiff !== 0) return catDiff;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });

  const usedNumbers = new Set<number>();
  const resolved = new Map<string, number>();

  // 1. Honor manual channel number overrides first (guaranteed unique)
  for (const ch of combined) {
    const manualNum = state.channelNumberOverrides[ch.id];
    if (typeof manualNum === 'number' && manualNum > 0 && !usedNumbers.has(manualNum)) {
      usedNumbers.add(manualNum);
      resolved.set(ch.id, manualNum);
    }
  }

  // 2. Honor original automatic numbers if not colliding with manual overrides
  for (const ch of combined) {
    if (resolved.has(ch.id)) continue;
    const autoNum = ch.autoChannelNumber;
    if (autoNum > 0 && autoNum < 5000 && !usedNumbers.has(autoNum)) {
      usedNumbers.add(autoNum);
      resolved.set(ch.id, autoNum);
    }
  }

  // 3. Allocate remaining (e.g. manually promoted unverified channels or collision fallbacks)
  const counters: Record<DthCategory, number> = { ...CATEGORY_BASE_NUMBERS };
  for (const ch of combined) {
    if (resolved.has(ch.id)) continue;
    let candidate = counters[ch.category];
    while (usedNumbers.has(candidate)) {
      candidate++;
    }
    usedNumbers.add(candidate);
    counters[ch.category] = candidate + 1;
    resolved.set(ch.id, candidate);
  }

  return combined
    .map((ch) => ({
      ...ch,
      channelNumber: resolved.get(ch.id) ?? ch.autoChannelNumber,
    }))
    .sort((a, b) => a.channelNumber - b.channelNumber);
}

export function buildBackupPayload(state: PersistedUserState): KpIptvBackupV1 {
  const { pinHash: _omitPinHash, ...safeSettings } = state.settings;
  return {
    schemaVersion: 1,
    appName: 'KP IPTV',
    exportedAt: new Date().toISOString(),
    channelNumberOverrides: state.channelNumberOverrides,
    channelCategoryOverrides: state.channelCategoryOverrides,
    manuallyVerifiedIds: state.manuallyVerifiedIds,
    favouriteGroups: state.favouriteGroups,
    lockedChannelIds: state.lockedChannelIds,
    lockedCategories: state.lockedCategories,
    lastWatchedChannelId: state.lastWatchedChannelId,
    recentChannelIds: state.recentChannelIds,
    customPlaylists: state.customPlaylists,
    settings: safeSettings,
  };
}

export function validateBackupJson(rawText: string): {
  valid: boolean;
  backup?: KpIptvBackupV1;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as Partial<KpIptvBackupV1>;
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Backup file is not a valid JSON object.' };
    }
    if (parsed.appName && parsed.appName !== 'KP IPTV') {
      return { valid: false, error: 'Backup belongs to a different application.' };
    }
    if (typeof parsed.schemaVersion !== 'number' || parsed.schemaVersion < 1) {
      return { valid: false, error: 'Missing or unsupported backup schemaVersion.' };
    }

    // Normalize older/partial structures safely
    const normalized: KpIptvBackupV1 = {
      schemaVersion: 1,
      appName: 'KP IPTV',
      exportedAt: parsed.exportedAt || new Date().toISOString(),
      channelNumberOverrides:
        parsed.channelNumberOverrides && typeof parsed.channelNumberOverrides === 'object'
          ? parsed.channelNumberOverrides
          : {},
      channelCategoryOverrides:
        parsed.channelCategoryOverrides && typeof parsed.channelCategoryOverrides === 'object'
          ? parsed.channelCategoryOverrides
          : {},
      manuallyVerifiedIds: Array.isArray(parsed.manuallyVerifiedIds)
        ? parsed.manuallyVerifiedIds
        : [],
      favouriteGroups:
        Array.isArray(parsed.favouriteGroups) && parsed.favouriteGroups.length > 0
          ? parsed.favouriteGroups
          : [{ id: 'fav-default', name: 'My Favourites', channelIds: [] }],
      lockedChannelIds: Array.isArray(parsed.lockedChannelIds) ? parsed.lockedChannelIds : [],
      lockedCategories: Array.isArray(parsed.lockedCategories) ? parsed.lockedCategories : [],
      lastWatchedChannelId:
        typeof parsed.lastWatchedChannelId === 'string' ? parsed.lastWatchedChannelId : null,
      recentChannelIds: Array.isArray(parsed.recentChannelIds) ? parsed.recentChannelIds : [],
      customPlaylists: Array.isArray(parsed.customPlaylists) ? parsed.customPlaylists : [],
      settings: {
        autoResumeLastChannel: parsed.settings?.autoResumeLastChannel ?? true,
        defaultStartupChannelId: parsed.settings?.defaultStartupChannelId ?? null,
        preferProxyPlayback: parsed.settings?.preferProxyPlayback ?? true,
        epgUrl: parsed.settings?.epgUrl ?? '',
        recoveryHint:
          parsed.settings?.recoveryHint ?? 'Default PIN is 0000. Recovery code: KP-9028',
        hiddenCategories: Array.isArray(parsed.settings?.hiddenCategories)
          ? parsed.settings.hiddenCategories
          : [],
        sleepTimerMinutes: parsed.settings?.sleepTimerMinutes ?? null,
      },
    };
    return { valid: true, backup: normalized };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Unable to parse backup JSON.',
    };
  }
}
