/**
 * First-run guided tour (GuidedTour.tsx): a few short steps per role, each
 * pointing at a real control (a `data-tour="…"` element), skippable and
 * resumed where it was left. Replaces the welcome cards (RoleTourModal) as
 * the first thing a new account sees; the Academy stays the "learn more".
 *
 * Pure parts only: the steps, the progress on this device and where the card
 * goes. No React here, so each part is tested on its own.
 */
import type { TranslateVars } from '@/lib/i18n';

export type TourRole = 'admin' | 'member' | 'deputy' | 'solo';
export const TOUR_ROLES: readonly TourRole[] = ['admin', 'member', 'deputy', 'solo'];

/** What the last step's button does (AuthenticatedApp / DeputyHome run it). */
export type TourActionKind = 'create-gig' | 'my-gigs' | 'answer-request' | 'personal-gig';

export interface TourStep {
  id: string;
  /** `data-tour` value of the control the step points at. */
  anchor: string;
  title: string;
  body: string;
  /** Academy article behind "Learn more". */
  article: string;
  /** Last step only: the first real action. */
  action?: { kind: TourActionKind; label: string };
}

type T = (s: string, vars?: TranslateVars) => string;

/** Which tour an account gets. */
export function tourRoleFor(a: { hasBand: boolean; isAdmin: boolean; deputyHome?: boolean }): TourRole {
  if (a.hasBand) return a.isAdmin ? 'admin' : 'member';
  return a.deputyHome ? 'deputy' : 'solo';
}

// Built per render so the text follows the app language. Short on purpose:
// a title and one sentence; the Academy has the rest.
export function tourSteps(role: TourRole, t: T): TourStep[] {
  switch (role) {
    case 'admin':
      return [
        {
          id: 'home',
          anchor: 'home',
          title: t('Home shows what needs you'),
          body: t('Missing answers, payouts due and your next gig, at a glance.'),
          article: 'home-screen',
        },
        {
          id: 'calendar',
          anchor: 'calendar',
          title: t('Every date, every answer'),
          body: t('Gigs and rehearsals in one calendar. Open one to see who said yes.'),
          article: 'calendar-overview',
        },
        {
          id: 'chat',
          anchor: 'chat',
          title: t('Talk to the band'),
          body: t('One chat for the whole band, and one for each gig.'),
          article: 'the-chat-inbox',
        },
        {
          id: 'settings',
          anchor: 'settings',
          title: t('Your band and your rates'),
          body: t('Invite your bandmates and set your fees once: every quote uses them.'),
          article: 'invite-members',
        },
        {
          id: 'create',
          anchor: 'create',
          title: t('Start with your first gig'),
          body: t('Tap + for gigs, rehearsals, polls and quotes. Pick a day and it’s in.'),
          article: 'create-a-gig',
          action: { kind: 'create-gig', label: t('Create your first gig') },
        },
      ];
    case 'member':
      return [
        {
          id: 'home',
          anchor: 'home',
          title: t('Your next gig, first'),
          body: t('Home shows your next gig and what needs your answer.'),
          article: 'home-screen',
        },
        {
          id: 'chat',
          anchor: 'chat',
          title: t('Talk to the band'),
          body: t('One chat for the whole band, and one for each gig.'),
          article: 'the-chat-inbox',
        },
        {
          id: 'create',
          anchor: 'create',
          title: t('Suggest, don’t wait'),
          body: t('Tap + to propose a rehearsal or log a gig of your own.'),
          article: 'propose-a-rehearsal',
        },
        {
          id: 'calendar',
          anchor: 'calendar',
          title: t('Answer in one tap'),
          body: t('Each invitation has the date, the venue and your fee. Say yes or no from the gig.'),
          article: 'answer-a-gig-invitation',
          action: { kind: 'my-gigs', label: t('See my gigs') },
        },
      ];
    case 'deputy':
      return [
        {
          id: 'help',
          anchor: 'deputy-help',
          title: t('Welcome, sub'),
          body: t('Bands that call you send their requests here. The ? on any screen opens its guide.'),
          article: 'deputy-in-the-app',
        },
        {
          id: 'own-band',
          anchor: 'deputy-own-band',
          title: t('Playing in a band too?'),
          body: t('Set up your band or join one with an invite. Your sub gigs stay in the menu.'),
          article: 'deputy-gigs',
        },
        {
          id: 'requests',
          anchor: 'deputy-requests',
          title: t('Answer your first request'),
          body: t('Each request shows the band, the date and your fee. The address appears after you say yes.'),
          article: 'deputy-in-the-app',
          action: { kind: 'answer-request', label: t('Go to my requests') },
        },
      ];
    case 'solo':
      return [
        {
          id: 'home',
          anchor: 'home',
          title: t('Your music, your numbers'),
          body: t('Home tracks your own gigs and what you earn from them.'),
          article: 'personal-gigs',
        },
        {
          id: 'calendar',
          anchor: 'calendar',
          title: t('All your dates'),
          body: t('Your gigs in one calendar, with times and places.'),
          article: 'calendar-overview',
        },
        {
          id: 'settings',
          anchor: 'settings',
          title: t('Join or start a band'),
          body: t('Got an invite? Open its link. Or set up your own band from Settings.'),
          article: 'accept-an-invite',
        },
        {
          id: 'create',
          anchor: 'create',
          title: t('Log your first gig'),
          body: t('Tap + to add a gig with the venue, the date and your fee.'),
          article: 'personal-gigs',
          action: { kind: 'personal-gig', label: t('Add your first gig') },
        },
      ];
  }
}

