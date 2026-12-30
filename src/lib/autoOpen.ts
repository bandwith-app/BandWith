/**
 * Everything that opens by itself asks here first, and only here (walk L1-L6):
 *
 * - one thing at a time, in the order of RANK;
 * - nothing new while something the person opened or was sent to is on the screen (a page, a sheet,
 *   Live), while a message at the bottom says what they just did, while they type, while a song
 *   sounds, or while the app is behind (a call, a payment in the browser);
 * - the store's review card (lib/reviewAsk) is last, only in a session where nothing of ours came up,
 *   and it takes nobody else's turn (the store may well show nothing);
 * - at most one thing that isn't a question to answer in a session, but for what they do after it.
 *
 * What is up keeps its turn until it no longer wants it: each card still hides itself by its own rule.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { isTextEntry } from '@/lib/focusTrap';
import { onQuietChange, quietNow } from '@/lib/liveMode';

export type AutoKind = 'invite' | 'join' | 'question' | 'tour' | 'whatsnew' | 'permission' | 'notice' | 'review';

const RANK: Record<AutoKind, number> = { invite: 0, join: 1, question: 2, tour: 3, whatsnew: 4, permission: 5, notice: 6, review: 7 };
const QUESTIONS: ReadonlySet<AutoKind> = new Set<AutoKind>(['invite', 'join', 'question']);

/** Quiet for this long before something comes up: what is still being read gets its say first. */
const SETTLE_MS = 800;
/** A read that takes longer no longer holds back what comes after it. */
const READING_MS = 4000;

/** `reading`: it may want the screen, its data is on the way. */
export type AutoWant = boolean | 'reading';

interface Candidate {
  kind: AutoKind;
  reading: boolean;
  since: number;
  /** Answers what the person just did: not held back by the one-a-session rule, unless something
   *  came up since (joined, then the tour: the permission waits for the next opening, 2-A10). */
  free: boolean;
  /** Its place in time, against `spentAt`. */
  asked: number;
}

const candidates = new Map<string, Candidate>();
const listeners = new Set<() => void>();
const blocks = new Set<string>();
let holder: string | null = null;
let spent = false;
let step = 0;
let spentAt = 0;
/** Something of ours was put up in this session, a question included. */
let cameUp = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const settleMs = (): number => (globalThis as { __bwAutoSettle?: number }).__bwAutoSettle ?? SETTLE_MS;
let settle = settleMs();
let unwatch: (() => void) | null = null;

const told = () => listeners.forEach((l) => l());

/** Said at the bottom, gone by itself (AuthenticatedApp). An error stays until it is closed: it holds nothing. */
const SAID = '[data-bw-toast-live="status"] > *';
const OPENED = '[aria-modal="true"], [role="dialog"], [role="alertdialog"], [data-modal-open="true"], .bw-pane-hub, .bw-pane-detail:not([data-bw-beside="resting"]), .bw-stage';

function somethingOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const laidOut = document.body.getClientRects().length > 0;
  return Array.from(document.querySelectorAll<HTMLElement>(OPENED)).some(
    // A card of this line on its way out doesn't hold back the next one.
    (el) => !el.closest('[data-bw-auto],[hidden],[inert]') && el.style.display !== 'none' && (!laidOut || el.getClientRects().length > 0),
  );
}

function busy(): boolean {
  if (typeof document === 'undefined') return false;
  return blocks.size > 0 || document.visibilityState === 'hidden' || isTextEntry(document.activeElement) || quietNow() === 'silent' || !!document.querySelector(SAID) || somethingOpen();
}

/** The next in line, or null: nobody, or the first one is still reading. */
function next(): string | null {
  const now = Date.now();
  const inLine = [...candidates].sort((a, b) => RANK[a[1].kind] - RANK[b[1].kind]);
  for (const [id, c] of inLine) {
    if (c.kind === 'review' && cameUp) continue;
    if (spent && !(c.free && c.asked > spentAt) && !QUESTIONS.has(c.kind)) continue;
    if (c.reading) {
      if (now - c.since < READING_MS) return null;
      continue;
    }
    return id;
  }
  return null;
}

function clear() {
  if (timer) clearTimeout(timer);
  timer = null;
}

