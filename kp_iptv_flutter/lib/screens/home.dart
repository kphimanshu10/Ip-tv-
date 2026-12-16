import 'package:flutter/material.dart';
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
  List<Channel> _channels = [];
  String _selectedCategory = 'All';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final data = await _provider.fetchVerifiedHindiChannels();
    if (mounted) {
      setState(() {
        _channels = data;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final categories = ['All', ..._channels.map((c) => c.category).toSet()];
    final visible = _selectedCategory == 'All'
        ? _channels
        : _channels.where((c) => c.category == _selectedCategory).toList();

    return Scaffold(
      backgroundColor: const Color(0xFF050A14),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF00D4FF)))
          : Row(
              children: [
                SizedBox(
                  width: 240,
                  child: ListView.builder(
                    itemCount: categories.length,
                    itemBuilder: (_, idx) {
                      final cat = categories[idx];
                      final active = cat == _selectedCategory;
                      return ListTile(
                        selected: active,
                        selectedTileColor: const Color(0x2600D4FF),
                        title: Text(
                          cat,
                          style: TextStyle(
                            color: active ? const Color(0xFF00D4FF) : Colors.white70,
                          ),
                        ),
                        onTap: () => setState(() => _selectedCategory = cat),
                      );
                    },
                  ),
                ),
                Expanded(
                  child: ListView.builder(
                    itemCount: visible.length,
                    itemBuilder: (_, idx) {
                      final ch = visible[idx];
                      return ListTile(
                        leading: Text(
                          ch.formattedNumber,
                          style: const TextStyle(
                            color: Color(0xFF00D4FF),
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        title: Text(ch.name, style: const TextStyle(color: Colors.white)),
                        subtitle: Text(
                          ch.category,
                          style: const TextStyle(color: Colors.white54),
                        ),
                        onTap: () {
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
                        },
                      );
                    },
                  ),
                ),
              ],
            ),
    );
  }
}
