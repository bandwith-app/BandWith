/**
 * From a free tool to the app: one card under the sheet once somebody has what
 * they came for (a file, a link, a copy), and one strip over a sheet that came
 * from somebody else's link. Both say one thing the app does with it, with one
 * button. Neither opens over the page, takes the keyboard or asks for anything,
 * and "No thanks" is good for 30 days.
 *
 * What they promise is what the page's own "app" section says
 * (content/guides/*); what a plan limits comes from content/limits.ts.
 */
import { t } from '../../i18n/runtime';
import { track } from '../../core/track';
import { storageGet, storageSet } from '../../core/storage';
import { LIMITS } from '../../content/limits';
import { SETLIST_HANDOFF_LIVE, signupUrl, type Tool, type ToolSpot } from '../../content/site';
import { ic } from '../../look/icons';
import { esc } from './about';

/** Where it asks: after the file or the copy, or over somebody else's sheet. */
type Spot = 'done' | 'link';
type Ask = { title: string; text: string; button?: string; plan?: string };

const VENUE: Ask = { title: 'Send it to the venue with one link.', text: 'Change something, share the new version, and the link stays the same. They open it without an account.' };
const FREE = LIMITS.free.clientEvents;
export const ASKS: Record<`${Tool}:done` | 'setlist:link' | 'stage-plot:link', Ask> = {
  'setlist:done': { title: 'Want it on every bandmate’s phone?', text: 'In BandWith the setlist sits on the gig, and everyone opens the same one.' },
  'stage-plot:done': VENUE,
  'rider:done': VENUE,
  'contract:done': { title: 'Next time, let the quote fill it in.', text: 'The client accepts your quote from a link, and Prepare contract fills in the gig, the client and the date.', plan: `Free plan. Quotes and contracts: ${FREE} new client event a month. No limit with Pro.` },
  'invoice:done': { title: 'Next time, the gig does the math.', text: 'The fee, the deposit and what’s left are already on it.', plan: `Free plan. Asking a client for the balance: ${FREE} new client event a month. No limit with Pro.` },
  'setlist:link': { title: 'Someone sent you this setlist.', text: 'Playing it together? Make the band on BandWith and everyone has it.' },
  'stage-plot:link': { title: 'Someone sent you this stage plot.', text: 'On BandWith the band’s plot is always the latest one.' },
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
export function openInvite(root: HTMLElement, tool: Tool, o: { carry?: () => string; closed?: () => void } = {}) {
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
  const go = (spot: Spot, a: Ask) => `<a class="btn" href="${esc(signupUrl(src(spot)))}" data-web-cta data-next-go="${spot}"><span>${esc(t(a.button ?? 'Start free'))}</span></a>`;
  const shown = (spot: Spot) => track('tool_cta_show', { tool, spot }, `tool_cta_show ${spot}`);

  /** The button the person pressed last: the keyboard goes back there from "No thanks". */
  let pressed: HTMLElement | null = null, tell = 0;
  const still = () => {
    const on = (x: Element | null) => { const r = x?.getBoundingClientRect(); return !!x && !!r && root.contains(x) && !dock.contains(x) && r.bottom > 0 && r.top < innerHeight; };
    return [document.activeElement, pressed].find(on) ?? null;
  };
  const hide = () => { clearTimeout(tell); heard.textContent = ''; slot.hidden = true; slot.innerHTML = ''; };

  /** They have it. The card comes under the sheet, once, and is read out after the word about the file. */
  const done = () => {
    if (!slot.hidden || quiet('done')) return;
    const a = ask('done'), held = still();
    // The bar in its place at the end of the tool, not over it: it would go down, from under the finger. It stays, and the card is right there over what it was.
    const end = () => root.getBoundingClientRect().bottom, resting = Math.abs(end() - dock.getBoundingClientRect().bottom) < 24, keep = held ?? (resting ? end : null);
    steady(keep ?? document.elementFromPoint?.(innerWidth / 2, innerHeight / 2), () => {
      slot.innerHTML = `<h3>${esc(t(a.title))}</h3><p>${esc(t(a.text))}</p><div>${go('done', a)}<button type="button" class="pm-b" data-next-no="done">${esc(t('No thanks'))}</button></div>${a.plan ? `<small>${esc(t(a.plan))}</small>` : ''}`;
      slot.hidden = false;
      // Over what is on the screen, it comes in quietly: the page stays where it was.
    }, () => !!keep || slot.getBoundingClientRect().top < 70);
    shown('done');
    tell = window.setTimeout(() => {
      heard.textContent = `${t(a.title)} ${t(a.text)}`;
      tell = window.setTimeout(() => { heard.textContent = ''; }, 10000);
    }, 2000);
  };

  /** The strip's inside, with the way back to your own sheet; null when it has been sent away. */
  const strip = (back: string): string | null => {
    if (quiet('link')) return null;
    const a = ask('link');
    shown('link');
    return `<p><b>${esc(t(a.title))}</b> ${esc(t(a.text))}</p><div>${go('link', a)}<button type="button" class="pm-b" data-back>${esc(back)}</button></div><button type="button" class="pm-x" data-next-no="link" aria-label="${esc(t('Close'))}">${ic('x')}</button>`;
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (b && !b.closest('[data-next]')) pressed = b;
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
