@echo off
setlocal enabledelayedexpansion

echo ==========================================
echo   KP IPTV - Android 9+ TV APK Builder
echo   Package: com.kp.iptv (minSdkVersion 28)
echo ==========================================

where flutter >nul 2>nul
if %ERRORLEVEL% neq 0 (
  echo ERROR: Flutter SDK not found in PATH.
  echo Install Flutter 3.24+ from https://docs.flutter.dev/get-started/install
  pause
  exit /b 1
)

where java >nul 2>nul
if %ERRORLEVEL% neq 0 (
  echo ERROR: Java JDK 17+ not found in PATH.
  pause
  exit /b 1
)

cd /d "%~dp0"

echo [1/3] Fetching Flutter packages...
call flutter pub get
if %ERRORLEVEL% neq 0 exit /b %ERRORLEVEL%

echo [2/3] Building compact Universal Android 9+ TV APK ^(release^)...
call flutter build apk --release --obfuscate --split-debug-info=build/debug-info
if %ERRORLEVEL% neq 0 exit /b %ERRORLEVEL%

set "OUTPUT_SRC=build\app\outputs\flutter-apk\app-release.apk"
set "OUTPUT_DEST=KP-IPTV-android9-tv.apk"

if not exist "%OUTPUT_SRC%" (
  echo ERROR: APK build did not produce %OUTPUT_SRC%
  exit /b 1
)

copy /Y "%OUTPUT_SRC%" "%OUTPUT_DEST%" >nul

echo [3/3] Success!
echo Universal APK ready: %~dp0%OUTPUT_DEST%
echo.
echo To sideload onto your Android TV via ADB:
echo   adb connect ^<YOUR_TV_IP^>:5555
echo   adb install -r %OUTPUT_DEST%
pause
