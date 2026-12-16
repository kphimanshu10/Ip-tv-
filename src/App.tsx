import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  History,
  Info,
  LayoutGrid,
  Lock,
  Maximize2,
  Menu,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Star,
  Subtitles,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BrowserCategoryKey,
  ChannelBrowserPanel,
} from './components/ChannelBrowserPanel';
import { ChannelLogo } from './components/ChannelLogo';
import { DiagnosticsModal } from './components/DiagnosticsModal';
import { DthRemoteControl } from './components/DthRemoteControl';
import { LiveTvPlayer } from './components/LiveTvPlayer';
import { PinModal } from './components/PinModal';
import { SettingsModal } from './components/SettingsModal';
import { TvGuideView } from './components/TvGuideView';
import type {
  Channel,
  ChannelDatasetStats,
  DthCategory,
  EpgProgramme,
  PlayerDiagnostics,
  StreamProbeResult,
} from './types/iptv';
import { DTH_CATEGORIES } from './types/iptv';
import {
  buildEffectiveChannels,
  clearCachedDataset,
  formatChannelNumber,
  getDefaultUserState,
  hashPin,
  loadCachedDataset,
  loadPersistedState,
  PersistedUserState,
  saveCachedDataset,
  savePersistedState,
} from './utils/storage';

const INITIAL_DIAGNOSTICS: PlayerDiagnostics = {
  channelId: null,
  channelName: 'Loading...',
  playbackState: 'idle',
  streamType: '-',
  usingProxy: false,
  resolution: '-',
  videoCodec: '-',
  audioCodec: '-',
  bitrateKbps: null,
  bufferingDurationMs: 0,
  lastError: null,
  audioTracks: [],
  currentAudioTrack: -1,
  subtitleTracks: [],
  currentSubtitleTrack: -1,
  aspectRatio: 'contain',
};

