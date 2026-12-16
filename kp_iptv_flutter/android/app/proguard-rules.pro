# Keep Flutter engine & embedding classes
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.util.** { *; }
-keep class io.flutter.view.** { *; }
-keep class io.flutter.** { *; }
-keep class io.flutter.plugins.** { *; }

# Keep KP IPTV launcher/MainActivity
-keep class com.kp.iptv.** { *; }

# Keep Media3 / ExoPlayer classes used by video_player for HLS playback
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**

# Keep Kotlin & SharedPreferences reflection targets
-keepclassmembers class * {
    @androidx.annotation.Keep <fields>;
    @androidx.annotation.Keep <methods>;
}
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
