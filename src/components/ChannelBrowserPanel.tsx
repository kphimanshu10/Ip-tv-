import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Search, Star, Tv, Unlock, X } from 'lucide-react';
import type {
  Channel,
  DthCategory,
  EpgProgramme,
  FavouriteGroup,
  PlayerDiagnostics,
} from '../types/iptv';
import { DTH_CATEGORIES } from '../types/iptv';
import { formatChannelNumber } from '../utils/storage';
import { ChannelLogo } from './ChannelLogo';

export type BrowserCategoryKey =
  | 'ALL'
  | 'RECENT'
  | `FAV:${string}`
  | DthCategory;

interface ChannelBrowserPanelProps {
  isOpen: boolean;
  channels: Channel[];
  currentChannel: Channel | null;
  highlightedChannel: Channel | null;
  selectedCategory: BrowserCategoryKey;
  searchQuery: string;
  favouriteGroups: FavouriteGroup[];
  recentChannelIds: string[];
  lockedChannelIds: string[];
  lockedCategories: DthCategory[];
  hiddenCategories: DthCategory[];
  programmesByChannel: Record<string, EpgProgramme[]>;
  diagnostics: PlayerDiagnostics;
  onSelectCategory: (cat: BrowserCategoryKey) => void;
  onSearchChange: (q: string) => void;
  onHighlightChannel: (ch: Channel) => void;
  onTuneChannel: (ch: Channel) => void;
  onToggleFavourite: (channelId: string) => void;
  onToggleLock: (channelId: string) => void;
  onClose: () => void;
}

