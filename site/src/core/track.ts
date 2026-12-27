/**
 * Site events for Google Analytics 4, only with consent. Without a yes
 * nothing is queued and nothing is sent (no gtag.js, no cookie): the site
 * works the same. No personal data in any event: only the page, its
 * language, the demo and the platform.
 *
 *   demo_start      the first tap on a control of a page's "Try it" demo
 *                   (#try-demo), once per page view       { demo_type }
 *   demo_complete   the demo did its point: a poll date locked in, Leo moved
 *                   the song and the band followed; once per page view
 *                   (the demos say so with the `bw-demo-complete` event)
 *                                                         { demo_type }
 *   platform_click  a click on a way into the app: the web sign-up, TestFlight,
 *                   the App Store or Google Play         { platform, link_spot }
 *                   (link_spot store_banner: the smart banner's badge; a "Start free" that
 *                   leads to a store keeps its site spot, core/startDoor.ts)
 *   tool_cta_show   a free tool's way to the app was on the screen
 *                   (ui/maker/invite.ts), once per page view and spot
 *                                                         { tool, spot }
 *   tool_cta_click  its button was pressed; a platform_click goes too, with
 *                   the link's src (tool-setlist, tool-setlist-link, …)
 *                                                         { tool, spot }
 *                   tool: setlist | stage-plot | rider | contract | invoice
 *                   spot: done (the card under the sheet, after a file or a
 *                         copy, once it is between the header and the bar
 *                         with nothing over it)
 *                         bubble (show only: the button over the bar that
 *                         leads to the card, when it came off the screen)
 *                         link (over a sheet opened from somebody's link)
 *   store_banner_dismiss  the smart banner's X (ui/storeBanner.ts) { platform }
 * Nothing made in a free tool is in any of them, the code after a shared
 * link's "#" included: the page's first script takes it off the address before
 * gtag.js can read it (content/render.ts, own-link), and no link on the page
 * holds it (the button adds it on the way out).
 * Every event also carries { site_page: the path without the language
 * prefix, site_language: en | it | es } (not `page` / `language`: gtag reads
 * `language` as the browser's own). GA4 needs them registered as custom
 * dimensions (event scope) to show them in reports; docs/site-analytics.md.
 */
import { basePath, langOfPath } from '../i18n/langs';

export type Platform = 'web' | 'ios' | 'android';

declare global {
  interface Window { gtag?: (...args: unknown[]) => void }
}

const granted = () => document.documentElement.getAttribute('data-consent') === 'granted';
const sent = new Set<string>();
/** What counts once a page counts again (the tests: each one is a page). */
export const newPageView = () => sent.clear();

/** Sends one event when the visitor said yes; `once` keeps it to one per page view. */
export function track(name: string, params: Record<string, string>, once?: string): boolean {
  if (!granted() || typeof window.gtag !== 'function') return false;
  if (once) {
    if (sent.has(once)) return false;
    sent.add(once);
  }
  window.gtag('event', name, { site_page: basePath(location.pathname), site_language: langOfPath(location.pathname), ...params, transport_type: 'beacon' });
  return true;
}

/** Where a link goes, as a platform: the web sign-up, TestFlight, the App Store or Google Play (an old APK link too); null for anything else. */
export function platformOf(href: string, base = typeof location === 'undefined' ? 'https://bandwith.fun/' : location.href): { platform: Platform; spot: string } | null {
  let u: URL;
  try { u = new URL(href, base); } catch { return null; }
  if (u.hostname === 'testflight.apple.com') return { platform: 'ios', spot: '' };
  if (u.hostname === 'apps.apple.com' && /\/id\d+/.test(u.pathname)) return { platform: 'ios', spot: '' };
  if (u.hostname === 'play.google.com' && u.pathname.startsWith('/store/apps/')) return { platform: 'android', spot: '' };
  if (/\.apk$/i.test(u.pathname)) return { platform: 'android', spot: '' };
  if (u.hostname === 'app.bandwith.fun' && u.searchParams.get('start') === 'signup') return { platform: 'web', spot: u.searchParams.get('src') ?? '' };
  return null;
}

/** The demo on this page: the channel's slug (data-channel on <body>). */
const demoType = () => document.body.dataset.channel ?? document.body.dataset.page ?? '';

export function initTracking() {
  // A way into the app: capture phase, so a click that leaves the page is counted before it goes.
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a) return;
    const p = platformOf(a.href);
    if (!p) return;
    track('platform_click', { platform: p.platform, link_spot: p.spot || a.dataset.spot || a.dataset.door || a.closest('[id]')?.id || '' });
  }, true);

  // The first tap on a demo's control.
  const demo = document.getElementById('try-demo');
  demo?.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('button, a, input, select, [role="switch"], [role="radio"]')) return;
    track('demo_start', { demo_type: demoType() }, 'demo_start');
  }, true);
  document.addEventListener('bw-demo-complete', () => track('demo_complete', { demo_type: demoType() }, 'demo_complete'));
}

/** Tells the page a demo reached its point (ui/demos/*, ui/stageDemo.ts). */
export const demoComplete = (from: Element) => from.dispatchEvent(new CustomEvent('bw-demo-complete', { bubbles: true }));
