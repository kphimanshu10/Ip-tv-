import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../model/channel.dart';
import '../provider/channels_provider.dart';
import 'player.dart';

class Home extends StatefulWidget {
  const Home({super.key});

  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  static const double _catItemHeight = 52.0;
  static const double _channelItemHeight = 68.0;

  final ChannelsProvider _provider = ChannelsProvider();
  final FocusNode _remoteFocus = FocusNode();
  final ScrollController _catScrollController = ScrollController();
  final ScrollController _channelScrollController = ScrollController();

  List<Channel> _channels = [];
  String _selectedCategory = 'All';
  int _focusedPane = 1; // 0 = categories, 1 = channels
  int _focusedCategoryIndex = 0;
  int _focusedChannelIndex = 0;
  bool _loading = true;
  bool _autoLaunched = false;
  bool _isOpeningPlayer = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _catScrollController.dispose();
    _channelScrollController.dispose();
    _remoteFocus.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final cached = await _provider.loadCachedChannels();
    if (mounted && cached.isNotEmpty) {
      final lastId = _provider.lastWatchedId;
      final startupIdx = lastId != null
          ? cached.indexWhere((c) => c.id == lastId)
          : 0;
      final resolvedIdx = startupIdx >= 0 ? startupIdx : 0;

      setState(() {
        _channels = cached;
        _focusedChannelIndex = resolvedIdx;
        _loading = false;
      });

      if (!_autoLaunched) {
        _autoLaunched = true;
        final startup = cached[resolvedIdx];
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _openPlayer(startup);
        });
      }
    }

    try {
      final data = await _provider.fetchVerifiedHindiChannels();
      if (!mounted) return;

      final lastId = _provider.lastWatchedId;
      final startupIdx = lastId != null
          ? data.indexWhere((c) => c.id == lastId)
          : 0;
      final resolvedIdx = startupIdx >= 0 ? startupIdx : 0;

      setState(() {
        _channels = data;
        if (cached.isEmpty) {
          _focusedChannelIndex = resolvedIdx;
        } else {
          _focusedChannelIndex = _focusedChannelIndex.clamp(
            0,
            data.isEmpty ? 0 : data.length - 1,
          );
        }
        _loading = false;
      });

      if (!_autoLaunched && data.isNotEmpty) {
        _autoLaunched = true;
        final startup = data[resolvedIdx];
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _openPlayer(startup);
        });
      }
    } catch (_) {
      if (mounted && _loading) {
        setState(() => _loading = false);
      }
    }
  }

  void _scrollCategoryIntoView(int idx) {
    if (!_catScrollController.hasClients) return;
    final viewport = _catScrollController.position.viewportDimension;
    final targetTop = idx * _catItemHeight;
    final currentOffset = _catScrollController.offset;
    if (targetTop < currentOffset) {
      _catScrollController.jumpTo(targetTop);
    } else if (targetTop + _catItemHeight > currentOffset + viewport) {
      _catScrollController.jumpTo(
        (targetTop + _catItemHeight - viewport).clamp(
          0.0,
          _catScrollController.position.maxScrollExtent,
        ),
      );
    }
  }

  void _scrollChannelIntoView(int idx) {
    if (!_channelScrollController.hasClients) return;
    final viewport = _channelScrollController.position.viewportDimension;
    final targetTop = idx * _channelItemHeight;
    final currentOffset = _channelScrollController.offset;
    if (targetTop < currentOffset) {
      _channelScrollController.jumpTo(targetTop);
    } else if (targetTop + _channelItemHeight > currentOffset + viewport) {
      _channelScrollController.jumpTo(
        (targetTop + _channelItemHeight - viewport).clamp(
          0.0,
          _channelScrollController.position.maxScrollExtent,
        ),
      );
    }
  }

  Future<void> _openPlayer(Channel ch) async {
    if (_isOpeningPlayer) return;
    _isOpeningPlayer = true;
    _provider.recordWatched(ch.id);

    try {
      final lastChannel = await Navigator.push<Channel>(
        context,
        MaterialPageRoute(
          builder: (_) => PlayerScreen(
            channel: ch,
            allChannels: _channels,
          ),
        ),
      );

      if (!mounted) return;
      final target = lastChannel ?? ch;
      _provider.recordWatched(target.id);

      final visible = _selectedCategory == 'All'
          ? _channels
          : _channels.where((c) => c.category == _selectedCategory).toList();
      final matchVisible = visible.indexWhere((c) => c.id == target.id);
      if (matchVisible >= 0) {
        setState(() => _focusedChannelIndex = matchVisible);
        _scrollChannelIntoView(matchVisible);
      } else {
        final matchAll = _channels.indexWhere((c) => c.id == target.id);
        if (matchAll >= 0) {
          setState(() {
            _selectedCategory = 'All';
            _focusedCategoryIndex = 0;
            _focusedChannelIndex = matchAll;
          });
          _scrollChannelIntoView(matchAll);
        }
      }
      _remoteFocus.requestFocus();
    } finally {
      _isOpeningPlayer = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final categories = ['All', ..._channels.map((c) => c.category).toSet()];
    final visible = _selectedCategory == 'All'
        ? _channels
        : _channels.where((c) => c.category == _selectedCategory).toList();

    return KeyboardListener(
      focusNode: _remoteFocus,
      autofocus: true,
      onKeyEvent: (event) {
        if (event is! KeyDownEvent || _loading || _isOpeningPlayer) return;
        final key = event.logicalKey;

        if (key == LogicalKeyboardKey.arrowLeft) {
          setState(() => _focusedPane = 0);
        } else if (key == LogicalKeyboardKey.arrowRight) {
          setState(() => _focusedPane = 1);
        } else if (key == LogicalKeyboardKey.arrowUp) {
          if (_focusedPane == 0 && categories.isNotEmpty) {
            final nextCat =
                (_focusedCategoryIndex - 1 + categories.length) % categories.length;
            setState(() {
              _focusedCategoryIndex = nextCat;
              _selectedCategory = categories[nextCat];
              _focusedChannelIndex = 0;
            });
            _scrollCategoryIntoView(nextCat);
            if (_channelScrollController.hasClients) {
              _channelScrollController.jumpTo(0);
            }
          } else if (visible.isNotEmpty) {
            final nextCh =
                (_focusedChannelIndex - 1 + visible.length) % visible.length;
            setState(() => _focusedChannelIndex = nextCh);
            _scrollChannelIntoView(nextCh);
          }
        } else if (key == LogicalKeyboardKey.arrowDown) {
          if (_focusedPane == 0 && categories.isNotEmpty) {
            final nextCat = (_focusedCategoryIndex + 1) % categories.length;
            setState(() {
              _focusedCategoryIndex = nextCat;
              _selectedCategory = categories[nextCat];
              _focusedChannelIndex = 0;
            });
            _scrollCategoryIntoView(nextCat);
            if (_channelScrollController.hasClients) {
              _channelScrollController.jumpTo(0);
            }
          } else if (visible.isNotEmpty) {
            final nextCh = (_focusedChannelIndex + 1) % visible.length;
            setState(() => _focusedChannelIndex = nextCh);
            _scrollChannelIntoView(nextCh);
          }
        } else if (key == LogicalKeyboardKey.select ||
            key == LogicalKeyboardKey.enter ||
            key == LogicalKeyboardKey.numpadEnter) {
          if (_focusedPane == 0) {
            setState(() => _focusedPane = 1);
          } else if (visible.isNotEmpty) {
            final safeIdx = _focusedChannelIndex.clamp(0, visible.length - 1);
            _openPlayer(visible[safeIdx]);
          }
        }
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF050A14),
        body: _loading
            ? const Center(child: CircularProgressIndicator(color: Color(0xFF00D4FF)))
            : ExcludeFocus(
                // Single deterministic D-pad handler in _remoteFocus prevents child ListTiles
                // from stealing focus or firing a second Select event with a stale index.
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(bottom: 14),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Image.asset(
                                  'assets/images/tv-icon.png',
                                  width: 34,
                                  height: 34,
                                  errorBuilder: (_, __, ___) => const Icon(
                                    Icons.live_tv,
                                    color: Color(0xFF00D4FF),
                                    size: 30,
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Text(
                                  'KP IPTV · ${_channels.length} Live Channels',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 20,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ],
                            ),
                            const Text(
                              'D-Pad ↑↓ Browse · ←→ Category · OK Watch',
                              style: TextStyle(color: Colors.white60, fontSize: 13),
                            ),
                          ],
                        ),
                      ),
                      Expanded(
                        child: Row(
                          children: [
                            Container(
                              width: 240,
                              decoration: BoxDecoration(
                                color: const Color(0xFF081226),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: _focusedPane == 0
                                      ? const Color(0xFF00D4FF)
                                      : Colors.white12,
                                  width: _focusedPane == 0 ? 2 : 1,
                                ),
                              ),
                              child: ListView.builder(
                                controller: _catScrollController,
                                itemExtent: _catItemHeight,
                                itemCount: categories.length,
                                itemBuilder: (_, idx) {
                                  final cat = categories[idx];
                                  final active = cat == _selectedCategory;
                                  return GestureDetector(
                                    behavior: HitTestBehavior.opaque,
                                    onTap: () {
                                      setState(() {
                                        _focusedPane = 0;
                                        _selectedCategory = cat;
                                        _focusedCategoryIndex = idx;
                                        _focusedChannelIndex = 0;
                                      });
                                      if (_channelScrollController.hasClients) {
                                        _channelScrollController.jumpTo(0);
                                      }
                                    },
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 16),
                                      alignment: Alignment.centerLeft,
                                      decoration: BoxDecoration(
                                        color: _focusedPane == 0 && active
                                            ? const Color(0xFF00D4FF)
                                            : active
                                                ? const Color(0x2600D4FF)
                                                : Colors.transparent,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Text(
                                        cat,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontSize: 16,
                                          fontWeight: active ? FontWeight.bold : FontWeight.normal,
                                          color: _focusedPane == 0 && active
                                              ? const Color(0xFF050A14)
                                              : active
                                                  ? const Color(0xFF00D4FF)
                                                  : Colors.white70,
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              ),
                            ),
                            const SizedBox(width: 18),
                            Expanded(
                              child: Container(
                                decoration: BoxDecoration(
                                  color: const Color(0xFF081226),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(
                                    color: _focusedPane == 1
                                        ? const Color(0xFF00D4FF)
                                        : Colors.white12,
                                    width: _focusedPane == 1 ? 2 : 1,
                                  ),
                                ),
                                child: ListView.builder(
                                  controller: _channelScrollController,
                                  itemExtent: _channelItemHeight,
                                  itemCount: visible.length,
                                  itemBuilder: (_, idx) {
                                    final ch = visible[idx];
                                    final focused =
                                        _focusedPane == 1 && idx == _focusedChannelIndex;
                                    return GestureDetector(
                                      behavior: HitTestBehavior.opaque,
                                      onTap: () {
                                        setState(() {
                                          _focusedPane = 1;
                                          _focusedChannelIndex = idx;
                                        });
                                        _openPlayer(ch);
                                      },
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 18),
                                        decoration: BoxDecoration(
                                          color: focused
                                              ? const Color(0x3300D4FF)
                                              : Colors.transparent,
                                          border: const Border(
                                            bottom: BorderSide(color: Colors.white10),
                                          ),
                                        ),
                                        child: Row(
                                          children: [
                                            SizedBox(
                                              width: 58,
                                              child: Text(
                                                ch.formattedNumber,
                                                style: const TextStyle(
                                                  color: Color(0xFF00D4FF),
                                                  fontSize: 16,
                                                  fontWeight: FontWeight.bold,
                                                ),
                                              ),
                                            ),
                                            Expanded(
                                              child: Column(
                                                mainAxisAlignment: MainAxisAlignment.center,
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    ch.name,
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: const TextStyle(
                                                      color: Colors.white,
                                                      fontSize: 17,
                                                      fontWeight: FontWeight.w600,
                                                    ),
                                                  ),
                                                  Text(
                                                    ch.category,
                                                    style: const TextStyle(
                                                      color: Colors.white54,
                                                      fontSize: 12,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            const Icon(
                                              Icons.play_arrow_rounded,
                                              color: Color(0xFF00D4FF),
                                            ),
                                          ],
                                        ),
                                      ),
                                    );
                                  },
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
      ),
    );
  }
}
