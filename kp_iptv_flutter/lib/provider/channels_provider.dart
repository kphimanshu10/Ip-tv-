import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../model/channel.dart';
import '../model/stream_source.dart';

class ChannelsProvider with ChangeNotifier {
  static const streamsCatalogUrl =
      'https://raw.githubusercontent.com/kananinirav/Indian-IPTV-App/refs/heads/master/data/streams.csv';
  static const hindiM3uUrl =
      'https://iptv-org.github.io/iptv/languages/hin.m3u';
  static const apiChannelsUrl = 'https://iptv-org.github.io/api/channels.json';
  static const apiFeedsUrl = 'https://iptv-org.github.io/api/feeds.json';

  static const Map<String, int> categoryBases = {
    'Sports': 1,
    'Entertainment': 101,
    'Movies': 201,
    'News': 301,
    'Music': 401,
    'Kids': 501,
    'Devotional': 601,
    'Regional': 701,
    'Documentary': 801,
  };

  List<Channel> channels = [];
  List<Channel> unverifiedChannels = [];
  List<Channel> filteredChannels = [];
  Map<String, int> customNumbers = {};
  Set<String> favouriteIds = {};
  Set<String> lockedIds = {};
  String? lastWatchedId;
  String? previousWatchedId;

  Future<void> loadLocalPreferences() async {
    final prefs = await SharedPreferences.getInstance();
    favouriteIds = (prefs.getStringList('fav_ids') ?? []).toSet();
    lockedIds = (prefs.getStringList('locked_ids') ?? []).toSet();
    lastWatchedId = prefs.getString('last_channel_id');
    final numJson = prefs.getString('custom_numbers');
    if (numJson != null) {
      final decoded = jsonDecode(numJson) as Map<String, dynamic>;
      customNumbers = decoded.map((k, v) => MapEntry(k, v as int));
    }
  }

  Future<List<StreamSource>> fetchStreamSources() async {
    final response = await http.get(Uri.parse(streamsCatalogUrl));
    if (response.statusCode != 200) {
      throw Exception('Failed to load stream sources');
    }
    final sources = <StreamSource>[];
    for (final line in response.body.split('\n')) {
      final trimmed = line.trim();
      if (trimmed.isEmpty || trimmed.toLowerCase().startsWith('name,')) continue;
      final commaIndex = trimmed.indexOf(',');
      if (commaIndex == -1) continue;
      final name = trimmed.substring(0, commaIndex).trim();
      final url = trimmed.substring(commaIndex + 1).trim();
      if (name.isNotEmpty && url.isNotEmpty) {
        sources.add(StreamSource(name: name, streamUrl: url));
      }
    }
    return sources;
  }

