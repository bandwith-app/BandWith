import { createClient } from '@supabase/supabase-js';
import { signUpReturnUrl } from './pendingInvite';
import { planAwareFetch } from './planLimit';
import { Capacitor } from '@capacitor/core';
import { createDemoClient } from './demo/demoClient';
import { refreshDeadlineFetch, refreshWithoutBlocking } from './authRefresh';
import { isOfflineAuthError, parseStoredSession } from './authSession';
import { noteRecovery, passwordUpdateWithToken, recoveryExchangeFetch } from './recoveryProof';
import { signupSourceMeta } from './signupSource';
import { getLocale } from './i18n';
import { authStorageKey, supabaseClientUrl } from './supabaseEndpoint';
import { capacitorSecureStore, createNativeSessionStorage } from './nativeSessionStorage';
import { syncedFetch } from './lastSynced';
import { writeDeadlineFetch } from './writeDeadline';
import { signedInFetch } from './signedInFetch';
import { noteLateAnswer, patience, readDeadlineFetch } from './readDeadline';
import { answerNotingFetch, getIsNetworkOnline, setServerProbe } from './offline/networkState';

// The project host (<ref>.supabase.co): native apps connect here, and the
// session's storage key is always derived from it.
const projectUrl = import.meta.env.VITE_SUPABASE_URL;
// Web builds connect through the custom domain (supabaseEndpoint.ts).
const supabaseUrl = supabaseClientUrl({
  projectUrl,
  webUrl: import.meta.env.VITE_SUPABASE_WEB_URL,
  native: Capacitor.isNativePlatform(),
});
// Publishable key (sb_publishable_…): safe to ship in the app, RLS applies.
// Read from the build env only; the legacy JWT anon key is no longer used.
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/**
 * Demo mode (development builds only): the app runs on an in-memory fake
 * backend with sample data, and any sign-in opens the demo account. It turns
 * on when VITE_DEMO_MODE=true or when the Supabase env vars are missing.
 * `import.meta.env.DEV` is false in production builds, so it can never ship.
 */
export const isDemoMode =
  import.meta.env.DEV &&
  (import.meta.env.VITE_DEMO_MODE === 'true' || !supabaseUrl || !supabasePublishableKey);

if (isDemoMode) {
  console.info('[BandWith] Demo mode: using local sample data, no Supabase connection.');
} else if (!supabaseUrl || !supabasePublishableKey) {
  console.warn('Missing Supabase environment variables');
}

const signedIn = {
  publicKey: supabasePublishableKey || 'placeholder-key',
  hasSession: async (): Promise<boolean> => !!(await readStoredSession()),
  token: async (): Promise<string | null> => (await supabase.auth.getSession()).data.session?.access_token ?? null,
};

// Create a Supabase client using the standard browser client.
// The @supabase/ssr createServerClient is for Next.js/Remix server environments
// and interferes with session persistence in a standard SPA.
// We use createClient which automatically handles localStorage in the browser
// and works correctly with OAuth redirect flows.
export const supabase = isDemoMode
  ? (createDemoClient() as unknown as ReturnType<typeof createClient>)
  : createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabasePublishableKey || 'placeholder-key',
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      // PKCE: the auth code can only be exchanged by the app instance that
      // started the flow (it holds the code_verifier), so a crafted deep link
      // can no longer log the user into someone else's account.
      flowType: 'pkce',
      // Same key on the project host and on the custom domain, so switching
      // the web app to auth.bandwith.fun keeps everyone signed in.
      storageKey: authStorageKey(projectUrl),
      // Native apps: the phone's secure storage, written at once (a token
      // written to localStorage just before the app closed was lost, and the
      // spent one came back: nativeSessionStorage.ts). Web: localStorage.
      storage: Capacitor.isNativePlatform() ? createNativeSessionStorage(capacitorSecureStore()) : undefined,
    },
    // Paid plans P3b: a refusal over the band's plan opens its prompt, from any screen.
    // Audit 04 #2: this tab's own reset-link exchange is noted (recoveryProof.ts).
    // Offline phase 1: every database answer notes the time, for the offline bar (lastSynced.ts).
    // Codex review 12-13 A4: any answer from the server ends an "offline"
    // that a hung request reported (networkState.ts).
    // Dec 24: a read with no answer on a Wi-Fi without internet ends, and the app says offline (readDeadline.ts).
    // Dec 23: a write with no answer ends after 15 s, never a form that stays closed (writeDeadline.ts).
    // Dec 31: a request made while the sign-in is being renewed never goes out as nobody's (signedInFetch.ts).
    global: { fetch: planAwareFetch(recoveryExchangeFetch(signedInFetch(refreshDeadlineFetch(syncedFetch(readDeadlineFetch(answerNotingFetch(writeDeadlineFetch(fetch.bind(globalThis)))))), signedIn))) },
  }
);

// No signal: a session past its hour is never waited for (authRefresh.ts).
refreshWithoutBlocking(supabase.auth);

