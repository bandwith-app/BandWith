/**
 * Two pages side by side: may the tab's own page (Home's day, the month) stand on the second one?
 * Not beside a page opened on the first (Quotes, the ledger, a hub page): the day has nothing to do
 * with it, and it can't be touched. What the open list shows goes there, or the line that says what to tap.
 */
export const tabOwnsSecondPage = (p: { twoPane: boolean; hubOpen: boolean; card: string | null | undefined }): boolean =>
  p.twoPane && !p.hubOpen && !p.card;
