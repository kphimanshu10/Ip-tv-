import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import type {
  Channel,
  PlayerDiagnostics,
  StreamProbeResult,
} from '../types/iptv';
import { formatChannelNumber } from '../utils/storage';

interface DiagnosticsModalProps {
  isOpen: boolean;
  currentChannel: Channel | null;
  channels: Channel[];
  diagnostics: PlayerDiagnostics;
  probeResults: Record<string, StreamProbeResult>;
  onProbeChannel: (ch: Channel) => Promise<void>;
  onProbeBatch: (list: Channel[]) => Promise<void>;
  onRetryStream: () => void;
  onRefreshPlaylist: () => Promise<void>;
  onClose: () => void;
}

export const DiagnosticsModal: React.FC<DiagnosticsModalProps> = ({
  isOpen,
  currentChannel,
  channels,
  diagnostics,
  probeResults,
  onProbeChannel,
  onProbeBatch,
  onRetryStream,
  onRefreshPlaylist,
  onClose,
}) => {
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [netLatencyMs, setNetLatencyMs] = useState<number | null>(null);
  const [connectionType, setConnectionType] = useState<string>('Ethernet / Wi-Fi');
  const [testingCurrent, setTestingCurrent] = useState(false);
  const [batchScanning, setBatchScanning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const measureNetwork = async () => {
    setOnline(navigator.onLine);
    const nav = navigator as Navigator & {
      connection?: { effectiveType?: string; type?: string };
    };
    if (nav.connection) {
      setConnectionType(
        [nav.connection.type, nav.connection.effectiveType].filter(Boolean).join(' · ') ||
          'Network Active'
      );
    }
    const start = performance.now();
    try {
      await fetch('/api/health', { cache: 'no-store' });
      setNetLatencyMs(Math.round(performance.now() - start));
    } catch {
      setNetLatencyMs(null);
    }
  };

  useEffect(() => {
    if (isOpen) {
      measureNetwork();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const probedList = Object.values(probeResults);
  const playableList = probedList.filter((r) => r.status === 'playable');
  const tempOfflineList = probedList.filter((r) => r.status === 'temp_offline');
  const unsupportedList = probedList.filter((r) => r.status === 'unsupported');

  const currentProbe = currentChannel ? probeResults[currentChannel.id] : undefined;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-6">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-xl bg-[#071124] border border-cyan-500/30 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <Activity className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Internet &amp; Stream Health Monitor
              </h2>
              <p className="text-xs text-slate-400">
                Real-time playback telemetry, decoder info, and stream availability diagnostics
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close Stream Health"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Internet & Stream Summary Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Internet Status */}
            <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">INTERNET CONNECTION</span>
                <button
                  onClick={measureNetwork}
                  className="text-xs text-cyan-400 hover:text-cyan-300 font-medium"
                >
                  Ping Again
                </button>
              </div>

              <div className="flex items-center gap-3">
                {online ? (
                  <Wifi className="w-6 h-6 text-emerald-400 shrink-0" />
                ) : (
                  <WifiOff className="w-6 h-6 text-rose-400 shrink-0" />
                )}
                <div>
                  <div className="text-base font-bold text-white">
                    {online ? 'Connected' : 'Disconnected'}
                  </div>
                  <div className="text-xs text-slate-400">
                    {connectionType} · Response:{' '}
                    <span className="font-mono-tabular text-cyan-300">
                      {netLatencyMs !== null ? `${netLatencyMs} ms` : 'Unavailable'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Stream State */}
            <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">LIVE STREAM STATE</span>
                <span className="font-mono-tabular text-xs text-cyan-300">
                  {diagnostics.usingProxy ? 'Relay Proxy Active' : 'Direct Stream'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-base font-bold text-white capitalize">
                    {diagnostics.playbackState}
                  </div>
                  <div className="text-xs text-slate-400 truncate max-w-xs">
                    {currentChannel
                      ? `CH ${formatChannelNumber(currentChannel.channelNumber)} · ${currentChannel.name}`
                      : 'No channel active'}
                  </div>
                </div>
                <button
                  onClick={onRetryStream}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14274E] hover:bg-[#1C366B] border border-cyan-400/30 text-xs font-semibold text-cyan-200 shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Stream
                </button>
              </div>
            </div>
          </div>

          {/* Player Diagnostics Table */}
          <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-sm font-bold text-white">Player &amp; Decoder Diagnostics</h3>
              <div className="flex flex-wrap items-center gap-2">
                {currentChannel && (
                  <button
                    disabled={testingCurrent}
                    onClick={async () => {
                      setTestingCurrent(true);
                      await onProbeChannel(currentChannel);
                      setTestingCurrent(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition-colors"
                  >
                    {testingCurrent ? 'Testing Stream...' : 'Test Selected Stream'}
                  </button>
                )}
                <button
                  disabled={refreshing}
                  onClick={async () => {
                    setRefreshing(true);
                    await onRefreshPlaylist();
                    setRefreshing(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#122447] hover:bg-[#19305C] border border-slate-700 text-xs font-semibold text-slate-200 disabled:opacity-50"
                >
                  {refreshing ? 'Refreshing...' : 'Refresh Playlist'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-400 mb-0.5">Selected Channel</div>
                <div className="text-white font-semibold truncate">{diagnostics.channelName}</div>
              </div>
              <div>
                <div className="text-slate-400 mb-0.5">Stream Type</div>
                <div className="font-mono-tabular text-cyan-300 font-semibold">
                  {diagnostics.streamType}
                </div>
              </div>
              <div>
                <div className="text-slate-400 mb-0.5">Video Resolution</div>
                <div className="font-mono-tabular text-white font-semibold">
                  {diagnostics.resolution !== '-'
                    ? diagnostics.resolution
                    : currentProbe?.resolution || 'Auto'}
                </div>
              </div>
              <div>
                <div className="text-slate-400 mb-0.5">Bitrate / Latency</div>
                <div className="font-mono-tabular text-white font-semibold">
                  {diagnostics.bitrateKbps ? `${diagnostics.bitrateKbps} kbps` : '-'}
                  {currentProbe ? ` · ${currentProbe.latencyMs}ms` : ''}
                </div>
              </div>
              <div>
                <div className="text-slate-400 mb-0.5">Video Codec</div>
                <div className="font-mono-tabular text-slate-200">{diagnostics.videoCodec}</div>
              </div>
              <div>
                <div className="text-slate-400 mb-0.5">Audio Codec</div>
                <div className="font-mono-tabular text-slate-200">{diagnostics.audioCodec}</div>
              </div>
              <div>
                <div className="text-slate-400 mb-0.5">Buffering Duration</div>
                <div className="font-mono-tabular text-slate-200">
                  {diagnostics.bufferingDurationMs} ms
                </div>
              </div>
              <div>
                <div className="text-slate-400 mb-0.5">Playback Error</div>
                <div className="text-rose-300 truncate" title={diagnostics.lastError || 'None'}>
                  {diagnostics.lastError || 'None'}
                </div>
              </div>
            </div>

            {currentProbe && (
              <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-300">
                  Last Probe Result:{' '}
                  <strong className="text-cyan-300">{currentProbe.status.toUpperCase()}</strong>
                  {currentProbe.httpStatus ? ` (HTTP ${currentProbe.httpStatus})` : ''}
                  {currentProbe.audioLanguages && currentProbe.audioLanguages.length > 0
                    ? ` · Audio langs: ${currentProbe.audioLanguages.join(', ')}`
                    : ''}
                </span>
                {currentProbe.error && (
                  <span className="text-amber-300">{currentProbe.error}</span>
                )}
              </div>
            )}
          </div>

          {/* Batch Stream Health Scanner */}
          <div className="rounded-xl bg-[#0B1730] border border-slate-800 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">Channel Availability Scanner</h3>
                <p className="text-xs text-slate-400">
                  Distinguishes temporary network timeouts (retryable) from permanently broken/unsupported streams.
                </p>
              </div>
              <button
                disabled={batchScanning}
                onClick={async () => {
                  setBatchScanning(true);
                  const untested = channels.filter((c) => !probeResults[c.id]).slice(0, 20);
                  await onProbeBatch(untested.length > 0 ? untested : channels.slice(0, 20));
                  setBatchScanning(false);
                }}
                className="px-4 py-2 rounded-lg bg-[#14274E] hover:bg-[#1C366B] border border-cyan-400/30 text-xs font-semibold text-cyan-200 disabled:opacity-50"
              >
                {batchScanning ? 'Scanning 20 Streams...' : 'Probe Next 20 Channels'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-[#071022] border border-slate-800 p-3 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="font-mono-tabular text-base font-bold text-white">
                    {playableList.length}
                  </div>
                  <div className="text-slate-400">Playable Verified</div>
                </div>
              </div>
              <div className="rounded-lg bg-[#071022] border border-slate-800 p-3 flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <div className="font-mono-tabular text-base font-bold text-white">
                    {tempOfflineList.length}
                  </div>
                  <div className="text-slate-400">Temporarily Offline</div>
                </div>
              </div>
              <div className="rounded-lg bg-[#071022] border border-slate-800 p-3 flex items-center gap-2.5">
                <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <div>
                  <div className="font-mono-tabular text-base font-bold text-white">
                    {unsupportedList.length}
                  </div>
                  <div className="text-slate-400">Unsupported / Dead</div>
                </div>
              </div>
            </div>

            {(tempOfflineList.length > 0 || unsupportedList.length > 0) && (
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/60 border border-slate-800 rounded-lg bg-[#071022]">
                {[...tempOfflineList, ...unsupportedList].map((item) => {
                  const ch = channels.find((c) => c.id === item.id);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-white">
                          {ch ? `${formatChannelNumber(ch.channelNumber)} · ${ch.name}` : item.id}
                        </span>
                        <span className="text-slate-400 ml-2">{item.error}</span>
                      </div>
                      <span
                        className={`font-semibold shrink-0 ${
                          item.status === 'temp_offline' ? 'text-amber-400' : 'text-rose-400'
                        }`}
                      >
                        {item.status === 'temp_offline' ? 'Retryable' : 'Unsupported'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