/* ─── Progress on this device ─── */

const KEY = (role: TourRole) => `bw-guided-tour:${role}`;
// The welcome cards' flag (RoleTourModal): seen there, not shown here again.
const SEEN_KEY = (role: TourRole) => `bw-role-tour-seen:${role}`;

export interface TourProgress {
  step: number;
  done: boolean;
  /** Times it was skipped / closed before the end. */
  skips: number;
}

/** Skipped this many times, it no longer comes back by itself (Settings still resumes it). */
export const MAX_AUTO_SKIPS = 3;

// Skipped in this run of the app: back on the next launch, not before.
const skippedThisRun = new Set<TourRole>();

/** Where the tour stands for `role`. `count` clamps a step that no longer exists. */
export function readTourProgress(role: TourRole, count = Infinity): TourProgress {
  try {
    const done = localStorage.getItem(SEEN_KEY(role)) === '1';
    const raw = JSON.parse(localStorage.getItem(KEY(role)) ?? '{}') as { step?: unknown; skips?: unknown };
    const step = typeof raw.step === 'number' && raw.step > 0 ? Math.floor(raw.step) : 0;
    const skips = typeof raw.skips === 'number' && raw.skips > 0 ? Math.floor(raw.skips) : 0;
    return { step: Math.min(step, Math.max(0, count - 1)), done, skips };
  } catch {
    // Storage blocked: never nag on every start.
    return { step: 0, done: true, skips: 0 };
  }
}

/** Not seen to the end yet on this device. */
export const tourPending = (role: TourRole): boolean => !readTourProgress(role).done;

/**
 * Shows by itself at launch: not seen to the end, not skipped in this run of
 * the app, and not skipped too many times already. The tour of an account with
 * no band only for somebody new: not after leaving one, nor on a second device.
 */
export function tourAutoStart(role: TourRole, who: { left?: boolean; createdAt?: string | null } = {}): boolean {
  const p = readTourProgress(role);
  if (p.done || skippedThisRun.has(role) || p.skips >= MAX_AUTO_SKIPS) return false;
  return role !== 'solo' || started(role) || !(who.left || TOUR_ROLES.some(started) || isOld(who.createdAt));
}

/** A tour shown on this device, to the end or not. */
function started(role: TourRole): boolean {
  try {
    return localStorage.getItem(SEEN_KEY(role)) !== null || localStorage.getItem(KEY(role)) !== null;
  } catch {
    return true;
  }
}

const NEW_FOR_MS = 7 * 86_400_000;
const isOld = (createdAt: string | null | undefined): boolean => Date.now() - Date.parse(createdAt ?? '') > NEW_FOR_MS;

function write(role: TourRole, v: { step: number; skips: number }) {
  try {
    localStorage.setItem(KEY(role), JSON.stringify(v));
  } catch {
    /* storage blocked */
  }
}

/** Remembers the step on screen, so a closed app resumes there. */
export function saveTourStep(role: TourRole, step: number) {
  write(role, { step, skips: readTourProgress(role).skips });
}

/**
 * Skip or close (X, Back on the first step) on step `step` of `count`: with
 * every step seen it is over; before that it is kept, to resume at the same
 * step on the next launch.
 */
export function closeTour(role: TourRole, step: number, count: number) {
  if (step >= count - 1) {
    finishTour(role);
    return;
  }
  skippedThisRun.add(role);
  write(role, { step, skips: readTourProgress(role).skips + 1 });
}

/** A new run of the app (tests; the app gets one per launch). */
export function resetTourRun() {
  skippedThisRun.clear();
}

/** Seen to the end: not shown by itself again on this device (Settings can restart it). */
export function finishTour(role: TourRole) {
  try {
    localStorage.setItem(SEEN_KEY(role), '1');
    localStorage.removeItem(KEY(role));
  } catch {
    /* storage blocked */
  }
}

/** Settings › Show the tour again: where it was left, or from the first step once seen to the end. */
export function resumeTour(role: TourRole) {
  if (readTourProgress(role).done) restartTour(role);
  else skippedThisRun.delete(role);
}

