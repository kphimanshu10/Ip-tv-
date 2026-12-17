import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../model/channel.dart';
import '../model/stream_source.dart';

class ChannelsProvider with ChangeNotifier {
  static const streamsCatalogUrl =
      'https://raw.githubusercontent.com/kananinirav/Indian-IPTV-App/refs/heads/master/data/streams.csv';
  // SOURCE D – IPTV-org Hindi
  static const hindiM3uUrl =
      'https://iptv-org.github.io/iptv/languages/hin.m3u';
  // SOURCE E – IPTV-org India
  static const indiaM3uUrl =
      'https://iptv-org.github.io/iptv/countries/in.m3u';
  static const iptvOrgIndexM3uUrl =
      'https://iptv-org.github.io/iptv/index.m3u';
  // SOURCE A – Hindi discovery playlist
  static const discoverySourceAUrl =
      'https://raw.githubusercontent.com/wizakorhd/iptv/main/playlist-hindi.m3u';
  // SOURCE B – Verified India discovery playlist
  static const discoverySourceBUrl =
      'https://raw.githubusercontent.com/gnaidu05/iptv/main/playlists/india-active.m3u';
  // SOURCE C – India HTTP playlist for native Android TV players
  static const discoverySourceCUrl =
      'https://raw.githubusercontent.com/gnaidu05/iptv/main/playlists/india-active-http.m3u';
  // SOURCE F – Popular working Hindi discovery playlist
  static const discoverySourceFUrl =
      'https://raw.githubusercontent.com/wizakorhd/iptv/main/playlist-top.m3u';
  // SOURCE G – Hindi and Punjabi discovery (strictly filtered to verified Hindi only)
  static const discoverySourceGUrl =
      'https://raw.githubusercontent.com/deep2772/Hindi_Punjabi-iptv-playlist/refs/heads/main/Hindi_Punjabi_Merged.m3u';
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

  static const _channelCacheKey = 'channels_cache_v9';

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

  Future<List<Channel>> loadCachedChannels() async {
    await loadLocalPreferences();
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_channelCacheKey);
    if (raw != null && raw.isNotEmpty) {
      try {
        final decoded = jsonDecode(raw) as List<dynamic>;
        final restored = decoded
            .map((item) => Channel.fromJson(item as Map<String, dynamic>))
            .where((c) => c.streamUrl.isNotEmpty)
            .toList();
        if (restored.isNotEmpty) {
          channels = restored;
          filteredChannels = List.from(restored);
          notifyListeners();
          return restored;
        }
      } catch (_) {}
    }

