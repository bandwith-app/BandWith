/**
 * Where a sign-up comes from (plan live-v2 A4).
 *
 * The links that bring people to the app say it: the site's buttons open
 * `/?start=signup&src=site-hero`, the print kit `?utm_source=print&utm_medium=poster`,
 * band and deputy links carry `?invite=` / `?deputy=`. Without one, the
 * referring site (`ref:l.facebook.com`) or `direct`.
 *
 * `captureSignupSource()` runs once at start-up (main.tsx), before the app
 * takes the invite and start flags off the address. The source is kept in
 * this browser until the account exists, then written on it as auth user
 * metadata (`signup_src`, `signup_platform`): by `signUp` for email
 * sign-ups, by `recordSignupSourceOnce` for Google/Apple. No table, no
 * migration; counted read-only with supabase/ops/signup-sources/count.sql.
 *
 * Rules: the first source of the visit stays (a later site link does not
 * overwrite it), except that an explicit link replaces a referrer, and an
 * invite or deputy link always wins: it is why the person signs up. Kept 90
 * days. Values are short and plain (a-z, 0-9, `-`, `_`, `.`, `:`).
 */
import { Capacitor } from '@capacitor/core';

const KEY = 'bw-signup-src';
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;
/** An account this new, signing in with Google/Apple, was just created by that sign-in. */
const NEW_ACCOUNT_MS = 15 * 60 * 1000;
const MAX_LEN = 48;

export type SignupPlatform = 'web' | 'ios' | 'android';
export interface SignupSourceMeta {
  signup_src: string;
  signup_platform: SignupPlatform;
}

interface Stored {
  src: string;
  /** How strong the source is: 0 referrer, 1 link (src/utm), 2 invite/deputy. */
  rank: number;
  at: number;
}

export function cleanSource(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._:-]/g, '')
    .slice(0, MAX_LEN);
  return /[a-z0-9]/.test(v) ? v : null;
}

function fromLanding(search: string, referrer: string, ownHost: string): { src: string; rank: number } | null {
  const p = new URLSearchParams(search);
  if (p.has('invite') || p.has('band')) return { src: 'invite', rank: 2 };
  if (p.has('deputy')) return { src: 'deputy', rank: 2 };
  const src = cleanSource(p.get('src'));
  if (src) return { src, rank: 1 };
  const utm = cleanSource(p.get('utm_source'));
  if (utm) {
    const medium = cleanSource(p.get('utm_medium'));
    return { src: (medium ? `${utm}:${medium}` : utm).slice(0, MAX_LEN), rank: 1 };
  }
  if (referrer) {
    try {
      const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
      const own = ownHost.toLowerCase().replace(/^www\./, '');
      if (host && host !== own) {
        const ref = cleanSource(`ref:${host}`);
        if (ref) return { src: ref, rank: 0 };
      }
    } catch {
      // not a URL: no referrer
    }
  }
  return null;
}

/** The source this landing says, or null. */
export function sourceFromLanding(search: string, referrer: string, ownHost: string): string | null {
  return fromLanding(search, referrer, ownHost)?.src ?? null;
}

function readStored(now: number): Stored | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Stored>;
    if (typeof v.src !== 'string' || typeof v.at !== 'number' || now - v.at > KEEP_MS) return null;
    const src = cleanSource(v.src);
    return src ? { src, rank: typeof v.rank === 'number' ? v.rank : 1, at: v.at } : null;
  } catch {
    return null;
  }
}

export function captureSignupSource(
  landing: { search: string; referrer: string; host: string } = {
    search: typeof window !== 'undefined' ? window.location.search : '',
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    host: typeof window !== 'undefined' ? window.location.hostname : '',
  },
  now = Date.now(),
): void {
  try {
    const found = fromLanding(landing.search, landing.referrer, landing.host);
    if (!found) return;
    const stored = readStored(now);
    // The first source stays; a stronger kind replaces a weaker one; an invite always wins.
    if (stored && found.rank <= stored.rank && found.rank < 2) return;
    localStorage.setItem(KEY, JSON.stringify({ src: found.src, rank: found.rank, at: now } satisfies Stored));
  } catch {
    // storage unavailable: the sign-up is recorded as "direct"
  }
}

function platform(): SignupPlatform {
  try {
    const p = Capacitor.getPlatform();
    return p === 'ios' || p === 'android' ? p : 'web';
  } catch {
    return 'web';
  }
}

/** What a new account is tagged with. */
export function signupSourceMeta(now = Date.now()): SignupSourceMeta {
  return { signup_src: readStored(now)?.src ?? 'direct', signup_platform: platform() };
}

interface AccountLike {
  created_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

/**
 * Google/Apple sign-in: the account is created by the provider's round trip,
 * with no metadata of ours. Write the source once, on an account created in
 * the last few minutes that has none yet. True when it was written.
 */
export async function recordSignupSourceOnce(
  user: AccountLike | null | undefined,
  updateUser: (attrs: { data: SignupSourceMeta }) => Promise<{ error: unknown }>,
  now = Date.now(),
): Promise<boolean> {
  if (!user || user.user_metadata?.signup_src) return false;
  const created = user.created_at ? Date.parse(user.created_at) : NaN;
  if (!Number.isFinite(created) || now - created > NEW_ACCOUNT_MS || created - now > NEW_ACCOUNT_MS) return false;
  try {
    const { error } = await updateUser({ data: signupSourceMeta(now) });
    return !error;
  } catch {
    return false;
  }
}
