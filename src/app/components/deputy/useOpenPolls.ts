import React from 'react';
import { listSubPolls, type SubPoll } from '@/lib/services/rehearsalSubs';
import { waitingAction } from '@/lib/offline/keptActions';
import { isPollDatePassed } from '@/lib/pollDates';
import type { DeputyGig } from '@/lib/services/deputies';

/** Dates sent (or kept to be sent) from a card: the list's mark goes. `detail`: "token:poll". */
export const SUB_DATES_SENT = 'bw:sub-dates-sent';

/** The polls still to show: a date that has passed isn't offered. */
export const openSubPolls = (polls: SubPoll[]) =>
  polls.map((p) => ({ ...p, options: p.options.filter((o) => !isPollDatePassed({ proposed_date: o.date })) })).filter((p) => p.options.length > 0);

/**
 * The booked gigs whose rehearsal date poll still waits for this person's dates (by request id). Null until first
 * read: what opens by itself isn't known before.
 */
export function useOpenPolls(gigs: readonly DeputyGig[] | null): ReadonlySet<string> | null {
  const [asked, setAsked] = React.useState<ReadonlyMap<string, string[]> | null>(null);
  React.useEffect(() => {
    if (!gigs) return;
    let live = true;
    const booked = gigs.filter((g) => g.status === 'available' && !g.closed && g.event_type !== 'rehearsal');
    void Promise.all(
      booked.map(async (g) => {
        const { data, error } = await listSubPolls(g.token);
        if (error) return [g.id, null] as const;
        const open: string[] = [];
        for (const p of openSubPolls(data)) {
          const key = `${g.token}:${p.poll_id}`;
          if (!p.answered && !(await waitingAction('sub_dates', { requestId: key }))) open.push(key);
        }
        return [g.id, open] as const;
      }),
    ).then((read) => {
      // Not read (no signal): what was known stays.
      if (live) setAsked((was) => new Map(read.map(([id, open]) => [id, open ?? was?.get(id) ?? []])));
    });
    return () => {
      live = false;
    };
  }, [gigs]);
  React.useEffect(() => {
    const sent = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      setAsked((was) => was && new Map([...was].map(([id, open]) => [id, open.filter((k) => k !== key)])));
    };
    window.addEventListener(SUB_DATES_SENT, sent);
    return () => window.removeEventListener(SUB_DATES_SENT, sent);
  }, []);
  return React.useMemo(() => asked && new Set([...asked].filter(([, open]) => open.length > 0).map(([id]) => id)), [asked]);
}