    // First-install instant seed (<50ms): load pre-verified channels bundled inside APK
    try {
      final seedJson = await rootBundle.loadString('assets/data/seed_channels.json');
      final decoded = jsonDecode(seedJson) as List<dynamic>;
      final seedChannels = decoded.map((item) {
        final ch = Channel.fromJson(item as Map<String, dynamic>);
        final customNum = customNumbers[ch.id];
        return ch.copyWith(
          channelNumber: customNum ?? ch.channelNumber,
          isFavourite: favouriteIds.contains(ch.id),
          isLocked: lockedIds.contains(ch.id),
        );
      }).where((c) => c.streamUrl.isNotEmpty).toList();
      if (seedChannels.isNotEmpty) {
        seedChannels.sort((a, b) => a.channelNumber.compareTo(b.channelNumber));
        channels = seedChannels;
        filteredChannels = List.from(seedChannels);
        await _saveCachedChannels(seedChannels);
        notifyListeners();
        return seedChannels;
      }
    } catch (_) {}
    return [];
  }

  Future<void> _saveCachedChannels(List<Channel> list) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final payload = jsonEncode(list.map((c) => c.toJson()).toList());
      await prefs.setString(_channelCacheKey, payload);
    } catch (_) {}
  }

  Future<List<StreamSource>> fetchStreamSources() async {
    try {
      final response = await http
          .get(Uri.parse(streamsCatalogUrl))
          .timeout(const Duration(seconds: 8));
      if (response.statusCode == 200) {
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
        if (sources.isNotEmpty) return sources;
      }
    } catch (_) {}
    return [
      StreamSource(
        name: 'Indian TV',
        streamUrl: 'https://iptv-org.github.io/iptv/countries/in.m3u',
      ),
    ];
  }

  String _cleanBaseName(String rawName) {
    return rawName
        .replaceAll(RegExp(r'^(?:IN|UK|USA):\s*', caseSensitive: false), '')
        .replaceAll(RegExp(r'[ᶠᴴᴰˢᵁ⁴ᴷᴮᴵᵀ]+'), '')
        .replaceAll(
            RegExp(
                r'\s*\((?:2160p|1080p|720p|576p|540p|480p|360p|240p|4K|UHD|FHD|HD|SD|VPN|UK Time|US Pacific Time)\)',
                caseSensitive: false),
            '')
        .replaceAll(RegExp(r'\s*\[(?:Geo-blocked|Not 24\/7)\]', caseSensitive: false), '')
        .replaceAll(
            RegExp(r'\s+\b(?:HD|SD|4K HDR|4K|FHD)\b$', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
  }

  String _dedupeKey(String name) {
    return _cleanBaseName(name)
        .toLowerCase()
        .replaceAll(RegExp(r'\b(4k|uhd|hdr|fhd|hd|sd|live)\b'), '')
        .replaceAll('&', 'and')
        .replaceAll(RegExp(r'[^a-z0-9]'), '');
  }

  Future<List<Channel>> fetchVerifiedHindiChannels() async {
    await loadLocalPreferences();
    final sources = await fetchStreamSources();

    final playlistEntries = <Map<String, dynamic>>[
      {'url': hindiM3uUrl, 'discovery': false, 'abidr': false},
      {'url': indiaM3uUrl, 'discovery': true, 'abidr': false},
      {'url': iptvOrgIndexM3uUrl, 'discovery': true, 'abidr': false},
      {'url': discoverySourceAUrl, 'discovery': true, 'abidr': false},
      {'url': discoverySourceBUrl, 'discovery': true, 'abidr': false},
      {'url': discoverySourceCUrl, 'discovery': true, 'abidr': false},
      {'url': discoverySourceFUrl, 'discovery': true, 'abidr': false},
      {'url': discoverySourceGUrl, 'discovery': true, 'abidr': false},
      ...sources.map((s) => {'url': s.streamUrl, 'discovery': false, 'abidr': false}),
      {'url': abidrGistUrl, 'discovery': false, 'abidr': true},
    ];

    final responses = await Future.wait([
      http
          .get(Uri.parse(apiChannelsUrl))
          .timeout(const Duration(seconds: 10))
          .catchError((_) => http.Response('[]', 200)),
      http
          .get(Uri.parse(apiFeedsUrl))
          .timeout(const Duration(seconds: 10))
          .catchError((_) => http.Response('[]', 200)),
      ...playlistEntries.map(
        (p) => http
            .get(Uri.parse(p['url'] as String))
            .timeout(const Duration(seconds: 10))
            .catchError((_) => http.Response('', 500)),
      ),
    ]);

    final apiChannels = jsonDecode(responses[0].body) as List<dynamic>;
    final apiFeeds = jsonDecode(responses[1].body) as List<dynamic>;

    final channelCats = <String, List<String>>{};
    final channelLangsByBase = <String, Set<String>>{};
    final feedLangs = <String, List<String>>{};

    for (final f in apiFeeds) {
      final base = (f['channel'] as String).toLowerCase();
      final langs = (f['languages'] as List<dynamic>? ?? [])
          .cast<String>()
          .map((e) => e.toLowerCase())
          .toList();
      feedLangs['${f['channel']}@${f['id']}'] = langs;
      channelLangsByBase.putIfAbsent(base, () => <String>{}).addAll(langs);
    }

    final hinCanonicalByDedupe = <String, String>{};
    final nonHinDedupeSet = <String>{};

    for (final c in apiChannels) {
      final id = c['id'] as String;
      final base = id.toLowerCase();
      channelCats[id] = (c['categories'] as List<dynamic>? ?? []).cast<String>();
      final langs = channelLangsByBase[base];
      if (langs == null || langs.isEmpty) continue;
      final hasHin = langs.any((l) => l == 'hin' || l == 'hi' || l.contains('hindi'));
      final hasForeign = langs.any((l) => l != 'hin' && l != 'hi' && !l.contains('hindi'));
      final names = <String>[
        c['name'] as String? ?? '',
        ...((c['alt_names'] as List<dynamic>? ?? []).cast<String>()),
      ];
      if (hasHin && (!hasForeign || c['country'] == 'IN')) {
        for (final n in names) {
          final dk = _dedupeKey(n);
          if (dk.isNotEmpty) hinCanonicalByDedupe.putIfAbsent(dk, () => base);
        }
        final slugKey = _dedupeKey(base.replaceAll(RegExp(r'\.(in|us|uk|pk|ca|ae)$'), ''));
        if (slugKey.isNotEmpty) hinCanonicalByDedupe.putIfAbsent(slugKey, () => base);
      } else if (!hasHin) {
        for (final n in names) {
          final dk = _dedupeKey(n);
          if (dk.isNotEmpty) nonHinDedupeSet.add(dk);
        }
      }
    }

    final hinLines = responses[2].body.split('\n');
    final hinTvgIds = <String>{};
    final hinUrls = <String>{};
    String? lastHinName;
    String? lastHinTvgId;
    for (final raw in hinLines) {
      final line = raw.trim();
      if (line.startsWith('#EXTINF:')) {
        lastHinName = line.split(',').last.trim();
        lastHinTvgId = RegExp(r'tvg-id="([^"]*)"').firstMatch(line)?.group(1) ?? '';
        if (lastHinTvgId.isNotEmpty) hinTvgIds.add(lastHinTvgId);
      } else if (line.isNotEmpty && !line.startsWith('#')) {
        hinUrls.add(line);
        if (lastHinName != null && lastHinTvgId != null && lastHinTvgId.isNotEmpty) {
          final dk = _dedupeKey(lastHinName);
          if (dk.isNotEmpty) {
            hinCanonicalByDedupe.putIfAbsent(dk, () => lastHinTvgId!.split('@').first.toLowerCase());
          }
        }
        lastHinName = null;
      }
    }

    final grouped = <String, List<MapEntry<int, String>>>{};
    final meta = <String, Map<String, String>>{};
    final regionalExclude = RegExp(
      r'\b(punjabi|punjab|marathi|gujarati|gujarat|bengali|bangla|tamil|telugu|malayalam|kannada|odia|oriya|assamese|kashmiri|sindhi|konkani|nepali|urdu|arabia|arabic|spanish|portuguese|chinese|russian|english|bhojpuri)\b',
      caseSensitive: false,
    );

    int qualityScore(String rawName, String? tvgId) {
      final lower = '$rawName ${tvgId ?? ''}'.toLowerCase();
      if (lower.contains('2160') || lower.contains('4k') || rawName.contains('⁴ᴷ')) return 2160;
      if (lower.contains('1080') || lower.contains('@hd') || rawName.contains('ᶠᴴᴰ') || rawName.contains('ᴴᴰ')) return 1080;
      if (lower.contains('720')) return 720;
      if (lower.contains('576')) return 576;
      if (lower.contains('480')) return 480;
      if (lower.contains('360')) return 360;
      return 500;
    }

    for (var i = 2; i < responses.length; i++) {
      if (responses[i].statusCode != 200) continue;
      final metaCfg = playlistEntries[i - 2];
      final isDiscovery = metaCfg['discovery'] == true;
      final isAbidrGist = metaCfg['abidr'] == true;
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

          final dk = _dedupeKey(safeName);
          final slugDk = rawBaseId.isNotEmpty
              ? _dedupeKey(rawBaseId.replaceAll(RegExp(r'\.(in|us|uk|pk|ca|ae)$'), ''))
              : '';
          final canonicalHin = hinCanonicalByDedupe[dk] ?? hinCanonicalByDedupe[slugDk];

          final exactFeedLangs = feedLangs[tvgId ?? ''] ?? [];
          final fallbackBaseLangs =
              rawBaseId.isNotEmpty ? (channelLangsByBase[rawBaseId]?.toList() ?? []) : <String>[];
          final langs = exactFeedLangs.isNotEmpty ? exactFeedLangs : fallbackBaseLangs;

          final isAllowedSport = sportsAllowIds.contains(rawBaseId);
          final hasRegionalWord = regionalExclude.hasMatch(safeName);

          final isHin = isDdSports10 ||
              isAbidrGist ||
              isAllowedSport ||
              langs.contains('hin') ||
              (tvgLang ?? '').toLowerCase().contains('hin') ||
              hinTvgIds.contains(tvgId ?? '') ||
              hinUrls.contains(line) ||
              (!isDiscovery && i == 2) ||
              (langs.isEmpty &&
                  !hasRegionalWord &&
                  !nonHinDedupeSet.contains(dk) &&
                  canonicalHin != null);

          if (isHin) {
            final baseId = isDdSports10
                ? 'ddsports.in@1.0'
                : (canonicalHin != null && (!rawBaseId.contains('.')))
                    ? canonicalHin
                    : (tvgId != null && tvgId.isNotEmpty && rawBaseId.contains('.'))
                        ? (isDistinctEdition ? '$rawBaseId@$suffix' : rawBaseId)
                        : (dk.isNotEmpty ? 'name:$dk' : _cleanBaseName(safeName).toLowerCase());

            // Strict zero-duplicate name merge check
            String targetKey = baseId;
            if (!grouped.containsKey(targetKey) && !isDdSports10 && !isDistinctEdition && dk.isNotEmpty) {
              for (final existingKey in grouped.keys) {
                if (existingKey != 'ddsports.in@1.0' && !existingKey.contains('@')) {
                  final existingName = meta[existingKey]?['name'] ?? '';
                  if (_dedupeKey(existingName) == dk) {
                    targetKey = existingKey;
                    break;
                  }
                }
              }
            }

            final score = isDdSports10
                ? 1080
                : isAbidrGist
                    ? 400
                    : qualityScore(safeName, tvgId);
            grouped.putIfAbsent(targetKey, () => []).add(MapEntry(score, line));
            meta.putIfAbsent(
              targetKey,
              () => {
                'name': isDdSports10 ? 'DD Sports 1.0' : _cleanBaseName(safeName),
                'tvgId': tvgId ?? '',
                'logo': logoUrl ?? '',
                'group': isDdSports10 || isAllowedSport
                    ? 'Sports'
                    : (groupTitle ?? ''),
              },
            );
            if ((meta[targetKey]!['logo'] ?? '').isEmpty && (logoUrl ?? '').isNotEmpty) {
              meta[targetKey]!['logo'] = logoUrl!;
            }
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

    // Fast non-blocking CDN + HTTPS priority ranking so channels are usable in seconds
    // without stalling first-time launch for 10-25 minutes probing 1,000+ URLs sequentially.
    int fastStreamScore(MapEntry<int, String> candidate) {
      final url = candidate.value;
      final lower = url.toLowerCase();
      final isFastCdn = lower.contains('cloudfront.net') ||
          lower.contains('akamaized.net') ||
          lower.contains('amagi.tv') ||
          lower.contains('sofast.tv') ||
          lower.contains('smartplaytv.in') ||
          lower.contains('vgcdn.net') ||
          lower.contains('fastly.net') ||
          lower.contains('jio.com') ||
          lower.contains('yupptv');
      final isHttps = lower.startsWith('https://');
      final cdnBonus = isFastCdn ? 350 : (isHttps ? 120 : 0);
      final qualityBonus = candidate.key >= 720 ? 180 : 0;
      return cdnBonus + qualityBonus;
    }

    final counters = Map<String, int>.from(categoryBases);
    final usedNums = <int>{};
    final built = <Channel>[];

    for (final entry in grouped.entries) {
      if (entry.value.isEmpty) continue;

      final info = meta[entry.key]!;
      final baseId = info['tvgId']!.split('@').first;
      final cats = channelCats[baseId] ?? [];
      final cat = _mapCategory(cats, info['group'] ?? '', info['name'] ?? '');
      final sortedStreams = List<MapEntry<int, String>>.from(entry.value)
        ..sort((a, b) => fastStreamScore(b).compareTo(fastStreamScore(a)));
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

    // If pre-verified cached/seed channels are already playing, verify playlists
    // quietly in background before swapping them in so dead streams never appear.
    if (channels.isNotEmpty) {
      final refined = await _refineStreamsInBackground(built);
      return refined.isNotEmpty ? refined : channels;
    }

    channels = built;
    filteredChannels = List.from(built);
    await _saveCachedChannels(built);
    notifyListeners();

    unawaited(_refineStreamsInBackground(built));
    return built;
  }

  Future<List<Channel>> _refineStreamsInBackground(List<Channel> currentList) async {
    final latencyMap = <String, int?>{};
    final urlsToCheck = <String>{};
    for (final ch in currentList) {
      if (ch.alternateStreams.isNotEmpty) {
        urlsToCheck.add(ch.alternateStreams.first);
        if (ch.alternateStreams.length > 1) {
          urlsToCheck.add(ch.alternateStreams[1]);
        }
      }
    }

    final probeClient = http.Client();
    try {
      final list = urlsToCheck.toList();
      const batchSize = 24;
      for (var i = 0; i < list.length; i += batchSize) {
        final end = (i + batchSize < list.length) ? i + batchSize : list.length;
        final batch = list.sublist(i, end);
        await Future.wait(
          batch.map((url) async {
            latencyMap[url] = await _probeStreamLatencyMs(probeClient, url);
          }),
        );
      }
    } finally {
      probeClient.close();
    }

    final refined = <Channel>[];
    for (final ch in currentList) {
      final liveMirrors = ch.alternateStreams.where((u) {
        final lat = latencyMap[u];
        return !latencyMap.containsKey(u) || lat != null;
      }).toList();

      if (liveMirrors.isEmpty) continue;

      liveMirrors.sort((a, b) {
        final la = latencyMap[a] ?? 900;
        final lb = latencyMap[b] ?? 900;
        return la.compareTo(lb);
      });

      refined.add(
        Channel(
          id: ch.id,
          tvgId: ch.tvgId,
          channelNumber: ch.channelNumber,
          autoChannelNumber: ch.autoChannelNumber,
          name: ch.name,
          logoUrl: ch.logoUrl,
          streamUrl: liveMirrors.first,
          alternateStreams: liveMirrors,
          category: ch.category,
          languages: ch.languages,
          isVerifiedHindi: ch.isVerifiedHindi,
          isFavourite: ch.isFavourite,
          isLocked: ch.isLocked,
        ),
      );
    }

    if (refined.isNotEmpty) {
      channels = refined;
      filteredChannels = List.from(refined);
      await _saveCachedChannels(refined);
      notifyListeners();
    }
    return refined;
  }

  Future<int?> _probeStreamLatencyMs(http.Client client, String url) async {
    final sw = Stopwatch()..start();
    try {
      final req = http.Request('GET', Uri.parse(url));
      req.headers['User-Agent'] =
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
      req.headers['Accept'] = '*/*';
      final res = await client.send(req).timeout(const Duration(milliseconds: 2000));
      if (res.statusCode < 200 || res.statusCode >= 400) {
        await res.stream.listen(null).cancel();
        return null;
      }
      if (url.toLowerCase().contains('.m3u')) {
        final chunk = await res.stream
            .take(1)
            .transform(const Utf8Decoder(allowMalformed: true))
            .join()
            .timeout(const Duration(milliseconds: 1500));
        if (!chunk.contains('#EXTM3U')) return null;
      } else {
        await res.stream.listen(null).cancel();
      }
      sw.stop();
      return sw.elapsedMilliseconds;
    } catch (_) {
      return null;
    }
  }

  String _mapCategory(List<String> apiCats, String groupTitle, String name) {
    final cleanedGroup = groupTitle
        .replaceAll(RegExp(r'^(?:hindi|english\s*\(india\))\s*-\s*', caseSensitive: false), '')
        .replaceAll(RegExp(r'\s*\(\d+\)\s*$'), '')
        .trim();
    final joined = '${apiCats.join(' ')} $cleanedGroup $name'.toLowerCase();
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
