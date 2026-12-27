import { gsap } from 'gsap';
import type { Clock } from '../motion/clock';
import { dayLabel, DEMO } from '../content/demoDates';
import { fitCrop, focusCrop, type Region } from './crop';

/**
 * Hero screen: one push notification lands on top of a zoomed piece of the
 * app, and the piece below is where that notification takes you. Copy follows
 * the app's own push texts; the screens are the Academy captures (demo band
 * Velvet Static). The gig is the capture's own: Hudson Valley Wedding at
 * Glenwood Manor, 8:30 PM. The pushes already name it, so the crop starts
 * right under the capture's title on every screen (`top`: a
 * taller box shows more of what follows, never what comes before; the same
 * offset is the image's resting place in CSS, before this script runs).
 */

type Push = {
  kind: 'gig' | 'rehearsal' | 'quote';
  /** The chip under the screen that brings this one up. */
  chip: string;
  title: string;
  body: string;
  shot: string;
  region: Region;
  where: string;
  alt: string;
};

export const PUSHES: Push[] = [
  {
    kind: 'gig', chip: 'Gig', title: 'Gig confirmed', body: `Hudson Valley Wedding · ${dayLabel(DEMO.gig)} · 8:30 PM is on. Check your lineup and times.`,
    shot: 'gig-workspace-admin', region: { y0: 0.262, y1: 0.497, top: true }, where: 'CH 01 · The gig',
    alt: 'The gig page: Glenwood Manor, 14 Orchard Rd, 8:30 PM, with the load-in, soundcheck and show times.',
  },
  {
    kind: 'rehearsal', chip: 'Poll', title: 'Vote on “Extra rehearsal next week”', body: 'New availability poll. Tap to select your available dates!',
    shot: 'shot-poll-card', region: { y0: 0.13, y1: 0.44 }, where: 'CH 04 · The poll',
    alt: 'A rehearsal poll with three dates, three of five people answered.',
  },
  {
    kind: 'quote', chip: 'Quote', title: 'The client replied', body: 'Northwind Conferences: “Could you add a DJ set after the band?”',
    shot: 'quote-client-confirmation', region: { y0: 0, y1: 0.31 }, where: 'CH 02 · The quote',
    alt: 'The quote page: sent, viewed, now discussing, with the client’s question.',
  },
  {
    kind: 'gig', chip: 'Ready', title: 'Show readiness 5/6', body: 'Hudson Valley Wedding: lyrics and charts are still to do.',
    shot: 'gig-workspace-admin', region: { y0: 0.517, y1: 0.96 }, where: 'CH 01 · Show readiness',
    alt: 'Show readiness: setlist, rider, contract, lineup and deposit done; lyrics to do.',
  },
  {
    kind: 'gig', chip: 'Songs', title: 'Setlist updated', body: 'Rooftop set changed. Check the running order before the gig.',
    shot: 'music-setlist-editor', region: { y0: 0.27, y1: 0.8 }, where: 'CH 06 · The setlist',
    alt: 'The setlist editor searching the song library.',
  },
];
const KIND_LABEL = { gig: 'Gig', rehearsal: 'Rehearsal', quote: 'Quote' };
const KIND_COLOR = { gig: 'var(--lime)', rehearsal: '#3c72ff', quote: 'var(--quote)' };
const src = (id: string) => `/shots/${id}@phone.webp`;

/** One notification as markup (the build writes the first one into the page, the script the next ones). */
export function toastHtml(p: Push) {
  return `<li class="toast" data-kind="${p.kind}">` +
    `<img class="toast__app" src="/brand/app-icon.png" alt="" width="38" height="38" />` +
    `<span class="toast__body"><span class="toast__meta"><span>BandWith</span><i></i>${KIND_LABEL[p.kind]}<em>now</em></span>` +
    `<b>${p.title}</b><span class="toast__txt">${p.body}</span></span></li>`;
}
/** The notification the page opens with, before any script: its place above the screen is never empty. */
export const firstToastHtml = () => toastHtml(PUSHES[0]);

function toast(p: Push) {
  const t = document.createElement('template');
  t.innerHTML = toastHtml(p);
  return t.content.firstElementChild as HTMLLIElement;
}

/**
 * The notification has its own place above the screen (no longer on top of
 * it): the place keeps the height of the tallest one at the current width,
 * so the screen and the tabs under it never move when the next one lands.
 */
