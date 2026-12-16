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
  static const iptvOrgIndexM3uUrl =
      'https://iptv-org.github.io/iptv/index.m3u';
  static const abidrGistUrl =
      'https://gist.githubusercontent.com/abidr/b1f537c511d1f1df965d7f3ff0f2ec36/raw';
  static const ddSports10Url =
      'https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8';
  static const cricketGoldUrl =
      'https://streams2.sofast.tv/ptnr-yupptv/title-cricketgold/v1/master/611d79b11b77e2f571934fd80ca1413453772ac7/b2048bb8-1686-4432-aa50-647245383e0c/manifest.m3u8';
  static const willowSportsUrl =
      'https://d36r8jifhgsk5j.cloudfront.net/Willow_TV.m3u8';
  static const pickleballNowUrl =
      'https://distro-timesgroup.vgcdn.net/vglive-sk-843549/playlist.m3u8';
  static const sportsAllowIds = {
    'ddsports.in',
    'cricketgold.au',
    'willowsports.us',
    'pickleballnow.in',
    'starsportskhel.in',
    'kabaddi24x7.in',
  };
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
      http.get(Uri.parse(iptvOrgIndexM3uUrl)),
      ...sources.map((s) => http.get(Uri.parse(s.streamUrl))),
      http.get(Uri.parse(abidrGistUrl)),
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
          .replaceAll(RegExp(r'^(?:IN|UK|USA):\s*', caseSensitive: false), '')
          .replaceAll(
              RegExp(
                  r'\s*\((?:2160p|1080p|720p|576p|540p|480p|360p|240p|4K|HD|SD|VPN|UK Time|US Pacific Time)\)',
                  caseSensitive: false),
              '')
          .replaceAll(
              RegExp(r'\s+\b(?:HD|SD|4K HDR|4K)\b$', caseSensitive: false), '')
          .trim();
    }

    final abidrResponseIndex = responses.length - 1;
    for (var i = 2; i < responses.length; i++) {
      if (responses[i].statusCode != 200) continue;
      final isAbidrGist = i == abidrResponseIndex;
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
          if (line.contains('hdnea=exp=1594')) {
            name = null;
            continue;
          }
          final safeName = name;
          final isDdSports10 = line == ddSports10Url;
          final tvgParts = (tvgId ?? '').split('@');
          final suffix = tvgParts.length > 1 ? tvgParts[1].toLowerCase() : '';
          final isDistinctEdition =
              suffix == 'uk' || suffix == 'nepal' || suffix == 'plus2' || suffix == 'us';
          final rawBaseId = tvgParts.first.toLowerCase();
          final baseId = isDdSports10
              ? 'ddsports.in@1.0'
              : (tvgId != null && tvgId.isNotEmpty)
                  ? (isDistinctEdition ? '$rawBaseId@$suffix' : rawBaseId)
                  : cleanBaseName(safeName).toLowerCase();
          final langs = feedLangs[tvgId ?? ''] ?? [];
          final isAllowedSport = sportsAllowIds.contains(rawBaseId);
          final isHin = isDdSports10 ||
              isAbidrGist ||
              isAllowedSport ||
              langs.contains('hin') ||
              (tvgLang ?? '').toLowerCase().contains('hin') ||
              hinTvgIds.contains(tvgId ?? '');

          if (isHin) {
            final score = isDdSports10
                ? 1080
                : isAbidrGist
                    ? 400
                    : qualityScore(safeName, tvgId);
            grouped.putIfAbsent(baseId, () => []).add(MapEntry(score, line));
            meta.putIfAbsent(
              baseId,
              () => {
                'name': isDdSports10 ? 'DD Sports 1.0' : cleanBaseName(safeName),
                'tvgId': tvgId ?? '',
                'logo': logoUrl ?? '',
                'group': isDdSports10 || isAllowedSport
                    ? 'Sports'
                    : (groupTitle ?? ''),
              },
            );
          }
          name = null;
        }
      }
    }

    if (!grouped.containsKey('ddsports.in@1.0')) {
      grouped['ddsports.in@1.0'] = [const MapEntry(1080, ddSports10Url)];
      meta['ddsports.in@1.0'] = {
        'name': 'DD Sports 1.0',
        'tvgId': 'DDSports.in@SD',
        'logo': '',
        'group': 'Sports',
      };
    }
    if (!grouped.containsKey('cricketgold.au')) {
      grouped['cricketgold.au'] = [const MapEntry(1080, cricketGoldUrl)];
      meta['cricketgold.au'] = {
        'name': 'Cricket Gold',
        'tvgId': 'CricketGold.au@SD',
        'logo': '',
        'group': 'Sports',
      };
    }
    if (!grouped.containsKey('willowsports.us')) {
      grouped['willowsports.us'] = [const MapEntry(1080, willowSportsUrl)];
      meta['willowsports.us'] = {
        'name': 'Willow Sports',
        'tvgId': 'WillowSports.us@SD',
        'logo': '',
        'group': 'Sports',
      };
    }
    if (!grouped.containsKey('pickleballnow.in')) {
      grouped['pickleballnow.in'] = [const MapEntry(720, pickleballNowUrl)];
      meta['pickleballnow.in'] = {
        'name': 'Pickleball Now',
        'tvgId': 'PickleballNow.in@SD',
        'logo': '',
        'group': 'Sports',
      };
    }

    // Validate stream servers in parallel batches and keep only playing channels
    final uniqueCandidateUrls =
        grouped.values.expand((list) => list.map((e) => e.value)).toSet().toList();
    final playableMap = <String, bool>{};
    final probeClient = http.Client();
    try {
      const batchSize = 24;
      for (var i = 0; i < uniqueCandidateUrls.length; i += batchSize) {
        final end = (i + batchSize < uniqueCandidateUrls.length)
            ? i + batchSize
            : uniqueCandidateUrls.length;
        final batch = uniqueCandidateUrls.sublist(i, end);
        await Future.wait(
          batch.map((url) async {
            playableMap[url] = await _isStreamPlayable(probeClient, url);
          }),
        );
      }
    } finally {
      probeClient.close();
    }

    final counters = Map<String, int>.from(categoryBases);
    final usedNums = <int>{};
    final built = <Channel>[];

    for (final entry in grouped.entries) {
      final liveEntries =
          entry.value.where((e) => playableMap[e.value] == true).toList();
      if (liveEntries.isEmpty) continue;

      final info = meta[entry.key]!;
      final baseId = info['tvgId']!.split('@').first;
      final cats = channelCats[baseId] ?? [];
      final cat = _mapCategory(cats, info['group'] ?? '', info['name'] ?? '');
      final sortedStreams = List<MapEntry<int, String>>.from(liveEntries)
        ..sort((a, b) => b.key.compareTo(a.key));
      final orderedUrls = sortedStreams.map((e) => e.value).toSet().toList();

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
          streamUrl: orderedUrls.first,
          alternateStreams: orderedUrls,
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

  Future<bool> _isStreamPlayable(http.Client client, String url) async {
    try {
      final req = http.Request('GET', Uri.parse(url));
      req.headers['User-Agent'] =
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
      final res = await client.send(req).timeout(const Duration(seconds: 4));
      if (res.statusCode < 200 || res.statusCode >= 400) return false;
      if (url.toLowerCase().contains('.m3u')) {
        final chunk = await res.stream
            .take(1)
            .transform(utf8.decoder)
            .join()
            .timeout(const Duration(seconds: 3));
        return chunk.contains('#EXTM3U');
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  String _mapCategory(List<String> apiCats, String groupTitle, String name) {
    final joined = '${apiCats.join(' ')} $groupTitle $name'.toLowerCase();
    if (joined.contains('sport') || joined.contains('espn') || joined.contains('sony six')) {
      return 'Sports';
    }
    if (joined.contains('movie') ||
        joined.contains('bollywood') ||
        joined.contains('hollywood') ||
        joined.contains('filmrise') ||
        joined.contains('mgm') ||
        joined.contains('screamfest') ||
        joined.contains('sony action')) {
      return 'Movies';
    }
    if (joined.contains('news') ||
        joined.contains('business') ||
        joined.contains('bbc') ||
        joined.contains('channel 24') ||
        joined.contains('jamuna') ||
        joined.contains('desh tv')) {
      return 'News';
    }
    if (joined.contains('music') || joined.contains('dil se')) return 'Music';
    if (joined.contains('kids') ||
        joined.contains('cartoon') ||
        joined.contains('nick') ||
        joined.contains('disney') ||
        joined.contains('duronto')) {
      return 'Kids';
    }
    if (joined.contains('relig') || joined.contains('devot') || joined.contains('peace')) {
      return 'Devotional';
    }
    if (joined.contains('doc') ||
        joined.contains('educ') ||
        joined.contains('nasa') ||
        joined.contains('national geo')) {
      return 'Documentary';
    }
    if (joined.contains('entertain') ||
        joined.contains('general') ||
        joined.contains('sony') ||
        joined.contains('sab') ||
        joined.contains('warner') ||
        joined.contains('jalsha') ||
        joined.contains('5aab')) {
      return 'Entertainment';
    }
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