  Future<List<Channel>> fetchVerifiedHindiChannels() async {
    await loadLocalPreferences();
    final sources = await fetchStreamSources();

    final responses = await Future.wait([
      http.get(Uri.parse(apiChannelsUrl)),
      http.get(Uri.parse(apiFeedsUrl)),
      http.get(Uri.parse(hindiM3uUrl)),
      ...sources.map((s) => http.get(Uri.parse(s.streamUrl))),
    ]);

    final apiChannels = jsonDecode(responses[0].body) as List<dynamic>;
    final apiFeeds = jsonDecode(responses[1].body) as List<dynamic>;

    final channelCats = <String, List<String>>{};
    for (final c in apiChannels) {
      channelCats[c['id'] as String] =
          (c['categories'] as List<dynamic>? ?? []).cast<String>();
    }

    final feedLangs = <String, List<String>>{};
    for (final f in apiFeeds) {
      feedLangs['${f['channel']}@${f['id']}'] =
          (f['languages'] as List<dynamic>? ?? []).cast<String>();
    }

    final hinLines = responses[2].body.split('\n');
    final hinTvgIds = <String>{};
    for (final line in hinLines) {
      final m = RegExp(r'tvg-id="([^"]*)"').firstMatch(line);
      if (m != null && m.group(1)!.isNotEmpty) hinTvgIds.add(m.group(1)!);
    }

    final grouped = <String, List<MapEntry<int, String>>>{};
    final meta = <String, Map<String, String>>{};

    int qualityScore(String rawName, String? tvgId) {
      final lower = '$rawName ${tvgId ?? ''}'.toLowerCase();
      if (lower.contains('2160') || lower.contains('4k')) return 2160;
      if (lower.contains('1080') || lower.contains('@hd')) return 1080;
      if (lower.contains('720')) return 720;
      if (lower.contains('576')) return 576;
      if (lower.contains('480')) return 480;
      if (lower.contains('360')) return 360;
      return 500;
    }

    String cleanBaseName(String rawName) {
      return rawName
          .replaceAll(RegExp(r'\s*\((?:2160p|1080p|720p|576p|540p|480p|360p|240p|4K|HD|SD)\)', caseSensitive: false), '')
          .replaceAll(RegExp(r'\s+\b(?:HD|SD|4K HDR|4K)\b$', caseSensitive: false), '')
          .trim();
    }

    for (var i = 2; i < responses.length; i++) {
      final lines = responses[i].body.split('\n');
      String? name;
      String? tvgId;
      String? logoUrl;
      String? groupTitle;
      String? tvgLang;

      for (final raw in lines) {
        final line = raw.trim();
        if (line.startsWith('#EXTINF:')) {
          name = line.split(',').last.trim();
          tvgId = RegExp(r'tvg-id="([^"]*)"').firstMatch(line)?.group(1) ?? '';
          logoUrl = RegExp(r'tvg-logo="([^"]*)"').firstMatch(line)?.group(1) ?? '';
          groupTitle =
              RegExp(r'group-title="([^"]*)"').firstMatch(line)?.group(1) ?? '';
          tvgLang =
              RegExp(r'tvg-language="([^"]*)"').firstMatch(line)?.group(1) ?? '';
        } else if (line.isNotEmpty && !line.startsWith('#') && name != null) {
          final safeName = name;
          final baseId = (tvgId != null && tvgId.isNotEmpty)
              ? tvgId.split('@').first.toLowerCase()
              : cleanBaseName(safeName).toLowerCase();
          final langs = feedLangs[tvgId ?? ''] ?? [];
          final isHin = langs.contains('hin') ||
              (tvgLang ?? '').toLowerCase().contains('hin') ||
              hinTvgIds.contains(tvgId ?? '');

          if (isHin) {
            final score = qualityScore(safeName, tvgId);
            grouped.putIfAbsent(baseId, () => []).add(MapEntry(score, line));
            meta.putIfAbsent(
              baseId,
              () => {
                'name': cleanBaseName(safeName),
                'tvgId': tvgId ?? '',
                'logo': logoUrl ?? '',
                'group': groupTitle ?? '',
              },
            );
          }
          name = null;
        }
      }
    }

    final counters = Map<String, int>.from(categoryBases);
    final usedNums = <int>{};
    final built = <Channel>[];

    for (final entry in grouped.entries) {
      final info = meta[entry.key]!;
      final baseId = info['tvgId']!.split('@').first;
      final cats = channelCats[baseId] ?? [];
      final cat = _mapCategory(cats, info['group'] ?? '', info['name'] ?? '');
      final sortedStreams = List<MapEntry<int, String>>.from(entry.value)
        ..sort((a, b) => b.key.compareTo(a.key));
      final maxScore = sortedStreams.first.key;
      final cutoff = maxScore >= 720 ? 720 : maxScore;
      final highQualityUrls = sortedStreams
          .where((e) => e.key >= cutoff)
          .map((e) => e.value)
          .toSet()
          .toList();

      int num = customNumbers[entry.key] ?? counters[cat] ?? 701;
      while (usedNums.contains(num)) {
        num++;
      }
      usedNums.add(num);
      counters[cat] = num + 1;

      built.add(
        Channel(
          id: entry.key,
          tvgId: info['tvgId']!,
          channelNumber: num,
          autoChannelNumber: num,
          name: info['name']!,
          logoUrl: info['logo']!.isNotEmpty
              ? info['logo']!
              : 'assets/images/tv-icon.png',
          streamUrl: highQualityUrls.first,
          alternateStreams: highQualityUrls,
          category: cat,
          isFavourite: favouriteIds.contains(entry.key),
          isLocked: lockedIds.contains(entry.key),
        ),
      );
    }

    built.sort((a, b) => a.channelNumber.compareTo(b.channelNumber));
    channels = built;
    filteredChannels = List.from(built);
    notifyListeners();
    return built;
  }

  String _mapCategory(List<String> apiCats, String groupTitle, String name) {
    final joined = '${apiCats.join(' ')} $groupTitle'.toLowerCase();
    if (joined.contains('sport')) return 'Sports';
    if (joined.contains('movie')) return 'Movies';
    if (joined.contains('news') || joined.contains('business')) return 'News';
    if (joined.contains('music')) return 'Music';
    if (joined.contains('kids')) return 'Kids';
    if (joined.contains('relig') || joined.contains('devot')) return 'Devotional';
    if (joined.contains('doc') || joined.contains('educ')) return 'Documentary';
    if (joined.contains('entertain') || joined.contains('general')) return 'Entertainment';
    return 'Regional';
  }

  Channel? findByNumber(int number) {
    for (final c in channels) {
      if (c.channelNumber == number) return c;
    }
    return null;
  }

  Future<void> recordWatched(String channelId) async {
    if (lastWatchedId != null && lastWatchedId != channelId) {
      previousWatchedId = lastWatchedId;
    }
    lastWatchedId = channelId;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('last_channel_id', channelId);
  }
}
