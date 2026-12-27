/**
 * From a free tool to the app: one card under the sheet once somebody has what
 * they came for (a file, a link, a copy), and one strip over a sheet that came
 * from somebody else's link. Both say one thing the app does with it, with one
 * button. Neither opens over the page, takes the keyboard or asks for anything,
 * and "No thanks" is good for 30 days. When the card comes where nobody is
 * looking (the bar with Download is on the screen everywhere in the tool), the
 * word over the bar gets a button that leads to it (say.ts).
 *
 * What they promise is what the page's own "app" section says
 * (content/guides/*); what a plan limits comes from content/limits.ts.
 */
import { t } from '../../i18n/runtime';
import { track } from '../../core/track';
import { storageGet, storageSet } from '../../core/storage';
import { LIMITS } from '../../content/limits';
import { SETLIST_HANDOFF_LIVE, signupUrl, viaWeb, type Tool, type ToolSpot } from '../../content/site';
import { dressStarts } from '../../core/startDoor';
import { ic } from '../../look/icons';
import { consentOpen } from '../consent';
import { esc } from './about';
import type { Bubble } from './say';

/** Where it asks: after the file or the copy, or over somebody else's sheet. */
type Spot = 'done' | 'link';
/** `see`: the button over the bar, one line on the smallest phone. */
type Ask = { title: string; text: string; see?: string; button?: string; plan?: string };

const VENUE: Ask = { title: 'Send it to the venue with one link.', text: 'Change something, share the new version, and the link stays the same. They open it without an account.', see: 'Send it with one link' };
const FREE = LIMITS.free.clientEvents;
export const ASKS: Record<`${Tool}:done` | 'setlist:link' | 'stage-plot:link', Ask> = {
  'setlist:done': { title: 'Want it on every bandmate’s phone?', text: 'In BandWith the setlist sits on the gig, and everyone opens the same one.', see: 'Put it on everyone’s phone' },
  'stage-plot:done': VENUE,
  'rider:done': VENUE,
  'contract:done': { title: 'Next time, let the quote fill it in.', text: 'The client accepts your quote from a link, and Prepare contract fills in the gig, the client and the date.', see: 'Fill the next one from the quote', plan: `Free plan. Quotes and contracts: ${FREE} new client event a month. No limit with Pro.` },
  'invoice:done': { title: 'Next time, the gig does the math.', text: 'The fee, the deposit and what’s left are already on it.', see: 'Next time from the gig', plan: `Free plan. Asking a client for the balance: ${FREE} new client event a month. No limit with Pro.` },
  'setlist:link': { title: 'This setlist came with a link.', text: 'Playing it together? Make the band on BandWith and everyone has it.' },
  'stage-plot:link': { title: 'This stage plot came with a link.', text: 'On BandWith the band’s plot is always the latest one.' },
};
/** The setlist's words once the app can take the list along (SETLIST_HANDOFF_LIVE). */
export const HANDOFF: Ask = { title: 'Bring this setlist with you.', text: 'Create the account and its songs are already there: titles, keys, tempos and lengths.', button: 'Bring it to BandWith' };

/** How the button leaves the page. An object, so a test can stand in for the browser. */
export const door = {
  open(url: string, tab: boolean) { if (tab) window.open(url, '_blank', 'noopener'); else location.assign(url); },
};

const MONTH = 30 * 864e5;
export const quietKey = (tool: Tool, spot: Spot) => `bw-next-${tool}${spot === 'link' ? '-link' : ''}`;

/**
 * Changes the page without moving what the person has under the eyes or the
 * finger: `at` (an element, or a height on the screen) stays where it is. The browser's own way of doing
 * it (not in every one) is off meanwhile, or the page would move twice.
 */
export function steady(at: Element | (() => number) | null | undefined, change: () => void, when: () => boolean = () => true) {
  const page = document.documentElement.style, y = () => (typeof at === 'function' ? at() : at?.getBoundingClientRect().top ?? 0), was = y();
  page.setProperty('overflow-anchor', 'none');
  change();
  const by = y() - was;
  if (Math.abs(by) >= 1 && when()) scrollBy({ top: by, behavior: 'instant' });
  requestAnimationFrame(() => requestAnimationFrame(() => page.removeProperty('overflow-anchor')));
}

