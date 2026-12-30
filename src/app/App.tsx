import { useBackOnline } from "@/app/hooks/useBackOnline";
import { useState, useEffect, useLayoutEffect, useRef, Suspense, useCallback } from "react";
import { useAuth } from "@/lib/AuthContext";
import { useBand } from "@/lib/BandContext";
import AuthCallback from "./auth/callback";
import { SigningOutScreen, useSigningOut } from "./components/layout/SigningOutScreen";
import { useForgetSignOutFailed } from "./hooks/useSignOutFailedNotice";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { isOpenedFileUrl, receiveChartFile } from '@/lib/chartInbox';
import { inviteTokenFromUrl } from "@/lib/services/invitations";
import { INVITE_EVENT } from "@/lib/inviteOpen";
import { noteConfirmReturn, forgetInvite, inviteOpenings, openInvite, setInviteAside, takeLaunchInvite, useKeptInvite } from "@/lib/pendingInvite";
import { CREATE_BAND_EVENT } from "@/lib/createBandAsk";
import { START_PARAM, dropUrlParams } from "@/lib/authCallback";
import { useOnboarding } from "@/lib/OnboardingContext";
import { loadOnboardingResume, shouldResumeOnboarding } from '@/lib/onboardingResume';
import { useOwnPlace } from '@/lib/useOwnPlace';
import {
  claimPendingDeputyToken,
  deputyTokenFromUrl,
  pendingDeputyToken,
  savePendingDeputyToken,
  useDeputyClaim,
} from "@/lib/deputyClaim";
import { EMAIL_ACTION_PARAMS, emailActionFromUrl, savePendingEmailAction } from "@/lib/emailAction";
import { listMyDeputyGigs } from "@/lib/services/deputies";
import { useServerTimezoneSync } from "@/lib/deviceTimeZone";
import { supabase } from "@/lib/supabase";
import { splashAppMounted, splashWait } from "@/lib/splash";
import { LiveLockLayer } from "./components/livelock/LiveLockLayer";
import { clearLiveLock, lockGate, releaseLiveLock } from "@/lib/liveLock";
import { adoptLegacyAppLock, appLockSupported, markUnlocked, shouldLockOnLaunch } from "@/lib/appLock";
import { useServerLocaleSync } from "@/lib/i18n/serverLocale";
import { useDeletionSignOut } from "@/lib/useDeletionSignOut";
import { lazyScreen } from "./components/ui/lazyLayer";

const AuthenticatedApp = lazyScreen(() => import("./AuthenticatedApp"));
const QuickSignInOffer = lazyScreen(() => import("./components/onboarding/QuickSignInOffer"));
const SetNewPasswordScreen = lazyScreen(
  () => import("./components/onboarding/SetNewPasswordScreen")
);
const OnboardingFlow = lazyScreen(
  () => import("./components/onboarding/OnboardingFlow")
);
const DeputyHome = lazyScreen(() => import("./components/deputy/DeputyHome"));
const AppLockScreen = lazyScreen(() => import("./components/onboarding/AppLockScreen"));
const BandsLoadError = lazyScreen(() => import("./components/onboarding/BandsLoadError"));
const PendingInvitesPrompt = lazyScreen(() => import("./components/notifications/PendingInvitesPrompt").then((m) => ({ default: m.PendingInvitesPrompt })));
const InviteLinkNotice = lazyScreen(() => import("./components/notifications/InviteLinkNotice"));
const SiteSetlistSheet = lazyScreen(() => import("./components/setlists/SiteSetlistSheet").then((m) => ({ default: m.SiteSetlistSheet })));

// Remembers that this account has deputy gigs and no band, so the next
// launch opens "Sub gigs" straight away (checked again in the background).
const deputyHomeKey = (userId: string) => `bw_deputy_home:${userId}`;
const readDeputyHome = (userId?: string): boolean => {
  if (!userId) return false;
  try {
    return localStorage.getItem(deputyHomeKey(userId)) === "1";
  } catch {
    return false;
  }
};
const writeDeputyHome = (userId: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(deputyHomeKey(userId), "1");
    else localStorage.removeItem(deputyHomeKey(userId));
  } catch {
    /* ignore */
  }
};

/** Nothing to show yet. The launch splash stays closed over it (src/lib/splash.ts). */
const BlackScreen = () => {
  useLayoutEffect(() => splashWait(), []);
  return <div className="min-h-screen bg-background" />;
};