function grant() {
  clear();
  if (holder || busy()) return;
  const id = next();
  if (!id) {
    // Somebody is reading: looked at again when its time is up.
    const waits = [...candidates.values()].filter((c) => c.reading).map((c) => c.since + READING_MS - Date.now()).filter((ms) => ms > 0);
    if (waits.length) timer = setTimeout(grant, Math.min(...waits) + 1);
    return;
  }
  holder = id;
  const { kind } = candidates.get(id)!;
  if (kind !== 'review') {
    cameUp = true;
    if (!QUESTIONS.has(kind)) spendAutoTurn();
  }
  watch();
  told();
}

/** Something changed. `restart`: a new candidate, the quiet time starts again. */
function look(restart = false) {
  if (holder || !candidates.size) return;
  if (busy()) return clear();
  if (!settle) return grant();
  if (restart) clear();
  if (!timer) timer = setTimeout(grant, settle);
}

/** The page is followed only while something waits for it to be free. */
function watch() {
  const needed = !holder && candidates.size > 0 && typeof document !== 'undefined';
  if (!needed) {
    unwatch?.();
    unwatch = null;
    return;
  }
  if (unwatch) return;
  let queued = false;
  const changed = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      look();
    });
  };
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(changed);
  observer?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'hidden', 'aria-modal', 'data-modal-open', 'class', 'data-bw-beside'] });
  const events = ['focusin', 'focusout', 'visibilitychange'];
  events.forEach((e) => document.addEventListener(e, changed, true));
  const offQuiet = onQuietChange(changed);
  unwatch = () => {
    observer?.disconnect();
    events.forEach((e) => document.removeEventListener(e, changed, true));
    offQuiet();
  };
}

function want(id: string, kind: AutoKind, wants: AutoWant, free: boolean) {
  if (!wants) return release(id);
  const reading = wants === 'reading';
  const was = candidates.get(id);
  if (was && was.reading === reading && was.free === free && was.kind === kind) return;
  const asked = was && was.free === free ? was.asked : ++step;
  candidates.set(id, { kind, reading, free, asked, since: was?.since ?? Date.now() });
  watch();
  look(!was);
}

function release(id: string) {
  if (!candidates.delete(id)) return;
  if (holder === id) {
    holder = null;
    told();
  }
  watch();
  if (!candidates.size) clear();
  else look(true);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/**
 * `wants`: it has something to open. True back: open it now. `free`: it answers what the person
 * just did, so the one-a-session rule doesn't hold it. `gate`: where it may first come up (Home);
 * not looked at once it is up, so what the card asks the person to do never takes it away.
 */
export function useAutoTurn(id: string, kind: AutoKind, wants: AutoWant, opts?: { free?: boolean; gate?: boolean }): boolean {
  const free = !!opts?.free;
  const mine = useSyncExternalStore(subscribe, () => holder === id, () => false);
  const now: AutoWant = opts?.gate === false && !mine ? false : wants;
  useEffect(() => want(id, kind, now, free), [id, kind, now, free]);
  useEffect(() => () => release(id), [id]);
  return mine && now === true;
}

/** Something outside the page says "not now" (a page a notification opened, on a plain tab). */
export function useAutoBlock(reason: string, on: boolean): void {
  useEffect(() => {
    if (!on) return;
    blocks.add(reason);
    look();
    return () => {
      blocks.delete(reason);
      look(true);
    };
  }, [reason, on]);
}

/** A card of ours that opens outside this line (the offer of an update). */
export function noteOwnCard(): void {
  cameUp = true;
}

/** The person asked for it themselves (the tour from Settings): nothing else of its sort follows. */
export function spendAutoTurn(): void {
  spent = true;
  spentAt = ++step;
}

function reset() {
  holder = null;
  spent = false;
  cameUp = false;
  clear();
  told();
  watch();
}
onDeviceAccountLeaves(() => reset());

/** Tests. */
export function __resetAutoOpen(ms = settleMs()): void {
  candidates.clear();
  blocks.clear();
  settle = ms;
  reset();
}
(globalThis as { __bwAutoReset?: () => void }).__bwAutoReset = () => __resetAutoOpen();
