import 'dart:convert';
import 'dart:io';
import 'package:path_provider/path_provider.dart';

class BackupService {
  static Future<File> exportBackup({
    required Map<String, int> channelNumbers,
    required List<String> favouriteIds,
    required List<String> lockedIds,
    required String? lastChannelId,
  }) async {
    final payload = {
      'schemaVersion': 1,
      'appName': 'KP IPTV',
      'exportedAt': DateTime.now().toIso8601String(),
      'channelNumberOverrides': channelNumbers,
      'favouriteIds': favouriteIds,
      'lockedChannelIds': lockedIds,
      'lastWatchedChannelId': lastChannelId,
    };
    final dir = await getExternalStorageDirectory() ??
        await getApplicationDocumentsDirectory();
    final file = File('${dir.path}/kp_iptv_backup.json');
    return file.writeAsString(const JsonEncoder.withIndent('  ').convert(payload));
  }
}
