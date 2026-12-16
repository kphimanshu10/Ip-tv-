# KP IPTV — Changelog

## v2.2.0 (Phase 2 Upgrade on `kananinirav/Indian-IPTV-App`)
- **Rebranded & Android 9 TV Configured**: Package ID `com.kp.iptv`, `minSdkVersion 28`, Leanback launcher support, forced 16:9 landscape orientation.
- **Strict Hindi-Only Channel Filtering**: Uses `kananinirav/Indian-IPTV-App/data/streams.csv` joined with `iptv-org` `channels.json`, `feeds.json`, `logos.json`, and `hin.m3u` to surface verified Hindi channels while hiding unverified/non-Hindi feeds.
- **DTH Category & Numbering Engine**: Sports (`001+`), Entertainment (`101+`), Movies (`201+`), News (`301+`), Music (`401+`), Kids (`501+`), Devotional (`601+`), Regional (`701+`), Documentary (`801+`) with duplicate-safe manual numbering.
- **Numeric Remote Input & D-Pad Navigation**: 1–5 digit entry with 2-second auto-tune, UP/DOWN channel stepping, OK mini-preview browser, LAST channel recall, INFO bar, MENU, and BACK handling.
- **Favourites, 4-Digit PIN Lock, Stream Diagnostics, JSON Backup & Sleep Timer**.
