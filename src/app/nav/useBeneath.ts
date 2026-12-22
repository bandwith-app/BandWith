import { useRef } from 'react';

/**
 * A page a hub opens by itself (a quote, the song suggestions) lies over the gig or chat
 * beside that hub. One opened after it (a notification) comes in front: the page waits
 * beneath, as it was, and shows again on Back.
 * `page`: which page is open (null: none). `frontKey`: the key of the detail on screen (`nav.top.detail?.key`).
 */
export function useBeneath(page: unknown, frontKey: number | null | undefined): boolean {
  const opened = useRef<{ page: unknown; over: number | null }>({ page: null, over: null });
  if (opened.current.page !== page) opened.current = { page, over: frontKey ?? null };
  return page != null && frontKey != null && frontKey !== opened.current.over;
}
