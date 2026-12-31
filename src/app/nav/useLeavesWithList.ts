import { useEffect, useRef } from 'react';
import { useIsPresent } from 'motion/react';
import { handleBackFromStack, takeBackMark } from '@/lib/backStack';
import { hasUnsavedChanges, runGuarded } from '@/lib/unsavedGuard';
import { placeOnScreen } from './useNav';

/**
 * Two columns: a list, and ONE page beside it. The pages of the navigation model (navModel.ts) take each other's
 * place by themselves. A page that is not in it (the guide, the Terms, To practice, Band files, My money, a new
 * band) stood on in front of whatever was tapped next in the list: the row lit up and nothing else changed, or two
 * rows were lit (owner, Dec 29). Every such page calls this.
 *
 * It goes by what a tap DID, never by what was tapped: a tap outside the right column that brought another page
 * beside the list (another place, a row newly lit, a new page drawn there) takes away what stood in front of it.
 * A tap that opens nothing (Play, a tick, a filter, "…", a download, the player, a toast) leaves it. So does its own
 * lit row (`ownRow`: Band files, My money); a page that covers the one its list has lit (the guide over a song)
 * leaves at a tap on that row too, and the lit one is seen again. A sheet the tap opened under it is seen too.
 * On one column nothing beside it can be tapped, and this does nothing.
 */
interface Options {
  /** Its row in the list is lit while it is open. */
  ownRow?: boolean;
  /** Something can be typed in it: asked about first, when the row that was tapped did not ask already. */
  typed?: boolean;
  /**
   * It is a page of the navigation model (a gig or a song beside its list): a notification's page takes its place
   * by itself and Back returns to it. Closed for the notification, it was gone from Back.
   */
  ofTheModel?: boolean;
  /**
   * A page only read (the guide, the Terms, My money, the words of a song): closed for a notification, this opens
   * it again on Back. Read as it closes, so it says what was shown then; it must not need the page that opened it,
   * which may be gone by then (readAgain.ts).
   */
  back?: () => void;
}
interface Open extends Options {
  close: () => void;
  /** The place on screen when it opened. */
  place: string;
}
const open = new Set<Open>();

const PAGE = '.bw-pane-detail';
/** (`data-lit-under`: the row of the page this one stands in front of, not marked while it does.) */
const LIT = '[aria-current="true"], [aria-current="page"], [data-lit-under]';
/** The menu has its own way of leaving (useCloseOnNavigate, the tabs). */
const MENU = '.bw-nav-bar, .bw-duo-rail';
/** The Duo's side bar holds the open page's own actions, and the app's "+". */
const OWN_ACTIONS = '.bw-duo-rail :not([data-tour="create"], [data-tour="create"] *)';
/** What a tap opened over the page: a choice made in it counts as that tap. */
const OVER = '.bw-sheet, [role="menu"], [role="listbox"], [role="dialog"]:not(.bw-pane-hub):not(.bw-hub-shell), [role="alertdialog"]';
/** A page may be read first (a slow signal): how long a tap can still bring one. */
const COMES_MS = 8000;
const LOOK_MS = 80;

interface Seen {
  place: string;
  lit: Set<Element>;
  pages: Set<Element>;
  sheets: Set<Element>;
  /** Everything on screen: a lit row drawn anew (a search cleared) is not a row newly lit. */
  all: Set<Element>;
}
const look = (before?: Seen): Seen => ({
  place: placeOnScreen(),
  lit: new Set([...document.querySelectorAll(LIT)].filter((el) => !el.closest(`${PAGE}, ${MENU}`))),
  pages: new Set(document.querySelectorAll(PAGE)),
  sheets: new Set(document.querySelectorAll(OVER)),
  all: before?.all ?? new Set(document.querySelectorAll('*')),
});
/** Opened, and under the page beside the list: nothing seemed to happen. */
const hidden = (sheet: Element) => {
  const r = sheet.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const front = document.elementFromPoint?.(r.left + r.width / 2, r.top + r.height / 2)?.closest(PAGE);
  return !!front && !front.contains(sheet) && !sheet.contains(front);
};
/** The guide, opened with "?" from the list: read in front of a form, which stays as it is under it. */
const GUIDE = '[data-over-forms]';
const QUESTION = '[data-leave-question]';
const guideCame = (before: Seen, now: Seen) => [...now.pages].some((el) => !before.pages.has(el) && el.matches(GUIDE));
/** The row asked by itself ("Open another quote?"): the form under the question is that question's, not asked twice. */
const askedByRow = (before: Seen, now: Seen) => [...now.sheets].some((el) => !before.sheets.has(el) && (el.matches(QUESTION) || !!el.querySelector(QUESTION)));
const brought = (before: Seen, now: Seen) =>
  now.place !== before.place ||
  [...now.lit].some((el) => !before.lit.has(el) && before.all.has(el)) ||
  [...now.pages].some((el) => !before.pages.has(el)) ||
  [...now.sheets].some((el) => !before.sheets.has(el) && hidden(el));

