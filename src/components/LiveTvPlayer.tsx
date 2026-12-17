import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldAlert, Tv, Volume2, VolumeX } from 'lucide-react';
import type { Channel, PlayerDiagnostics } from '../types/iptv';

interface LiveTvPlayerProps {
  channel: Channel | null;
  isLocked: boolean;
  isStandby: boolean;
  preferProxy: boolean;
  isMuted: boolean;
  isPaused: boolean;
  aspectRatio: 'contain' | '16:9' | 'cover';
  mirrorIndex: number;
  retryToken: number;
  selectedAudioTrack: number;
  selectedSubtitleTrack: number;
  onUnlockClick: () => void;
  onExitStandby: () => void;
  onDiagnosticsChange: (diag: PlayerDiagnostics) => void;
  onSwitchMirror: (nextIndex: number) => void;
  onRetryStream: () => void;
  onToggleMute: () => void;
}

export const LiveTvPlayer: React.FC<LiveTvPlayerProps> = ({
  channel,
  isLocked,
  isStandby,
  preferProxy,
  isMuted,
  isPaused,
  aspectRatio,
  mirrorIndex,
  retryToken,
  selectedAudioTrack,
  selectedSubtitleTrack,
  onUnlockClick,
  onExitStandby,
  onDiagnosticsChange,
  onSwitchMirror,
  onRetryStream,
  onToggleMute,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const tsRef = useRef<mpegts.Player | null>(null);
  const bufferStartRef = useRef<number | null>(null);

  const [playbackState, setPlaybackState] =
    useState<PlayerDiagnostics['playbackState']>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usingProxy, setUsingProxy] = useState(preferProxy);

  const activeCandidate =
    channel?.alternateStreams?.[mirrorIndex] ||
    (channel ? { url: channel.streamUrl, userAgent: channel.userAgent } : null);

  // Sync mute & play/pause without rebuilding stream
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || isStandby || isLocked || !channel) return;
    if (isPaused) {
      video.pause();
    } else {
      video.play().catch(() => {});
    }
  }, [isPaused, isStandby, isLocked, channel]);

  // Apply audio track change
  useEffect(() => {
    const hls = hlsRef.current;
    if (hls && selectedAudioTrack >= 0 && hls.audioTracks.length > selectedAudioTrack) {
      hls.audioTrack = selectedAudioTrack;
    }
  }, [selectedAudioTrack]);

  // Apply subtitle track change
  useEffect(() => {
    const hls = hlsRef.current;
    if (hls) {
      hls.subtitleTrack = selectedSubtitleTrack;
    }
  }, [selectedSubtitleTrack]);

  useEffect(() => {
    setUsingProxy(preferProxy);
  }, [preferProxy, channel?.id, mirrorIndex]);

  useEffect(() => {
    const video = videoRef.current;

    const cleanup = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (tsRef.current) {
        try {
          tsRef.current.pause();
          tsRef.current.unload();
          tsRef.current.detachMediaElement();
          tsRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        tsRef.current = null;
      }
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
    };

    if (!channel || isLocked || isStandby || !activeCandidate || !video) {
      cleanup();
      setPlaybackState('idle');
      setErrorMsg(null);
      onDiagnosticsChange({
        channelId: channel?.id ?? null,
        channelName: channel?.name ?? 'Standby',
        playbackState: 'idle',
        streamType: channel?.streamType ?? '-',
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
        aspectRatio,
      });
      return cleanup;
    }

    cleanup();
    setErrorMsg(null);
    setPlaybackState('connecting');
    bufferStartRef.current = Date.now();
    let stallHandled = false;
    let lastVideoTime = -1;
    let lastProgressAt = Date.now();

    const rawUrl = activeCandidate.url;
    const isMixedContent =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      rawUrl.startsWith('http://');

    const shouldProxy = usingProxy || isMixedContent || Boolean(activeCandidate.userAgent);
    const playbackUrl = shouldProxy
      ? `/api/stream-proxy?url=${encodeURIComponent(rawUrl)}${
          activeCandidate.userAgent
            ? `&ua=${encodeURIComponent(activeCandidate.userAgent)}`
            : ''
        }`
      : rawUrl;

    let currentDiag: PlayerDiagnostics = {
      channelId: channel.id,
      channelName: channel.name,
      playbackState: 'connecting',
      streamType: channel.streamType,
      usingProxy: shouldProxy,
      resolution: channel.format || '-',
      videoCodec: '-',
      audioCodec: '-',
      bitrateKbps: null,
      bufferingDurationMs: 0,
      lastError: null,
      audioTracks: [],
      currentAudioTrack: -1,
      subtitleTracks: [],
      currentSubtitleTrack: -1,
      aspectRatio,
    };
    onDiagnosticsChange(currentDiag);

    const emitDiag = (patch: Partial<PlayerDiagnostics>) => {
      currentDiag = { ...currentDiag, ...patch };
      onDiagnosticsChange(currentDiag);
    };

    const handlePlaying = () => {
      const bufMs = bufferStartRef.current ? Date.now() - bufferStartRef.current : 0;
      bufferStartRef.current = null;
      lastProgressAt = Date.now();
      setPlaybackState('playing');
      setErrorMsg(null);
      const res =
        video.videoWidth && video.videoHeight
          ? `${video.videoWidth}x${video.videoHeight}`
          : currentDiag.resolution;
      emitDiag({
        playbackState: 'playing',
        resolution: res,
        bufferingDurationMs: bufMs,
        lastError: null,
      });
    };

    const handleWaiting = () => {
      if (!bufferStartRef.current) bufferStartRef.current = Date.now();
      setPlaybackState('buffering');
      emitDiag({ playbackState: 'buffering' });
    };

    const handleTimeUpdate = () => {
      if (video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        lastProgressAt = Date.now();
        bufferStartRef.current = null;
      }
    };

    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('timeupdate', handleTimeUpdate);

    // Watchdog: if stream stalls > 8s without frame progress, drop bitrate or fail over to faster mirror
    const stallWatchdog = window.setInterval(() => {
      if (stallHandled || isPaused || video.paused) return;
      const stalledMs = Date.now() - lastProgressAt;
      if (stalledMs < 8000) return;

      const hls = hlsRef.current;
      if (hls && hls.levels.length > 1 && hls.currentLevel > 0) {
        // Step down to lowest bitrate temporarily so buffer recovers immediately
        hls.nextLevel = 0;
        lastProgressAt = Date.now() - 3500;
        emitDiag({
          playbackState: 'buffering',
          lastError: 'Adapting quality to reduce buffering...',
        });
        return;
      }

      if (!shouldProxy) {
        stallHandled = true;
        setUsingProxy(true);
        return;
      }

      if (
        channel.alternateStreams &&
        mirrorIndex + 1 < channel.alternateStreams.length
      ) {
        stallHandled = true;
        emitDiag({
          playbackState: 'reconnecting',
          lastError: `Feed slow — switching to server ${mirrorIndex + 2}/${channel.alternateStreams.length}`,
        });
        onSwitchMirror(mirrorIndex + 1);
      }
    }, 1500);

    const streamType = channel.streamType;

    if (streamType === 'MPEG-TS' && mpegts.isSupported()) {
      const player = mpegts.createPlayer(
        {
          type: 'mpegts',
          isLive: true,
          url: playbackUrl,
        },
        {
          enableWorker: false,
          liveBufferLatencyChasing: true,
        }
      );
      tsRef.current = player;
      player.attachMediaElement(video);
      player.load();
      video.play().catch(() => {});
      player.on(mpegts.Events.ERROR, (errType: string, errDetail: string) => {
        if (
          channel.alternateStreams &&
          mirrorIndex + 1 < channel.alternateStreams.length
        ) {
          onSwitchMirror(mirrorIndex + 1);
          return;
        }
        const msg = `MPEG-TS error: ${errType} (${errDetail})`;
        setPlaybackState('failed');
        setErrorMsg(msg);
        emitDiag({ playbackState: 'failed', lastError: msg });
      });
    } else if (streamType !== 'MP4' && Hls.isSupported()) {
      let networkRetries = 0;
      let mediaRetries = 0;

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        capLevelToPlayerSize: true,
        startLevel: -1,
        backBufferLength: 20,
        maxBufferLength: 35,
        maxMaxBufferLength: 60,
        maxBufferHole: 0.5,
        highBufferWatchdogPeriod: 2,
        nudgeMaxRetry: 5,
        startFragPrefetch: true,
        abrEwmaDefaultEstimate: 1500000,
        manifestLoadingTimeOut: 8000,
        manifestLoadingMaxRetry: 2,
        fragLoadingTimeOut: 10000,
        fragLoadingMaxRetry: 2,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 8,
      });
      hlsRef.current = hls;

      hls.loadSource(playbackUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        // Allow Hls.js ABR to adapt smoothly rather than locking maximum bitrate
        const level = data.levels?.[0];
        const codecs = level?.codecSet || '';
        const [vCodec, aCodec] = codecs.split(',').map((s) => s.trim());
        emitDiag({
          videoCodec: vCodec || 'H.264 / AVC',
          audioCodec: aCodec || 'AAC',
          bitrateKbps: level?.bitrate ? Math.round(level.bitrate / 1000) : null,
          resolution:
            level?.width && level?.height
              ? `${level.width}x${level.height}`
              : currentDiag.resolution,
          audioTracks: hls.audioTracks.map((t, i) => ({
            id: i,
            name: t.name || `Track ${i + 1}`,
            lang: t.lang || 'unknown',
          })),
          currentAudioTrack: hls.audioTrack,
          subtitleTracks: hls.subtitleTracks.map((t, i) => ({
            id: i,
            name: t.name || `Subtitle ${i + 1}`,
            lang: t.lang || 'unknown',
          })),
          currentSubtitleTrack: hls.subtitleTrack,
        });
        if (!isPaused) {
          video.play().catch(() => {});
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const level = hls.levels[data.level];
        if (level) {
          const [vCodec, aCodec] = (level.codecSet || '').split(',').map((s) => s.trim());
          emitDiag({
            resolution:
              level.width && level.height
                ? `${level.width}x${level.height}`
                : currentDiag.resolution,
            videoCodec: vCodec || currentDiag.videoCodec,
            audioCodec: aCodec || currentDiag.audioCodec,
            bitrateKbps: level.bitrate ? Math.round(level.bitrate / 1000) : currentDiag.bitrateKbps,
          });
        }
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        emitDiag({
          audioTracks: hls.audioTracks.map((t, i) => ({
            id: i,
            name: t.name || `Track ${i + 1}`,
            lang: t.lang || 'unknown',
          })),
          currentAudioTrack: hls.audioTrack,
        });
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        emitDiag({
          subtitleTracks: hls.subtitleTracks.map((t, i) => ({
            id: i,
            name: t.name || `Subtitle ${i + 1}`,
            lang: t.lang || 'unknown',
          })),
          currentSubtitleTrack: hls.subtitleTrack,
        });
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;

        // If direct playback failed due to CORS/network, automatically switch to proxy
        if (!shouldProxy && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setUsingProxy(true);
          return;
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 1) {
          networkRetries++;
          setPlaybackState('reconnecting');
          emitDiag({
            playbackState: 'reconnecting',
            lastError: `Network stall (${data.details}) — retrying`,
          });
          setTimeout(() => hls.startLoad(), 700);
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
          mediaRetries++;
          setPlaybackState('reconnecting');
          emitDiag({
            playbackState: 'reconnecting',
            lastError: `Decoder recovery (${data.details})`,
          });
          hls.recoverMediaError();
          return;
        }

        if (
          channel.alternateStreams &&
          mirrorIndex + 1 < channel.alternateStreams.length
        ) {
          emitDiag({
            playbackState: 'reconnecting',
            lastError: `Switching to backup server (${mirrorIndex + 2}/${channel.alternateStreams.length})`,
          });
          onSwitchMirror(mirrorIndex + 1);
          return;
        }

        const msg = `Stream unreachable (${data.details || data.type})`;
        setPlaybackState('failed');
        setErrorMsg(msg);
        emitDiag({ playbackState: 'failed', lastError: msg });
      });
    } else {
      // Native HLS (Safari) or MP4
      video.src = playbackUrl;
      video.play().catch((err) => {
        setPlaybackState('failed');
        const msg = err instanceof Error ? err.message : 'Unable to play stream';
        setErrorMsg(msg);
        emitDiag({ playbackState: 'failed', lastError: msg });
      });
    }

    return () => {
      window.clearInterval(stallWatchdog);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      cleanup();
    };
  }, [channel?.id, mirrorIndex, retryToken, isLocked, isStandby, usingProxy]);

  const objectFitClass =
    aspectRatio === 'cover'
      ? 'object-cover'
      : aspectRatio === '16:9'
        ? 'object-fill'
        : 'object-contain';

  return (
    <div className="relative w-full h-full bg-black overflow-hidden select-none">
      <video
        ref={videoRef}
        className={`w-full h-full ${objectFitClass} bg-black`}
        playsInline
        autoPlay
        muted={isMuted}
      />

      {/* Standby Screen (Sleep Timer expired) */}
      {isStandby && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(to bottom, rgba(5,10,20,0.72), rgba(5,10,20,0.92)), url('/src/assets/images/tv_standby_backdrop_1797417425392.jpg')`,
          }}
        >
          <img
            src="/src/assets/images/kp_iptv_logo_1797417426824.jpg"
            alt="KP IPTV"
            className="w-20 h-20 rounded-xl border border-cyan-400/30 mb-5 shadow-lg"
          />
          <h2 className="font-display text-2xl font-bold text-white mb-2">
            KP IPTV Set-Top Box in Standby
          </h2>
          <p className="text-slate-300 text-sm max-w-md mb-6">
            Sleep timer completed. Live stream playback and network decoders have been stopped cleanly.
          </p>
          <button
            onClick={onExitStandby}
            className="px-6 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300"
          >
            Wake &amp; Resume TV
          </button>
        </div>
      )}

      {/* Parental PIN Lock Screen (Prevents stream exposure before unlock) */}
      {!isStandby && isLocked && channel && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(to bottom, rgba(5,10,20,0.82), rgba(5,10,20,0.96)), url('/src/assets/images/tv_standby_backdrop_1797417425392.jpg')`,
          }}
        >
          <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-400/30 flex items-center justify-center mb-4">
            <ShieldAlert className="w-8 h-8 text-amber-400" />
          </div>
          <p className="font-mono-tabular text-cyan-400 text-sm mb-1">
            CH {String(channel.channelNumber).padStart(3, '0')} · {channel.category}
          </p>
          <h2 className="font-display text-2xl font-bold text-white mb-2">
            {channel.name} is Locked
          </h2>
          <p className="text-slate-300 text-sm max-w-md mb-6">
            Parental control is active for this channel. Enter your 4-digit PIN to watch.
          </p>
          <button
            onClick={onUnlockClick}
            className="px-6 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
          >
            Enter 4-Digit PIN
          </button>
        </div>
      )}

      {/* Connecting / Buffering Indicator */}
      {!isStandby && !isLocked && (playbackState === 'connecting' || playbackState === 'buffering' || playbackState === 'reconnecting') && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center bg-black/35">
          <div className="bg-[#081226]/90 border border-cyan-500/30 rounded-xl px-5 py-3 flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-medium text-slate-100">
              {playbackState === 'reconnecting'
                ? 'Reconnecting stream...'
                : playbackState === 'buffering'
                  ? 'Buffering...'
                  : `Tuning ${channel?.name || 'channel'}...`}
            </span>
          </div>
        </div>
      )}

      {/* Playback Error Overlay with Retry & Mirror Failover */}
      {!isStandby && !isLocked && playbackState === 'failed' && channel && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(to bottom, rgba(5,10,20,0.86), rgba(5,10,20,0.96)), url('/src/assets/images/tv_standby_backdrop_1797417425392.jpg')`,
          }}
        >
          <Tv className="w-10 h-10 text-amber-400 mb-3" />
          <p className="font-mono-tabular text-cyan-400 text-xs mb-1">
            CH {String(channel.channelNumber).padStart(3, '0')} · {channel.category}
          </p>
          <h3 className="font-display text-xl font-bold text-white mb-1">
            {channel.name} — Signal Temporarily Unavailable
          </h3>
          <p className="text-slate-400 text-xs max-w-md mb-5">
            {errorMsg || 'Broadcaster stream did not respond within timeout.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={onRetryStream}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Stream
            </button>
            {channel.alternateStreams.length > 1 && (
              <button
                onClick={() =>
                  onSwitchMirror((mirrorIndex + 1) % channel.alternateStreams.length)
                }
                className="px-4 py-2 rounded-lg bg-[#11203D] hover:bg-[#192E54] border border-cyan-400/30 text-cyan-200 font-medium text-xs transition-colors"
              >
                Try Mirror Feed ({((mirrorIndex + 1) % channel.alternateStreams.length) + 1}/
                {channel.alternateStreams.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unmute quick prompt if browser autoplayed muted */}
      {!isStandby && !isLocked && playbackState === 'playing' && isMuted && (
        <button
          onClick={onToggleMute}
          className="absolute top-5 left-5 z-20 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#081226]/90 hover:bg-[#0D1C38] border border-cyan-400/40 text-cyan-200 text-xs font-medium transition-colors"
        >
          <VolumeX className="w-4 h-4 text-cyan-400" />
          Muted · Click to Unmute
          <Volume2 className="w-3.5 h-3.5 opacity-60" />
        </button>
      )}
    </div>
  );
};
