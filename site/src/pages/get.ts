// The new frame, the old body (core/oldPage.ts).
import { oldPage } from '../core/oldPage';
import { initDoorPick } from '../ui/doorPick';
import { fetchSwitches } from '../ui/storeBanner';
import { parseStoreSwitches, previewSwitches } from '../../../src/lib/storeBanner';

/**
 * Get page. The doors are plain links (web app, Google Play, Apple) and come
 * right under the headline, the visitor's own first (the inline script after
 * them, content/render.ts).
 *
 * The Apple door has two states in the page: "soon" (start in Safari, the app
 * takes the same account later) until the App Store has BandWith, then "live"
 * (the App Store button). The switch is the bw_store_banner ios flag, the one
 * the store banner reads, so the door changes with no deploy. No answer: soon.
 */
const ctx = oldPage();
initDoorPick((el) => ctx.scrollTo(el));
void fetchSwitches().then((raw) => {
  const live = (previewSwitches(location.search) ?? parseStoreSwitches(raw)).ios;
  document.querySelectorAll<HTMLElement>('[data-ios]').forEach((el) => { el.hidden = (el.dataset.ios === 'live') !== live; });
});
