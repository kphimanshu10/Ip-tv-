# KP IPTV — Android TV Build & Installation Instructions

## Prerequisites (Local Machine)
- Flutter SDK (`>= 3.2.1`)
- Android Studio / Android SDK Platform 34+ & Build Tools
- Java JDK 17

## Build APK Locally
```bash
cd kp_iptv_flutter
flutter pub get
flutter build apk --release
```
Output APK: `kp_iptv_flutter/build/app/outputs/flutter-apk/app-release.apk`

## Install on Android 9+ Smart TV via ADB
```bash
adb connect <TV_IP_ADDRESS>:5555
adb install -r build/app/outputs/flutter-apk/app-release.apk
```