export const ChannelBrowserPanel: React.FC<ChannelBrowserPanelProps> = ({
  isOpen,
  channels,
  currentChannel,
  highlightedChannel,
  selectedCategory,
  searchQuery,
  favouriteGroups,
  recentChannelIds,
  lockedChannelIds,
  lockedCategories,
  hiddenCategories,
  programmesByChannel,
  diagnostics,
  onSelectCategory,
  onSearchChange,
  onHighlightChannel,
  onTuneChannel,
  onToggleFavourite,
  onToggleLock,
  onClose,
}) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const catListRef = useRef<HTMLDivElement | null>(null);
  const navModeRef = useRef<'keyboard' | 'pointer'>('keyboard');
  const [focusPane, setFocusPane] = useState<'categories' | 'channels'>('channels');

  const allFavouriteIds = useMemo(() => {
    const set = new Set<string>();
    for (const g of favouriteGroups) {
      for (const id of g.channelIds) set.add(id);
    }
    return set;
  }, [favouriteGroups]);

  const lockedSet = useMemo(() => new Set(lockedChannelIds), [lockedChannelIds]);
  const lockedCatSet = useMemo(() => new Set(lockedCategories), [lockedCategories]);
  const hiddenCatSet = useMemo(() => new Set(hiddenCategories), [hiddenCategories]);

  const categoryEntries = useMemo(() => {
    const items: Array<{ key: BrowserCategoryKey; label: string; count: number }> = [
      { key: 'ALL', label: 'Live TV (All)', count: channels.length },
    ];

    for (const cat of DTH_CATEGORIES) {
      if (hiddenCatSet.has(cat)) continue;
      const count = channels.filter((c) => c.category === cat).length;
      if (count > 0) {
        items.push({ key: cat, label: cat, count });
      }
    }

    for (const group of favouriteGroups) {
      const count = channels.filter((c) => group.channelIds.includes(c.id)).length;
      items.push({ key: `FAV:${group.id}`, label: `★ ${group.name}`, count });
    }

    if (recentChannelIds.length > 0) {
      items.push({
        key: 'RECENT',
        label: 'Recently Watched',
        count: recentChannelIds.filter((id) => channels.some((c) => c.id === id)).length,
      });
    }

    return items;
  }, [channels, favouriteGroups, recentChannelIds, hiddenCatSet]);

  const filteredChannels = useMemo(() => {
    let base: Channel[] = [];
    if (selectedCategory === 'ALL') {
      base = channels.filter((c) => !hiddenCatSet.has(c.category));
    } else if (selectedCategory === 'RECENT') {
      const byId = new Map(channels.map((c) => [c.id, c]));
      base = recentChannelIds
        .map((id) => byId.get(id))
        .filter((c): c is Channel => Boolean(c));
    } else if (selectedCategory.startsWith('FAV:')) {
      const groupId = selectedCategory.slice(4);
      const group = favouriteGroups.find((g) => g.id === groupId);
      const favSet = new Set(group?.channelIds || []);
      base = channels.filter((c) => favSet.has(c.id));
    } else {
      base = channels.filter((c) => c.category === selectedCategory);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        formatChannelNumber(c.channelNumber).includes(q) ||
        String(c.channelNumber).includes(q)
    );
  }, [channels, selectedCategory, searchQuery, favouriteGroups, recentChannelIds, hiddenCatSet]);

  // Reset scroll to top & highlight when switching categories
  useEffect(() => {
    if (!isOpen) return;
    navModeRef.current = 'keyboard';
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }
  }, [isOpen, selectedCategory]);

  // Keep a valid highlighted channel whenever filtered list changes
  useEffect(() => {
    if (!isOpen || filteredChannels.length === 0) return;
    if (!highlightedChannel || !filteredChannels.some((c) => c.id === highlightedChannel.id)) {
      const matchCurrent = currentChannel
        ? filteredChannels.find((c) => c.id === currentChannel.id)
        : undefined;
      onHighlightChannel(matchCurrent || filteredChannels[0]);
    }
  }, [isOpen, filteredChannels, highlightedChannel, currentChannel, onHighlightChannel]);

  // Scroll highlighted channel or selected category into view ONLY during D-pad/keyboard navigation
  useEffect(() => {
    if (!isOpen || !highlightedChannel || !listRef.current) return;
    if (navModeRef.current !== 'keyboard') return;
    const el = listRef.current.querySelector(`[data-ch-id="${CSS.escape(highlightedChannel.id)}"]`);
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, highlightedChannel]);

  useEffect(() => {
    if (!isOpen || !catListRef.current) return;
    if (navModeRef.current !== 'keyboard') return;
    const el = catListRef.current.querySelector(
      `[data-cat-key="${CSS.escape(selectedCategory)}"]`
    );
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, selectedCategory]);

  // Dedicated TV Remote D-Pad navigation inside ChannelBrowserPanel
  useEffect(() => {
    if (!isOpen) return;

    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'INPUT') {
        if (e.key === 'ArrowDown' || e.key === 'Enter') {
          e.preventDefault();
          target.blur();
          navModeRef.current = 'keyboard';
          setFocusPane('channels');
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        if (target && target.tagName === 'BUTTON') target.blur();
        navModeRef.current = 'keyboard';
        setFocusPane('categories');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        if (target && target.tagName === 'BUTTON') target.blur();
        navModeRef.current = 'keyboard';
        setFocusPane('channels');
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (target && target.tagName === 'BUTTON') target.blur();
        navModeRef.current = 'keyboard';
        const delta = e.key === 'ArrowUp' ? -1 : 1;

        if (focusPane === 'categories') {
          if (categoryEntries.length === 0) return;
          const idx = categoryEntries.findIndex((c) => c.key === selectedCategory);
          const nextIdx =
            idx === -1
              ? 0
              : (idx + delta + categoryEntries.length) % categoryEntries.length;
          onSelectCategory(categoryEntries[nextIdx].key);
        } else {
          if (filteredChannels.length === 0) return;
          const idx = filteredChannels.findIndex((c) => c.id === highlightedChannel?.id);
          const nextIdx =
            idx === -1
              ? 0
              : (idx + delta + filteredChannels.length) % filteredChannels.length;
          onHighlightChannel(filteredChannels[nextIdx]);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (target && target.tagName === 'BUTTON') target.blur();
        navModeRef.current = 'keyboard';
        if (focusPane === 'categories') {
          setFocusPane('channels');
        } else if (highlightedChannel) {
          onTuneChannel(highlightedChannel);
        }
      } else if (e.key.toLowerCase() === 'f' && highlightedChannel) {
        e.preventDefault();
        e.stopPropagation();
        onToggleFavourite(highlightedChannel.id);
      } else if (e.key.toLowerCase() === 'k' && highlightedChannel) {
        e.preventDefault();
        e.stopPropagation();
        onToggleLock(highlightedChannel.id);
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [
    isOpen,
    focusPane,
    categoryEntries,
    selectedCategory,
    filteredChannels,
    highlightedChannel,
    onSelectCategory,
    onHighlightChannel,
    onTuneChannel,
    onToggleFavourite,
    onToggleLock,
  ]);

  if (!isOpen) return null;

  const previewInfoChannel = highlightedChannel || currentChannel;
  const previewIsLocked = previewInfoChannel
    ? lockedSet.has(previewInfoChannel.id) || lockedCatSet.has(previewInfoChannel.category)
    : false;

  const nowMs = Date.now();
  const progs = previewInfoChannel?.tvgId
    ? programmesByChannel[previewInfoChannel.tvgId] || []
    : [];
  const currentProg = progs.find((p) => p.start <= nowMs && p.stop >= nowMs) || progs[0];
  const nextProg = currentProg
    ? progs.find((p) => p.start >= currentProg.stop)
    : undefined;

  return (
    <div className="fixed inset-0 z-30 bg-[#050A14]/94 backdrop-blur-md flex flex-col p-6 md:p-9">
      {/* Top Panel Header */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-3.5">
          <img
            src="/src/assets/images/kp_iptv_logo_1797417426824.jpg"
            alt="KP IPTV"
            className="w-10 h-10 rounded-lg border border-cyan-400/30"
          />
          <div>
            <h2 className="font-display text-xl font-bold text-white leading-tight">
              DTH Channel Guide &amp; Browser
            </h2>
            <p className="text-xs text-slate-300">
              {channels.length} Verified Hindi Channels · D-Pad ↑↓ Move · ←→ Switch Column · OK Tune · F Fav · BACK Exit
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F1E3B] hover:bg-[#172C54] border border-slate-700 text-xs font-semibold text-slate-100 transition-colors focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <X className="w-4 h-4 text-cyan-400" />
          Back to Full Screen (BACK)
        </button>
      </div>

      {/* 3-Column DTH Browsing Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4">
        {/* LEFT PANEL: Categories */}
        <aside
          className={`lg:col-span-3 bg-[#081226]/95 rounded-xl flex flex-col min-h-0 overflow-hidden transition-colors border ${
            focusPane === 'categories'
              ? 'border-cyan-400 ring-2 ring-cyan-400/35'
              : 'border-slate-800'
          }`}
        >
          <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between text-xs font-semibold text-slate-300">
            <span>Categories</span>
            {focusPane === 'categories' && (
              <span className="text-cyan-400 font-mono-tabular">ACTIVE</span>
            )}
          </div>
          <div ref={catListRef} className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {categoryEntries.map((item) => {
              const active = selectedCategory === item.key;
              return (
                <button
                  type="button"
                  key={item.key}
                  data-cat-key={item.key}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    navModeRef.current = 'pointer';
                    onSelectCategory(item.key);
                    setFocusPane('channels');
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-lg text-base transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? focusPane === 'categories'
                        ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                        : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 font-semibold'
                      : 'text-slate-200 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span
                    className={`font-mono-tabular text-xs ml-2 shrink-0 ${
                      active && focusPane === 'categories' ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* CENTRE PANEL: Ordered Channel List */}
        <section
          className={`lg:col-span-5 bg-[#081226]/95 rounded-xl flex flex-col min-h-0 overflow-hidden transition-colors border ${
            focusPane === 'channels'
              ? 'border-cyan-400 ring-2 ring-cyan-400/35'
              : 'border-slate-800'
          }`}
        >
          <div className="p-3 border-b border-slate-800/90 flex items-center gap-2.5 shrink-0">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search channel name or number..."
              className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="text-xs text-slate-300 hover:text-white px-2.5 py-1 rounded bg-slate-800"
              >
                Clear
              </button>
            )}
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-slate-800/50">
            {filteredChannels.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No verified Hindi channels match this filter.
              </div>
            ) : (
              filteredChannels.map((ch) => {
                const isPlaying = currentChannel?.id === ch.id;
                const isHighlighted = highlightedChannel?.id === ch.id;
                const isFav = allFavouriteIds.has(ch.id);
                const isChLocked = lockedSet.has(ch.id) || lockedCatSet.has(ch.category);

                return (
                  <div
                    key={ch.id}
                    data-ch-id={ch.id}
                    onMouseMove={() => {
                      navModeRef.current = 'pointer';
                    }}
                    onMouseEnter={() => {
                      navModeRef.current = 'pointer';
                      if (focusPane !== 'channels') setFocusPane('channels');
                      if (highlightedChannel?.id !== ch.id) onHighlightChannel(ch);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      navModeRef.current = 'pointer';
                      onHighlightChannel(ch);
                      if (currentChannel?.id === ch.id) {
                        onClose();
                      } else {
                        onTuneChannel(ch);
                      }
                    }}
                    className={`flex items-center gap-3.5 px-4 py-3 cursor-pointer transition-colors ${
                      isHighlighted && focusPane === 'channels'
                        ? 'bg-cyan-500/25 ring-1 ring-inset ring-cyan-400'
                        : isPlaying
                          ? 'bg-blue-600/20'
                          : 'hover:bg-slate-800/50'
                    }`}
                  >
                    <span
                      className={`font-mono-tabular text-base font-bold w-12 shrink-0 ${
                        isPlaying || isHighlighted ? 'text-cyan-300' : 'text-slate-400'
                      }`}
                    >
                      {formatChannelNumber(ch.channelNumber)}
                    </span>

                    <ChannelLogo src={ch.logoUrl} name={ch.name} size="md" />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold text-white truncate">
                          {ch.name}
                        </span>
                        {isPlaying && (
                          <span className="text-xs font-semibold text-cyan-400 shrink-0">
                            · Playing
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 truncate">
                        {ch.category} · {ch.format || ch.streamType}
                      </p>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => onToggleFavourite(ch.id)}
                        className={`p-2 rounded-md transition-colors ${
                          isFav
                            ? 'text-amber-400 bg-amber-500/10'
                            : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800'
                        }`}
                        title={isFav ? 'Remove from Favourites (F)' : 'Add to Favourites (F)'}
                      >
                        <Star className={`w-4 h-4 ${isFav ? 'fill-amber-400' : ''}`} />
                      </button>
                      <button
                        onClick={() => onToggleLock(ch.id)}
                        className={`p-2 rounded-md transition-colors ${
                          isChLocked
                            ? 'text-rose-400 bg-rose-500/10'
                            : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800'
                        }`}
                        title={isChLocked ? 'Unlock Channel (K)' : 'Lock Channel with PIN (K)'}
                      >
                        {isChLocked ? (
                          <Lock className="w-4 h-4" />
                        ) : (
                          <Unlock className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT PANEL: Live Playing Preview Slot + Selected Channel Metadata */}
        <aside className="lg:col-span-4 flex flex-col gap-4 min-h-0">
          {/* Reserved 16:9 area where the persistent LiveTvPlayer docks seamlessly */}
          <div className="w-full aspect-video rounded-xl border border-cyan-500/35 bg-black/40 overflow-hidden relative shrink-0 pointer-events-none" />

          <div className="flex-1 bg-[#081226]/95 border border-slate-800 rounded-xl p-5 flex flex-col justify-between min-h-0 overflow-y-auto">
            {previewInfoChannel ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <ChannelLogo
                    src={previewInfoChannel.logoUrl}
                    name={previewInfoChannel.name}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono-tabular text-cyan-400">
                      CH {formatChannelNumber(previewInfoChannel.channelNumber)} ·{' '}
                      {previewInfoChannel.category}
                    </div>
                    <h3 className="font-display text-xl font-bold text-white truncate">
                      {previewInfoChannel.name}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {previewIsLocked
                        ? 'Parental Lock Active (PIN required to tune)'
                        : `${previewInfoChannel.format || previewInfoChannel.streamType} · Verified Hindi`}
                    </p>
                  </div>
                </div>

                {/* Now & Next Programme Info */}
                <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                  <div>
                    <div className="text-[11px] font-semibold text-cyan-400">NOW PLAYING</div>
                    <div className="text-sm font-medium text-white">
                      {previewIsLocked
                        ? 'Locked Programme'
                        : currentProg?.title || `${previewInfoChannel.name} Live Broadcast`}
                    </div>
                    {currentProg?.description && !previewIsLocked && (
                      <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">
                        {currentProg.description}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold text-slate-400">UP NEXT</div>
                    <div className="text-xs text-slate-300">
                      {previewIsLocked
                        ? 'PIN verification required'
                        : nextProg?.title || 'Continuous Live Programming'}
                    </div>
                  </div>
                </div>

                {/* Live Playing Status */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                  <span className="truncate">
                    Previewing Live: <strong className="text-slate-200">{currentChannel?.name || 'None'}</strong>
                  </span>
                  <span className="font-mono-tabular text-cyan-300 shrink-0">
                    {diagnostics.resolution !== '-' ? diagnostics.resolution : diagnostics.playbackState}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 text-sm">
                <Tv className="w-8 h-8 mb-2 opacity-60" />
                Select a channel to view details
              </div>
            )}

            {previewInfoChannel && previewInfoChannel.id !== currentChannel?.id && (
              <button
                onClick={() => onTuneChannel(previewInfoChannel)}
                className="mt-4 w-full py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-colors"
              >
                Tune to CH {formatChannelNumber(previewInfoChannel.channelNumber)} (OK)
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
