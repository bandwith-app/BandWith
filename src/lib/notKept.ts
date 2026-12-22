/**
 * A change made with no signal that this device could not keep either (its
 * storage is full or blocked): said as not saved, never as "saved on this
 * phone" (final audit M7).
 */
import { t } from './i18n';
import { UserError } from './userError';

/** One tap (a mark, Practiced, OK, a delete): do it again later. */
export const notKeptText = () => t('Not saved: it couldn’t be sent, and this device may be out of space to keep it.');
/** Something written: the screen it is in stays open with it. */
export const wordsNotKeptText = () =>
  t('Not saved: it couldn’t be sent, and this device may be out of space to keep it. Keep this open, or copy your text.');

export const notKeptError = () => new UserError(notKeptText());
export const wordsNotKeptError = () => new UserError(wordsNotKeptText());
