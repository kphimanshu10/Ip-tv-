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
  Timer? _overlayTimer;

  @override
  void initState() {
    super.initState();
    _currentChannel = widget.channel;
    _initPlayer(_currentChannel);
  }

  Future<void> _initPlayer(Channel ch) async {
    await _videoController?.dispose();
    _chewieController?.dispose();

    final vc = VideoPlayerController.networkUrl(Uri.parse(ch.streamUrl));
    _videoController = vc;
    try {
      await vc.initialize();
      WakelockPlus.enable();

      _chewieController = ChewieController(
        videoPlayerController: vc,
        autoPlay: true,
        isLive: true,
        aspectRatio: 16 / 9,
        showControls: false,
      );
      _revealOverlay();
      if (mounted) setState(() {});
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Stream unavailable on ${ch.name}. Press ↑/↓ to switch.')),
        );
      }
    }
  }

  void _stepChannel(int delta) {
    if (widget.allChannels.isEmpty) return;
    final idx = widget.allChannels.indexWhere((c) => c.id == _currentChannel.id);
    final nextIdx = idx == -1
        ? 0
        : (idx + delta + widget.allChannels.length) % widget.allChannels.length;
    _currentChannel = widget.allChannels[nextIdx];
    _initPlayer(_currentChannel);
  }

  void _revealOverlay() {
    _overlayTimer?.cancel();
    setState(() => _showOverlay = true);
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
        _currentChannel = match.first;
        _initPlayer(_currentChannel);
      } else if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Channel $num not available')),
        );
      }
    });
  }

  @override
  void dispose() {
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
    return KeyboardListener(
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
            key == LogicalKeyboardKey.goBack ||
            key == LogicalKeyboardKey.escape) {
          Navigator.of(context).pop();
        } else if (key == LogicalKeyboardKey.mediaPlayPause) {
          final vc = _videoController;
          if (vc != null) {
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
              child: _chewieController != null
                  ? Chewie(controller: _chewieController!)
                  : const CircularProgressIndicator(color: Color(0xFF00D4FF)),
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
                      Text(
                        _currentChannel.formattedNumber,
                        style: const TextStyle(
                          color: Color(0xFF00D4FF),
                          fontSize: 28,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(width: 16),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            _currentChannel.name,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          Text(
                            '${_currentChannel.category} · Verified Hindi · ↑↓ Switch · 0-9 Tune',
                            style: const TextStyle(color: Colors.white70, fontSize: 13),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