/** The tap closed what stood in front of the page (the plan, "Back to the quote"): it is what one returns to. */
const returnedTo = (p: Open, before: string, now: string) => now !== before && now === p.place && !before.endsWith('|');

let timer = 0;
/** The last tap outside the sheets was in the list or the menu: what is picked in a sheet now is its doing. */
let fromList = false;
const stop = () => {
  window.clearTimeout(timer);
  timer = 0;
};

function leave(pages: Open[], keeps?: () => void) {
  const close = (list: Open[]) => list.forEach((p) => open.has(p) && p.close());
  const asks = hasUnsavedChanges() ? pages.filter((p) => p.typed) : [];
  close(pages.filter((p) => !asks.includes(p)));
  // One question for all of them (a form can be two pages here: the gig form and the rehearsal's in it). What it let
  // go has closed itself: closed here only if it is still there a moment later.
  if (asks.some((p) => open.has(p))) runGuarded(() => void window.setTimeout(() => close(asks), 0), keeps);
}

function onClick(e: MouseEvent) {
  if (!(e.target instanceof Element)) return;
  const sheet = e.target.closest(OVER);
  const over = !!sheet && !sheet.closest(PAGE);
  if (!over) fromList = !e.target.closest(PAGE) && !e.target.matches(OWN_ACTIONS);
  else if (!fromList) return;
  stop();
  if (!document.documentElement.hasAttribute('data-bw-two-pane') || e.target.closest(`${PAGE}, ${MENU}`)) return;
  const there = [...open];
  const lit = !over && e.target.closest(LIT);
  const before = look();
  const until = Date.now() + COMES_MS;
  const mark = takeBackMark();
  // "Keep editing": a sheet the tap opened under the page closes, or it stayed there, unseen, and took the next Back.
  const keeps = () =>
    void window.setTimeout(() => {
      if ([...document.querySelectorAll(OVER)].some((el) => !before.sheets.has(el) && hidden(el))) handleBackFromStack(mark);
    }, LOOK_MS);
  const check = () => {
    timer = 0;
    const left = there.filter((p) => open.has(p));
    if (!left.length) return;
    const now = look(before);
    const forms = guideCame(before, now) || askedByRow(before, now);
    if (brought(before, now)) return leave(left.filter((p) => !(forms && p.typed) && !returnedTo(p, before.place, now.place)), keeps);
    if (Date.now() < until) timer = window.setTimeout(check, LOOK_MS);
  };
  timer = window.setTimeout(() => {
    if (lit) leave(there.filter((p) => !p.ownRow));
    check();
  }, 0);
}

/**
 * A notification's page is about to open: every form and page drawn over the app goes, or it opened under
 * them (owner, iPad). The caller has asked about what was typed (runGuarded) before.
 * Returns what brings back the pages that were only read, or null.
 */
const forNotice = new Set<{ close: () => void; back?: () => void }>();
export const leaveForNotice = (): (() => void) | null => {
  const pages = [...forNotice];
  const backs = pages.map((p) => p.back).filter((b): b is () => void => !!b);
  pages.forEach((p) => p.close());
  return backs.length ? () => backs.forEach((back) => back()) : null;
};
export function useLeavesForNotice(shown: boolean, close: () => void, back?: () => void): void {
  const latest = useRef({ close, back });
  latest.current = { close, back };
  useEffect(() => {
    if (!shown) return;
    const page = {
      close: () => latest.current.close(),
      get back() {
        return latest.current.back;
      },
    };
    forNotice.add(page);
    return () => {
      forNotice.delete(page);
    };
  }, [shown]);
}

export function useLeavesWithList(asked: boolean, close: () => void, { ownRow = false, typed = false, ofTheModel = false, back }: Options = {}): void {
  const latest = useRef(close);
  latest.current = close;
  // Saved or discarded and still fading out: it has left. (Closed again, it took away the new page that had come in its place.)
  const present = useIsPresent();
  const shown = asked && present;
  useLeavesForNotice(shown && !ofTheModel, close, back);
  useEffect(() => {
    if (!shown) return;
    const page: Open = { close: () => latest.current(), ownRow, typed, place: placeOnScreen() };
    if (!open.size) document.addEventListener('click', onClick, true);
    open.add(page);
    // What the last tap in the list was for is done: a sheet that comes by itself now (the plan's limit over a quote
    // being sent) is not its doing, and what is picked there opens in front of this page, with Back to it.
    fromList = false;
    return () => {
      open.delete(page);
      if (open.size) return;
      stop();
      document.removeEventListener('click', onClick, true);
    };
  }, [shown, ownRow, typed]);
}