export default function App() {
  const [userState, setUserState] = useState<PersistedUserState>(() =>
    loadPersistedState('')
  );
  const [rawVerified, setRawVerified] = useState<Channel[]>([]);
  const [rawUnverified, setRawUnverified] = useState<Channel[]>([]);
  const [stats, setStats] = useState<ChannelDatasetStats | null>(null);
  const [programmesByChannel, setProgrammesByChannel] = useState<
    Record<string, EpgProgramme[]>
  >({});
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Playback & Active Channel state
  const [currentChannelId, setCurrentChannelId] = useState<string | null>(null);
  const [mirrorIndex, setMirrorIndex] = useState(0);
  const [retryToken, setRetryToken] = useState(0);
  const [isMuted, setIsMuted] = useState(true); // Muted initially for reliable browser autoplay; one click unmutes
  const [isPaused, setIsPaused] = useState(false);
  const [isStandby, setIsStandby] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<'contain' | '16:9' | 'cover'>('16:9');
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(-1);
  const [selectedSubtitleTrack, setSelectedSubtitleTrack] = useState(-1);
  const [diagnostics, setDiagnostics] = useState<PlayerDiagnostics>(INITIAL_DIAGNOSTICS);
  const [probeResults, setProbeResults] = useState<Record<string, StreamProbeResult>>({});

  // UI Overlays & Modals
  const [showInfoBar, setShowInfoBar] = useState(true);
  const [isBrowserOpen, setIsBrowserOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuFocusIndex, setMenuFocusIndex] = useState(0);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<
    'verify' | 'numbers' | 'favourites_lock' | 'playback' | 'backup' | 'sleep' | 'about'
  >('verify');
  const [isRemoteOpen, setIsRemoteOpen] = useState(false);

  // Browser panel navigation state
  const [browserCategory, setBrowserCategory] = useState<BrowserCategoryKey>('ALL');
  const [browserSearch, setBrowserSearch] = useState('');
  const [highlightedChannel, setHighlightedChannel] = useState<Channel | null>(null);

  // Numeric DTH remote input
  const [numericBuffer, setNumericBuffer] = useState('');
  const [osdToast, setOsdToast] = useState<string | null>(null);
  const numericTimerRef = useRef<number | null>(null);
  const infoTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const recentPersistTimerRef = useRef<number | null>(null);

  // Parental PIN Lock session state
  const [sessionUnlockedIds, setSessionUnlockedIds] = useState<Set<string>>(() => new Set());
  const [pinPromptChannel, setPinPromptChannel] = useState<Channel | null>(null);

  // Sleep Timer state
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // Preview dock bounding rect for seamless uninterrupted video docking
  const [previewDockRect, setPreviewDockRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  // Initialize default PIN hash ("0000") asynchronously on first boot
  useEffect(() => {
    hashPin('0000').then((defaultHash) => {
      setUserState((prev) => {
        if (prev.settings.pinHash) return prev;
        const base = getDefaultUserState(defaultHash);
        const loaded = loadPersistedState(defaultHash);
        return {
          ...base,
          ...loaded,
          settings: {
            ...loaded.settings,
            pinHash: loaded.settings.pinHash || defaultHash,
          },
        };
      });
    });
  }, []);

  // Persist user state
  useEffect(() => {
    if (userState.settings.pinHash) {
      savePersistedState(userState);
    }
  }, [userState]);

  const showToast = useCallback((msg: string) => {
    setOsdToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setOsdToast(null), 3000);
  }, []);

  const hasAttemptedAutoFullscreenRef = useRef(false);

  const requestAppFullscreen = useCallback(() => {
    if (
      typeof document !== 'undefined' &&
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    ) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, []);

  const triggerInfoBar = useCallback(() => {
    setShowInfoBar(true);
    if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
    infoTimerRef.current = window.setTimeout(() => {
      setShowInfoBar(false);
    }, 3500);
  }, []);

  // Load EPG XMLTV
  const loadEpg = useCallback(async (epgUrlOverride?: string) => {
    try {
      const target = epgUrlOverride ?? '';
      const res = await fetch(
        `/api/epg${target ? `?url=${encodeURIComponent(target)}` : ''}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.programmesByChannel) {
        setProgrammesByChannel(data.programmesByChannel);
      }
    } catch {
      // EPG optional
    }
  }, []);

  // Load & Refresh IPTV Dataset from Indian-IPTV-App + iptv-org
  const fetchDataset = useCallback(
    async (forceRefresh = false) => {
      setLoadingChannels(true);
      setLoadError(null);
      try {
        const enabledCustom = userState.customPlaylists.filter((p) => p.enabled);
        let data;
        if (forceRefresh || enabledCustom.length > 0) {
          const res = await fetch('/api/channels/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customPlaylists: enabledCustom }),
          });
          if (!res.ok) throw new Error('Failed to refresh IPTV playlists');
          data = await res.json();
        } else {
          const res = await fetch('/api/channels');
          if (!res.ok) throw new Error('Failed to fetch IPTV channels');
          data = await res.json();
        }

        setRawVerified(data.verifiedChannels || []);
        setRawUnverified(data.unverifiedChannels || []);
        setStats(data.stats || null);
        saveCachedDataset(data);
        loadEpg(userState.settings.epgUrl || data.stats?.epgUrl);
      } catch (err) {
        const cached = loadCachedDataset();
        if (cached) {
          setRawVerified(cached.verifiedChannels);
          setRawUnverified(cached.unverifiedChannels);
          setStats(cached.stats);
          showToast('Offline cache loaded (unable to reach playlist source)');
        } else {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load Indian-IPTV-App channels'
          );
        }
      } finally {
        setLoadingChannels(false);
      }
    },
    [userState.customPlaylists, userState.settings.epgUrl, loadEpg, showToast]
  );

  // Initial load: use localStorage cache immediately for fast boot, then fetch fresh
  useEffect(() => {
    const cached = loadCachedDataset();
    if (cached && cached.verifiedChannels.length > 0) {
      setRawVerified(cached.verifiedChannels);
      setRawUnverified(cached.unverifiedChannels);
      setStats(cached.stats);
      setLoadingChannels(false);
    }
    fetchDataset(false);
  }, []);

  // Effective verified Hindi channels with user overrides & unique global DTH numbering
  const channels = useMemo(
    () => buildEffectiveChannels(rawVerified, rawUnverified, userState),
    [rawVerified, rawUnverified, userState]
  );

  const visibleChannels = useMemo(() => {
    const hidden = new Set(userState.settings.hiddenCategories);
    return channels.filter((c) => !hidden.has(c.category));
  }, [channels, userState.settings.hiddenCategories]);

  // Set startup channel (Auto-Resume Last Channel or Default Startup Channel)
  useEffect(() => {
    if (currentChannelId || visibleChannels.length === 0) return;

    let startup: Channel | undefined;
    if (userState.settings.autoResumeLastChannel && userState.lastWatchedChannelId) {
      startup = visibleChannels.find((c) => c.id === userState.lastWatchedChannelId);
    }
    if (!startup && userState.settings.defaultStartupChannelId) {
      startup = visibleChannels.find(
        (c) => c.id === userState.settings.defaultStartupChannelId
      );
    }
    if (!startup) {
      // Prefer a reliable Hindi News/Music/Entertainment channel on first boot
      startup =
        visibleChannels.find((c) => c.name.toLowerCase().includes('aaj tak')) ||
        visibleChannels.find((c) => c.name.toLowerCase().includes('9xm')) ||
        visibleChannels[0];
    }
    if (startup) {
      setCurrentChannelId(startup.id);
      setHighlightedChannel(startup);
      triggerInfoBar();
    }
  }, [
    currentChannelId,
    visibleChannels,
    userState.settings.autoResumeLastChannel,
    userState.settings.defaultStartupChannelId,
    userState.lastWatchedChannelId,
    triggerInfoBar,
  ]);

  const currentChannel = useMemo(
    () => channels.find((c) => c.id === currentChannelId) || null,
    [channels, currentChannelId]
  );

  const isChannelLocked = useCallback(
    (ch: Channel | null): boolean => {
      if (!ch) return false;
      if (sessionUnlockedIds.has(ch.id)) return false;
      return (
        userState.lockedChannelIds.includes(ch.id) ||
        userState.lockedCategories.includes(ch.category)
      );
    },
    [sessionUnlockedIds, userState.lockedChannelIds, userState.lockedCategories]
  );

  const currentIsLocked = isChannelLocked(currentChannel);

  const visibleChannelsRef = useRef<Channel[]>(visibleChannels);
  visibleChannelsRef.current = visibleChannels;
  const channelsRef = useRef<Channel[]>(channels);
  channelsRef.current = channels;
  const currentChannelIdRef = useRef<string | null>(currentChannelId);
  currentChannelIdRef.current = currentChannelId;

  const tuneToChannel = useCallback(
    (ch: Channel, closeOverlays = false) => {
      setIsStandby(false);
      setIsPaused(false);
      setMirrorIndex(0);
      setSelectedAudioTrack(-1);
      setSelectedSubtitleTrack(-1);

      const prevId = currentChannelIdRef.current;
      currentChannelIdRef.current = ch.id;
      setCurrentChannelId(ch.id);
      setHighlightedChannel(ch);
      triggerInfoBar();

      if (ch.id !== prevId) {
        if (recentPersistTimerRef.current) {
          window.clearTimeout(recentPersistTimerRef.current);
        }
        recentPersistTimerRef.current = window.setTimeout(() => {
          setUserState((prev) => {
            if (prev.lastWatchedChannelId === ch.id) return prev;
            const nextRecent = [
              ch.id,
              ...prev.recentChannelIds.filter((id) => id !== ch.id),
            ].slice(0, 15);
            return {
              ...prev,
              lastWatchedChannelId: ch.id,
              recentChannelIds: nextRecent,
            };
          });
        }, 450);
      }

      if (closeOverlays) {
        setIsBrowserOpen(false);
        setIsGuideOpen(false);
        setIsMenuOpen(false);
      }

      if (isChannelLocked(ch)) {
        setPinPromptChannel(ch);
      }
    },
    [isChannelLocked, triggerInfoBar]
  );

  // Last Channel Recall (Feature 4)
  const handleLastRecall = useCallback(() => {
    const activeId = currentChannelIdRef.current;
    const prevId = userState.recentChannelIds.find((id) => id !== activeId);
    if (!prevId) {
      showToast('No previous channel in history');
      return;
    }
    const target = channelsRef.current.find((c) => c.id === prevId);
    if (target) {
      tuneToChannel(target);
      showToast(`Recalled CH ${formatChannelNumber(target.channelNumber)} · ${target.name}`);
    }
  }, [userState.recentChannelIds, tuneToChannel, showToast]);

  // Previous / Next Channel switching (zero-lag ref lookup)
  const stepChannel = useCallback(
    (delta: 1 | -1) => {
      const list = visibleChannelsRef.current;
      if (list.length === 0) return;
      const activeId = currentChannelIdRef.current;
      const idx = list.findIndex((c) => c.id === activeId);
      const nextIdx =
        idx === -1 ? 0 : (idx + delta + list.length) % list.length;
      tuneToChannel(list[nextIdx]);
    },
    [tuneToChannel]
  );

  // Numeric Channel Input Commit (Feature 3)
  const commitNumericInput = useCallback(
    (digits: string) => {
      if (numericTimerRef.current) {
        window.clearTimeout(numericTimerRef.current);
        numericTimerRef.current = null;
      }
      setNumericBuffer('');
      if (!digits) return;
      const targetNum = parseInt(digits, 10);
      const match = channelsRef.current.find((c) => c.channelNumber === targetNum);
      if (match) {
        tuneToChannel(match, true);
      } else {
        showToast(`Channel ${digits.padStart(3, '0')} not available`);
      }
    },
    [tuneToChannel, showToast]
  );

  const handleDigitPress = useCallback(
    (digit: string) => {
      setNumericBuffer((prev) => {
        if (prev.length >= 5) return prev;
        const next = prev + digit;
        if (numericTimerRef.current) window.clearTimeout(numericTimerRef.current);
        numericTimerRef.current = window.setTimeout(() => {
          commitNumericInput(next);
        }, 2000);
        return next;
      });
    },
    [commitNumericInput]
  );

  // Sleep Timer Countdown (Feature 9)
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      setSleepRemainingSec(null);
      setIsStandby(true);
      setIsBrowserOpen(false);
      setIsMenuOpen(false);
      setIsGuideOpen(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSleepRemainingSec((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [sleepRemainingSec]);

  // Track Right Panel 16:9 preview slot coordinates when ChannelBrowserPanel is open
  useEffect(() => {
    if (!isBrowserOpen) {
      setPreviewDockRect(null);
      return;
    }
    const updateRect = () => {
      const el = document.querySelector('aside .aspect-video');
      if (el) {
        const r = el.getBoundingClientRect();
        setPreviewDockRect({
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        });
      }
    };
    const raf = requestAnimationFrame(updateRect);
    window.addEventListener('resize', updateRect);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateRect);
    };
  }, [isBrowserOpen]);

  const availableCategories = useMemo(
    () =>
      DTH_CATEGORIES.filter(
        (cat) =>
          !userState.settings.hiddenCategories.includes(cat) &&
          channels.some((c) => c.category === cat)
      ),
    [channels, userState.settings.hiddenCategories]
  );

  const menuGridItems = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      subtitle: string;
      kind: 'cat' | 'tool';
      onSelect: () => void;
    }> = [
      {
        id: 'live-tv',
        title: 'Live TV',
        subtitle: `${visibleChannels.length} Channels`,
        kind: 'cat',
        onSelect: () => {
          setBrowserCategory('ALL');
          setIsMenuOpen(false);
          setIsBrowserOpen(true);
        },
      },
      ...availableCategories.map((cat) => ({
        id: `cat-${cat}`,
        title: cat,
        subtitle: `${channels.filter((c) => c.category === cat).length} Channels`,
        kind: 'cat' as const,
        onSelect: () => {
          setBrowserCategory(cat);
          setIsMenuOpen(false);
          setIsBrowserOpen(true);
        },
      })),
      {
        id: 'favs',
        title: 'Favourites',
        subtitle: `${userState.favouriteGroups.reduce((acc, g) => acc + g.channelIds.length, 0)} Saved`,
        kind: 'cat',
        onSelect: () => {
          const firstFav = userState.favouriteGroups[0];
          setBrowserCategory(firstFav ? `FAV:${firstFav.id}` : 'ALL');
          setIsMenuOpen(false);
          setIsBrowserOpen(true);
        },
      },
      {
        id: 'tool-guide',
        title: 'TV Guide (EPG)',
        subtitle: 'Schedule & Listings',
        kind: 'tool',
        onSelect: () => {
          setIsMenuOpen(false);
          setIsGuideOpen(true);
        },
      },
      {
        id: 'tool-health',
        title: 'Stream Health',
        subtitle: 'Network & Codec Info',
        kind: 'tool',
        onSelect: () => {
          setIsMenuOpen(false);
          setIsDiagnosticsOpen(true);
        },
      },
      {
        id: 'tool-sleep',
        title: 'Sleep Timer',
        subtitle: 'Auto Standby',
        kind: 'tool',
        onSelect: () => {
          setIsMenuOpen(false);
          setSettingsTab('sleep');
          setIsSettingsOpen(true);
        },
      },
      {
        id: 'tool-settings',
        title: 'Settings & Backup',
        subtitle: 'PIN, Numbers, Verify',
        kind: 'tool',
        onSelect: () => {
          setIsMenuOpen(false);
          setSettingsTab('verify');
          setIsSettingsOpen(true);
        },
      },
    ];
    return items;
  }, [availableCategories, channels, visibleChannels.length, userState.favouriteGroups]);

  // Global Android TV / Keyboard Remote Key Listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!hasAttemptedAutoFullscreenRef.current) {
        hasAttemptedAutoFullscreenRef.current = true;
        requestAppFullscreen();
      }
      const target = e.target as HTMLElement | null;
      const isTypingInInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (isTypingInInput) {
        if (e.key === 'Escape') {
          target.blur();
        }
        return;
      }

      // Numeric keys 0-9 work directly while watching Live TV (and in general)
      if (/^[0-9]$/.test(e.key) && !pinPromptChannel && !isSettingsOpen) {
        e.preventDefault();
        handleDigitPress(e.key);
        return;
      }

      // Main Menu 2D D-Pad Grid Navigation (categories grid + tools row)
      if (isMenuOpen) {
        const catCount = menuGridItems.filter((m) => m.kind === 'cat').length;
        const toolCount = menuGridItems.length - catCount;
        const cols = window.innerWidth >= 640 ? 4 : 2;
        if (target && target.tagName === 'BUTTON') target.blur();

        if (e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          setMenuFocusIndex((i) => (i + 1) % menuGridItems.length);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          setMenuFocusIndex((i) => (i - 1 + menuGridItems.length) % menuGridItems.length);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          setMenuFocusIndex((i) => {
            if (i < catCount) {
              const nextCat = i + cols;
              if (nextCat < catCount) return nextCat;
              const col = i % cols;
              return catCount + Math.min(col, Math.max(0, toolCount - 1));
            }
            const toolCol = (i - catCount) % cols;
            return Math.min(toolCol, Math.max(0, catCount - 1));
          });
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          setMenuFocusIndex((i) => {
            if (i >= catCount) {
              const col = (i - catCount) % cols;
              const lastCatRowStart = Math.floor((catCount - 1) / cols) * cols;
              const targetIdx = lastCatRowStart + col;
              return targetIdx < catCount ? targetIdx : Math.max(0, catCount - 1);
            }
            if (i - cols >= 0) return i - cols;
            const col = i % cols;
            return catCount + Math.min(col, Math.max(0, toolCount - 1));
          });
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          menuGridItems[menuFocusIndex]?.onSelect();
          return;
        }
      }

      if (e.key === 'Enter') {
        if (numericBuffer) {
          e.preventDefault();
          commitNumericInput(numericBuffer);
          return;
        }
        if (!isBrowserOpen && !isMenuOpen && !isGuideOpen && !isSettingsOpen && !isDiagnosticsOpen) {
          e.preventDefault();
          if (target && target.tagName === 'BUTTON') target.blur();
          setIsBrowserOpen(true);
          return;
        }
      }

      if (
        e.key === 'Escape' ||
        e.key === 'Backspace' ||
        e.key === 'GoBack' ||
        e.key === 'BrowserBack'
      ) {
        e.preventDefault();
        if (pinPromptChannel) setPinPromptChannel(null);
        else if (isSettingsOpen) setIsSettingsOpen(false);
        else if (isDiagnosticsOpen) setIsDiagnosticsOpen(false);
        else if (isGuideOpen) setIsGuideOpen(false);
        else if (isMenuOpen) setIsMenuOpen(false);
        else if (isBrowserOpen) setIsBrowserOpen(false);
        else handleLastRecall();
        return;
      }

      if (e.key === 'ChannelUp' || e.key === 'PageUp') {
        e.preventDefault();
        stepChannel(-1);
        return;
      }

      if (e.key === 'ChannelDown' || e.key === 'PageDown') {
        e.preventDefault();
        stepChannel(1);
        return;
      }

      if (e.key === 'ArrowUp' && !isMenuOpen && !isGuideOpen && !isSettingsOpen && !isBrowserOpen) {
        e.preventDefault();
        stepChannel(-1);
        return;
      }

      if (e.key === 'ArrowDown' && !isMenuOpen && !isGuideOpen && !isSettingsOpen && !isBrowserOpen) {
        e.preventDefault();
        stepChannel(1);
        return;
      }

      if (
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        !isMenuOpen &&
        !isGuideOpen &&
        !isSettingsOpen &&
        !isBrowserOpen
      ) {
        e.preventDefault();
        triggerInfoBar();
        return;
      }

      if (e.key.toLowerCase() === 'i' || e.key === 'Info') {
        e.preventDefault();
        triggerInfoBar();
      } else if (e.key.toLowerCase() === 'm' || e.key === 'ContextMenu') {
        e.preventDefault();
        setMenuFocusIndex(0);
        setIsMenuOpen((p) => !p);
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setIsGuideOpen((g) => !g);
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        handleLastRecall();
      } else if (e.key === 'AudioVolumeMute') {
        e.preventDefault();
        setIsMuted((m) => !m);
      } else if (
        e.key === ' ' ||
        e.key.toLowerCase() === 'k' ||
        e.key === 'MediaPlayPause' ||
        e.key === 'MediaPlay' ||
        e.key === 'MediaPause'
      ) {
        e.preventDefault();
        setIsPaused((p) => !p);
        triggerInfoBar();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    numericBuffer,
    pinPromptChannel,
    isSettingsOpen,
    isDiagnosticsOpen,
    isGuideOpen,
    isMenuOpen,
    menuFocusIndex,
    menuGridItems,
    isBrowserOpen,
    handleDigitPress,
    commitNumericInput,
    handleLastRecall,
    stepChannel,
    triggerInfoBar,
  ]);

  const toggleFavourite = (channelId: string) => {
    setUserState((prev) => {
      const firstGroup = prev.favouriteGroups[0];
      if (!firstGroup) return prev;
      const exists = firstGroup.channelIds.includes(channelId);
      const updatedGroups = prev.favouriteGroups.map((g, idx) =>
        idx === 0
          ? {
              ...g,
              channelIds: exists
                ? g.channelIds.filter((id) => id !== channelId)
                : [...g.channelIds, channelId],
            }
          : g
      );
      showToast(exists ? 'Removed from Favourites' : 'Added to Favourites');
      return { ...prev, favouriteGroups: updatedGroups };
    });
  };

  const toggleLockChannel = (channelId: string) => {
    setUserState((prev) => {
      const isLocked = prev.lockedChannelIds.includes(channelId);
      showToast(isLocked ? 'Channel unlocked' : 'Channel locked with PIN');
      return {
        ...prev,
        lockedChannelIds: isLocked
          ? prev.lockedChannelIds.filter((id) => id !== channelId)
          : [...prev.lockedChannelIds, channelId],
      };
    });
  };

  const handleProbeChannel = async (ch: Channel) => {
    try {
      const res = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: ch.id,
          url: ch.streamUrl,
          userAgent: ch.userAgent,
          force: true,
        }),
      });
      const data = await res.json();
      if (data.result) {
        setProbeResults((prev) => ({ ...prev, [ch.id]: data.result }));
      }
    } catch {
      // Ignore
    }
  };

  const handleProbeBatch = async (list: Channel[]) => {
    try {
      const res = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls: list.map((c) => ({ id: c.id, url: c.streamUrl, userAgent: c.userAgent })),
        }),
      });
      const data = await res.json();
      if (Array.isArray(data.results)) {
        setProbeResults((prev) => {
          const next = { ...prev };
          for (const r of data.results as StreamProbeResult[]) {
            next[r.id] = r;
          }
          return next;
        });
      }
    } catch {
      // Ignore
    }
  };

  const isCurrentFav = useMemo(
    () =>
      currentChannel
        ? userState.favouriteGroups.some((g) => g.channelIds.includes(currentChannel.id))
        : false,
    [currentChannel, userState.favouriteGroups]
  );

  // Current channel EPG slots
  const nowMs = Date.now();
  const currentProgs = currentChannel?.tvgId
    ? programmesByChannel[currentChannel.tvgId] || []
    : [];
  const currentProg =
    currentProgs.find((p) => p.start <= nowMs && p.stop >= nowMs) || currentProgs[0];
  const nextProg = currentProg
    ? currentProgs.find((p) => p.start >= currentProg.stop)
    : undefined;

  return (
    <div
      className="relative w-screen h-screen bg-[#050A14] text-slate-50 overflow-hidden select-none"
      onMouseMove={triggerInfoBar}
      onClick={() => {
        if (!hasAttemptedAutoFullscreenRef.current) {
          hasAttemptedAutoFullscreenRef.current = true;
          requestAppFullscreen();
        }
      }}
    >
      {/* Initial Loading State */}
      {loadingChannels && channels.length === 0 && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(to bottom, rgba(5,10,20,0.78), rgba(5,10,20,0.95)), url('/src/assets/images/tv_standby_backdrop_1797417425392.jpg')`,
          }}
        >
          <img
            src="/src/assets/images/kp_iptv_logo_1797417426824.jpg"
            alt="KP IPTV"
            className="w-20 h-20 rounded-xl border border-cyan-400/30 mb-5 shadow-xl"
          />
          <h1 className="font-display text-2xl font-bold text-white mb-2">
            KP IPTV Set-Top Box
          </h1>
          <p className="text-sm text-slate-300 mb-5">
            Loading verified Hindi channels from Indian-IPTV-App...
          </p>
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* Fatal Fetch Error State */}
      {loadError && channels.length === 0 && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center bg-[#050A14]">
          <Tv className="w-12 h-12 text-amber-400 mb-4" />
          <h2 className="font-display text-xl font-bold text-white mb-2">
            Unable to Load Channel Lineup
          </h2>
          <p className="text-sm text-slate-400 max-w-md mb-5">{loadError}</p>
          <button
            onClick={() => fetchDataset(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm"
          >
            <RefreshCw className="w-4 h-4" />
            Retry Source Fetch
          </button>
        </div>
      )}

      {/* PERSISTENT LIVE VIDEO STAGE (Never unmounts when ChannelBrowserPanel opens) */}
      <div
        className={
          isBrowserOpen && previewDockRect
            ? 'fixed z-35 rounded-xl overflow-hidden shadow-2xl transition-all duration-150'
            : 'fixed inset-0 z-10'
        }
        style={
          isBrowserOpen && previewDockRect
            ? {
                top: previewDockRect.top,
                left: previewDockRect.left,
                width: previewDockRect.width,
                height: previewDockRect.height,
              }
            : undefined
        }
      >
        <LiveTvPlayer
          channel={currentChannel}
          isLocked={currentIsLocked}
          isStandby={isStandby}
          preferProxy={userState.settings.preferProxyPlayback}
          isMuted={isMuted}
          isPaused={isPaused}
          aspectRatio={aspectRatio}
          mirrorIndex={mirrorIndex}
          retryToken={retryToken}
          selectedAudioTrack={selectedAudioTrack}
          selectedSubtitleTrack={selectedSubtitleTrack}
          onUnlockClick={() => currentChannel && setPinPromptChannel(currentChannel)}
          onExitStandby={() => setIsStandby(false)}
          onDiagnosticsChange={setDiagnostics}
          onSwitchMirror={(idx) => setMirrorIndex(idx)}
          onRetryStream={() => setRetryToken((t) => t + 1)}
          onToggleMute={() => setIsMuted((m) => !m)}
        />
      </div>

      {/* TOP DTH BAR OVERLAY (Shown on interaction / info bar active) */}
      {!isBrowserOpen && !isGuideOpen && !isStandby && (
        <header
          className={`fixed top-0 inset-x-0 z-20 px-6 py-4 bg-gradient-to-b from-[#050A14]/90 via-[#050A14]/55 to-transparent flex items-center justify-between gap-6 transition-opacity duration-200 ${
            showInfoBar ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/kp_iptv_logo_1797417426824.jpg"
              alt="KP IPTV"
              className="w-9 h-9 rounded-lg border border-cyan-400/30"
            />
            <div>
              <span className="font-display text-base font-bold tracking-tight text-white">
                KP IPTV
              </span>
              <span className="text-xs text-cyan-300/90 ml-2.5 font-mono-tabular">
                {visibleChannels.length} Verified Hindi Channels
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {sleepRemainingSec !== null && (
              <button
                onClick={() => {
                  setSettingsTab('sleep');
                  setIsSettingsOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 font-mono-tabular text-xs font-semibold"
              >
                <Moon className="w-3.5 h-3.5" />
                {Math.floor(sleepRemainingSec / 60)}:
                {String(sleepRemainingSec % 60).padStart(2, '0')}
              </button>
            )}

            <button
              onClick={() => setIsBrowserOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A1730]/90 hover:bg-[#132952] border border-cyan-500/30 text-xs font-semibold text-cyan-200 whitespace-nowrap"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-cyan-400" />
              Channels (OK)
            </button>
            <button
              onClick={() => setIsGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A1730]/90 hover:bg-[#132952] border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap"
            >
              <CalendarClock className="w-3.5 h-3.5 text-cyan-400" />
              TV Guide
            </button>
            <button
              onClick={() => setIsRemoteOpen((r) => !r)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A1730]/90 hover:bg-[#132952] border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-cyan-400" />
              Remote
            </button>
            <button
              onClick={() => setIsDiagnosticsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A1730]/90 hover:bg-[#132952] border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap"
              title="Internet & Stream Health Monitor"
            >
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              Health
            </button>
            <button
              onClick={() => setIsMenuOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold whitespace-nowrap"
            >
              <Menu className="w-3.5 h-3.5" />
              Menu
            </button>
          </div>
        </header>
      )}

      {/* DTH NUMERIC ENTRY OSD (Top-Right) */}
      {(numericBuffer || osdToast) && (
        <div className="fixed top-20 right-6 z-50 flex flex-col items-end gap-2 pointer-events-none">
          {numericBuffer && (
            <div className="px-5 py-3 rounded-xl bg-[#071124]/95 border border-cyan-400/60 shadow-2xl text-right">
              <div className="text-[11px] font-semibold text-cyan-300">TUNE CHANNEL</div>
              <div className="font-mono-tabular text-3xl font-extrabold text-white tracking-wider">
                {numericBuffer}
                <span className="animate-pulse text-cyan-400">_</span>
              </div>
            </div>
          )}
          {osdToast && (
            <div className="px-4 py-2.5 rounded-lg bg-[#071124]/95 border border-amber-400/50 text-xs font-semibold text-amber-200 shadow-xl">
              {osdToast}
            </div>
          )}
        </div>
      )}

      {/* SLEEP TIMER 30s EXPIRATION WARNING */}
      {sleepRemainingSec !== null && sleepRemainingSec > 0 && sleepRemainingSec <= 30 && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-3.5 rounded-xl bg-[#081329]/95 border border-amber-400/60 shadow-2xl flex items-center gap-4">
          <Moon className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="text-xs">
            <div className="font-bold text-white">
              Sleep Timer Expiring in {sleepRemainingSec}s
            </div>
            <div className="text-slate-300">
              Live playback will stop cleanly and enter Standby.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setSleepRemainingSec((s) => (s ?? 0) + 15 * 60)}
              className="px-3 py-1.5 rounded-md bg-cyan-500 text-slate-950 font-semibold text-xs"
            >
              +15m
            </button>
            <button
              onClick={() => setSleepRemainingSec(null)}
              className="px-3 py-1.5 rounded-md bg-slate-800 text-slate-200 font-semibold text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM LIVE TV INFORMATION BAR (DTH OSD) */}
      {!isBrowserOpen && !isGuideOpen && !isStandby && currentChannel && (
        <footer
          className={`fixed bottom-0 inset-x-0 z-20 p-5 md:px-8 md:pb-6 pt-12 bg-gradient-to-t from-[#040913]/95 via-[#061022]/85 to-transparent transition-opacity duration-200 ${
            showInfoBar ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="max-w-7xl mx-auto rounded-xl bg-[#081226]/92 border border-cyan-500/25 p-4 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Left: Channel Number, Logo, Name, Category */}
              <div className="flex items-center gap-4 min-w-0">
                <div className="px-3 py-1.5 rounded-lg bg-[#0E1E3D] border border-cyan-400/30 font-mono-tabular text-2xl font-extrabold text-cyan-300 shrink-0">
                  {formatChannelNumber(currentChannel.channelNumber)}
                </div>

                <ChannelLogo
                  src={currentChannel.logoUrl}
                  name={currentChannel.name}
                  size="lg"
                />

                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display text-lg md:text-xl font-bold text-white truncate">
                      {currentChannel.name}
                    </h2>
                    {currentIsLocked && <Lock className="w-4 h-4 text-amber-400 shrink-0" />}
                  </div>
                  <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
                    <span className="text-cyan-300 font-medium">{currentChannel.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular uppercase">
                      {diagnostics.channelId === currentChannel.id
                        ? diagnostics.playbackState === 'playing'
                          ? `LIVE ${diagnostics.resolution !== '-' ? diagnostics.resolution : currentChannel.streamType}`
                          : diagnostics.playbackState
                        : 'TUNING'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Hindi Verified</span>
                  </div>
                </div>
              </div>

              {/* Center: Now & Next Programme */}
              <div className="flex-1 min-w-[240px] max-w-md border-l border-slate-800 pl-4 hidden lg:block">
                <div className="text-xs font-semibold text-cyan-400">
                  NOW ·{' '}
                  <span className="text-white font-medium">
                    {currentIsLocked
                      ? 'Locked Programme'
                      : currentProg?.title || `${currentChannel.name} Live`}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5 truncate">
                  NEXT ·{' '}
                  {currentIsLocked
                    ? 'PIN required'
                    : nextProg?.title || 'Continuous Live Broadcast'}
                </div>
              </div>

              {/* Right: DTH Quick Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => stepChannel(-1)}
                  className="p-2 rounded-lg bg-[#0E1E3D] hover:bg-[#172F5C] border border-slate-700 text-slate-200"
                  title="Previous Channel (Arrow Up)"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  onClick={() => stepChannel(1)}
                  className="p-2 rounded-lg bg-[#0E1E3D] hover:bg-[#172F5C] border border-slate-700 text-slate-200"
                  title="Next Channel (Arrow Down)"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  onClick={handleLastRecall}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#0E1E3D] hover:bg-[#172F5C] border border-slate-700 text-xs font-semibold text-cyan-300"
                  title="Last Channel Recall (L)"
                >
                  <History className="w-3.5 h-3.5" />
                  LAST
                </button>
                <button
                  onClick={() => toggleFavourite(currentChannel.id)}
                  className={`p-2 rounded-lg border ${
                    isCurrentFav
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-400'
                      : 'bg-[#0E1E3D] border-slate-700 text-slate-300 hover:text-white'
                  }`}
                  title="Toggle Favourite"
                >
                  <Star className={`w-4 h-4 ${isCurrentFav ? 'fill-amber-400' : ''}`} />
                </button>
                <button
                  onClick={() => setIsPaused((p) => !p)}
                  className="p-2 rounded-lg bg-[#0E1E3D] hover:bg-[#172F5C] border border-slate-700 text-slate-200"
                  title="Play / Pause"
                >
                  {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setIsMuted((m) => !m)}
                  className="p-2 rounded-lg bg-[#0E1E3D] hover:bg-[#172F5C] border border-slate-700 text-slate-200"
                  title="Mute / Unmute"
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-cyan-400" />
                  )}
                </button>
                <button
                  onClick={() => {
                    if (document.fullscreenElement) {
                      document.exitFullscreen().catch(() => {});
                    } else {
                      requestAppFullscreen();
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#0E1E3D] hover:bg-[#172F5C] border border-slate-700 text-xs font-semibold text-cyan-200"
                  title="Toggle Fullscreen"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
                  Full
                </button>
                <button
                  onClick={() =>
                    setAspectRatio((a) =>
                      a === 'contain' ? '16:9' : a === '16:9' ? 'cover' : 'contain'
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#0E1E3D] hover:bg-[#172F5C] border border-slate-700 text-xs font-mono-tabular text-slate-200"
                  title="Aspect Ratio"
                >
                  {aspectRatio}
                </button>

                {diagnostics.audioTracks.length > 1 && (
                  <select
                    value={selectedAudioTrack}
                    onChange={(e) => setSelectedAudioTrack(Number(e.target.value))}
                    className="px-2 py-2 rounded-lg bg-[#0E1E3D] border border-slate-700 text-xs text-cyan-200"
                    title="Audio Track"
                  >
                    {diagnostics.audioTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        Audio: {t.name} ({t.lang})
                      </option>
                    ))}
                  </select>
                )}

                {diagnostics.subtitleTracks.length > 0 && (
                  <button
                    onClick={() =>
                      setSelectedSubtitleTrack((s) =>
                        s >= 0 ? -1 : diagnostics.subtitleTracks[0].id
                      )
                    }
                    className={`p-2 rounded-lg border ${
                      selectedSubtitleTrack >= 0
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-[#0E1E3D] border-slate-700 text-slate-300'
                    }`}
                    title="Toggle Subtitles"
                  >
                    <Subtitles className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </footer>
      )}

      {/* MAIN DTH SET-TOP BOX MENU OVERLAY (MENU / M) */}
      {isMenuOpen && (
        <div className="fixed inset-0 z-40 bg-[#050A14]/94 backdrop-blur-md flex items-center justify-center p-6 md:p-10">
          <div className="w-full max-w-4xl rounded-2xl bg-[#081226] border border-cyan-500/30 p-6 md:p-8 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/kp_iptv_logo_1797417426824.jpg"
                  alt="KP IPTV"
                  className="w-10 h-10 rounded-lg border border-cyan-400/30"
                />
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    KP IPTV Main Menu
                  </h2>
                  <p className="text-xs text-slate-300">
                    {visibleChannels.length} Verified Hindi Channels · Use D-Pad ↑↓←→ &amp; OK to Select · BACK to Close
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsMenuOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Category Navigation Grid (D-Pad navigable) */}
            <div>
              <div className="text-xs font-semibold text-slate-400 mb-3">
                BROWSE VERIFIED HINDI CATEGORIES
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {menuGridItems
                  .filter((item) => item.kind === 'cat')
                  .map((item) => {
                    const globalIdx = menuGridItems.findIndex((m) => m.id === item.id);
                    const focused = globalIdx === menuFocusIndex;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        onMouseEnter={() => setMenuFocusIndex(globalIdx)}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          item.onSelect();
                        }}
                        className={`px-4 py-3.5 rounded-xl text-left transition-colors border ${
                          focused
                            ? 'bg-cyan-500 text-slate-950 border-cyan-300 ring-2 ring-cyan-300 shadow-lg'
                            : item.id === 'live-tv'
                              ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-100 hover:bg-cyan-500/25'
                              : item.id === 'favs'
                                ? 'bg-[#0D1A35] border-amber-500/30 text-amber-300 hover:bg-[#152852]'
                                : 'bg-[#0D1A35] border-slate-800 text-white hover:bg-[#152852]'
                        }`}
                      >
                        <div className="font-display text-base font-bold flex items-center gap-1.5">
                          {item.id === 'favs' && <Bookmark className="w-4 h-4" />}
                          {item.title}
                        </div>
                        <div
                          className={`font-mono-tabular text-xs mt-0.5 ${
                            focused ? 'text-slate-900 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {item.subtitle}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* System Tools Row (D-Pad navigable) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800">
              {menuGridItems
                .filter((item) => item.kind === 'tool')
                .map((item) => {
                  const globalIdx = menuGridItems.findIndex((m) => m.id === item.id);
                  const focused = globalIdx === menuFocusIndex;
                  const icon =
                    item.id === 'tool-guide' ? (
                      <CalendarClock className="w-4 h-4" />
                    ) : item.id === 'tool-health' ? (
                      <Activity className="w-4 h-4" />
                    ) : item.id === 'tool-sleep' ? (
                      <Moon className="w-4 h-4" />
                    ) : (
                      <Settings className="w-4 h-4" />
                    );
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onMouseEnter={() => setMenuFocusIndex(globalIdx)}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        item.onSelect();
                      }}
                      className={`flex items-center gap-2.5 px-4 py-3.5 rounded-xl border text-sm font-semibold transition-colors ${
                        focused
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300 ring-2 ring-cyan-300'
                          : 'bg-[#0C1832] hover:bg-[#14274E] border-slate-700/80 text-white'
                      }`}
                    >
                      <span className={focused ? 'text-slate-950' : 'text-cyan-400'}>
                        {icon}
                      </span>
                      <span className="truncate">{item.title}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* MINI CHANNEL PREVIEW BROWSER PANEL (OK) */}
      <ChannelBrowserPanel
        isOpen={isBrowserOpen}
        channels={channels}
        currentChannel={currentChannel}
        highlightedChannel={highlightedChannel}
        selectedCategory={browserCategory}
        searchQuery={browserSearch}
        favouriteGroups={userState.favouriteGroups}
        recentChannelIds={userState.recentChannelIds}
        lockedChannelIds={userState.lockedChannelIds}
        lockedCategories={userState.lockedCategories}
        hiddenCategories={userState.settings.hiddenCategories}
        programmesByChannel={programmesByChannel}
        diagnostics={diagnostics}
        onSelectCategory={setBrowserCategory}
        onSearchChange={setBrowserSearch}
        onHighlightChannel={setHighlightedChannel}
        onTuneChannel={(ch) => tuneToChannel(ch, false)}
        onToggleFavourite={toggleFavourite}
        onToggleLock={toggleLockChannel}
        onClose={() => setIsBrowserOpen(false)}
      />

      {/* TV GUIDE (EPG) */}
      <TvGuideView
        isOpen={isGuideOpen}
        channels={channels}
        currentChannel={currentChannel}
        lockedChannelIds={userState.lockedChannelIds}
        lockedCategories={userState.lockedCategories}
        hiddenCategories={userState.settings.hiddenCategories}
        programmesByChannel={programmesByChannel}
        epgUrl={userState.settings.epgUrl || stats?.epgUrl || ''}
        onTuneChannel={(ch) => tuneToChannel(ch, true)}
        onClose={() => setIsGuideOpen(false)}
      />

      {/* INTERNET & STREAM HEALTH MONITOR */}
      <DiagnosticsModal
        isOpen={isDiagnosticsOpen}
        currentChannel={currentChannel}
        channels={channels}
        diagnostics={diagnostics}
        probeResults={probeResults}
        onProbeChannel={handleProbeChannel}
        onProbeBatch={handleProbeBatch}
        onRetryStream={() => setRetryToken((t) => t + 1)}
        onRefreshPlaylist={() => fetchDataset(true)}
        onClose={() => setIsDiagnosticsOpen(false)}
      />

      {/* SETTINGS & BACKUP MODAL */}
      <SettingsModal
        isOpen={isSettingsOpen}
        initialTab={settingsTab}
        channels={channels}
        unverifiedChannels={rawUnverified}
        stats={stats}
        userState={userState}
        sleepRemainingSec={sleepRemainingSec}
        onUpdateState={(updater) => setUserState(updater)}
        onRefreshAndVerify={() => fetchDataset(true)}
        onReloadEpg={loadEpg}
        onClearCache={() => {
          clearCachedDataset();
          showToast('Local channel cache cleared');
        }}
        onSetSleepTimer={(mins) => {
          setSleepRemainingSec(mins ? mins * 60 : null);
          showToast(mins ? `Sleep timer set for ${mins} minutes` : 'Sleep timer turned off');
        }}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* ON-SCREEN DTH REMOTE DRAWER */}
      <DthRemoteControl
        isOpen={isRemoteOpen}
        onClose={() => setIsRemoteOpen(false)}
        onDigit={handleDigitPress}
        onUp={() => stepChannel(-1)}
        onDown={() => stepChannel(1)}
        onLeft={() => triggerInfoBar()}
        onRight={() => triggerInfoBar()}
        onOk={() => setIsBrowserOpen((b) => !b)}
        onBack={() => {
          if (isBrowserOpen) setIsBrowserOpen(false);
          else if (isGuideOpen) setIsGuideOpen(false);
          else if (isMenuOpen) setIsMenuOpen(false);
          else handleLastRecall();
        }}
        onMenu={() => setIsMenuOpen((m) => !m)}
        onInfo={triggerInfoBar}
        onLastRecall={handleLastRecall}
        onMute={() => setIsMuted((m) => !m)}
        onGuide={() => setIsGuideOpen(true)}
        onSleep={() => {
          setSettingsTab('sleep');
          setIsSettingsOpen(true);
        }}
      />

      {/* PARENTAL PIN MODAL */}
      <PinModal
        isOpen={Boolean(pinPromptChannel)}
        title={`Unlock ${pinPromptChannel?.name || 'Channel'}`}
        subtitle={
          pinPromptChannel
            ? `CH ${formatChannelNumber(pinPromptChannel.channelNumber)} · ${pinPromptChannel.category}`
            : undefined
        }
        expectedPinHash={userState.settings.pinHash}
        recoveryHint={userState.settings.recoveryHint}
        onSuccess={() => {
          if (pinPromptChannel) {
            setSessionUnlockedIds((prev) => new Set(prev).add(pinPromptChannel.id));
            setPinPromptChannel(null);
          }
        }}
        onCancel={() => setPinPromptChannel(null)}
        onResetPinWithRecovery={(newHash) =>
          setUserState((prev) => ({
            ...prev,
            settings: { ...prev.settings, pinHash: newHash },
          }))
        }
      />
    </div>
  );
}
