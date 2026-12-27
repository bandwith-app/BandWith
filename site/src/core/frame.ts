// The page's language first: on /it/ and /es/ it loads the dictionary before anything writes text.
import { t } from '../i18n/runtime';
import '../look/style.css';
import '../look/kit.css';
import '../look/frame.css';
import '../styles/lang.css';
import { initLangSuggest } from '../ui/langSuggest';
import { initConsent } from '../ui/consent';
import { initInAppBar } from '../ui/inAppBar';
import { initTracking } from './track';
import { initStartDoor } from './startDoor';
import { ownScroll } from './ownScroll';
import { applyIosState, initStoreBanner } from '../ui/storeBanner';

/**
 * What every page of the site needs before (and without) the motion: the menu,
 * the header that steps aside while you read, the language
 * suggestion, the cookie question, the in-app browser bar and the store banner.
 * Light on purpose: three.js, GSAP and Lenis come later (motion()), so the words
 * are the first thing on screen (LCP) and work without them.
 */
export type Frame = {
  still: boolean;
  /** Loads the page's motion after the first paint; never with reduced motion's absence of need for it. */
  motion: <T>(load: () => Promise<T>) => Promise<T | null>;
  /** The menu's open state changes (the motion script stops smooth scrolling meanwhile). */
  onMenu: (fn: (open: boolean) => void) => void;
};

export function frame(): Frame {
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');
  if (still) root.classList.add('still');
  (window as unknown as { __bwReady: boolean }).__bwReady = true;

  initInAppBar(() => window.dispatchEvent(new Event('resize')));

  /* the menu: the burger opens the list on phones and tablets; Esc or a link closes it */
  const nav = document.querySelector<HTMLElement>('.nav');
  const burger = document.getElementById('burger');
  const menuFns: ((open: boolean) => void)[] = [];
  const set = (v: boolean) => {
    nav?.classList.toggle('open', v);
    root.classList.toggle('menu', v);
    burger?.setAttribute('aria-expanded', String(v));
    burger?.setAttribute('aria-label', t(v ? 'Close menu' : 'Menu'));
    // While the sheet is open the page behind it is out of reach: Tab stays in the header, a screen reader too.
    document.querySelectorAll<HTMLElement>('body > *:not(header):not(.skip):not(script):not(.iab)').forEach((el) => { el.inert = v; });
    if (v) nav?.querySelector<HTMLElement>('#menu a')?.focus({ preventScroll: true });
    menuFns.forEach((f) => f(v));
  };
  if (burger && nav) {
    burger.addEventListener('click', () => set(!nav.classList.contains('open')));
    nav.querySelectorAll('#menu a').forEach((a) => a.addEventListener('click', () => set(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { set(false); burger.focus(); } });
  }
  /* the page you are on */
  const page = document.body.dataset.page;
  const section = document.body.dataset.section ?? page;
  nav?.querySelectorAll<HTMLAnchorElement>('[data-nav-page]').forEach((a) => {
    if (a.dataset.navPage === section) a.setAttribute('aria-current', 'page');
  });
  /* the header steps up while you scroll down (by hand: ownScroll.ts), and comes back when you scroll up */
  let last = scrollY;
  addEventListener('scroll', () => {
    const y = scrollY;
    if (Math.abs(y - last) < 8 || !nav) return;
    nav.classList.toggle('up', ownScroll() && y > last && y > 140 && !nav.classList.contains('open'));
    last = y;
  }, { passive: true });

  // One question at a time: the language first, then analytics cookies.
  initConsent(initLangSuggest());
  initTracking();
  void initStartDoor();
  void initStoreBanner({ onResize: () => window.dispatchEvent(new Event('resize')) });
  // The Apple copy and the Get page's Apple door follow the same switch (content/store.ts).
  void applyIosState();

  const motion = <T,>(load: () => Promise<T>) => new Promise<T | null>((ok) => {
    const go = () => load().then(ok, (e) => { console.warn('motion off', e); ok(null); });
    // after the first paint: the words are already on screen
    if (document.readyState === 'complete') requestAnimationFrame(() => setTimeout(go, 0));
    else addEventListener('load', () => setTimeout(go, 0), { once: true });
  });
  return { still, motion, onMenu: (fn) => menuFns.push(fn) };
}
