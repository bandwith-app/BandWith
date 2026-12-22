import { t } from '@/lib/i18n';

/**
 * The toast after a new quote is saved (block 7, review M3). A quote started from
 * a to-do list but saved with no date has no gig to put the tasks on: the list is
 * not added, and the toast says so instead of saying only "saved".
 */
export function quoteSavedNotice(
  number: string | number,
  { tasks, hasEvent }: { tasks: number; hasEvent: boolean },
): { message: string; type: 'success' | 'error' } {
  if (tasks > 0 && !hasEvent) {
    return { message: t('Quote {number} saved. The to-do list was not added, because the quote has no date yet.', { number: String(number) }), type: 'error' };
  }
  return { message: t('Quote {number} saved', { number: String(number) }), type: 'success' };
}