function holdHeight(list: HTMLElement) {
  const measure = () => {
    const probe = document.createElement('ol');
    probe.className = list.className;
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${list.clientWidth}px;min-height:0`;
    probe.innerHTML = PUSHES.map(toastHtml).join('');
    list.parentElement!.append(probe);
    // A frame later: on /it/ and /es/ the page's translator has put the texts in the page's language by then.
    requestAnimationFrame(() => {
      const h = Math.max(...Array.from(probe.children, (c) => (c as HTMLElement).offsetHeight));
      probe.remove();
      if (h > 0) list.style.minHeight = `${h}px`;
    });
  };
  measure();
  let w = list.clientWidth;
  new ResizeObserver(() => { if (list.clientWidth !== w) { w = list.clientWidth; measure(); } }).observe(list);
  document.fonts?.ready.then(measure);
}

/** The chips under the screen: one per notification, the playing one fills like a story bar. */
export function picksHtml() {
  return PUSHES.map((p, i) =>
    `<button type="button" class="pick" data-pick="${i}" aria-pressed="${i === 0}" style="--c: ${KIND_COLOR[p.kind]}">` +
    `<span class="pick__bar" aria-hidden="true"><i></i></span>${p.chip}</button>`,
  ).join('');
}

const BARS = 32; // 16th-note steps per notification (two bars at 112 BPM)

/**
 * The two doors share a row when they fit. When the app door wraps under the
 * main one, the small print moves up under the main door (.is-stacked), so it
 * never reads as the app door's. Measured, not guessed: the doors' width
 * changes with the language and the fonts.
 */
export function initHeroDoors(hero: HTMLElement) {
  const cta = hero.querySelector<HTMLElement>('.hero__cta');
  const apps = cta?.querySelector<HTMLElement>('.hero__apps');
  if (!cta || !apps) return;
  const check = () => {
    const go = Array.from(cta.querySelectorAll<HTMLElement>('.hero__go')).find((b) => b.offsetParent !== null);
    cta.classList.remove('is-stacked');
    if (go && apps.offsetTop > go.offsetTop + 4) cta.classList.add('is-stacked');
    cta.dataset.doors = 'measured';
  };
  check();
  // Only a new width (the block's, or a door's when a font or a language arrives) can change the answer;
  // the check itself only changes the block's height.
  const widths = new WeakMap<Element, number>();
  const ro = new ResizeObserver((entries) => {
    let changed = false;
    for (const e of entries) { if (widths.get(e.target) !== e.contentRect.width) { widths.set(e.target, e.contentRect.width); changed = true; } }
    if (changed) check();
  });
  [cta, apps, ...cta.querySelectorAll('.hero__go')].forEach((el) => ro.observe(el));
  document.fonts?.ready.then(check);
}

export function initHeroScreen(hero: HTMLElement, clock: Clock, reduce: boolean, onPush: (x: number) => void) {
  const list = hero.querySelector<HTMLElement>('[data-toasts]');
  const crop = hero.querySelector<HTMLElement>('[data-hero-crop]');
  const where = hero.querySelector<HTMLElement>('[data-hero-where]');
  const picks = Array.from(hero.querySelectorAll<HTMLButtonElement>('[data-pick]'));
  if (!list || !crop) return;
  const img = crop.querySelector<HTMLImageElement>('.crop__img');

  // Warm the cache so every swap is instant.
  PUSHES.forEach((p) => { const i = new Image(); i.src = src(p.shot); });

  let cur = 0;
  let auto = !reduce;
  const fill = (t: number) => picks.forEach((b, k) => b.style.setProperty('--t', k === cur ? String(t) : '0'));

  const show = (k: number, animate: boolean) => {
    cur = ((k % PUSHES.length) + PUSHES.length) % PUSHES.length;
    const p = PUSHES[cur];
    picks.forEach((b, j) => b.setAttribute('aria-pressed', String(j === cur)));
    fill(auto ? 0 : 1);
    const li = toast(p);
    const old = list.firstElementChild as HTMLElement | null;
    list.prepend(li);
    const label = () => { if (where) { where.textContent = p.where; where.parentElement?.style.setProperty('--c', KIND_COLOR[p.kind]); } };
    if (!animate) {
      label();
      old?.remove();
      fitCrop(crop, p.region);
      if (img) { img.src = src(p.shot); img.alt = p.alt; }
      return;
    }
    if (old) gsap.to(old, { autoAlpha: 0, y: 8, scale: 0.97, duration: 0.3, ease: 'power2.in', onComplete: () => old.remove() });
    gsap.fromTo(li, { autoAlpha: 0, y: -18, scale: 0.96 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.9, ease: 'expo.out', delay: old ? 0.25 : 0 });
    focusCrop(crop, p.region, src(p.shot), p.alt);
    window.setTimeout(label, 260);
    const r = crop.getBoundingClientRect();
    const h = hero.getBoundingClientRect();
    onPush((r.left + r.width / 2 - h.left) / h.width);
  };

  // A chip brings its notification up and hands the screen to the visitor.
  picks.forEach((b, k) => b.addEventListener('click', () => {
    auto = false;
    hero.classList.remove('is-auto');
    show(k, !reduce);
  }));
  picks[0]?.closest('[data-picks]')?.addEventListener('keydown', (e) => {
    const ke = e as KeyboardEvent;
    const d = ke.key === 'ArrowRight' ? 1 : ke.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const i = picks.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    ke.preventDefault();
    picks[(i + d + picks.length) % picks.length].focus();
  });

  // The page opens on the first notification and the gig it names (both in the markup already).
  holdHeight(list);
  fitCrop(crop, PUSHES[0].region);
  if (reduce) { show(0, false); return; }

  // Once the intro has played, the next one every two bars while the hero is
  // on screen; the playing chip's bar is the timer.
  hero.classList.add('is-auto');
  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(hero);
  let started = false;
  let since = 0;
  window.setTimeout(() => { if (auto) started = true; }, 1700);
  clock.onStep(() => {
    if (!auto || !started || !visible || document.hidden) return;
    since++;
    fill(since / BARS);
    if (since >= BARS) { since = 0; show(cur + 1, true); }
  });
}
