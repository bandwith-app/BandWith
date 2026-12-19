# Rules for R8, which runs only on the Google Play build (build type `play` in build.gradle).
# Capacitor (every `public class … extends Plugin`, with its methods), Firebase, AndroidX, Play
# billing and RevenueCat ship their own rules inside their libraries. A new native plugin of ours
# must stay `public`: the bridge finds it, and its methods, by name.

# The bridge also reads the plugins' annotations (@CapacitorPlugin, @Permission) at run time. No class
# implements them, so R8 treats the values it would read as null: without this rule the app crashes
# at the first permission check (notifications, Bluetooth).
-keep @interface com.getcapacitor.annotation.** { *; }
-keep @interface com.getcapacitor.PluginMethod { *; }
-keep @interface com.getcapacitor.NativePlugin { *; }

# Crash reports keep their line numbers; the mapping file turns the short names back
# (uploaded to Crashlytics by the build, and inside the bundle for the Play Console).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
