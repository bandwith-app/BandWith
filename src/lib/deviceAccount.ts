/**
 * Whose session is on this device right now, for code outside React: a
 * request asked for one account can be answered after they signed out, or
 * after somebody else signed in. That answer must reach neither the screen
 * nor the copy saved on the device. AuthContext sets it, before the
 * screens hear about the new account.
 */
let account: string | null | undefined;
let epoch = 0;
const listeners = new Set<(next: string | null, before: string | null | undefined) => void>();

/** The signed-in account; null signed out; undefined not known yet (the app is starting). */
export const deviceAccount = (): string | null | undefined => account;

export function setDeviceAccount(userId: string | null | undefined): void {
  const next = userId || null;
  if (next === account) return;
  // Known for the first time since the launch: nobody was in before, so nothing asked is somebody else's.
  if (account !== undefined) epoch += 1;
  const before = account;
  account = next;
  listeners.forEach((l) => {
    try {
      l(next, before);
    } catch {
      /* one listener must not stop the others */
    }
  });
}

/** Changes with every account change: read it before asking, compare it when the answer comes. */
export const accountEpoch = (): number => epoch;

/** For work that waits for an answer: true while the account is the one that was in when this was called. */
export const sameAccount = (): (() => boolean) => {
  const asked = epoch;
  return () => epoch === asked;
};

/** False once `userId` has signed out or another account is in. True while the account isn't known yet. */
export const isDeviceAccount = (userId: string | null | undefined): boolean =>
  account === undefined || (!!userId && userId === account);

/** `next`: who is signed in now (null: nobody). For what a module keeps in memory or outside the `bw:` cache. */
export function onDeviceAccountChange(listener: (next: string | null, before: string | null | undefined) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * An account has left the device: signed out, its session ended by itself, or
 * another one came in. The screens go, the page is not reloaded: a page kept
 * in a module (the song reader, a sheet opened from anywhere) would open again
 * for the next person. Every such store closes here
 * (accountPages.test lists them). What came with nobody signed in stays.
 */
export const onDeviceAccountLeaves = (close: () => void): (() => void) =>
  onDeviceAccountChange((_, before) => {
    if (before) close();
  });

/** The band each account had open last. Every account that used this device has one: a sign-out leaves it. */
export const LAST_BAND_PREFIX = 'bw-last-band:';

/** No other account has ever opened a band on this device: what it holds with no name on it is theirs. */
export function onlyAccountHere(userId: string): boolean {
  let mine = false;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(LAST_BAND_PREFIX)) continue;
    if (key !== LAST_BAND_PREFIX + userId) return false;
    mine = true;
  }
  return mine;
}

/** Kept with nobody's name on it, and says something about somebody: gone with whoever leaves (leftBehind). */
export const LAST_PICK_KEY = 'bw.places.lastPick';
/** By client: their email, or their name. */
export const DOC_LANGUAGE_KEY = 'bw-doc-lang-v1';
/** What a gig was paid, over its price. */
export const PAID_PRICE_PREFIX = 'bw-paid-price:';

/** What an account has not saved yet, by key: `<prefix><user id>`, then `:` and more for a rehearsal's session. */
export const REHEARSAL_SESSION_PREFIX = 'bw-rehearsal-session:';
export const POLL_SONGS_PREFIX = 'bw-poll-songs-v1:';
/** The times of a song's lines, for the words an admin accepted (suggestedLineTimes). */
export const LINE_TIMES_PREFIX = 'bw-line-times:';

/** Whose it is; null: not one of these, or a rehearsal's session of a version that did not say. */
export function unsavedOwner(key: string): string | null {
  if (key.startsWith(POLL_SONGS_PREFIX)) return key.slice(POLL_SONGS_PREFIX.length) || null;
  if (key.startsWith(LINE_TIMES_PREFIX)) return key.slice(LINE_TIMES_PREFIX.length) || null;
  if (!key.startsWith(REHEARSAL_SESSION_PREFIX)) return null;
  const [owner, rest] = key.slice(REHEARSAL_SESSION_PREFIX.length).split(':');
  return rest ? owner : null;
}

/** Test helper: back to "not known yet". */
export const __resetDeviceAccount = () => {
  account = undefined;
  epoch = 0;
};
