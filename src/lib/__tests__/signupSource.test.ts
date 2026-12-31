/**
 * A4: where a sign-up comes from (`src`). The site's buttons open the app on
 * `/?start=signup&src=site-hero`, the print kit on `?utm_source=print&utm_medium=poster`,
 * band and deputy links on `?invite=` / `?deputy=`. The app keeps the first
 * explicit source of the visit and writes it on the new account
 * (auth user metadata `signup_src` + `signup_platform`), for email sign-ups
 * in signUp, for Google/Apple once, right after the account is created.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { signUp, supabase } from '../supabase';
import {
  captureSignupSource,
  cleanSource,
  recordSignupSourceOnce,
  signupSourceMeta,
  sourceFromLanding,
} from '../signupSource';

const OWN = 'app.bandwith.fun';

beforeEach(() => {
  localStorage.clear();
});

describe('sourceFromLanding', () => {
  it('reads src, utm_source (+ medium), invite and deputy links', () => {
    expect(sourceFromLanding('?start=signup&src=site-hero', '', OWN)).toBe('site-hero');
    expect(sourceFromLanding('?utm_source=print&utm_medium=poster', '', OWN)).toBe('print:poster');
    expect(sourceFromLanding('?utm_source=Facebook', '', OWN)).toBe('facebook');
    expect(sourceFromLanding('?invite=abc123', '', OWN)).toBe('invite');
    // The band's one link is an invite too.
    expect(sourceFromLanding('?band=abc123', '', OWN)).toBe('invite');
    expect(sourceFromLanding('?deputy=tok', '', OWN)).toBe('deputy');
  });

  it('falls back to the referring site, never to our own pages', () => {
    expect(sourceFromLanding('', 'https://l.facebook.com/l.php?u=x', OWN)).toBe('ref:l.facebook.com');
    expect(sourceFromLanding('', 'https://www.google.com/', OWN)).toBe('ref:google.com');
    expect(sourceFromLanding('', 'https://app.bandwith.fun/academy/', OWN)).toBeNull();
    expect(sourceFromLanding('', '', OWN)).toBeNull();
  });

  it('keeps only short, plain values', () => {
    expect(cleanSource('  Site Hero ')).toBe('site-hero');
    expect(cleanSource('<script>alert(1)</script>')).toBe('scriptalert1script');
    expect(cleanSource('x'.repeat(200))).toHaveLength(48);
    expect(cleanSource('')).toBeNull();
    expect(cleanSource('!!!')).toBeNull();
  });
});

describe('captureSignupSource', () => {
  it('keeps the first source of the visit; a later explicit link replaces a referrer only', () => {
    captureSignupSource({ search: '', referrer: 'https://www.instagram.com/', host: OWN });
    expect(signupSourceMeta().signup_src).toBe('ref:instagram.com');
    captureSignupSource({ search: '?src=site-hero', referrer: '', host: OWN });
    expect(signupSourceMeta().signup_src).toBe('site-hero');
    captureSignupSource({ search: '?utm_source=print', referrer: '', host: OWN });
    expect(signupSourceMeta().signup_src).toBe('site-hero');
    captureSignupSource({ search: '?invite=abc', referrer: '', host: OWN });
    // An invite is why the person is here, whatever brought them first.
    expect(signupSourceMeta().signup_src).toBe('invite');
  });

  it('is "direct" when nothing says where the person came from', () => {
    captureSignupSource({ search: '', referrer: '', host: OWN });
    expect(signupSourceMeta()).toEqual({ signup_src: 'direct', signup_platform: 'web' });
  });

  it('never throws without storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    const get = vi.spyOn(localStorage, 'getItem').mockImplementation(blocked);
    const set = vi.spyOn(localStorage, 'setItem').mockImplementation(blocked);
    expect(() => captureSignupSource({ search: '?src=x', referrer: '', host: OWN })).not.toThrow();
    expect(signupSourceMeta().signup_src).toBe('direct');
    get.mockRestore();
    set.mockRestore();
  });
});

describe('the new account gets it', () => {
  it('email sign-up sends signup_src and signup_platform with the name', async () => {
    captureSignupSource({ search: '?src=site-hero', referrer: '', host: OWN });
    const authSignUp = vi
      .spyOn(supabase.auth, 'signUp')
      .mockResolvedValue({ data: { user: null, session: null }, error: null } as never);
    await signUp('a@example.com', 'pw-123456', { full_name: 'Ada' });
    const args = authSignUp.mock.calls[0][0] as unknown as { options: { data: Record<string, string> } };
    authSignUp.mockRestore();
    expect(args.options.data).toEqual({ full_name: 'Ada', signup_src: 'site-hero', signup_platform: 'web', language: 'en' });
  });

  it('Google/Apple: written once, only on a just-created account without one', async () => {
    captureSignupSource({ search: '?src=facebook-post', referrer: '', host: OWN });
    const updateUser = vi.fn(async () => ({ data: {}, error: null }));
    const now = Date.parse('2026-11-29T12:00:00Z');
    const fresh = { created_at: '2026-11-29T11:58:00Z', user_metadata: {} };
    expect(await recordSignupSourceOnce(fresh, updateUser, now)).toBe(true);
    expect(updateUser).toHaveBeenCalledWith({ data: { signup_src: 'facebook-post', signup_platform: 'web' } });

    updateUser.mockClear();
    // Already written (email sign-up, or a second SIGNED_IN).
    expect(await recordSignupSourceOnce({ ...fresh, user_metadata: { signup_src: 'site-hero' } }, updateUser, now)).toBe(false);
    // An old account signing in on a new device is not a sign-up.
    expect(await recordSignupSourceOnce({ created_at: '2026-10-01T10:00:00Z', user_metadata: {} }, updateUser, now)).toBe(false);
    expect(updateUser).not.toHaveBeenCalled();
  });
});
