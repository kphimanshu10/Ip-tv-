import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FolderCog,
  GitBranch,
  Hash,
  Info,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Terminal,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import type {
  Channel,
  ChannelDatasetStats,
  CustomPlaylistSource,
  DthCategory,
  KpIptvBackupV1,
} from '../types/iptv';
import { DTH_CATEGORIES } from '../types/iptv';
import type { PersistedUserState } from '../utils/storage';
import {
  buildBackupPayload,
  formatChannelNumber,
  hashPin,
  validateBackupJson,
} from '../utils/storage';

type SettingsTab =
  | 'verify'
  | 'numbers'
  | 'favourites_lock'
  | 'playback'
  | 'backup'
  | 'sleep'
  | 'about';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  channels: Channel[];
  unverifiedChannels: Channel[];
  stats: ChannelDatasetStats | null;
  userState: PersistedUserState;
  sleepRemainingSec: number | null;
  onUpdateState: (updater: (prev: PersistedUserState) => PersistedUserState) => void;
  onRefreshAndVerify: () => Promise<void>;
  onReloadEpg: (url: string) => Promise<void>;
  onClearCache: () => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab = 'verify',
  channels,
  unverifiedChannels,
  stats,
  userState,
  sleepRemainingSec,
  onUpdateState,
  onRefreshAndVerify,
  onReloadEpg,
  onClearCache,
  onSetSleepTimer,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Channel Editor state
  const [numSearch, setNumSearch] = useState('');
  const [editingNumbers, setEditingNumbers] = useState<Record<string, string>>({});
  const [numberNotice, setNumberNotice] = useState<string>('');

  // Favourites & Lock state
  const [newGroupName, setNewGroupName] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinMsg, setPinMsg] = useState('');

  // Playback / Playlists state
  const [epgInput, setEpgInput] = useState(
    userState.settings.epgUrl || stats?.epgUrl || ''
  );
  const [customPlName, setCustomPlName] = useState('');
  const [customPlUrl, setCustomPlUrl] = useState('');

  // Backup state
  const [pendingBackup, setPendingBackup] = useState<KpIptvBackupV1 | null>(null);
  const [backupMsg, setBackupMsg] = useState('');

  // Sleep custom minutes
  const [customSleepMin, setCustomSleepMin] = useState('25');

  // Flutter source browser & APK Export / ADB Sideload Center
  const [flutterFiles, setFlutterFiles] = useState<string[]>([]);
  const [selectedFlutterFile, setSelectedFlutterFile] = useState('');
  const [flutterFileContent, setFlutterFileContent] = useState('');
  const [tvIpAddress, setTvIpAddress] = useState('192.168.1.50');
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipError, setZipError] = useState('');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setEpgInput(userState.settings.epgUrl || stats?.epgUrl || '');
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (isOpen && tab === 'about' && flutterFiles.length === 0) {
      fetch('/api/flutter-source')
        .then((r) => r.json())
        .then((data) => {
          if (data.exists && Array.isArray(data.files)) {
            setFlutterFiles(data.files);
          }
        })
        .catch(() => {});
    }
  }, [isOpen, tab, flutterFiles.length]);

  const filteredChannelsForEditor = useMemo(() => {
    const q = numSearch.trim().toLowerCase();
    const list = q
      ? channels.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            formatChannelNumber(c.channelNumber).includes(q)
        )
      : channels;
    return list.slice(0, 80);
  }, [channels, numSearch]);

  if (!isOpen) return null;

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'verify', label: 'Hindi Verification', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'numbers', label: 'Channel Numbers & Categories', icon: <Hash className="w-4 h-4" /> },
    { id: 'favourites_lock', label: 'Favourites & Parental Lock', icon: <Lock className="w-4 h-4" /> },
    { id: 'playback', label: 'Playback, EPG & Playlists', icon: <Sliders className="w-4 h-4" /> },
    { id: 'backup', label: 'Backup & Restore', icon: <Download className="w-4 h-4" /> },
    { id: 'sleep', label: 'Sleep Timer', icon: <Moon className="w-4 h-4" /> },
    { id: 'about', label: 'App Info & Android Source', icon: <Info className="w-4 h-4" /> },
  ];

  const handleSaveChannelNumber = (ch: Channel) => {
    const raw = editingNumbers[ch.id];
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 1 || parsed > 99999) {
      setNumberNotice('Enter a valid channel number between 1 and 99999.');
      return;
    }
    const duplicate = channels.find(
      (other) => other.id !== ch.id && other.channelNumber === parsed
    );
    if (duplicate) {
      // Swap numbers cleanly so no duplicates ever exist
      onUpdateState((prev) => ({
        ...prev,
        channelNumberOverrides: {
          ...prev.channelNumberOverrides,
          [ch.id]: parsed,
          [duplicate.id]: ch.channelNumber,
        },
      }));
      setNumberNotice(
        `Assigned ${formatChannelNumber(parsed)} to ${ch.name} (swapped with ${duplicate.name}).`
      );
    } else {
      onUpdateState((prev) => ({
        ...prev,
        channelNumberOverrides: {
          ...prev.channelNumberOverrides,
          [ch.id]: parsed,
        },
      }));
      setNumberNotice(`Assigned CH ${formatChannelNumber(parsed)} to ${ch.name}.`);
    }
  };

  const handlePinChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg('');
    const currentHash = await hashPin(currentPinInput);
    if (currentHash !== userState.settings.pinHash) {
      setPinMsg('Current PIN does not match.');
      return;
    }
    if (!/^\d{4}$/.test(newPinInput)) {
      setPinMsg('New PIN must be exactly 4 digits.');
      return;
    }
    const nextHash = await hashPin(newPinInput);
    onUpdateState((prev) => ({
      ...prev,
      settings: { ...prev.settings, pinHash: nextHash },
    }));
    setCurrentPinInput('');
    setNewPinInput('');
    setPinMsg('Parental PIN updated successfully.');
  };

  const handleExportBackup = () => {
    const payload = buildBackupPayload(userState);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kp-iptv-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('Backup JSON exported successfully (PIN & credentials excluded).');
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = validateBackupJson(text);
    if (!res.valid || !res.backup) {
      setPendingBackup(null);
      setBackupMsg(res.error || 'Invalid backup file.');
      return;
    }
    setPendingBackup(res.backup);
    setBackupMsg('Backup validated. Review summary below and confirm restore.');
  };

  const handleConfirmRestore = () => {
    if (!pendingBackup) return;
    onUpdateState((prev) => ({
      ...prev,
      channelNumberOverrides: pendingBackup.channelNumberOverrides,
      channelCategoryOverrides: pendingBackup.channelCategoryOverrides,
      manuallyVerifiedIds: pendingBackup.manuallyVerifiedIds,
      favouriteGroups: pendingBackup.favouriteGroups,
      lockedChannelIds: pendingBackup.lockedChannelIds,
      lockedCategories: pendingBackup.lockedCategories,
      lastWatchedChannelId: pendingBackup.lastWatchedChannelId,
      recentChannelIds: pendingBackup.recentChannelIds,
      customPlaylists: pendingBackup.customPlaylists,
      settings: {
        ...prev.settings,
        ...pendingBackup.settings,
        pinHash: prev.settings.pinHash, // Keep existing hashed PIN intact
      },
    }));
    setPendingBackup(null);
    setBackupMsg('Configuration restored successfully.');
  };

  const loadFlutterFile = async (filePath: string) => {
    setSelectedFlutterFile(filePath);
    try {
      const res = await fetch(`/api/flutter-source?file=${encodeURIComponent(filePath)}`);
      const data = await res.json();
      setFlutterFileContent(data.content || '');
    } catch {
      setFlutterFileContent('Unable to read source file.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-6">
      <div className="w-full max-w-5xl h-[88vh] rounded-xl bg-[#071124] border border-cyan-500/30 flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/kp_iptv_logo_1797417426824.jpg"
              alt="KP IPTV"
              className="w-8 h-8 rounded-lg border border-cyan-400/30"
            />
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                KP IPTV Set-Top Box Settings
              </h2>
              <p className="text-xs text-slate-400">
                Channel curation, DTH numbering, parental lock, EPG, backup &amp; sleep timer
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* Sidebar Navigation */}
          <nav className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-800 bg-[#050C1B] p-3 space-y-1 overflow-y-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold text-left transition-colors ${
                  tab === t.id
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/40'
                    : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                {t.icon}
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </nav>

          {/* Content Area */}
          <div className="md:col-span-9 p-6 overflow-y-auto space-y-6">
            {/* TAB 1: HINDI VERIFICATION */}
            {tab === 'verify' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      Refresh &amp; Verify Hindi Channels
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Strict verification via tvg-language, iptv-org feeds metadata, and Hindi stream manifests.
                    </p>
                  </div>
                  <button
                    disabled={isRefreshing}
                    onClick={async () => {
                      setIsRefreshing(true);
                      await onRefreshAndVerify();
                      setIsRefreshing(false);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition-colors"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                    {isRefreshing ? 'Verifying Sources...' : 'Refresh & Verify Hindi Channels'}
                  </button>
                </div>

                {/* Stats Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg bg-[#0B1730] border border-slate-800">
                    <div className="text-slate-400">Total Source Streams</div>
                    <div className="font-mono-tabular text-xl font-bold text-white mt-1">
                      {stats?.totalSourceStreams ?? 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0B1730] border border-cyan-500/30">
                    <div className="text-cyan-300">Verified Hindi Channels</div>
                    <div className="font-mono-tabular text-xl font-bold text-cyan-300 mt-1">
                      {channels.length}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0B1730] border border-slate-800">
                    <div className="text-slate-400">Excluded Non-Hindi</div>
                    <div className="font-mono-tabular text-xl font-bold text-slate-200 mt-1">
                      {stats?.excludedNonHindiCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0B1730] border border-slate-800">
                    <div className="text-slate-400">Hidden Unverified</div>
                    <div className="font-mono-tabular text-xl font-bold text-amber-300 mt-1">
                      {unverifiedChannels.filter(
                        (u) => !userState.manuallyVerifiedIds.includes(u.id)
                      ).length}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0B1730] border border-slate-800">
                    <div className="text-slate-400">Unsupported / Closed</div>
                    <div className="font-mono-tabular text-xl font-bold text-rose-300 mt-1">
                      {stats?.unsupportedCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#0B1730] border border-slate-800">
                    <div className="text-slate-400">Temporarily Unavailable</div>
                    <div className="font-mono-tabular text-xl font-bold text-amber-300 mt-1">
                      {stats?.tempOfflineCount ?? 0}
                    </div>
                  </div>
                </div>

                {/* Hidden Unverified List with Manual Confirmation */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold text-white">
                        Hidden Unverified Language Channels ({unverifiedChannels.length})
                      </div>
                      <div className="text-xs text-slate-400">
                        Channels missing language metadata are kept hidden from Live TV unless manually confirmed as Hindi.
                      </div>
                    </div>
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/60">
                    {unverifiedChannels.slice(0, 60).map((ch) => {
                      const isManual = userState.manuallyVerifiedIds.includes(ch.id);
                      return (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-white truncate">{ch.name}</div>
                            <div className="text-slate-400 truncate">
                              {ch.sourceCategory} · {ch.sourceName}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                manuallyVerifiedIds: isManual
                                  ? prev.manuallyVerifiedIds.filter((id) => id !== ch.id)
                                  : [...prev.manuallyVerifiedIds, ch.id],
                              }))
                            }
                            className={`px-3 py-1.5 rounded-md font-semibold shrink-0 transition-colors ${
                              isManual
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-[#122447] hover:bg-cyan-500 hover:text-slate-950 text-cyan-300'
                            }`}
                          >
                            {isManual ? 'Verified Hindi (Undo)' : 'Verify as Hindi'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: CHANNEL NUMBERS & CATEGORIES */}
            {tab === 'numbers' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      DTH Channel Numbering &amp; Category Manager
                    </h3>
                    <p className="text-xs text-slate-400">
                      Assign custom channel numbers (duplicates swap automatically) or restore default category ranges.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      onUpdateState((prev) => ({
                        ...prev,
                        channelNumberOverrides: {},
                        channelCategoryOverrides: {},
                      }));
                      setEditingNumbers({});
                      setNumberNotice('Restored automatic DTH numbering and source categories.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#122447] hover:bg-[#19305C] border border-slate-700 text-xs font-semibold text-slate-200"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
                    Restore Automatic Ordering
                  </button>
                </div>

                {numberNotice && (
                  <div className="px-4 py-2.5 rounded-lg bg-cyan-500/10 border border-cyan-400/30 text-xs text-cyan-200">
                    {numberNotice}
                  </div>
                )}

                {/* Category Visibility Manager */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4">
                  <div className="text-xs font-semibold text-slate-400 mb-3 flex items-center gap-2">
                    <FolderCog className="w-4 h-4 text-cyan-400" />
                    VISIBLE DTH CATEGORIES
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DTH_CATEGORIES.map((cat) => {
                      const isHidden = userState.settings.hiddenCategories.includes(cat);
                      const count = channels.filter((c) => c.category === cat).length;
                      return (
                        <button
                          key={cat}
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              settings: {
                                ...prev.settings,
                                hiddenCategories: isHidden
                                  ? prev.settings.hiddenCategories.filter((c) => c !== cat)
                                  : [...prev.settings.hiddenCategories, cat],
                              },
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            isHidden
                              ? 'bg-slate-900 border-slate-800 text-slate-500 line-through'
                              : 'bg-[#112244] border-cyan-500/30 text-cyan-200'
                          }`}
                        >
                          {cat} ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Channel Number & Category Editor */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 overflow-hidden">
                  <div className="p-3 border-b border-slate-800">
                    <input
                      type="text"
                      value={numSearch}
                      onChange={(e) => setNumSearch(e.target.value)}
                      placeholder="Filter channels to edit number or category..."
                      className="w-full px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60">
                    {filteredChannelsForEditor.map((ch) => (
                      <div
                        key={ch.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-white truncate">{ch.name}</div>
                          <div className="text-slate-400">
                            Auto #{formatChannelNumber(ch.autoChannelNumber)}
                          </div>
                        </div>

                        <select
                          value={ch.category}
                          onChange={(e) =>
                            onUpdateState((prev) => ({
                              ...prev,
                              channelCategoryOverrides: {
                                ...prev.channelCategoryOverrides,
                                [ch.id]: e.target.value as DthCategory,
                              },
                            }))
                          }
                          className="px-2.5 py-1.5 rounded bg-[#071022] border border-slate-700 text-xs text-slate-200"
                        >
                          {DTH_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={99999}
                            value={
                              editingNumbers[ch.id] ?? String(ch.channelNumber)
                            }
                            onChange={(e) =>
                              setEditingNumbers((prev) => ({
                                ...prev,
                                [ch.id]: e.target.value,
                              }))
                            }
                            className="w-20 px-2.5 py-1.5 rounded bg-[#071022] border border-slate-700 font-mono-tabular text-xs text-cyan-300"
                          />
                          <button
                            onClick={() => handleSaveChannelNumber(ch)}
                            className="px-3 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: FAVOURITES & PARENTAL LOCK */}
            {tab === 'favourites_lock' && (
              <div className="space-y-6">
                {/* Favourite Groups */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-4">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white">
                      Favourite Channel Groups
                    </h3>
                    <p className="text-xs text-slate-400">
                      Organise favourites into multiple groups. Channels stay linked by stable ID across playlist refreshes.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="New group name (e.g. Family, Cricket)..."
                      className="flex-1 px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      onClick={() => {
                        const trimmed = newGroupName.trim();
                        if (!trimmed) return;
                        onUpdateState((prev) => ({
                          ...prev,
                          favouriteGroups: [
                            ...prev.favouriteGroups,
                            {
                              id: `fav-${Date.now()}`,
                              name: trimmed,
                              channelIds: [],
                            },
                          ],
                        }));
                        setNewGroupName('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Group
                    </button>
                  </div>

                  <div className="space-y-2">
                    {userState.favouriteGroups.map((group) => (
                      <div
                        key={group.id}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#071022] border border-slate-800 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">{group.name}</span>
                          <span className="text-slate-400 ml-2">
                            · {group.channelIds.length} channel(s)
                          </span>
                        </div>
                        {userState.favouriteGroups.length > 1 && (
                          <button
                            onClick={() =>
                              onUpdateState((prev) => ({
                                ...prev,
                                favouriteGroups: prev.favouriteGroups.filter(
                                  (g) => g.id !== group.id
                                ),
                              }))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-400"
                            title="Delete Group"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Category Parental Lock */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white">
                      Category Parental Lock
                    </h3>
                    <p className="text-xs text-slate-400">
                      Lock entire categories behind your 4-digit PIN ({userState.lockedChannelIds.length} individual channels also locked).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DTH_CATEGORIES.map((cat) => {
                      const isLocked = userState.lockedCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          onClick={() =>
                            onUpdateState((prev) => ({
                              ...prev,
                              lockedCategories: isLocked
                                ? prev.lockedCategories.filter((c) => c !== cat)
                                : [...prev.lockedCategories, cat],
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            isLocked
                              ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                              : 'bg-[#071022] border-slate-700 text-slate-300 hover:border-cyan-400/40'
                          }`}
                        >
                          <Lock className="w-3 h-3" />
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Change 4-Digit PIN */}
                <form
                  onSubmit={handlePinChange}
                  className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-3"
                >
                  <h3 className="font-display text-sm font-bold text-white">
                    Change 4-Digit Parental PIN
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={currentPinInput}
                      onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Current PIN (default 0000)"
                      className="px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 font-mono-tabular text-xs text-white"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPinInput}
                      onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="New 4-digit PIN"
                      className="px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 font-mono-tabular text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                    >
                      Update PIN
                    </button>
                  </div>
                  {pinMsg && <p className="text-xs text-cyan-300">{pinMsg}</p>}
                </form>
              </div>
            )}

            {/* TAB 4: PLAYBACK, EPG & PLAYLISTS */}
            {tab === 'playback' && (
              <div className="space-y-5">
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-4">
                  <h3 className="font-display text-sm font-bold text-white">
                    Startup &amp; Playback Preferences
                  </h3>

                  <label className="flex items-center justify-between gap-4 text-xs cursor-pointer">
                    <div>
                      <div className="font-semibold text-white">Auto-Resume Last Channel</div>
                      <div className="text-slate-400">
                        Automatically reopen the last watched channel on app launch.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={userState.settings.autoResumeLastChannel}
                      onChange={(e) =>
                        onUpdateState((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            autoResumeLastChannel: e.target.checked,
                          },
                        }))
                      }
                      className="w-4 h-4 accent-cyan-400"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 text-xs cursor-pointer">
                    <div>
                      <div className="font-semibold text-white">
                        Use Server Stream Relay Proxy
                      </div>
                      <div className="text-slate-400">
                        Relays non-CORS and custom User-Agent M3U8 streams safely for uninterrupted playback.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={userState.settings.preferProxyPlayback}
                      onChange={(e) =>
                        onUpdateState((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            preferProxyPlayback: e.target.checked,
                          },
                        }))
                      }
                      className="w-4 h-4 accent-cyan-400"
                    />
                  </label>

                  <div className="pt-2 border-t border-slate-800">
                    <label className="block text-xs font-semibold text-white mb-1.5">
                      Default Startup Channel (when Auto-Resume is off)
                    </label>
                    <select
                      value={userState.settings.defaultStartupChannelId || ''}
                      onChange={(e) =>
                        onUpdateState((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            defaultStartupChannelId: e.target.value || null,
                          },
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-xs text-white"
                    >
                      <option value="">First Available Verified Hindi Channel</option>
                      {channels.slice(0, 150).map((c) => (
                        <option key={c.id} value={c.id}>
                          CH {formatChannelNumber(c.channelNumber)} — {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* EPG Configuration */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold text-white">
                    XMLTV EPG Configuration
                  </h3>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={epgInput}
                      onChange={(e) => setEpgInput(e.target.value)}
                      placeholder="https://.../guide.xml.gz"
                      className="flex-1 px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-xs text-white"
                    />
                    <button
                      onClick={async () => {
                        onUpdateState((prev) => ({
                          ...prev,
                          settings: { ...prev.settings, epgUrl: epgInput.trim() },
                        }));
                        await onReloadEpg(epgInput.trim());
                      }}
                      className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                    >
                      Save &amp; Load EPG
                    </button>
                  </div>
                </div>

                {/* Custom Playlist URLs */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white">
                      Additional M3U Playlist Sources
                    </h3>
                    <p className="text-xs text-slate-400">
                      Primary source is locked to kananinirav/Indian-IPTV-App (streams.csv). Add optional authorised M3U URLs below.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={customPlName}
                      onChange={(e) => setCustomPlName(e.target.value)}
                      placeholder="Playlist Name"
                      className="sm:col-span-4 px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-xs text-white"
                    />
                    <input
                      type="url"
                      value={customPlUrl}
                      onChange={(e) => setCustomPlUrl(e.target.value)}
                      placeholder="https://example.com/playlist.m3u"
                      className="sm:col-span-6 px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 text-xs text-white"
                    />
                    <button
                      onClick={() => {
                        if (!customPlName.trim() || !customPlUrl.trim()) return;
                        const item: CustomPlaylistSource = {
                          id: `pl-${Date.now()}`,
                          name: customPlName.trim(),
                          url: customPlUrl.trim(),
                          enabled: true,
                        };
                        onUpdateState((prev) => ({
                          ...prev,
                          customPlaylists: [...prev.customPlaylists, item],
                        }));
                        setCustomPlName('');
                        setCustomPlUrl('');
                      }}
                      className="sm:col-span-2 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                    >
                      Add
                    </button>
                  </div>

                  {userState.customPlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#071022] border border-slate-800 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white">{pl.name}</div>
                        <div className="text-slate-400 truncate">{pl.url}</div>
                      </div>
                      <button
                        onClick={() =>
                          onUpdateState((prev) => ({
                            ...prev,
                            customPlaylists: prev.customPlaylists.filter((p) => p.id !== pl.id),
                          }))
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Cache Management */}
                <div className="flex items-center justify-between rounded-xl bg-[#0B1730] border border-slate-800 p-4 text-xs">
                  <div>
                    <div className="font-semibold text-white">Local Channel Cache</div>
                    <div className="text-slate-400">
                      Clear locally cached channel metadata and force a fresh fetch on next load.
                    </div>
                  </div>
                  <button
                    onClick={onClearCache}
                    className="px-4 py-2 rounded-lg bg-[#14274E] hover:bg-rose-500/20 border border-slate-700 hover:border-rose-400/40 text-slate-200 font-semibold"
                  >
                    Clear Cache
                  </button>
                </div>
              </div>
            )}

            {/* TAB 5: BACKUP & RESTORE */}
            {tab === 'backup' && (
              <div className="space-y-5">
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-white">
                    Export KP IPTV Configuration Backup
                  </h3>
                  <p className="text-xs text-slate-400">
                    Exports your custom channel numbers, categories, favourite groups, locked channel IDs, recent history, and settings as JSON. Parental PIN hashes and private credentials are excluded.
                  </p>
                  <button
                    onClick={handleExportBackup}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                  >
                    <Download className="w-4 h-4" />
                    Download JSON Backup
                  </button>
                </div>

                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-5 space-y-4">
                  <h3 className="font-display text-base font-bold text-white">
                    Import &amp; Restore Backup
                  </h3>
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14274E] hover:bg-[#1C366B] border border-cyan-400/30 text-xs font-semibold text-cyan-200 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    Select Backup JSON File
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleBackupFileSelected}
                      className="hidden"
                    />
                  </label>

                  {backupMsg && (
                    <p className="text-xs text-cyan-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {backupMsg}
                    </p>
                  )}

                  {pendingBackup && (
                    <div className="p-4 rounded-lg bg-[#071022] border border-cyan-500/30 space-y-3 text-xs">
                      <div className="font-bold text-white">Backup Preview (Schema v{pendingBackup.schemaVersion})</div>
                      <div className="grid grid-cols-2 gap-2 text-slate-300">
                        <div>Exported: {new Date(pendingBackup.exportedAt).toLocaleString()}</div>
                        <div>Number Overrides: {Object.keys(pendingBackup.channelNumberOverrides).length}</div>
                        <div>Favourite Groups: {pendingBackup.favouriteGroups.length}</div>
                        <div>Locked Channels: {pendingBackup.lockedChannelIds.length}</div>
                      </div>
                      <div className="flex items-center gap-2 pt-2">
                        <button
                          onClick={handleConfirmRestore}
                          className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
                        >
                          Confirm Overwrite &amp; Restore
                        </button>
                        <button
                          onClick={() => setPendingBackup(null)}
                          className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: SLEEP TIMER */}
            {tab === 'sleep' && (
              <div className="space-y-5">
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display text-base font-bold text-white">
                        Television Sleep Timer
                      </h3>
                      <p className="text-xs text-slate-400">
                        Stops live playback and enters Standby cleanly when the countdown finishes.
                      </p>
                    </div>
                    {sleepRemainingSec !== null && (
                      <div className="font-mono-tabular text-sm font-bold text-amber-300">
                        {Math.floor(sleepRemainingSec / 60)}:
                        {String(sleepRemainingSec % 60).padStart(2, '0')} left
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[15, 30, 45, 60, 90, 120].map((min) => (
                      <button
                        key={min}
                        onClick={() => onSetSleepTimer(min)}
                        className="py-2.5 rounded-lg bg-[#071022] hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400/50 text-xs font-semibold text-white transition-colors"
                      >
                        {min} Minutes
                      </button>
                    ))}
                    <button
                      onClick={() => onSetSleepTimer(null)}
                      className="py-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-semibold text-rose-200"
                    >
                      Timer Off
                    </button>
                  </div>

                  <div className="pt-3 border-t border-slate-800 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={480}
                      value={customSleepMin}
                      onChange={(e) => setCustomSleepMin(e.target.value)}
                      className="w-24 px-3 py-2 rounded-lg bg-[#071022] border border-slate-700 font-mono-tabular text-xs text-white"
                    />
                    <button
                      onClick={() => {
                        const mins = parseInt(customSleepMin, 10);
                        if (mins > 0 && mins <= 480) onSetSleepTimer(mins);
                      }}
                      className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                    >
                      Set Custom Minutes
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 7: ABOUT, APK EXPORT & TV SIDELOAD CENTER */}
            {tab === 'about' && (
              <div className="space-y-5">
                {/* Summary Banner */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <Tv className="w-4 h-4 text-cyan-400" />
                      KP IPTV — Android 9+ TV APK Export &amp; Sideload Center
                    </h3>
                    <span className="font-mono-tabular text-[11px] text-cyan-300">
                      com.kp.iptv · API 28+ · 16:9 Landscape
                    </span>
                  </div>
                  <p className="text-slate-300">
                    Because this web preview container runs on Node.js without Flutter or Android SDK locally, you can compile the universal debug-signed release APK (<span className="font-mono-tabular text-cyan-300">KP-IPTV-android9-tv.apk</span>) automatically in GitHub Actions or locally with the downloadable one-click bundle below.
                  </p>
                </div>

                {/* Option A & Option B Build Paths */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Option A: Cloud GitHub Actions APK Build */}
                  <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-5 flex flex-col justify-between gap-4 text-xs">
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 text-cyan-300 font-semibold uppercase tracking-wider text-[11px]">
                        <GitBranch className="w-4 h-4" />
                        Option A · Cloud GitHub APK Build
                      </div>
                      <h4 className="font-display text-sm font-bold text-white">
                        Automatic GitHub Actions Compiler
                      </h4>
                      <p className="text-slate-400 leading-relaxed">
                        Pushing this workspace to GitHub automatically runs <span className="font-mono-tabular text-slate-200">.github/workflows/build-kp-iptv-apk.yml</span> (Java 17 + Flutter 3.27.4) and publishes the ready-to-install APK.
                      </p>
                      <ul className="space-y-1.5 text-slate-300 pt-1">
                        <li className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>Use the <strong className="text-white">GitHub</strong> button in chat or top bar to push all files to your repository.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>After ~2 min in GitHub <strong className="text-white">Actions</strong>, download <span className="font-mono-tabular text-cyan-300">apk/KP-IPTV-android9-tv.apk</span> directly from your repo, <strong className="text-white">Releases</strong>, or <strong className="text-white">Artifacts</strong>.</span>
                        </li>
                      </ul>
                    </div>
                    <div className="pt-3 border-t border-slate-800/80 font-mono-tabular text-[11px] text-slate-400">
                      Workflow: build-kp-iptv-apk.yml · Target: Universal Release APK
                    </div>
                  </div>

                  {/* Option B: Downloadable Local Build Bundle */}
                  <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-5 flex flex-col justify-between gap-4 text-xs">
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 text-cyan-300 font-semibold uppercase tracking-wider text-[11px]">
                        <Download className="w-4 h-4" />
                        Option B · Offline Build Bundle (.zip)
                      </div>
                      <h4 className="font-display text-sm font-bold text-white">
                        One-Click Local Android TV Package
                      </h4>
                      <p className="text-slate-400 leading-relaxed">
                        Downloads the complete upgraded Flutter &amp; Android TV project with <span className="font-mono-tabular text-slate-200">build_apk.bat</span> (Windows) and <span className="font-mono-tabular text-slate-200">build_apk.sh</span> (macOS/Linux).
                      </p>
                    </div>

                    <div className="space-y-2">
                      {zipError && (
                        <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-400/30 text-rose-200 text-[11px]">
                          {zipError}
                        </div>
                      )}
                      <button
                        disabled={downloadingZip}
                        onClick={async () => {
                          setZipError('');
                          setDownloadingZip(true);
                          try {
                            const res = await fetch('/api/download-flutter-bundle.zip');
                            if (!res.ok) {
                              throw new Error(`Server returned HTTP ${res.status}`);
                            }
                            const blob = await res.blob();
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = 'kp-iptv-android9-tv-source.zip';
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            URL.revokeObjectURL(url);
                          } catch (err) {
                            setZipError(
                              err instanceof Error
                                ? `Download failed: ${err.message}`
                                : 'Failed to download Android TV ZIP bundle.'
                            );
                          } finally {
                            setDownloadingZip(false);
                          }
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-xs transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        {downloadingZip
                          ? 'Packaging Android TV Bundle...'
                          : 'Download Android TV Project (.zip)'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Interactive ADB TV Sideload Helper */}
                <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                        <Terminal className="w-4 h-4 text-cyan-400" />
                        ADB Smart TV Sideload Helper
                      </h4>
                      <p className="text-slate-400 mt-0.5">
                        Enable <strong className="text-slate-200">USB / Network Debugging</strong> under Android TV Developer Options, enter your TV&apos;s IP address, and run these commands:
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="tv-ip-input" className="text-[11px] font-semibold text-slate-400">
                        TV IP:
                      </label>
                      <input
                        id="tv-ip-input"
                        type="text"
                        value={tvIpAddress}
                        onChange={(e) => setTvIpAddress(e.target.value.replace(/[^0-9.]/g, ''))}
                        placeholder="192.168.1.50"
                        className="w-36 px-3 py-1.5 rounded-lg bg-[#050C1B] border border-slate-700 font-mono-tabular text-xs text-cyan-300 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {(() => {
                    const cleanIp = tvIpAddress.trim() || '192.168.1.50';
                    const commands = [
                      {
                        id: 'connect',
                        label: '1. Connect to Android TV',
                        cmd: `adb connect ${cleanIp}:5555`,
                      },
                      {
                        id: 'install',
                        label: '2. Install Universal APK',
                        cmd: 'adb install -r KP-IPTV-android9-tv.apk',
                      },
                    ];
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {commands.map((item) => {
                          const isCopied = copiedCmd === item.id;
                          return (
                            <div
                              key={item.id}
                              className="rounded-lg bg-[#050C1B] border border-slate-800 p-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                                  {item.label}
                                </div>
                                <code className="font-mono-tabular text-xs text-cyan-200 break-all">
                                  {item.cmd}
                                </code>
                              </div>
                              <button
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(item.cmd);
                                    setCopiedCmd(item.id);
                                    setTimeout(() => setCopiedCmd(null), 2000);
                                  } catch {
                                    // ignore clipboard error in restricted frames
                                  }
                                }}
                                className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#112244] hover:bg-cyan-500 hover:text-slate-950 text-cyan-300 font-semibold text-[11px] transition-colors"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {flutterFiles.length > 0 && (
                  <div className="rounded-xl bg-[#0B1730] border border-slate-800 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 text-xs font-bold text-white">
                      <span className="flex items-center gap-2">
                        <Code2 className="w-4 h-4 text-cyan-400" />
                        Upgraded Flutter &amp; Android 9 TV Source Files (<span className="font-mono-tabular text-cyan-300">kp_iptv_flutter/</span>)
                      </span>
                      <span className="font-mono-tabular text-[11px] font-normal text-slate-400">
                        {flutterFiles.length} files
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-12 h-72">
                      <div className="md:col-span-5 border-r border-slate-800 overflow-y-auto p-2 space-y-1">
                        {flutterFiles.map((f) => (
                          <button
                            key={f}
                            onClick={() => loadFlutterFile(f)}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-[11px] font-mono-tabular truncate ${
                              selectedFlutterFile === f
                                ? 'bg-cyan-500/15 text-cyan-300'
                                : 'text-slate-300 hover:bg-slate-800/70'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      <pre className="md:col-span-7 p-3 text-[11px] font-mono-tabular text-slate-200 overflow-auto bg-[#050C1B] m-0">
                        {flutterFileContent || 'Select a file on the left to inspect the upgraded Flutter/Android TV source code.'}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
