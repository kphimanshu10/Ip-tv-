#!/usr/bin/env bash
set -euo pipefail

echo "=========================================="
echo "  KP IPTV - Android 9+ TV APK Builder"
echo "  Package: com.kp.iptv (minSdkVersion 28)"
echo "=========================================="

if ! command -v flutter >/dev/null 2>&1; then
  echo "ERROR: Flutter SDK not found in PATH."
  echo "Install Flutter 3.24+ from https://docs.flutter.dev/get-started/install"
  exit 1
fi

if ! command -v java >/dev/null 2>&1; then
  echo "ERROR: Java JDK 17+ not found in PATH."
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "[1/3] Fetching Flutter packages..."
flutter pub get

echo "[2/3] Building compact Universal Android 9+ TV APK (release)..."
flutter build apk --release --obfuscate --split-debug-info=build/debug-info

OUTPUT_SRC="build/app/outputs/flutter-apk/app-release.apk"
OUTPUT_DEST="KP-IPTV-android9-tv.apk"

if [ ! -f "$OUTPUT_SRC" ]; then
  echo "ERROR: APK build did not produce $OUTPUT_SRC"
  exit 1
fi

cp "$OUTPUT_SRC" "$OUTPUT_DEST"

echo "[3/3] Success!"
echo "Universal APK ready: $SCRIPT_DIR/$OUTPUT_DEST"
echo ""
echo "To sideload onto your Android TV via ADB:"
echo "  adb connect <YOUR_TV_IP>:5555"
echo "  adb install -r $OUTPUT_DEST"