// Offline after a hung request while the device is online (A4): the hook
// asks the server now and then. Any HTTP answer counts, within 5 s; one that
// comes later still says it is there, and the app then waits longer (readDeadline.ts).
if (!isDemoMode && supabaseUrl) {
  setServerProbe(async () => {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const giveUp = setTimeout(() => ctrl?.abort(), 25_000);
    let late = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const asked = fetch(`${supabaseUrl}/auth/v1/health`, {
        headers: { apikey: supabasePublishableKey || '' },
        cache: 'no-store',
        signal: ctrl?.signal,
      }).then(
        () => {
          if (late) noteLateAnswer();
          return true;
        },
        () => false,
      ).finally(() => clearTimeout(giveUp));
    const tooLate = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        late = true;
        resolve(false);
      }, 5_000 * patience());
    });
    return Promise.race([asked, tooLate]).finally(() => clearTimeout(timer));
  });
}

// No signal: a failed read is not tried again after 1, 2 and 4 s (the
// library's default), which only kept the screen empty for seconds at a
// cold start (owner, 12-11). Read when each query is built; online, the
// library's own retries stay.
try {
  const rest = (supabase as unknown as { rest?: object }).rest;
  if (rest) {
    Object.defineProperty(rest, 'retry', {
      configurable: true,
      get: () => (getIsNetworkOnline() ? undefined : false),
      set: () => {},
    });
  }
} catch {
  /* demo / test clients */
}

// Audit 04 #2: only a reset link that really signed this account in may open
// the new-password screen. Subscribed here, before the client handles the
// link at start, so the event is never missed. The same event broadcast from
// another tab records nothing: noteRecovery needs this tab's own exchange.
try {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') noteRecovery(session?.user?.id, undefined, undefined, session?.access_token);
  });
} catch {
  /* demo / test clients without auth events */
}

// Auth helpers
export const signUp = async (
  email: string,
  password: string,
  metadata?: { full_name?: string }
) => {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Where the sign-up came from (src/lib/signupSource.ts, plan live-v2 A4).
      // And the app's language, for the sign-in emails (supabase/email-templates).
      data: { ...metadata, ...signupSourceMeta(), language: getLocale() },
      // With email confirmation on, the link brings the person back to the
      // app (deep link on iOS/Android), not to the web page.
      // Who came by a band's link gets it back, also confirming on another device.
      emailRedirectTo: signUpReturnUrl(getAuthCallbackUrl),
    },
  });
  return { data, error };
};

export const signIn = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  return { data, error };
};

export const signInWithOAuth = async (provider: 'google' | 'apple') => {
  const isNative = Capacitor.isNativePlatform();
  // For native apps, use deep link redirect with platform-specific scheme
  // iOS uses app.bandwith.mobile://, Android uses com.bandwith.app://
  const redirectTo = getAuthCallbackUrl();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      // Use skipBrowserRedirect: true for native so we can manually open the URL
      // in an in-app browser (Custom Chrome Tab) instead of a full redirect
      skipBrowserRedirect: isNative,
    },
  });
  
  if (error) {
    console.error('[OAuth] Error:', error);
    return { data, error };
  }
  
  // For native, open the browser manually using Capacitor Browser plugin
  // This gives a clean in-app browser instead of showing the Supabase URL
  if (isNative && data?.url) {
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ 
        url: data.url,
        // Never 'popover': on iPad that window stays blank (App Review, Dec 2026).
        presentationStyle: 'fullscreen',
      });
    } catch (browserErr) {
      console.error('[OAuth] Failed to open browser:', browserErr);
    }
  }
  
  return { data, error };
};

/**
 * Signs out. `keepDeviceSession`: quick sign-in (Face ID / fingerprint) holds
 * this session's refresh token, so only forget it on this device instead of
 * revoking it on the server; the next quick sign-in resumes it.
 */
export const signOut = async (opts?: { keepDeviceSession?: boolean }) => {
  const auth = supabase.auth as unknown as { _removeSession?: () => Promise<void> };
  if (opts?.keepDeviceSession && typeof auth._removeSession === 'function') {
    try {
      await auth._removeSession(); // clears storage and emits SIGNED_OUT
      return { error: null };
    } catch {
      // fall through to a normal sign-out
    }
  }
  const { error } = await supabase.auth.signOut();
  if (!error) return { error: null };
  // Offline (or the server unreachable) the server sign-out fails and the
  // library keeps the session. Signing out must still work: end it on this
  // device (the stored session is removed and SIGNED_OUT is emitted).
  if (typeof auth._removeSession === 'function') {
    try {
      await auth._removeSession();
      return { error: null };
    } catch {
      // fall through
    }
  }
  return { error };
};

/**
 * The session stored on this device, without the network (see
 * authSession.ts). Null in demo mode or when there is none.
 */
export const readStoredSession = async () => {
  const auth = supabase.auth as unknown as {
    storage?: { getItem: (key: string) => string | null | Promise<string | null> };
    storageKey?: string;
  };
  if (!auth.storage || !auth.storageKey) return null;
  try {
    return parseStoredSession(await auth.storage.getItem(auth.storageKey));
  } catch {
    return null;
  }
};

