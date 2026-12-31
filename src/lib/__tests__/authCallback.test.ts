import { describe, it, expect, beforeEach } from 'vitest';
import {
  authScreenFromUrl,
  dropUrlParams,
  authScreenUrl,
  callbackProblem,
  callbackProblemText,
  callbackUrlError,
  markLaunchUrlHandled,
  recoveryRefusedText,
  wasLaunchUrlHandled,
} from '../authCallback';
import { setLocalePref } from '../i18n';
import { authErrorMessage } from '../authErrors';
import vercelJson from '../../../vercel.json?raw';
import authCtx from '../AuthContext.tsx?raw';

// The link a tester got (Android Chrome): reset link already used.
const TESTER_SEARCH =
  '?bw_recovery=1&error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
const TESTER_HASH = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';

describe('auth callback errors', () => {
  beforeEach(() => setLocalePref('en'));

  it('reads the error from the query or the fragment', () => {
    expect(callbackUrlError(TESTER_SEARCH, TESTER_HASH)).toEqual({
      error: 'access_denied',
      code: 'otp_expired',
      description: 'Email link is invalid or has expired',
    });
    expect(callbackUrlError('?bw_recovery=1', TESTER_HASH)?.code).toBe('otp_expired');
    expect(callbackUrlError('?code=abc', '')).toBeNull();
    expect(callbackUrlError('', '')).toBeNull();
  });

  it('tells an expired link from a cancelled sign-in', () => {
    expect(callbackProblem(callbackUrlError(TESTER_SEARCH, TESTER_HASH))).toBe('link_expired');
    expect(callbackProblem({ error: 'access_denied', code: '', description: 'The user denied the request' })).toBe('cancelled');
    expect(callbackProblem({ code: 'flow_state_not_found', message: 'invalid flow state, no valid flow state found' })).toBe('link_expired');
    expect(callbackProblem({ code: 'bad_code_verifier' })).toBe('link_expired');
    expect(callbackProblem({ code: 'pkce_code_verifier_not_found', message: 'PKCE code verifier not found in storage.' })).toBe('other_browser');
    expect(callbackProblem({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' })).toBe('network');
    expect(callbackProblem(null)).toBe('unknown');
    expect(callbackProblem(new Error('boom'))).toBe('unknown');
  });

  it('explains a used reset link and offers a new one', () => {
    const text = callbackProblemText('link_expired', true);
    expect(text.title).toBe('Link expired');
    expect(text.body).toMatch(/email apps open links before you do/);
    expect(callbackProblemText('other_browser', true).body).toMatch(/same browser/);
    expect(callbackProblemText('cancelled', false).title).toBe('Sign-in didn’t complete');
    expect(callbackProblemText('unknown', false).body).toMatch(/Sign in again/);
    expect(callbackProblemText('network', true).body).toBe('Check your connection and try again.');
  });

  // Codex review #287 round 4: a reset form that can't prove the account says
  // to ask for a new link, in every language, instead of "open it elsewhere".
  it('a refused password change says to ask for a new link', async () => {
    await setLocalePref('en');
    expect(recoveryRefusedText()).toBe('This reset link can no longer change your password. Ask for a new link and open it on this device.');
    for (const l of ['it', 'es', 'fr', 'de', 'pt'] as const) {
      await setLocalePref(l);
      expect(recoveryRefusedText()).not.toMatch(/reset link can no longer/);
    }
    expect(authCtx).toMatch(/new AuthError\(recoveryRefusedText\(\), 403, 'recovery_not_verified'\)/);
    // The reset screen shows authErrorMessage(error): it must keep these words.
    await setLocalePref('en');
    expect(authErrorMessage({ message: 'x', status: 403, code: 'recovery_not_verified' })).toBe(recoveryRefusedText());
  });

  it('translates', () => {
    setLocalePref('it');
    expect(callbackProblemText('link_expired', true).title).toBe('Link scaduto');
  });

  // Google / Apple sign-in that would create a new account while the beta is
  // full (migration 128): Auth comes back with its generic database error.
  it('says accounts are paused when Google or Apple could not create the account', () => {
    setLocalePref('en');
    const url = '?error=server_error&error_code=unexpected_failure&error_description=Database+error+saving+new+user';
    expect(callbackProblem(callbackUrlError(url, ''))).toBe('beta_full');
    const text = callbackProblemText('beta_full', false);
    expect(text.title).toBe('We can’t create new accounts right now');
    expect(text.body).toMatch(/ciao@bandwith\.fun.*email the invite was sent to/);
    expect(`${text.title} ${text.body}`).not.toMatch(/waitlist|beta|full for now/i);
  });
});

describe('screen to open after a dead link', () => {
  it('only accepts the two screens', () => {
    expect(authScreenFromUrl('?bw_screen=forgot-password')).toBe('forgot-password');
    expect(authScreenFromUrl('?bw_screen=sign-in')).toBe('sign-in');
    expect(authScreenFromUrl('?bw_screen=flow')).toBeNull();
    expect(authScreenFromUrl('')).toBeNull();
    expect(authScreenUrl('https://app.bandwith.fun', 'forgot-password')).toBe(
      'https://app.bandwith.fun/?bw_screen=forgot-password'
    );
  });
});

describe('sign-up link from the site', () => {
  it('?start=signup opens the Create account form', () => {
    expect(authScreenFromUrl('?start=signup')).toBe('sign-up');
  });

  it('other parameters of the site link (src=…) do not matter', () => {
    expect(authScreenFromUrl('?start=signup&src=site-nav')).toBe('sign-up');
    expect(authScreenFromUrl('?src=site-hero&start=signup')).toBe('sign-up');
  });

  it('an invite or deputy link wins over it', () => {
    const invite = '3f2b8c1e-7a4d-4e5f-9b6a-1c2d3e4f5a6b';
    const deputy = 'a'.repeat(64);
    expect(authScreenFromUrl(`?start=signup&invite=${invite}`)).toBeNull();
    expect(authScreenFromUrl(`?invite=${invite}&start=signup&src=site-nav`)).toBeNull();
    expect(authScreenFromUrl(`?start=signup&deputy=${deputy}`)).toBeNull();
  });

  it('leaves ?bw_screen=… as it was, also next to start=signup', () => {
    expect(authScreenFromUrl('?bw_screen=sign-in')).toBe('sign-in');
    expect(authScreenFromUrl('?bw_screen=forgot-password')).toBe('forgot-password');
    expect(authScreenFromUrl('?bw_screen=sign-in&start=signup')).toBe('sign-in');
  });

  it('ignores any other start value', () => {
    expect(authScreenFromUrl('?start=login')).toBeNull();
    expect(authScreenFromUrl('?start=')).toBeNull();
    expect(authScreenFromUrl('?start=SIGNUP')).toBeNull();
    expect(authScreenFromUrl('?start=signup2')).toBeNull();
    expect(authScreenFromUrl('?src=site-nav')).toBeNull();
  });

  it('dropUrlParams takes only the named flags off the address bar', () => {
    window.history.replaceState(null, '', '/?start=signup&src=site-nav#top');
    dropUrlParams(['start', 'bw_screen']);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/?src=site-nav#top');
    // Nothing to drop: the address (and the history entry) stay as they are.
    const state = { bwBack: true };
    window.history.replaceState(state, '', '/?src=site-nav');
    dropUrlParams(['start']);
    expect(window.location.search).toBe('?src=site-nav');
    expect(window.history.state).toEqual(state);
    window.history.replaceState(null, '', '/');
  });
});

describe('native launch link', () => {
  beforeEach(() => sessionStorage.clear());

  it('is handled once per run', () => {
    const url = 'com.bandwith.app://auth/callback?code=abc';
    expect(wasLaunchUrlHandled(url)).toBe(false);
    markLaunchUrlHandled(url);
    expect(wasLaunchUrlHandled(url)).toBe(true);
    expect(wasLaunchUrlHandled('com.bandwith.app://auth/callback?code=def')).toBe(false);
  });
});

describe('vercel.json', () => {
  it('serves the app at /auth/callback (Google sign-in and email links come back there)', () => {
    const cfg = JSON.parse(vercelJson);
    expect(cfg.rewrites).toContainEqual({ source: '/auth/callback', destination: '/index.html' });
    // Only that path, the invite's and the band link's (inviteLinks.test.ts): the static pages (deputy.html, quote.html, academy/…) stay as they are.
    expect(cfg.rewrites.map((r: { source: string }) => r.source)).toEqual(['/auth/callback', '/invite', '/join']);
  });

  it('no other site can show the app inside a page of its own (its own guide and legal pages can)', () => {
    const all = JSON.parse(vercelJson).headers.find((h: { source: string }) => h.source === '/(.*)');
    expect(all?.headers).toContainEqual({ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" });
    expect(all?.headers).toContainEqual({ key: 'X-Content-Type-Options', value: 'nosniff' });
    expect(all?.headers).toContainEqual({ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' });
  });
});

describe('a confirmation email opened where the account was not started', () => {
  it('says what is true there: confirmed; go back, or sign in here', () => {
    expect(callbackProblemText('other_browser', false, true)).toEqual({
      title: 'Your email is confirmed',
      body: 'Go back to the page where you started, or sign in here.',
    });
    expect(callbackProblemText('other_browser', false).title).toBe('Sign-in didn’t complete');
    expect(callbackProblemText('link_expired', false, true).title).toBe('Sign-in didn’t complete');
  });
});
