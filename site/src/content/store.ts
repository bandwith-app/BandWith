/**
 * What the site says about the Apple app follows the store switch, never a
 * copy edit. The switch is bw_store_banner's ios flag (the one the store
 * banner and the Get page's Apple door read):
 * - in the page, every sentence that depends on it is written twice, as
 *   [data-ios="soon"] and [data-ios="live"], and one of the two is hidden;
 * - at build time the hidden one, the FAQ markup, llms.txt and the JSON-LD
 *   operatingSystem follow STORE_SWITCHES_GUESS.ios (src/lib/storeBanner.ts),
 *   the switch as it is in production;
 * - in the browser, ui/storeBanner.ts (applyIosState) asks the switch and
 *   shows the right one, so the page is right the minute the switch flips.
 * The App Store has the app since December 27, 2026: STORE_SWITCHES_GUESS.ios
 * is true, and the build takes every "soon" out of the pages (tools/i18n.ts).
 */
import { STORE_SWITCHES_GUESS } from '../../../src/lib/storeBanner';

/** Is the Apple app in the App Store, as far as the build knows. */
export const IOS_LIVE = STORE_SWITCHES_GUESS.ios;

/** The operating systems for Schema.org: the Apple ones only once the app is in the App Store. */
export const operatingSystems = (iosLive = IOS_LIVE) => (iosLive ? 'iOS, iPadOS, Android, Web' : 'Android, Web');

const esc = (s: string) => s.replace(/&(?!\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One sentence, two states: the one for today is shown, the other is in the page, hidden. */
export const byIos = (soon: string, live: string, tag = 'span', iosLive = IOS_LIVE) =>
  `<${tag} data-ios="soon"${iosLive ? ' hidden' : ''}>${esc(soon)}</${tag}><${tag} data-ios="live"${iosLive ? '' : ' hidden'}>${esc(live)}</${tag}>`;

/** An answer's paragraph(s): one, or two when it changes with the App Store (QA.aLive). */
export const answerHtml = (q: { a: string; aLive?: string }) => (q.aLive ? byIos(q.a, q.aLive, 'p') : `<p>${esc(q.a)}</p>`);
