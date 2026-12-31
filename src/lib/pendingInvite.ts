/**
 * The band invite somebody opened, kept on the device until it is over: joined, declined, or no longer good. It was only in
 * memory, so signing up with Google or Apple (the page loads again), a reload or a closed tab lost it, and the person who
 * came to join a band was asked "How do you start?".
 *
 * Not a `bw:` key: signing out with another address, to use the invited one, must not lose it. No name, address or band in
 * it, only the link's own token and how far the person got.
 */
import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { APP_URL } from '@/lib/appUrl';
import { CONFIRM_FLAG } from '@/lib/authCallback';

const KEY = 'bw_invite';
/** An invite lasts a week and is renewed once; what is left after a month is forgotten. The server says before that. */
const MAX_AGE_MS = 30 * 86_400_000;
/** The same tap can arrive twice (the launch link and its event). */
const SAME_TAP_MS = 3_000;

export interface KeptInvite {
  token: string;
  at: number;
  /** They tapped Accept: what is left is their account. */
  accepted?: boolean;
  /** The band's link (368), not one person's invitation. */
  link?: boolean;
  /** "Not now", or they started something else, with this account: it isn't shown to it again by itself. */
  setAsideBy?: string;
  /** They asked the band to let this account in (another address than the invited one). */
  asked?: { by: string; request: string };
}

let memory: string | null = null;
/** Opened now, by a tap or a paste, not found from before: counts the openings of this run. */
let opened: { token: string; at: number; count: number } | null = null;
let openings = 0;
let cache: { raw: string | null; entry: KeptInvite | null } = { raw: null, entry: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return memory;
  }
}

function write(entry: KeptInvite | null) {
  const raw = entry && JSON.stringify(entry);
  memory = raw;
  try {
    if (raw) localStorage.setItem(KEY, raw);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: for this run only.
  }
  emit();
}

export function keptInvite(): KeptInvite | null {
  const raw = readRaw();
  if (raw === cache.raw) return cache.entry;
  let entry: KeptInvite | null = null;
  try {
    const e = raw ? (JSON.parse(raw) as KeptInvite) : null;
    if (e && typeof e.token === 'string' && e.token && Date.now() - Number(e.at) < MAX_AGE_MS) entry = e;
  } catch {
    // Not ours to read: as if there were none.
  }
  cache = { raw, entry };
  return entry;
}

/** A link tapped or a code pasted now. The same one again keeps how far the person got. */
export function openInvite(token: string): void {
  const now = Date.now();
  const before = keptInvite();
  const again = before?.token === token ? before : null;
  if (!(again && opened?.token === token && now - opened.at < SAME_TAP_MS)) opened = { token, at: now, count: ++openings };
  write({ token, at: now, ...(again?.accepted && { accepted: true }), ...(again?.link && { link: true }), ...(again?.asked && { asked: again.asked }) });
}

const change = (token: string | null | undefined, patch: Partial<KeptInvite>) => {
  const e = keptInvite();
  if (e && token && e.token === token) write({ ...e, ...patch });
};
export const markInviteAccepted = (token: string | null | undefined): void => change(token, { accepted: true });
export const markInviteLink = (token: string | null | undefined): void => change(token, { link: true });
export const markInviteAsked = (token: string | null | undefined, by: string, request: string): void => change(token, { asked: { by, request } });
/** What the address of a confirmation email carries, so that it opens the band's link wherever it is tapped. */
export function bandLinkReturn(): { band: string } | undefined {
  const e = keptInvite();
  return e?.link ? { band: e.token.replace(/-/g, '') } : undefined;
}
/**
 * Where a sign-up's confirmation email comes back to. With a band's link: that link's own address on the web app, which
 * the sign-in service accepts whatever its list says (it is the app's site), so it is there on any device; the phone app
 * takes it back where the system opens it. Else the auth callback, marked on the web as a confirmation.
 */
export function signUpReturnUrl(callback: (params?: Record<string, string>) => string): string {
  const native = Capacitor.isNativePlatform();
  const band = bandLinkReturn();
  if (band) return `${native ? APP_URL : window.location.origin}/join?band=${band.band}`;
  return native ? callback() : callback({ [CONFIRM_FLAG]: '1' });
}

/** The band's link came back from the confirmation email: on a device that didn't start the account, its page says so. */
const CONFIRMED_KEY = 'bw_email_confirmed';
export function noteConfirmReturn(url: string): void {
  try {
    const at = new URL(url);
    if (at.pathname === '/join' && at.searchParams.has('code')) sessionStorage.setItem(CONFIRMED_KEY, '1');
  } catch {
    // Nothing to say.
  }
}
export function confirmReturnNoted(): boolean {
  try {
    return sessionStorage.getItem(CONFIRMED_KEY) === '1';
  } catch {
    return false;
  }
}

/** This account isn't shown it again by itself; another one, or nobody signed in, is. */
export const setInviteAside = (userId: string | null | undefined): void => {
  const e = keptInvite();
  if (e && userId) write({ ...e, setAsideBy: userId });
};
/** It is over. With a token: only if it is that one. */
export function forgetInvite(token?: string | null): void {
  const e = keptInvite();
  if (!e || (token && e.token !== token)) return;
  opened = null;
  write(null);
}

/** How many times it was opened in this run; 0: found from before. */
export const inviteOpenings = (token: string): number => (opened?.token === token ? opened.count : 0);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useKeptInvite = (): KeptInvite | null => useSyncExternalStore(subscribe, keptInvite, () => null);

/**
 * The link that started the phone app stays its launch link while it runs, also when a sign-out loads the page again:
 * taken once (sessionStorage goes with the app).
 */
const LAUNCH_KEY = 'bw_invite_launch';
export function takeLaunchInvite(url: string): boolean {
  try {
    if (sessionStorage.getItem(LAUNCH_KEY) === url) return false;
    sessionStorage.setItem(LAUNCH_KEY, url);
  } catch {
    // As if it were the first time.
  }
  return true;
}
