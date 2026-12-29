/**
 * What the device keeps with no account's name on it and says something about somebody: the place picked last (sent to
 * Google with the next search), the clients whose documents go in another language, what a gig was paid. It goes with
 * the account, as the copies under its own name do (offline/storage, leftDevice). A choice about the device itself,
 * and a list of ids that says nothing to who reads it, stay.
 *
 * Asked by AuthContext, never by a listener of the page that wrote it: that page may not have been opened this time.
 */
import { DOC_LANGUAGE_KEY, LAST_PICK_KEY, PAID_PRICE_PREFIX } from './deviceAccount';
import { forgetSentDrafts } from './wizardDrafts';

export function forgetLeftBehind(): void {
  try {
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
      .filter((k) => k === LAST_PICK_KEY || k === DOC_LANGUAGE_KEY || k.startsWith(PAID_PRICE_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage blocked: nothing kept */
  }
  forgetSentDrafts();
}
