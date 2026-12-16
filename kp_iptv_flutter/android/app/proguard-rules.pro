# Keep Flutter engine & embedding classes
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.util.** { *; }
-keep class io.flutter.view.** { *; }
-keep class io.flutter.** { *; }
-keep class io.flutter.plugins.** { *; }

# Suppress R8 missing-class errors for optional Google Play Core deferred-component hooks in Flutter
-dontwarn com.google.android.play.core.**
-dontwarn io.flutter.embedding.engine.deferredcomponents.**

# Keep KP IPTV launcher/MainActivity
-keep class com.kp.iptv.** { *; }

# Keep Media3 / ExoPlayer classes used by video_player for HLS playback
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**

# Keep Kotlin & annotation reflection targets
-keepclassmembers class * {
    @androidx.annotation.Keep <fields>;
    @androidx.annotation.Keep <methods>;
}
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
