import type { CapacitorConfig } from '@capacitor/cli';

// Debug-only native settings. Enable them for local builds with
//   CAP_DEBUG=true npx cap sync
// Release builds must NOT allow WebView debugging (anyone with USB access could
// read the session tokens) or mixed http content.
const isDebugBuild = process.env.CAP_DEBUG === 'true';

const config: CapacitorConfig = {
  appId: 'com.bandwith.app',
  appName: 'BandWith',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https'
    // No allowNavigation: other sites open in the system browser, never in here.
  },
  plugins: {
    SplashScreen: {
      // The launch screen is the splash's first frame (index.html): it stays until
      // the page has drawn that frame and hides it, and leaves by itself after
      // 10 s if the page never does (sooner, a slow phone would show plain black).
      launchShowDuration: 10000,
      launchAutoHide: true,
      launchFadeOutDuration: 120,
      backgroundColor: '#050505',
      showSpinner: false
    },
    // Edge-to-edge: the web view draws under transparent system bars and the
    // app pads its own content with --safe-top / --safe-bottom (theme.css).
    StatusBar: {
      overlaysWebView: true,
      // Light icons over the launch splash; the app sets its own tone after it (systemBars.ts).
      style: 'DARK'
    },
    SystemBars: {
      // Android: inject correct --safe-area-inset-* CSS variables
      insetsHandling: 'css',
      style: 'DARK'
    },
    Keyboard: {
      // 'native' shrinks the web view itself, so full-screen `fixed inset-0`
      // panels (chat composer, wizards) stay above the keyboard. 'body' only
      // resized <body> and, with contentInset 'never', left inputs hidden.
      resize: 'native',
      style: 'dark'
    },
    PushNotifications: {
      // No "alert"/"sound": with the app open the OS would show every push
      // before JS can skip the chat the user is reading. pushNotifications.ts
      // shows a local notification for everything else.
      presentationOptions: ["badge"]
    },
    LocalNotifications: {
      smallIcon: "ic_stat_notification",
      iconColor: "#050505",
      sound: "default"
    }
  },
  ios: {
    contentInset: 'never',
    preferredContentMode: 'mobile',
    backgroundColor: '#050505'
  },
  android: {
    // Behind the page until its first frame: the launch screen's black, not white.
    backgroundColor: '#050505',
    allowMixedContent: isDebugBuild,
    captureInput: false,
    webContentsDebuggingEnabled: isDebugBuild
  }
};

export default config;