/** How long the app waits for a fresh session before it opens on the stored one. */
export const STORED_SESSION_AFTER_MS = 2500;

/**
 * `getSession()`, but offline it falls back to the stored session instead of
 * reporting "signed out" (expired access token, refresh not possible). With a
 * signal too weak to refresh it, the stored session is used after a moment:
 * the refresh goes on, and the client's own events bring the new token
 * (TOKEN_REFRESHED) or end the session (SIGNED_OUT).
 */
export const getSessionOfflineSafe = async () => {
  const fresh = supabase.auth.getSession();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), STORED_SESSION_AFTER_MS);
  });
  try {
    const inTime = await Promise.race([fresh, late]);
    if (!inTime) {
      const stored = await readStoredSession();
      if (stored) {
        fresh.catch(() => {}); // nobody waits for it any more
        return { session: stored, offline: true };
      }
    }
  } finally {
    clearTimeout(timer);
  }
  const { data, error } = await fresh;
  if (data?.session) return { session: data.session, offline: false };
  if (error && isOfflineAuthError(error)) {
    const stored = await readStoredSession();
    if (stored) return { session: stored, offline: true };
  }
  return { session: null, offline: false };
};

/** Deep-link (native) or web URL that Supabase redirects auth flows back to. */
export const getAuthCallbackUrl = (params?: Record<string, string>) => {
  const query = params ? `?${new URLSearchParams(params).toString()}` : '';
  if (Capacitor.isNativePlatform()) {
    const scheme = Capacitor.getPlatform() === 'ios' ? 'app.bandwith.mobile' : 'com.bandwith.app';
    return `${scheme}://auth/callback${query}`;
  }
  return `${window.location.origin}/auth/callback${query}`;
};

/** Query flag added to the reset-password redirect so the app knows to ask for a new password. */
export const RECOVERY_FLAG = 'bw_recovery';

export const resetPassword = async (email: string) => {
  // Inside Capacitor `window.location.origin` is https://localhost, a dead page
  // for a link opened from an email, so native uses the app's deep link.
  const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getAuthCallbackUrl({ [RECOVERY_FLAG]: '1' }),
  });
  return { data, error };
};

export const updatePassword = async (password: string) => {
  const { data, error } = await supabase.auth.updateUser({ password });
  return { data, error };
};

/**
 * The reset form's change (Codex review #287 round 4): with the access token
 * of the session the reset link signed in, not the shared session another
 * tab may have switched (recoveryProof.ts).
 */
export const updatePasswordWithToken = passwordUpdateWithToken(supabaseUrl || 'https://placeholder.supabase.co', supabasePublishableKey || 'placeholder-key');

// Offline-safe getUser wrapper: resolves from persisted local session first
// so offline operations never fail with "Not authenticated" when a session exists.
const originalGetUser = supabase.auth.getUser.bind(supabase.auth);
supabase.auth.getUser = (async (jwt?: string) => {
  if (!jwt) {
    try {
      const { session } = await getSessionOfflineSafe();
      if (session?.user) {
        return { data: { user: session.user }, error: null } as any;
      }
    } catch {
      // Fall through to network getUser
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { data: { user: null }, error: new Error('Offline') as any };
    }
  }
  return originalGetUser(jwt);
}) as typeof supabase.auth.getUser;

export const getSafeUser = () => supabase.auth.getUser();

export const getCurrentUser = async () => {
  const {
    data: { user },
    error,
  } = await getSafeUser();
  return { user, error };
};

export const getSession = async () => {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  return { session, error };
};

// Onboarding progress helpers
export const getOnboardingProgress = async (userId: string) => {
  const { data, error } = await supabase
    .from('onboarding_progress')
    .select('*')
    .eq('user_id', userId)
    .single();

  return { data, error };
};

/**
 * Saves a person's onboarding progress (one row each). `path` goes with every
 * save: the row may not exist yet and the column is NOT NULL, and the conflict
 * is on user_id, not on the row's own id.
 */
export const updateOnboardingProgress = async (
  userId: string,
  updates: {
    path: 'solo' | 'creator' | 'joiner';
    current_step?: number;
    completed_steps?: string[];
    skipped_steps?: string[];
    checklist_dismissed?: boolean;
    completed_at?: string;
    duration_seconds?: number;
  }
) => {
  const { data, error } = await supabase
    .from('onboarding_progress')
    .upsert(
      {
        user_id: userId,
        ...updates,
      },
      { onConflict: 'user_id' },
    )
    .select()
    .single();

  return { data, error };
};

export const createOnboardingProgress = async (
  userId: string,
  path: 'creator' | 'joiner'
) => {
  const { data, error } = await supabase
    .from('onboarding_progress')
    .insert({
      user_id: userId,
      path,
      current_step: 0,
      started_at: new Date().toISOString(),
    })
    .select()
    .single();

  return { data, error };
};
