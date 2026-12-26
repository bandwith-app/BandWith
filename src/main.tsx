// First: takes a setlist from the website off the address before anything reads it.
import "./lib/siteSetlistCapture";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { Capacitor } from "@capacitor/core";
import { AuthProvider } from "./lib/AuthContext";
import { BandProvider } from "./lib/BandContext";
import { OnboardingProvider } from "./lib/OnboardingContext";
import { ThemeProvider } from "./lib/ThemeContext";
import App from "./app/App";
import { ErrorBoundary } from "./app/components/ui/ErrorBoundary";
import { UpdateRequired } from "./app/components/layout/UpdateRequired";
import { ApkFarewell } from "./app/components/layout/ApkFarewell";
import { StoreBanner } from "./app/components/layout/StoreBanner";
import { UnsentChangesSignOut } from './app/components/layout/UnsentChangesSignOut';
import { OfflineSignOutSheet } from './app/components/layout/OfflineSignOutSheet';
import { AppleAccountNotice } from './app/components/layout/AppleAccountNotice';
import { enableEdgeToEdge, lightBarsOverSplash } from "./lib/systemBars";
import { resyncBackdropAfterSplash } from "./lib/androidBackdrop";
import { installDuoLayout } from "./lib/deviceRegions";
import { installKeyboardInsets } from "./lib/keyboardInsets";
import { installSelectOnFocus } from "./lib/selectOnFocus";
import { installTextScale } from "./lib/textScale";
import { keepAppAwake } from "./lib/keepAwake";
import { watchTouches } from "./lib/someoneHere";
import { initAppAnalytics } from "./lib/appAnalytics";
import { installCrashReports } from "./lib/crashReports";
import { installStaleBuildReload } from "./lib/staleBuildReload";
import { installWebShell } from "./lib/webShell";
import { localeReady } from "./lib/i18n";
import { captureSignupSource } from "./lib/signupSource";

// Detect native platform and set safe margin attributes
if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add("is-native");
  if (Capacitor.getPlatform() === "android") {
    document.documentElement.classList.add("is-android");
    document.documentElement.setAttribute("data-platform", "android");
  }
  void enableEdgeToEdge();
  lightBarsOverSplash();
  // Android, older WebView: the strip above the page follows it once the launch splash is gone (P10).
  resyncBackdropAfterSplash();
  // Usage analytics stay off until the user says yes (src/lib/appAnalytics.ts).
  void initAppAnalytics();
}
// Where a sign-up comes from (?src=, utm_source, invite/deputy links, referrer), read
// before the app takes its flags off the address (src/lib/signupSource.ts).
captureSignupSource();
// A tab left open across a web release reloads onto the new build instead of
// failing on old file names (web only; src/lib/staleBuildReload.ts).
installStaleBuildReload();
// The app shell kept by a service worker on app.bandwith.fun, so it and the
// gigs saved for offline open with no signal (web only; src/lib/webShell.ts).
installWebShell();
// Crash reports (Settings › Privacy & account, on by default): JS errors on every platform, Crashlytics natively.
installCrashReports();
// The keyboard's window events (Keyboard plugin, iOS and Android); idle in a browser.
installKeyboardInsets();
// Tapping into a filled field selects its value, so typing replaces it (src/lib/selectOnFocus.ts).
installSelectOnFocus();
// Layout attributes (Duo rail, two panes, tablet width) on every platform, so
// the iPad layout also runs in Safari and on desktop browsers.
installDuoLayout();
// The phone's larger text: Home, its header and the bottom bar make room (src/lib/textScale.ts).
installTextScale();
// While BandWith is open in front, no device goes to sleep (src/lib/keepAwake.ts).
keepAppAwake();
// The screen being on says nothing of who is there: the last touch does (src/lib/someoneHere.ts).
watchTouches();

import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";
import "./styles/index.css";
import "./styles/duo-panes.css";
import "./styles/tablet.css";
import "./styles/home-day.css";
import "./styles/calendar.css";
import "./styles/large-text.css";
import "./styles/store-banner.css";

// The first screen renders once the app language's dictionary is in (only that
// one is loaded; English needs none). The launch splash covers the wait.
void localeReady().then(() => createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <ThemeProvider>
      <AuthProvider>
        <OnboardingProvider>
          <BandProvider>
            <ErrorBoundary fallback="app">
              <App />
              {/* Paid plans P4: below the server's minimum version, "Update BandWith". */}
              <UpdateRequired />
              {/* APK → Google Play: the last sideloaded APK sends its people to Play (farewell build only). */}
              <ApkFarewell />
              {/* Phone and tablet browsers: "Get the app" with the official store badge (remote switches, off by default). */}
              <StoreBanner />
              {/* Signing out with changes not sent yet asks first. */}
              <UnsentChangesSignOut />
              {/* Signing out with no internet asks first: getting back in needs it. */}
              <OfflineSignOutSheet />
              {/* A deleted account Apple could not be told about: where to remove BandWith there. */}
              <AppleAccountNotice />
            </ErrorBoundary>
          </BandProvider>
        </OnboardingProvider>
      </AuthProvider>
    </ThemeProvider>
  </MotionConfig>
));

// The launch splash (#bw-splash in index.html) plays and removes itself; it does
// not wait for React, so the app keeps booting underneath it.
