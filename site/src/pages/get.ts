// The new frame, the old body (core/oldPage.ts).
import { oldPage } from '../core/oldPage';
import { initDoorPick } from '../ui/doorPick';

/**
 * Get page. The doors are plain links (web app, Google Play, Apple) and come
 * right under the headline, the visitor's own first (the inline script after
 * them, content/render.ts).
 *
 * The Apple door opens the App Store as the Android one opens Google Play
 * (content/store.ts).
 */
const ctx = oldPage();
initDoorPick((el) => ctx.scrollTo(el));
