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
  late Channel _currentChannel;
  final FocusNode _playerFocus = FocusNode();
  VideoPlayerController? _videoController;
  ChewieController? _chewieController;
  String _numericBuffer = '';
  Timer? _numericTimer;
  bool _showOverlay = true;
  bool _isBuffering = true;
  String? _errorText;
  Timer? _overlayTimer;
  Timer? _tuneDebounceTimer;
  int _tuneRequestId = 0;

  @override
  void initState() {
    super.initState();
    _currentChannel = widget.channel;
    _revealOverlay();
    _initPlayer(_currentChannel, ++_tuneRequestId);
  }

  Future<void> _initPlayer(Channel ch, int requestId) async {
    final prevChewie = _chewieController;
    final prevVideo = _videoController;
    _chewieController = null;
    _videoController = null;
    prevChewie?.dispose();
    if (prevVideo != null) {
      await prevVideo.dispose();
    }

    if (!mounted || requestId != _tuneRequestId) return;

    final vc = VideoPlayerController.networkUrl(Uri.parse(ch.streamUrl));
    _videoController = vc;
    try {
      await vc.initialize();
      if (!mounted || requestId != _tuneRequestId) {
        await vc.dispose();
        return;
      }

      WakelockPlus.enable();
      _chewieController = ChewieController(
        videoPlayerController: vc,
        autoPlay: true,
        isLive: true,
        aspectRatio: 16 / 9,
        showControls: false,
      );
      setState(() {
        _isBuffering = false;
        _errorText = null;
      });
    } catch (_) {
      if (!mounted || requestId != _tuneRequestId) {
        await vc.dispose();
        return;
      }
      setState(() {
        _isBuffering = false;
        _errorText = 'Stream temporarily unavailable. Press ↑/↓ to switch.';
      });
      _revealOverlay();
    }
  }

  void _tuneChannelImmediate(Channel nextCh) {
    final reqId = ++_tuneRequestId;
    _tuneDebounceTimer?.cancel();
    _overlayTimer?.cancel();

    // Update bottom channel OSD synchronously on keypress (0ms lag)
    setState(() {
      _currentChannel = nextCh;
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
        _initPlayer(nextCh, reqId);
      }
    });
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
              Center(
                child: _chewieController != null && !_isBuffering
                    ? Chewie(controller: _chewieController!)
                    : Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const CircularProgressIndicator(color: Color(0xFF00D4FF)),
                          if (_errorText != null) ...[
                            const SizedBox(height: 16),
                            Text(
                              _errorText!,
                              style: const TextStyle(color: Colors.amberAccent, fontSize: 15),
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
                                '${_currentChannel.category} · ${_isBuffering ? 'Tuning...' : 'LIVE'} · ↑↓ Switch · 0-9 Tune · OK Guide',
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
