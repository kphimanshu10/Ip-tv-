import 'dart:async';
import 'package:chewie/chewie.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import '../model/channel.dart';

class PlayerScreen extends StatefulWidget {
  final Channel channel;
  final List<Channel> allChannels;

  const PlayerScreen({
    super.key,
    required this.channel,
    required this.allChannels,
  });

  @override
  State<PlayerScreen> createState() => _PlayerScreenState();
}

class _PlayerScreenState extends State<PlayerScreen> {
  static const _streamHeaders = <String, String>{
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': '*/*',
  };

  late Channel _currentChannel;
  final FocusNode _playerFocus = FocusNode();
  VideoPlayerController? _videoController;
  ChewieController? _chewieController;
  String _numericBuffer = '';
  Timer? _numericTimer;
  bool _showOverlay = true;
  bool _isBuffering = true;
  bool _isSwitchingServer = false;
  int _mirrorIndex = 0;
  String? _errorText;
  Timer? _overlayTimer;
  Timer? _tuneDebounceTimer;
  Timer? _stallWatchdogTimer;
  int _tuneRequestId = 0;
  Duration _lastPosition = Duration.zero;
  DateTime _lastProgressAt = DateTime.now();

  @override
  void initState() {
    super.initState();
    _currentChannel = widget.channel;
    _revealOverlay();
    _initPlayer(_currentChannel, ++_tuneRequestId, mirrorIdx: 0);
  }

  List<String> _serversFor(Channel ch) {
    if (ch.alternateStreams.isNotEmpty) return ch.alternateStreams;
    return [ch.streamUrl];
  }

  void _attachControllerMonitor(VideoPlayerController vc, int requestId) {
    _lastPosition = Duration.zero;
    _lastProgressAt = DateTime.now();

    void onTick() {
      if (!mounted || requestId != _tuneRequestId) return;
      final val = vc.value;
      if (val.hasError) {
        _handleMirrorFailureOrStall(requestId, 'Stream error encountered');
        return;
      }
      if (val.position != _lastPosition) {
        _lastPosition = val.position;
        _lastProgressAt = DateTime.now();
      }
      final bufferingNow = val.isBuffering || !val.isInitialized;
      if (bufferingNow != _isBuffering) {
        setState(() => _isBuffering = bufferingNow);
      }
    }

    vc.addListener(onTick);

    _stallWatchdogTimer?.cancel();
    _stallWatchdogTimer = Timer.periodic(const Duration(seconds: 2), (_) {
      if (!mounted || requestId != _tuneRequestId) return;
      final val = vc.value;
      if (!val.isPlaying && !val.isBuffering) return;
      final stalledSeconds = DateTime.now().difference(_lastProgressAt).inSeconds;
      if ((val.isBuffering || val.position == _lastPosition) && stalledSeconds >= 7) {
        _handleMirrorFailureOrStall(
          requestId,
          'Feed stalled — trying faster server',
        );
      }
    });
  }

  void _handleMirrorFailureOrStall(int requestId, String reason) {
    if (!mounted || requestId != _tuneRequestId || _isSwitchingServer) return;
    final servers = _serversFor(_currentChannel);
    if (_mirrorIndex + 1 < servers.length) {
      _isSwitchingServer = true;
      final nextMirror = _mirrorIndex + 1;
      setState(() {
        _mirrorIndex = nextMirror;
        _isBuffering = true;
        _errorText = reason;
      });
      _revealOverlay();
      _initPlayer(_currentChannel, ++_tuneRequestId, mirrorIdx: nextMirror);
    } else {
      _stallWatchdogTimer?.cancel();
      setState(() {
        _isBuffering = false;
        _errorText = 'Stream slow or unavailable. Press ↑/↓ to switch channel.';
      });
      _revealOverlay();
    }
  }

  Future<void> _initPlayer(Channel ch, int requestId, {int mirrorIdx = 0}) async {
    _stallWatchdogTimer?.cancel();
    _isSwitchingServer = false;

    final prevChewie = _chewieController;
    final prevVideo = _videoController;
    _chewieController = null;
    _videoController = null;
    prevChewie?.dispose();
    if (prevVideo != null) {
      await prevVideo.dispose();
    }

    if (!mounted || requestId != _tuneRequestId) return;

    final servers = _serversFor(ch);
    final safeMirror = mirrorIdx.clamp(0, servers.length - 1);
    final url = servers[safeMirror];

    final vc = VideoPlayerController.networkUrl(
      Uri.parse(url),
      httpHeaders: _streamHeaders,
      videoPlayerOptions: VideoPlayerOptions(mixWithOthers: false),
    );
    _videoController = vc;

    try {
      await vc.initialize().timeout(const Duration(seconds: 7));
      if (!mounted || requestId != _tuneRequestId) {
        await vc.dispose();
        return;
      }

      WakelockPlus.enable();
      _attachControllerMonitor(vc, requestId);

      _chewieController = ChewieController(
        videoPlayerController: vc,
        autoPlay: true,
        isLive: true,
        aspectRatio: 16 / 9,
        showControls: false,
      );
      setState(() {
        _mirrorIndex = safeMirror;
        _isBuffering = false;
        _errorText = null;
      });
    } catch (_) {
      await vc.dispose();
      if (_videoController == vc) _videoController = null;
      if (!mounted || requestId != _tuneRequestId) return;

      if (safeMirror + 1 < servers.length) {
        setState(() {
          _mirrorIndex = safeMirror + 1;
          _isBuffering = true;
          _errorText = 'Switching to backup server (${safeMirror + 2}/${servers.length})';
        });
        _initPlayer(ch, ++_tuneRequestId, mirrorIdx: safeMirror + 1);
      } else {
        setState(() {
          _isBuffering = false;
          _errorText = 'Stream temporarily unavailable. Press ↑/↓ to switch.';
        });
        _revealOverlay();
      }
    }
  }

  void _tuneChannelImmediate(Channel nextCh) {
    final reqId = ++_tuneRequestId;
    _tuneDebounceTimer?.cancel();
    _stallWatchdogTimer?.cancel();
    _overlayTimer?.cancel();

    // Update bottom channel OSD synchronously on keypress (0ms lag)
    setState(() {
      _currentChannel = nextCh;
      _mirrorIndex = 0;
      _isSwitchingServer = false;
      _showOverlay = true;
      _isBuffering = true;
      _errorText = null;
    });
    _overlayTimer = Timer(const Duration(seconds: 5), () {
      if (mounted) setState(() => _showOverlay = false);
    });

    // Brief debounce lets rapid D-pad zaps glide smoothly without piling up network players
    _tuneDebounceTimer = Timer(const Duration(milliseconds: 120), () {
      if (mounted && reqId == _tuneRequestId) {
        _initPlayer(nextCh, reqId, mirrorIdx: 0);
      }
    });
  }

  void _cycleServer(int delta) {
    final servers = _serversFor(_currentChannel);
    if (servers.length <= 1) return;
    final nextMirror = (_mirrorIndex + delta + servers.length) % servers.length;
    setState(() {
      _mirrorIndex = nextMirror;
      _isBuffering = true;
      _errorText = 'Switching to server ${nextMirror + 1}/${servers.length}';
    });
    _revealOverlay();
    _initPlayer(_currentChannel, ++_tuneRequestId, mirrorIdx: nextMirror);
  }

  void _stepChannel(int delta) {
    if (widget.allChannels.isEmpty) return;
    final idx = widget.allChannels.indexWhere((c) => c.id == _currentChannel.id);
    final nextIdx = idx == -1
        ? 0
        : (idx + delta + widget.allChannels.length) % widget.allChannels.length;
    _tuneChannelImmediate(widget.allChannels[nextIdx]);
  }

  void _revealOverlay() {
    _overlayTimer?.cancel();
    if (mounted) setState(() => _showOverlay = true);
    _overlayTimer = Timer(const Duration(seconds: 5), () {
      if (mounted) setState(() => _showOverlay = false);
    });
  }

  void _onDigit(String digit) {
    if (_numericBuffer.length >= 5) return;
    setState(() => _numericBuffer += digit);
    _numericTimer?.cancel();
    _numericTimer = Timer(const Duration(seconds: 2), () {
      final num = int.tryParse(_numericBuffer);
      setState(() => _numericBuffer = '');
      if (num == null) return;
      final match = widget.allChannels.where((c) => c.channelNumber == num);
      if (match.isNotEmpty) {
        _tuneChannelImmediate(match.first);
      } else if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Channel $num not available')),
        );
      }
    });
  }

  void _exitPlayer() {
    Navigator.of(context).pop(_currentChannel);
  }

  @override
  void dispose() {
    _tuneRequestId++;
    _tuneDebounceTimer?.cancel();
    _stallWatchdogTimer?.cancel();
    _numericTimer?.cancel();
    _overlayTimer?.cancel();
    _playerFocus.dispose();
    WakelockPlus.disable();
    _chewieController?.dispose();
    _videoController?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final serverCount = _serversFor(_currentChannel).length;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _exitPlayer();
      },
      child: KeyboardListener(
        focusNode: _playerFocus,
        autofocus: true,
        onKeyEvent: (event) {
          if (event is! KeyDownEvent) return;
          final key = event.logicalKey;
          final label = key.keyLabel;

          if (RegExp(r'^[0-9]$').hasMatch(label)) {
            _onDigit(label);
          } else if (key == LogicalKeyboardKey.arrowUp ||
              key == LogicalKeyboardKey.channelUp) {
            _stepChannel(-1);
          } else if (key == LogicalKeyboardKey.arrowDown ||
              key == LogicalKeyboardKey.channelDown) {
            _stepChannel(1);
          } else if (key == LogicalKeyboardKey.arrowLeft) {
            _cycleServer(-1);
          } else if (key == LogicalKeyboardKey.arrowRight) {
            _cycleServer(1);
          } else if (key == LogicalKeyboardKey.select ||
              key == LogicalKeyboardKey.enter ||
              key == LogicalKeyboardKey.numpadEnter ||
              key == LogicalKeyboardKey.goBack ||
              key == LogicalKeyboardKey.escape) {
            _exitPlayer();
          } else if (key == LogicalKeyboardKey.mediaPlayPause) {
            final vc = _videoController;
            if (vc != null && vc.value.isInitialized) {
              vc.value.isPlaying ? vc.pause() : vc.play();
              _revealOverlay();
            }
          } else if (key == LogicalKeyboardKey.info) {
            _revealOverlay();
          }
        },
        child: Scaffold(
          backgroundColor: Colors.black,
          body: Stack(
            children: [
              // Keep Chewie mounted while rebuffering so the ExoPlayer surface isn't destroyed
              if (_chewieController != null)
                Center(child: Chewie(controller: _chewieController!)),
              if (_isBuffering || _errorText != null || _chewieController == null)
                Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (_isBuffering || _chewieController == null)
                        const CircularProgressIndicator(color: Color(0xFF00D4FF)),
                      if (_errorText != null) ...[
                        const SizedBox(height: 16),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xCC081226),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            _errorText!,
                            style: const TextStyle(
                              color: Colors.amberAccent,
                              fontSize: 15,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              if (_numericBuffer.isNotEmpty)
                Positioned(
                  top: 32,
                  right: 40,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                    decoration: BoxDecoration(
                      color: const Color(0xE6081226),
                      border: Border.all(color: const Color(0xFF00D4FF)),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      'CH $_numericBuffer',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 28,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ),
              if (_showOverlay)
                Positioned(
                  bottom: 28,
                  left: 36,
                  right: 36,
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: const Color(0xE6081226),
                      border: Border.all(color: const Color(0x5500D4FF)),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0E1E3D),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: const Color(0x5500D4FF)),
                          ),
                          child: Text(
                            _currentChannel.formattedNumber,
                            style: const TextStyle(
                              color: Color(0xFF00D4FF),
                              fontSize: 26,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _currentChannel.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 19,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                serverCount > 1
                                    ? '${_currentChannel.category} · ${_isBuffering ? 'Buffering...' : 'LIVE'} · Server ${_mirrorIndex + 1}/$serverCount · ←→ Server · ↑↓ Switch · 0-9 Tune'
                                    : '${_currentChannel.category} · ${_isBuffering ? 'Buffering...' : 'LIVE'} · ↑↓ Switch · 0-9 Tune · OK Guide',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(color: Colors.white70, fontSize: 13),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
