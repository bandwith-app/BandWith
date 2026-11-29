/**
 * What's new (plan live-v2 §6e, Part N): what changed in this release, for
 * people who already used the app before it. Three levels, one list:
 *
 * 1. Cards the first time they open the new version (WhatsNewCards),
 *    skippable: Skip or Done and they don't come back.
 * 2. The Academy page `whats-new` with the full list (academy/content/basics.ts;
 *    a test keeps it in step with this file).
 * 3. A small "New" badge on the places that changed (NewBadge), gone once
 *    that place has been opened.
 *
 * New accounts get the guided tour instead (src/lib/guidedTour.ts): for them
 * everything is new, so neither the cards nor the badges show.
 *
 * Pure parts and this device's memory only. Text in English, translated with
 * t() (src/lib/i18n/locales/whatsNew.ts).
 */

/** Places that can carry a "New" badge (each badge names one). */
export type NewPlace = 'to-practise' | 'add-song' | 'tour';

export interface WhatsNewItem {
  id: string;
  title: string;
  body: string;
  /** Academy article behind "Learn more". */
  article?: string;
  /** The place that changed: it carries a "New" badge until opened. */
  place?: NewPlace;
  /** Only for accounts in a band (most items), or for everyone. */
  bandOnly?: boolean;
}

export interface WhatsNewRelease {
  /** Stays the same for the whole release; a new release, a new id. */
  id: string;
  /**
   * When it reached everyone (ISO date), set on release day. An account made
   * after it never had the old version: no cards, no badges. Until set, an
   * account counts as existing once it is older than NEW_ACCOUNT_DAYS.
   */
  shippedAt: string | null;
  items: WhatsNewItem[];
}

/** Accounts younger than this get the tour, not What's new (while `shippedAt` is unset). */
export const NEW_ACCOUNT_DAYS = 3;

/**
 * The current release first. Add an item when its feature is merged; the
 * Academy page `whats-new` lists the same titles.
 */
export const RELEASES: WhatsNewRelease[] = [
  {
    id: '2026-12-live-v2',
    shippedAt: null,
    items: [
      {
        id: 'to-practise',
        title: 'To practise, tidier',
        body: 'Home shows one line per song. Hide a song from Home and find all its notes again on the To practise page, also from Repertoire.',
        article: 'stage-mode',
        place: 'to-practise',
        bandOnly: true,
      },
      {
        id: 'add-song',
        title: 'Add songs faster',
        body: 'Start typing a title: BandWith suggests well-known songs and fills in the artist, genre and length. Nothing is added until you save.',
        article: 'add-a-song',
        place: 'add-song',
      },
      {
        id: 'event-chats',
        title: 'Event chats in their colours',
        body: 'A rehearsal chat has the rehearsal colour, a gig chat the gig colour. Chats of past events are greyed, today’s never.',
        article: 'event-and-rehearsal-chats',
        bandOnly: true,
      },
      {
        id: 'answer-bar',
        title: 'Yes and No always in reach',
        body: 'Yes and No stay at the bottom of a gig or rehearsal until you answer, on every phone size.',
        bandOnly: true,
      },
      {
        id: 'tour',
        title: 'A short tour of the app',
        body: 'Settings › Help & support › Show the tour again: a few steps that point at the main controls.',
        article: 'welcome-tour',
        place: 'tour',
      },
    ],
  },
];

export const CURRENT: WhatsNewRelease = RELEASES[0];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Did this account use the app before this release? */
export function isExistingAccount(createdAt: string | null | undefined, release: WhatsNewRelease, now = Date.now()): boolean {
  const created = createdAt ? Date.parse(createdAt) : NaN;
  if (!Number.isFinite(created)) return false;
  if (release.shippedAt) {
    const shipped = Date.parse(release.shippedAt);
    if (Number.isFinite(shipped)) return created < shipped;
  }
  return now - created > NEW_ACCOUNT_DAYS * DAY_MS;
}

/** The items this account sees (band-only ones only in a band). */
export function itemsFor(release: WhatsNewRelease, a: { hasBand: boolean }): WhatsNewItem[] {
  return release.items.filter((i) => a.hasBand || !i.bandOnly);
}

// ---- This device's memory, per account ------------------------------------

const SEEN_KEY = (userId: string) => `bw:whats-new:${userId}`;
const BADGES_KEY = (userId: string) => `bw:whats-new-badges:${userId}`;
export const BADGES_CHANGED = 'bw:whats-new-badges';
/**
 * On the demo backend (development builds only) What's new stays off, so the
 * e2e suite, the screen crawl and the Academy captures are never covered by
 * it; this key set to '1' turns it on there (its own e2e spec, screenshots).
 */
export const DEMO_ON_KEY = 'bw-whats-new-demo';
const quietOnDemo = (demo: boolean | undefined) => !!demo && read(DEMO_ON_KEY) !== '1';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: shown again next time, never an error */
  }
}

/** The cards were seen (Done, Skip or closed) for this release. */
export function cardsSeen(userId: string, release: WhatsNewRelease = CURRENT): boolean {
  return read(SEEN_KEY(userId)) === release.id;
}
export function markCardsSeen(userId: string, release: WhatsNewRelease = CURRENT) {
  write(SEEN_KEY(userId), release.id);
}

/**
 * Show the cards now? Only to an existing account, once per release, and
 * never while the guided tour runs (the tour comes first; a new account
 * gets the tour and this release is counted as seen).
 */
export function shouldShowCards(a: {
  userId: string | null | undefined;
  createdAt: string | null | undefined;
  hasBand: boolean;
  tourRunning: boolean;
  release?: WhatsNewRelease;
  now?: number;
  /** Running on the demo backend (see DEMO_ON_KEY). */
  demo?: boolean;
}): boolean {
  const release = a.release ?? CURRENT;
  if (!a.userId || a.tourRunning || quietOnDemo(a.demo)) return false;
  if (cardsSeen(a.userId, release)) return false;
  if (!isExistingAccount(a.createdAt, release, a.now)) return false;
  return itemsFor(release, { hasBand: a.hasBand }).length > 0;
}

function readBadges(userId: string, release: WhatsNewRelease): Set<string> {
  try {
    const v = JSON.parse(read(BADGES_KEY(userId)) || '{}') as { release?: string; seen?: unknown };
    if (v.release !== release.id || !Array.isArray(v.seen)) return new Set();
    return new Set(v.seen.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

/** Does this place carry a "New" badge for this account? */
export function badgeShown(
  place: NewPlace,
  a: { userId: string | null | undefined; createdAt: string | null | undefined; release?: WhatsNewRelease; now?: number; demo?: boolean },
): boolean {
  const release = a.release ?? CURRENT;
  if (!a.userId || quietOnDemo(a.demo) || !release.items.some((i) => i.place === place)) return false;
  if (!isExistingAccount(a.createdAt, release, a.now)) return false;
  return !readBadges(a.userId, release).has(place);
}

/** The place was opened: its badge goes, here and on every other screen showing it. */
export function markPlaceSeen(userId: string | null | undefined, place: NewPlace, release: WhatsNewRelease = CURRENT) {
  if (!userId) return;
  const seen = readBadges(userId, release);
  if (seen.has(place)) return;
  seen.add(place);
  write(BADGES_KEY(userId), JSON.stringify({ release: release.id, seen: [...seen] }));
  try {
    window.dispatchEvent(new CustomEvent(BADGES_CHANGED, { detail: { place } }));
  } catch {
    /* no window (tests without DOM) */
  }
}