/** From the first step. */
export function restartTour(role: TourRole) {
  skippedThisRun.delete(role);
  try {
    localStorage.removeItem(SEEN_KEY(role));
    localStorage.removeItem(KEY(role));
  } catch {
    /* storage blocked */
  }
}

/* ─── Where the card goes ─── */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Placement extends Rect {
  side: 'above' | 'below' | 'start' | 'end' | 'center';
}

const MARGIN = 12;
const GAP = 12;

/**
 * The card's box: next to the control, inside the screen part (Duo pane)
 * that holds it, never on the fold and never over the bar the control sits in.
 *
 * - `bar`: the tab bar / rail around the control. A tall bar (the Duo rail)
 *   puts the card beside it; a wide one (tab bar) above or below it.
 * - `fold`: the Duo fold band (vertical in Book pose, across in Laptop pose).
 * - `card.h` is the card's natural height: when the room is smaller the
 *   returned `h` is smaller and the card scrolls.
 */
export function placeTourCard(p: {
  viewport: { w: number; h: number };
  insets: Insets;
  anchor: Rect | null;
  bar?: Rect | null;
  fold?: Rect | null;
  card: { w: number; h: number };
}): Placement {
  const { viewport: vp, insets, anchor, card } = p;
  const bar = p.bar ?? null;
  let pane: Rect = { x: insets.left, y: insets.top, w: vp.w - insets.left - insets.right, h: vp.h - insets.top - insets.bottom };

  // The pane that holds the control (or the trailing / lower one).
  const fold = p.fold && p.fold.w > 0 && p.fold.h > 0 ? p.fold : null;
  if (fold) {
    const vertical = fold.h >= fold.w;
    const cx = anchor ? anchor.x + anchor.w / 2 : vp.w;
    const cy = anchor ? anchor.y + anchor.h / 2 : vp.h;
    const first = vertical ? cx < fold.x : cy < fold.y;
    const span = vertical
      ? first
        ? { a: 0, b: fold.x }
        : { a: fold.x + fold.w, b: vp.w }
      : first
        ? { a: 0, b: fold.y }
        : { a: fold.y + fold.h, b: vp.h };
    pane = vertical
      ? clip(pane, { x: span.a, y: pane.y, w: span.b - span.a, h: pane.h })
      : clip(pane, { x: pane.x, y: span.a, w: pane.w, h: span.b - span.a });
  }

  const w = Math.max(0, Math.min(card.w, pane.w - 2 * MARGIN));
  const maxH = Math.max(0, pane.h - 2 * MARGIN);
  const right = pane.x + pane.w - MARGIN;
  const bottom = pane.y + pane.h - MARGIN;
  const clampX = (x: number) => Math.min(Math.max(x, pane.x + MARGIN), right - w);
  const clampY = (y: number, h: number) => Math.min(Math.max(y, pane.y + MARGIN), bottom - h);

  if (!anchor) {
    const h = Math.min(card.h, maxH);
    return { side: 'center', w, h, x: pane.x + (pane.w - w) / 2, y: pane.y + (pane.h - h) / 2 };
  }

  // Keep clear of the whole bar, not just the control in it.
  const keep = bar ? union(anchor, bar) : anchor;
  const room = {
    above: keep.y - GAP - (pane.y + MARGIN),
    below: bottom - (keep.y + keep.h + GAP),
    start: keep.x - GAP - (pane.x + MARGIN),
    end: right - (keep.x + keep.w + GAP),
  };
  const tallBar = !!bar && bar.h > bar.w;
  const order: Placement['side'][] = tallBar
    ? [room.start >= room.end ? 'start' : 'end', room.start >= room.end ? 'end' : 'start', room.above >= room.below ? 'above' : 'below']
    : [room.above >= room.below ? 'above' : 'below', room.above >= room.below ? 'below' : 'above', room.start >= room.end ? 'start' : 'end'];

  const fits = (s: Placement['side']) =>
    s === 'above' || s === 'below' ? room[s] >= Math.min(card.h, 160) : room[s as 'start' | 'end'] >= Math.min(w, 240);
  const side = order.find(fits) ?? order[0];

  if (side === 'above' || side === 'below') {
    const h = Math.max(0, Math.min(card.h, room[side]));
    const x = clampX(anchor.x + anchor.w / 2 - w / 2);
    const y = side === 'above' ? keep.y - GAP - h : keep.y + keep.h + GAP;
    return { side, w, h, x, y };
  }
  const sw = Math.max(0, Math.min(w, room[side as 'start' | 'end']));
  const h = Math.min(card.h, maxH);
  const x = side === 'start' ? keep.x - GAP - sw : keep.x + keep.w + GAP;
  const y = clampY(anchor.y + anchor.h / 2 - h / 2, h);
  return { side, w: sw, h, x, y };
}

function clip(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
