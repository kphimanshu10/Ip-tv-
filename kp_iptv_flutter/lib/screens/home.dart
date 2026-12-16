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
  final ChannelsProvider _provider = ChannelsProvider();
  final FocusNode _remoteFocus = FocusNode();
  List<Channel> _channels = [];
  String _selectedCategory = 'All';
  int _focusedPane = 1; // 0 = categories, 1 = channels
  int _focusedCategoryIndex = 0;
  int _focusedChannelIndex = 0;
  bool _loading = true;
  bool _autoLaunched = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _remoteFocus.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final data = await _provider.fetchVerifiedHindiChannels();
    if (mounted) {
      setState(() {
        _channels = data;
        _loading = false;
      });
      if (!_autoLaunched && data.isNotEmpty) {
        _autoLaunched = true;
        final lastId = _provider.lastWatchedId;
        final startup = data.firstWhere(
          (c) => c.id == lastId,
          orElse: () => data.first,
        );
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _openPlayer(startup);
        });
      }
    }
  }

  void _openPlayer(Channel ch) {
    _provider.recordWatched(ch.id);
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => PlayerScreen(
          channel: ch,
          allChannels: _channels,
        ),
      ),
    );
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
        if (event is! KeyDownEvent || _loading) return;
        final key = event.logicalKey;

        if (key == LogicalKeyboardKey.arrowLeft) {
          setState(() => _focusedPane = 0);
        } else if (key == LogicalKeyboardKey.arrowRight) {
          setState(() => _focusedPane = 1);
        } else if (key == LogicalKeyboardKey.arrowUp) {
          setState(() {
            if (_focusedPane == 0 && categories.isNotEmpty) {
              _focusedCategoryIndex =
                  (_focusedCategoryIndex - 1 + categories.length) % categories.length;
              _selectedCategory = categories[_focusedCategoryIndex];
              _focusedChannelIndex = 0;
            } else if (visible.isNotEmpty) {
              _focusedChannelIndex =
                  (_focusedChannelIndex - 1 + visible.length) % visible.length;
            }
          });
        } else if (key == LogicalKeyboardKey.arrowDown) {
          setState(() {
            if (_focusedPane == 0 && categories.isNotEmpty) {
              _focusedCategoryIndex = (_focusedCategoryIndex + 1) % categories.length;
              _selectedCategory = categories[_focusedCategoryIndex];
              _focusedChannelIndex = 0;
            } else if (visible.isNotEmpty) {
              _focusedChannelIndex = (_focusedChannelIndex + 1) % visible.length;
            }
          });
        } else if (key == LogicalKeyboardKey.select ||
            key == LogicalKeyboardKey.enter ||
            key == LogicalKeyboardKey.numpadEnter) {
          if (_focusedPane == 0) {
            setState(() => _focusedPane = 1);
          } else if (visible.isNotEmpty) {
            _openPlayer(visible[_focusedChannelIndex.clamp(0, visible.length - 1)]);
          }
        }
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF050A14),
        body: _loading
            ? const Center(child: CircularProgressIndicator(color: Color(0xFF00D4FF)))
            : Padding(
                padding: const EdgeInsets.all(24),
                child: Row(
                  children: [
                    Container(
                      width: 250,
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
                        itemCount: categories.length,
                        itemBuilder: (_, idx) {
                          final cat = categories[idx];
                          final active = cat == _selectedCategory;
                          return ListTile(
                            selected: active,
                            selectedTileColor: _focusedPane == 0 && active
                                ? const Color(0xFF00D4FF)
                                : const Color(0x2600D4FF),
                            title: Text(
                              cat,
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
                            onTap: () => setState(() {
                              _selectedCategory = cat;
                              _focusedCategoryIndex = idx;
                              _focusedChannelIndex = 0;
                            }),
                          );
                        },
                      ),
                    ),
                    const SizedBox(width: 20),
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
                          itemCount: visible.length,
                          itemBuilder: (_, idx) {
                            final ch = visible[idx];
                            final focused = _focusedPane == 1 && idx == _focusedChannelIndex;
                            return Container(
                              color: focused ? const Color(0x3300D4FF) : Colors.transparent,
                              child: ListTile(
                                leading: Text(
                                  ch.formattedNumber,
                                  style: const TextStyle(
                                    color: Color(0xFF00D4FF),
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                title: Text(
                                  ch.name,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 17,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                subtitle: Text(
                                  ch.category,
                                  style: const TextStyle(color: Colors.white54),
                                ),
                                onTap: () => _openPlayer(ch),
                              ),
                            );
                          },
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