/**
 * `carry`: the sheet as a link holds it ("#setlist=…"), as it is when asked.
 * `closed`: the strip was sent away.
 */
export function openInvite(root: HTMLElement, tool: Tool, bubble: Bubble, o: { carry?: () => string; closed?: () => void } = {}) {
  const slot = root.querySelector<HTMLElement>('[data-next]')!, dock = root.querySelector<HTMLElement>('.pm-dock')!;
  const brings = SETLIST_HANDOFF_LIVE && tool === 'setlist' && !!o.carry;
  const heard = document.createElement('p');
  heard.className = 'vh';
  heard.setAttribute('role', 'status');
  heard.setAttribute('data-next-said', '');
  root.append(heard);

  /** Sent away in this page, for a browser that keeps nothing. */
  const away = new Set<Spot>();
  const quiet = (spot: Spot) => { const at = Number(storageGet(quietKey(tool, spot))); return away.has(spot) || (at > 0 && Math.abs(Date.now() - at) < MONTH); };
  const ask = (spot: Spot): Ask => (brings ? HANDOFF : ASKS[`${tool}:${spot}` as keyof typeof ASKS]);
  const src = (spot: Spot): ToolSpot => (spot === 'link' ? `tool-${tool as 'setlist' | 'stage-plot'}-link` : `tool-${tool}`);
  // The list never sits in the link: analytics reads the address of the links it sees clicked. It is added on the way out.
  // With the list to bring along it stays the browser: a store can't carry it.
  const go = (spot: Spot, a: Ask) => `<a class="btn" href="${esc(signupUrl(src(spot)))}"${brings ? '' : ' data-web-cta'} data-next-go="${spot}"><span>${esc(t(a.button ?? 'Start free'))}</span></a>`;
  const quietWay = (spot: Spot) => (brings ? '' : viaWeb(src(spot), esc(t('or use it in your browser'))));
  const shown = (spot: Spot | 'bubble') => track('tool_cta_show', { tool, spot }, `tool_cta_show ${spot}`);

  /* Whether the card has been seen, all that matters of it: its title and its buttons, between the header (away while the page goes down) and the bar, with nothing over them and no cookie question open. */
  let met = false;
  const parts = () => (slot.hidden ? [] : [...slot.querySelectorAll('h3,h3~div')]);
  bubble.keepOff(() => {
    if (slot.hidden) return [];
    // What is out of sight in the column that scrolls can't be covered.
    const c = tall() ? side!.getBoundingClientRect() : null, there = (x: Element) => { const r = x.getBoundingClientRect(); return !c || (r.top < c.bottom && r.bottom > c.top); };
    return [...slot.querySelectorAll('h3,h3~div>*')].filter(there);
  });
  /** Not covered, where a finger would go (a browser says so; a test need not). */
  const free = (x: Element, at = 0.5) => { const r = x.getBoundingClientRect(), hit = document.elementFromPoint?.(r.left + r.width * at, r.top + r.height / 2); return !document.elementFromPoint || (!!hit && x.contains(hit)); };
  const room = () => [Math.max(0, document.querySelector('.nav')?.getBoundingClientRect().bottom ?? 0), dock.getBoundingClientRect().top];
  const inView = () => {
    if (consentOpen()) return false;
    const [title, buttons] = parts(), h = title.getBoundingClientRect(), a = buttons.getBoundingClientRect(), [top, end] = room();
    // Taller than the room there is (a phone on its side, the keyboard open): its title is enough.
    const big = a.bottom - h.top > end - top;
    return h.top >= top - 1 && (big ? h : a).bottom <= end + 1 /* a pixel for the rounding */ && free(title, 0.1) && (big || [...buttons.children].every((x) => free(x)));
  };
  /**
   * Beside the form the column with the sheet stays on the screen, so with the
   * card in it, it has to fit between the header and the bar. When it doesn't,
   * it keeps its place and scrolls in itself (.tall): the sheet stays in sight
   * and the card is under it.
   */
  const side = slot.closest<HTMLElement>('.sl-r,.pp-side'), beside = () => !!side && getComputedStyle(side).position === 'sticky';
  const tall = () => !!side && side.classList.contains('tall');
  /** Its own padding, there when it scrolls: room for the ring of what the keyboard is on. */
  const RING = 6, pad = () => parseFloat(getComputedStyle(side!).paddingTop) || 0;
  /** With it, Lenis leaves the wheel to the column (and to the page at its two ends). */
  const scrolls = (on: boolean) => { side!.classList.toggle('tall', on); side!.toggleAttribute('data-lenis-prevent', on); };
  const fit = () => {
    if (!side) return;
    if (slot.hidden || !beside()) { scrolls(false); return; }
    const d = getComputedStyle(dock), edge = pad(), top = (parseFloat(getComputedStyle(side).top) || 0) + edge;
    const room = innerHeight - (parseFloat(d.bottom) || 0) - dock.offsetHeight - top - RING;
    side.style.setProperty('--room', `${Math.max(160, room)}px`);
    scrolls(side.scrollHeight - 2 * edge > room);
  };
  addEventListener('resize', fit);
  // What is written in the form makes the sheet and its note longer or shorter: then too.
  if (side && window.ResizeObserver) new ResizeObserver(fit).observe(side);
  let due = 0;
  const look = () => { due ||= requestAnimationFrame(() => { due = 0; if (slot.hidden || met || !root.isConnected) return; if (inView()) meet(); else if (bubble.onField()) bubble.words(); }); };
  const watch = (on: boolean) => { for (const e of ['scroll', 'resize']) if (on) addEventListener(e, look, { passive: true, capture: true }); else removeEventListener(e, look, true); }; // capture: that column's own scroll too
  const meet = () => { met = true; watch(false); shown('done'); if (!bubble.held()) bubble.drop(); };
  /** Where that column was before the way to the card moved it. Back in the form, it shows the sheet again. */
  let was: number | null = null;
  const back = (e: Event) => { if (was === null || side!.contains(e.target as Element) || dock.contains(e.target as Element)) return; if (tall()) side!.scrollTo({ top: was, behavior: 'instant' }); was = null; };
  root.addEventListener('focusin', back);
  root.addEventListener('input', back);
  /** Asked for: the page goes to the card and the keyboard with it. */
  const visit = () => {
    const h = slot.querySelector<HTMLElement>('h3')!, [top, end] = room(), behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (tall()) {
      // Only the column moves, and the page as far as the column needs to be all on the screen (the start or the end of the tool).
      const c = side!.getBoundingClientRect(), line = parseFloat(getComputedStyle(side!).top) || 0, by = c.bottom > end ? c.bottom - end : Math.min(0, c.top - line);
      was ??= side!.scrollTop;
      side!.scrollTo({ top: side!.scrollTop + slot.getBoundingClientRect().top - c.top - pad(), behavior });
      if (Math.abs(by) >= 1) scrollBy({ top: by, behavior });
    } else slot.scrollIntoView({ block: slot.getBoundingClientRect().height > end - top ? 'start' : 'center', behavior });
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    bubble.drop();
  };

  /** The button the person pressed last: the keyboard goes back there from "No thanks". */
  let pressed: HTMLElement | null = null, tell = 0;
  const still = () => {
    const on = (x: Element | null) => { const r = x?.getBoundingClientRect(); return !!x && !!r && root.contains(x) && !dock.contains(x) && r.bottom > 0 && r.top < innerHeight; };
    return [document.activeElement, pressed].find(on) ?? null;
  };
  const hide = () => { watch(false); wait = null; clearTimeout(tell); heard.textContent = ''; slot.hidden = true; slot.innerHTML = ''; was = null; fit(); bubble.place(); };

  /** They have it, and the word about the file is over the bar. The card comes under the sheet, once; until it has been seen, each file says where it is. */
  const done = () => {
    if (quiet('done')) return;
    const fresh = slot.hidden;
    if (fresh) bring();
    bubble.place();
    if (met) return;
    if (consentOpen()) { watch(true); hold(); return; }
    if (!lead() && fresh) announce();
  };
  /** Nothing on the screen moved to say it is there: it is read out after the word about the file. */
  const announce = () => {
    clearTimeout(tell);
    tell = window.setTimeout(() => {
      heard.textContent = cardWords();
      tell = window.setTimeout(() => { heard.textContent = ''; }, 10000);
    }, 2000);
  };
  /** The card is there to be seen, or the button over the bar leads to it. True with the button. */
  const lead = () => {
    if (inView()) { meet(); return false; }
    watch(true);
    if (!bubble.offer(t(ASKS[`${tool}:done`].see!), visit)) return false;
    shown('bubble');
    return true;
  };
  /** The cookie question is on the screen, maybe over the bar: the way to the card waits for the answer, with the word about the file, unless something else is done first. */
  let wait: { said: string; acts: number } | null = null;
  const hold = () => { wait = { said: bubble.said, acts: bubble.acts }; bubble.words(); };
  document.addEventListener('bw-consent', () => {
    if (slot.hidden || met || !root.isConnected) return;
    if (consentOpen()) { if (bubble.offered) hold(); return; }
    const w = wait;
    wait = null;
    if (!w || w.acts !== bubble.acts) { look(); return; }
    if (!inView()) bubble.say(w.said);
    if (!lead()) announce();
  });
  const cardWords = () => { const a = ask('done'); return `${t(a.title)} ${t(a.text)}`; };
  const bring = () => {
    const a = ask('done'), held = still();
    // The bar in its place at the end of the tool, not over it: it would go down, from under the finger. It stays, and the card is right there over what it was.
    const end = () => root.getBoundingClientRect().bottom, resting = Math.abs(end() - dock.getBoundingClientRect().bottom) < 24, keep = held ?? (resting ? end : null);
    // Beside the form only that column changes: the page doesn't go after the sheet.
    steady(keep ?? (beside() ? null : document.elementFromPoint?.(innerWidth / 2, innerHeight / 2)), () => {
      slot.innerHTML = `<h3>${esc(t(a.title))}</h3><p>${esc(t(a.text))}</p><div>${go('done', a)}<button type="button" class="pm-b" data-next-no="done">${esc(t('No thanks'))}</button></div>${quietWay('done')}${a.plan ? `<small>${esc(t(a.plan))}</small>` : ''}`;
      slot.hidden = false;
      dressStarts(slot);
      fit();
      // Over what is on the screen, it comes in quietly: the page stays where it was.
    }, () => !!keep || slot.getBoundingClientRect().top < 70);
  };

  /** The strip's inside, with the way back to your own sheet; null when it has been sent away. */
  const strip = (back: string): string | null => {
    if (quiet('link')) return null;
    const a = ask('link');
    shown('link');
    return `<p><b>${esc(t(a.title))}</b> ${esc(t(a.text))}</p><div>${go('link', a)}<button type="button" class="pm-b" data-back>${esc(back)}</button></div>${quietWay('link')}<button type="button" class="pm-x" data-next-no="link" aria-label="${esc(t('Close'))}">${ic('x')}</button>`;
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (b && !b.closest('[data-next],[data-say]')) pressed = b;
  }, true);
  const leave = (e: MouseEvent) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('[data-next-go]');
    if (!a || (e.type === 'auxclick' && e.button !== 1)) return;
    track('tool_cta_click', { tool, spot: a.dataset.nextGo! });
    if (!brings) return;
    e.preventDefault();
    door.open(a.href + o.carry!(), e.type === 'auxclick' || e.metaKey || e.ctrlKey || e.shiftKey);
  };
  root.addEventListener('click', leave);
  root.addEventListener('auxclick', leave);
  root.addEventListener('click', (e) => {
    const no = (e.target as Element).closest<HTMLElement>('[data-next-no]')?.dataset.nextNo as Spot | undefined;
    if (!no) return;
    away.add(no);
    storageSet(quietKey(tool, no), String(Date.now()));
    if (no === 'link') { o.closed?.(); return; }
    hide();
    const back = pressed?.isConnected && !(pressed as HTMLButtonElement).disabled ? pressed : dock.querySelector<HTMLElement>('.btn');
    back?.focus({ preventScroll: true });
  });

  return { done, hide, strip };
}