// Detect whether the current URL is an OAuth callback
// (contains a hash fragment with access_token or an auth code param)
const isAuthCallback = (): boolean => {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash;
  const search = window.location.search;
  const path = window.location.pathname;
  // Supabase implicit flow uses URL hash: #access_token=xxx
  if (hash && (hash.includes('access_token=') || hash.includes('type=recovery') || hash.includes('type=signup'))) return true;
  // PKCE flow uses query params: ?code=xxx
  if (search && search.includes('code=')) return true;
  // Also check if we're exactly on the /auth/callback path (sometimes used as entry point)
  if (path.endsWith('/auth/callback')) return true;
  return false;
};

export default function App() {
  return (
    <>
      <AppPages />
      {/* The lock in Live, over every page. */}
      <LiveLockLayer />
    </>
  );
}

function AppPages() {
  // The launch splash opens onto the first page that is not a BlackScreen.
  useEffect(() => splashAppMounted(), []);
  const { isAuthenticated, loading: authLoading, userMode, profile, isPasswordRecovery, user, signOut, refreshProfile } = useAuth();
  // 180: the server says this account is being deleted: the same sign-out.
  useDeletionSignOut(signOut);
  // The server writes some pushes (deputies) in the language of the app.
  useServerLocaleSync(isAuthenticated && !isPasswordRecovery ? user?.id : null, profile?.preferred_language, user?.user_metadata);
  // And "today" in the device's zone (vote deadlines, date moves; Codex #297 r8).
  useServerTimezoneSync(isAuthenticated && !isPasswordRecovery ? user?.id : null, profile?.timezone);
  const {
    startOnboarding,
    goToStep,
    resetOnboarding,
    resumeOnboarding,
    path: onboardingPath,
    joinedEarly,
    joinedBandId,
    joiningEarly,
    bandId: onboardingBandId,
    isComplete: onboardingDone,
  } = useOnboarding();
  // The band path made its band on "Name your band" and is still going: the
  // band list now has it, but the onboarding's next steps come first.
  const onboardingMidway = onboardingPath === 'creator' && !!onboardingBandId && !onboardingDone;
  const deputyClaim = useDeputyClaim();
  const { bands, selectedBand, selectBand, loading: bandsLoading, refreshBands, error: bandsError } = useBand();
  const [showOnboarding, setShowOnboarding] = useState(true);
  const prevAuthRef = useRef(isAuthenticated);
  // The last account seen here: the signed-in screens belong to it and start again for another
  // one (kept through a sign-out, which removes them by itself).
  const screensOf = useRef(user?.id);
  if (user?.id) screensOf.current = user.id;
  // Signed out (any screen, with or without a reload): the next screen is the
  // welcome screen, not the step the onboarding was on.
  useEffect(() => {
    if (authLoading) return;
    if (prevAuthRef.current && !isAuthenticated) resetOnboarding();
    prevAuthRef.current = isAuthenticated;
  }, [isAuthenticated, authLoading, resetOnboarding]);

  // App lock (src/lib/appLock.ts): decided once, when the session saved at
  // launch is known. A sign-in later in this run never locks.
  const [lock, setLock] = useState<'checking' | 'locked' | 'open'>(() => (appLockSupported() ? 'checking' : 'open'));
  useEffect(() => {
    if (lock !== 'checking' || authLoading) return;
    adoptLegacyAppLock(isAuthenticated);
    if (isAuthenticated && shouldLockOnLaunch(true)) {
      setLock('locked');
    } else {
      markUnlocked();
      setLock('open');
    }
  }, [lock, authLoading, isAuthenticated]);
  // Signed out from the lock screen: the next sign-in opens the app.
  useEffect(() => {
    if (lock === 'locked' && !authLoading && !isAuthenticated) {
      clearLiveLock();
      markUnlocked();
      setLock('open');
    }
  }, [lock, authLoading, isAuthenticated]);
  const handleUnlock = useCallback(() => {
    // Proved at the door: the lock left by Live goes with it, and what was waiting for it opens.
    releaseLiveLock();
    markUnlocked();
    setLock('open');
  }, []);
  const onboardingCompletedRef = useRef(false);
  // Another account signed in with no sign-out in between (a sign-in link, another tab): the
  // set-up the first one finished, or was on, says nothing about this one.
  const signedInAs = useRef(user?.id);
  const switched = !!signedInAs.current && !!user?.id && signedInAs.current !== user.id;
  if (switched) onboardingCompletedRef.current = false;
  useEffect(() => {
    if (signedInAs.current && user?.id && signedInAs.current !== user.id) resetOnboarding();
    signedInAs.current = user?.id;
  }, [user?.id, resetOnboarding]);

  // Invite link: `/invite?invite=<token>`, `/?invite=<token>` before 2.0.3, native `…://invite?invite=<token>`. Kept on
  // the device until it is over (pendingInvite.ts): signing up with Google or Apple loads the page again.
  useState(() => {
    const token = typeof window === 'undefined' ? null : inviteTokenFromUrl(window.location.href);
    if (token) openInvite(token);
    if (token) noteConfirmReturn(window.location.href);
    return null;
  });
  const invite = useKeptInvite();
  // Put aside by this account: only a tap on it brings it back.
  const inviteToken = invite && !(isAuthenticated && !!user?.id && invite.setAsideBy === user.id) ? invite.token : null;
  const inviteOpened = inviteToken ? inviteOpenings(inviteToken) : 0;

  // A button in the quiet band reminder email (`/?go=gig&band=<id>`, 230):
  // kept until the app is signed in and knows the bands (AuthenticatedApp).
  useState(() => {
    if (typeof window === 'undefined') return null;
    const action = emailActionFromUrl(window.location.href);
    if (action) savePendingEmailAction(action);
    return null;
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && emailActionFromUrl(window.location.href)) dropUrlParams(EMAIL_ACTION_PARAMS);
  }, []);

  useEffect(() => {
    // Drop the token from the address bar so a refresh doesn't re-open the invite.
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    // Deputy reply page → "Get BandWith": keep the token until signed in.
    const deputyToken = deputyTokenFromUrl(url.href);
    if (deputyToken) savePendingDeputyToken(deputyToken);
    if (url.searchParams.has('invite') || url.searchParams.has('band') || url.searchParams.has('deputy') || url.pathname === '/invite' || url.pathname === '/join') {
      url.searchParams.delete('invite');
      url.searchParams.delete('deputy');
      url.searchParams.delete('band');
      // An invite wins over the site's "Create your account" flag.
      url.searchParams.delete(START_PARAM);
      window.history.replaceState(window.history.state, '', (url.pathname === '/invite' || url.pathname === '/join' ? '/' : url.pathname) + url.search + url.hash);
    }
  }, []);

  // Signed in, the site's "Create your account" link (/?start=signup) has
  // nothing to open: drop the flag, so signing out later (it reloads the
  // page) starts on Welcome. Signed out, the onboarding reads it first.
  useEffect(() => {
    if (!authLoading && isAuthenticated) dropUrlParams([START_PARAM]);
  }, [authLoading, isAuthenticated]);

  // An invite code pasted in the app (Switch band › Join a band, A-13): as a link opened here.
  useEffect(() => {
    const open = (e: Event) => {
      const token = (e as CustomEvent<string>).detail;
      if (typeof token === 'string' && token) openInvite(token);
    };
    window.addEventListener(INVITE_EVENT, open);
    return () => window.removeEventListener(INVITE_EVENT, open);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // A MusicXML chord chart opened with the app (cold start or while running).
    void CapacitorApp.getLaunchUrl()
      .then((launch) => {
        const url = launch?.url;
        if (!url) return;
        const read = () => {
          if (isOpenedFileUrl(url)) return void receiveChartFile(url);
          // The invite that opened the app: its event can come before this screen listens.
          const token = inviteTokenFromUrl(url);
          if (token && takeLaunchInvite(url)) openInvite(token);
        };
        // Opened by a link while Live had left BandWith locked: read after the unlock.
        if ((isOpenedFileUrl(url) || inviteTokenFromUrl(url)) && lockGate(read, url)) return;
        read();
      })
      .catch(() => {});
    const openUrl = (url: string): void => {
      if (isOpenedFileUrl(url)) {
        void receiveChartFile(url);
        return;
      }
      const token = inviteTokenFromUrl(url);
      if (token) {
        takeLaunchInvite(url);
        openInvite(token);
      }
      const deputyToken = deputyTokenFromUrl(url);
      if (deputyToken) savePendingDeputyToken(deputyToken);
    };
    const handle = CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      // Locked in Live: nothing of the link is read until the device's own unlock.
      if (!lockGate(() => openUrl(url), url)) openUrl(url);
    });
    return () => {
      handle.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  // Deputy link: link the account as soon as the user is signed in.
  useEffect(() => {
    if (!isAuthenticated || authLoading || isPasswordRecovery) return;
    if (pendingDeputyToken()) void claimPendingDeputyToken();
  }, [isAuthenticated, authLoading, isPasswordRecovery, deputyClaim.pending]);

  // Before signing in: which band sent the link, for the welcome screen.
  const [deputyBand, setDeputyBand] = useState<string | null>(null);
  useEffect(() => {
    const token = pendingDeputyToken();
    if (isAuthenticated || authLoading || !token) return;
    let alive = true;
    void supabase.rpc('bw_deputy_request_view', { p_token: token }).then(({ data }) => {
      const band = (data as { band_name?: string } | null)?.band_name;
      if (alive && band) setDeputyBand(band);
    });
    return () => {
      alive = false;
    };
  }, [isAuthenticated, authLoading, deputyClaim.pending]);

  // An account with no band of its own but with deputy gigs lands on
  // "Sub gigs" instead of the band set-up (it can still start one).
  // So does one with something of their own (songs, dates), or whose only band has just gone: their
  // own Home, as after "No band yet" (useOwnPlace.ts).
  const choseSolo = userMode === 'solo' || profile?.user_mode === 'solo';
  const ownPlace = useOwnPlace({
    userId: isAuthenticated && !authLoading ? user?.id : undefined,
    bands: bandsLoading || (bandsError && bands.length === 0) ? null : bands,
    solo: choseSolo,
    onKept: refreshProfile,
  });
  const isSolo = choseSolo || ownPlace.place === 'own';
  const [deputyHome, setDeputyHome] = useState<boolean>(() => readDeputyHome(user?.id));
  const [skipDeputyHome, setSkipDeputyHome] = useState(false);
  useBackOnline(refreshBands, isAuthenticated && !!bandsError && bands.length === 0 && deputyHome);
  // "Set up your band" from Deputy gigs, then Back out of the onboarding: Deputy gigs again.
  useEffect(() => {
    if (skipDeputyHome && !onboardingPath) setSkipDeputyHome(false);
  }, [skipDeputyHome, onboardingPath]);
  useEffect(() => {
    if (!isAuthenticated || authLoading || bandsLoading || !user?.id) return;
    if (bands.length > 0 || isSolo) {
      writeDeputyHome(user.id, false);
      setDeputyHome(false);
      return;
    }
    setDeputyHome(readDeputyHome(user.id));
    let alive = true;
    void listMyDeputyGigs().then(({ data, error }) => {
      if (!alive || error) return;
      const on = data.bands.length > 0;
      writeDeputyHome(user.id, on);
      setDeputyHome(on);
    });
    return () => {
      alive = false;
    };
  }, [isAuthenticated, authLoading, bandsLoading, bands.length, isSolo, user?.id, deputyClaim.result]);

  // Handle manual navigation when user presses onComplete in the onboarding flow.
  // Defined early with useCallback to be stable across renders and available before any early return.
  const handleNavigationToDashboard = useCallback(() => {
    console.log("Navigating to dashboard!");
    onboardingCompletedRef.current = true;
    setShowOnboarding(false);
    // An invite they didn't take (it is forgotten once joined) doesn't come up again by itself.
    setInviteAside(user?.id);

    // Fire refreshBands in background to avoid blocking the transition
    refreshBands().catch(e => console.error("Error refreshing bands:", e));
  }, [refreshBands, user?.id]);

  // Said yes to an invite before signing in, with an account that has its bands (2-A1): the new one is read now that it
  // is theirs, opens, and one line says so. A new account goes through the set-up, whose last page says it.
  const [openingBand, setOpeningBand] = useState<string | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const openJoined = useCallback(async (bandId: string) => {
    setOpeningBand(bandId);
    // Joining switches a solo account to member (trigger 034).
    await refreshProfile();
    await refreshBands();
    await selectBand(bandId);
  }, [refreshProfile, refreshBands, selectBand]);
  useEffect(() => {
    if (!joinedBandId || showOnboarding || onboardingCompletedRef.current) return;
    resetOnboarding();
    void openJoined(joinedBandId).catch((e) => console.error('Error opening the band joined:', e));
  }, [joinedBandId, showOnboarding, resetOnboarding, openJoined]);
  useEffect(() => {
    if (!openingBand || selectedBand?.id !== openingBand) return;
    setOpeningBand(null);
    setJoined(selectedBand.name);
  }, [openingBand, selectedBand?.id, selectedBand?.name]);

  useEffect(() => {
    // If user is NOT authenticated, ALWAYS show onboarding/sign-in
    // and reset the completion flag
    if (!isAuthenticated && !authLoading) {
      onboardingCompletedRef.current = false;
      setShowOnboarding(true);
      return;
    }

    // If onboarding was completed during this session, NEVER show it again 
    if (onboardingCompletedRef.current) {
      setShowOnboarding(false);
      return;
    }
    
    if (authLoading || bandsLoading) return;

    // The band list couldn't be loaded: that is not "no bands" (render shows a retry screen).
    if (bandsError && bands.length === 0) return;
    
    // Not known yet whether anything is theirs.
    if (ownPlace.place === 'asking' || ownPlace.place === 'unread') return;

    // PLG: If user is in solo mode, skip onboarding entirely
    if (isSolo) {
      onboardingCompletedRef.current = true;
      setShowOnboarding(false);
      return;
    }

    // Joined from an invite right after making the account: the band is
    // there already, but the profile and welcome screens come first. (On a
    // cold start this is false, so someone who left halfway lands in the band.)
    if (joinedEarly) return;

    // The band was just made by the onboarding: its later steps stay on screen.
    if (onboardingMidway) {
      setShowOnboarding(true);
      return;
    }

    // A reload or an app the system closed halfway through the onboarding
    // (UX review 12-13, #1): back to the step reached, with its band.
    const saved = !onboardingPath ? loadOnboardingResume(user?.id) : null;
    if (saved && user?.id && shouldResumeOnboarding(saved, { userId: user.id, bandIds: bands.map((b) => b.id) })) {
      resumeOnboarding(saved);
      setShowOnboarding(true);
      return;
    }

    // Default logic: show onboarding if no bands exist
    setShowOnboarding(bands.length === 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `bands` is read through its length and ids
  }, [isAuthenticated, authLoading, bandsLoading, bands.length, bandsError, isSolo, ownPlace.place, joinedEarly, onboardingMidway, user?.id, resumeOnboarding]);

  // Add an effect to warn if we bypass onboarding but have no bands
  useEffect(() => {
    if (onboardingCompletedRef.current && bands.length === 0 && !bandsLoading && !authLoading) {
      console.warn("No bands returned after onboarding. This usually means a DB schema/RLS issue.");
    }
  }, [bands.length, bandsLoading, authLoading]);

  // A failed sign-out is wiping this device (signOutWipe, #296 round 12): until its reload only
  // "Signing out…" shows. No sign-in form and no auth callback, so nobody signs in while a sync
  // pass for the account that left may still be running (it would go on as the new account).
  const signingOut = useSigningOut();
  useForgetSignOutFailed(!authLoading && !isAuthenticated); // signed out after a wipe that threw: nothing to say (signOutNotice.ts)
  if (signingOut) {
    return <SigningOutScreen />;
  }

  // If the URL indicates an OAuth callback, render the callback page
  // which extracts the session from the URL and redirects to the app root
  if (isAuthCallback()) {
    return <AuthCallback />;
  }

  if (authLoading || lock === 'checking') {
    return <BlackScreen />;
  }

  // Cold start with a saved session: prove it's the owner before anything shows.
  if (lock === 'locked' && isAuthenticated) {
    return (
      <Suspense fallback={<BlackScreen />}>
        <AppLockScreen onUnlock={handleUnlock} />
      </Suspense>
    );
  }

  // Opened a password-reset link: ask for the new password before anything else.
  if (isAuthenticated && isPasswordRecovery) {
    return (
      <Suspense fallback={<BlackScreen />}>
        <SetNewPasswordScreen />
      </Suspense>
    );
  }

  // If bands are loading but we already know onboarding was completed, 
  // don't block navigation, allow it to render so the dashboard shows
  if (isAuthenticated && bandsLoading && !onboardingCompletedRef.current) {
    return <BlackScreen />;
  }

  // In no band: is anything here theirs? Neither Home nor "How do you start?" before the answer.
  if (isAuthenticated && ownPlace.place === 'asking') {
    return <BlackScreen />;
  }

  // Signed in but the band list didn't load: never send the user into
  // onboarding (it would offer solo mode and hide the bands they have).
  if (
    isAuthenticated &&
    !bandsLoading &&
    bands.length === 0 &&
    (bandsError || ownPlace.place === 'unread') &&
    !isSolo &&
    // An account that only plays as a sub: its gigs are on this device (no signal), not "your bands haven't been saved".
    !(deputyHome && !skipDeputyHome) &&
    !onboardingCompletedRef.current
  ) {
    return (
      <Suspense fallback={<BlackScreen />}>
        <BandsLoadError onRetry={bandsError ? refreshBands : ownPlace.askAgain} onSignOut={() => void signOut()} />
      </Suspense>
    );
  }

  // An invite link opened while signed in (onboarding is not shown).
  const inviteNotice = inviteToken && !joiningEarly ? (
    <Suspense fallback={null}>
      <InviteLinkNotice
        key={`${inviteToken}:${inviteOpened}`}
        token={inviteToken}
        opened={inviteOpened > 0}
        onDone={() => forgetInvite(inviteToken)}
        onLater={() => setInviteAside(user?.id)}
        onOpenBand={(id) => void refreshBands().catch(() => {}).then(() => selectBand(id))}
        onJoined={(id) => void openJoined(id).catch((e) => console.error('Error opening the band joined:', e))}
        onSignOut={() => void signOut()}
      />
    </Suspense>
  ) : null;

  // A deputy without a band: their gigs (with the claim's result), and a way to a band.
  if (
    isAuthenticated &&
    !bandsLoading &&
    bands.length === 0 &&
    !isSolo &&
    !skipDeputyHome &&
    !onboardingCompletedRef.current &&
    (deputyHome || deputyClaim.pending || !!deputyClaim.result)
  ) {
    return (
      <Suspense fallback={<BlackScreen />}>
        <DeputyHome
          onStartBand={() => {
            deputyClaim.dismiss();
            startOnboarding('creator');
            goToStep(1);
            setSkipDeputyHome(true);
          }}
          onSignOut={() => {
            deputyClaim.dismiss();
            void signOut();
          }}
        />
        {/* A sub invited to a band: answered from here too, not only from the band set-up. */}
        {inviteNotice}
        <Suspense fallback={null}>
          <PendingInvitesPrompt userId={user?.id} onJoined={() => void refreshBands()} />
        </Suspense>
      </Suspense>
    );
  }

  // Show onboarding for unauthenticated users or existing users who haven't completed
  // (`showOnboarding` is a drawing behind: with a Home of their own it is never even for one frame).
  if ((!isAuthenticated || (showOnboarding && !isSolo)) && !onboardingCompletedRef.current) {
    return (
      <Suspense fallback={<BlackScreen />}>
        <OnboardingFlow
          onComplete={handleNavigationToDashboard}
          inviteToken={inviteToken ?? undefined}
          inviteOpened={inviteOpened}
          deputyBand={!isAuthenticated ? deputyBand : null}
        />
      </Suspense>
    );
  }

  // The setlist made on the website, added: its band, then its page (as from a notification).
  const openSiteSetlist = (bandId: string, setlistId: string) => {
    void Promise.resolve(selectedBand?.id === bandId ? undefined : selectBand(bandId)).then(() => {
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'repertoire', focus: { kind: 'setlist', id: setlistId } } }));
      }, 150);
    });
  };

  // Default: show the main authenticated app
  return (
    <Suspense fallback={<BlackScreen />}>
      <AuthenticatedApp key={screensOf.current} left={ownPlace.left} joined={joined} onJoinedSaid={() => setJoined(null)} />
      {/* "Enable Face ID?" after a password sign-in that worked (E-17). */}
      <QuickSignInOffer />
      {/* A setlist from the website waits on this device (an invite comes first). */}
      {user?.id && (
        <SiteSetlistSheet
          key={`site-setlist:${user.id}`}
          userId={user.id}
          bands={bands}
          currentBandId={selectedBand?.id ?? null}
          hidden={!!inviteToken || deputyClaim.pending || !!deputyClaim.result}
          onCreateBand={() => window.dispatchEvent(new Event(CREATE_BAND_EVENT))}
          onOpenSetlist={openSiteSetlist}
        />
      )}
      {inviteNotice}
    </Suspense>
  );
}
