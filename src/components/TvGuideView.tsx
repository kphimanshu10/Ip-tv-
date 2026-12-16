import React, { useMemo, useState } from 'react';
import { CalendarClock, Lock, Search, X } from 'lucide-react';
import type { Channel, DthCategory, EpgProgramme } from '../types/iptv';
import { DTH_CATEGORIES } from '../types/iptv';
import { formatChannelNumber } from '../utils/storage';
import { ChannelLogo } from './ChannelLogo';

interface TvGuideViewProps {
  isOpen: boolean;
  channels: Channel[];
  currentChannel: Channel | null;
  lockedChannelIds: string[];
  lockedCategories: DthCategory[];
  hiddenCategories: DthCategory[];
  programmesByChannel: Record<string, EpgProgramme[]>;
  epgUrl: string;
  onTuneChannel: (ch: Channel) => void;
  onClose: () => void;
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const TvGuideView: React.FC<TvGuideViewProps> = ({
  isOpen,
  channels,
  currentChannel,
  lockedChannelIds,
  lockedCategories,
  hiddenCategories,
  programmesByChannel,
  epgUrl,
  onTuneChannel,
  onClose,
}) => {
  const [selectedCat, setSelectedCat] = useState<'ALL' | DthCategory>('ALL');
  const [query, setQuery] = useState('');

  const lockedSet = useMemo(() => new Set(lockedChannelIds), [lockedChannelIds]);
  const lockedCatSet = useMemo(() => new Set(lockedCategories), [lockedCategories]);
  const hiddenCatSet = useMemo(() => new Set(hiddenCategories), [hiddenCategories]);

  const availableCategories = useMemo(
    () =>
      DTH_CATEGORIES.filter(
        (cat) => !hiddenCatSet.has(cat) && channels.some((c) => c.category === cat)
      ),
    [channels, hiddenCatSet]
  );

  const visibleChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return channels.filter((c) => {
      if (hiddenCatSet.has(c.category)) return false;
      if (selectedCat !== 'ALL' && c.category !== selectedCat) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        formatChannelNumber(c.channelNumber).includes(q)
      );
    });
  }, [channels, selectedCat, query, hiddenCatSet]);

  if (!isOpen) return null;

  const now = Date.now();
  const hasAnyXmltv = Object.keys(programmesByChannel).length > 0;

  return (
    <div className="fixed inset-0 z-40 bg-[#050A14]/96 backdrop-blur-md flex flex-col p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center">
            <CalendarClock className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-white">TV Guide (EPG)</h2>
            <p className="text-xs text-slate-400">
              {hasAnyXmltv
                ? `XMLTV Schedule Loaded · ${visibleChannels.length} Verified Hindi Channels`
                : `Live Broadcast Slots (${epgUrl ? 'XMLTV returned no regional Hindi listings' : 'No XMLTV URL configured'}) · ${visibleChannels.length} Channels`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#09142B] border border-slate-700/80">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search guide..."
              className="bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none w-44"
            />
          </div>
          <button
            onClick={onClose}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F1E3B] hover:bg-[#172C54] border border-slate-700 text-xs font-semibold text-slate-200"
          >
            <X className="w-4 h-4 text-cyan-400" />
            Close Guide
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto py-3 shrink-0">
        <button
          onClick={() => setSelectedCat('ALL')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            selectedCat === 'ALL'
              ? 'bg-cyan-500 text-slate-950'
              : 'bg-[#0B1730] text-slate-300 hover:bg-[#132447] border border-slate-800'
          }`}
        >
          All Categories
        </button>
        {availableCategories.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCat(cat)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedCat === cat
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-[#0B1730] text-slate-300 hover:bg-[#132447] border border-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* EPG Schedule Table */}
      <div className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-slate-800 bg-[#081226]/90 divide-y divide-slate-800/60">
        {visibleChannels.map((ch) => {
          const isLocked = lockedSet.has(ch.id) || lockedCatSet.has(ch.category);
          const isCurrent = currentChannel?.id === ch.id;
          const progs = programmesByChannel[ch.tvgId] || [];
          const currentProg = progs.find((p) => p.start <= now && p.stop >= now) || progs[0];
          const nextProg = currentProg
            ? progs.find((p) => p.start >= currentProg.stop)
            : undefined;

          const progressPct =
            currentProg && currentProg.stop > currentProg.start
              ? Math.min(
                  100,
                  Math.max(
                    0,
                    ((now - currentProg.start) / (currentProg.stop - currentProg.start)) * 100
                  )
                )
              : 50;

          return (
            <div
              key={ch.id}
              onClick={() => onTuneChannel(ch)}
              className={`grid grid-cols-1 md:grid-cols-12 gap-4 items-center px-4 py-3 cursor-pointer transition-colors ${
                isCurrent ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'
              }`}
            >
              {/* Channel Number, Logo, Name */}
              <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                <span className="font-mono-tabular text-sm font-bold text-cyan-300 w-11 shrink-0">
                  {formatChannelNumber(ch.channelNumber)}
                </span>
                <ChannelLogo src={ch.logoUrl} name={ch.name} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white truncate">{ch.name}</span>
                    {isLocked && <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                  </div>
                  <div className="text-xs text-slate-400">
                    {ch.category} · {ch.format || ch.streamType}
                  </div>
                </div>
              </div>

              {/* Current Programme + Progress */}
              <div className="md:col-span-4 min-w-0">
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <span className="font-medium text-white truncate">
                    {isLocked
                      ? 'Locked Channel (PIN Required)'
                      : currentProg?.title || `${ch.name} — Live Broadcast`}
                  </span>
                  <span className="font-mono-tabular text-slate-400 shrink-0">
                    {currentProg
                      ? `${formatTime(currentProg.start)}–${formatTime(currentProg.stop)}`
                      : 'LIVE 24×7'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 rounded-full"
                    style={{ width: `${isLocked ? 0 : progressPct}%` }}
                  />
                </div>
              </div>

              {/* Next Programme */}
              <div className="md:col-span-4 flex items-center justify-between gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Up Next</div>
                  <div className="text-xs text-slate-200 truncate">
                    {isLocked
                      ? 'Restricted'
                      : nextProg
                        ? `${nextProg.title} (${formatTime(nextProg.start)})`
                        : 'Scheduled Live Programming'}
                  </div>
                </div>
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-md bg-[#112244] hover:bg-cyan-500 hover:text-slate-950 text-cyan-300 text-xs font-semibold shrink-0 transition-colors"
                >
                  {isCurrent ? 'Watching' : 'Tune'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
