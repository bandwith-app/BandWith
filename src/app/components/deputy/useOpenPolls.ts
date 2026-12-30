/**
 * The sub's rehearsal date polls. One read per booked gig still ahead, shared by the list's marks and the card that
 * answers them, and never waited on for long: what comes later than that moves nothing on the screen.
 */
import React from 'react';
import { listSubPolls, type SubPoll } from '@/lib/services/rehearsalSubs';
import { waitingAction } from '@/lib/offline/keptActions';
import { isPollDatePassed } from '@/lib/pollDates';
import { todayLocal } from '@/lib/dates';
import type { DeputyGig } from '@/lib/services/deputies';

/** Dates sent (or kept to be sent) from a card: the list's mark goes. `detail`: "token:poll". */
const SUB_DATES_SENT = 'bw:sub-dates-sent';
/** How long what was read stands, and how long a list waits for it. */
const FRESH_MS = 60_000;
const WAIT_MS = 2000;

/** The polls still to show: a date that has passed isn't offered. */
const open = (polls: SubPoll[]) =>
  polls.map((p) => ({ ...p, options: p.options.filter((o) => !isPollDatePassed({ proposed_date: o.date })) })).filter((p) => p.options.length > 0);

const read = new Map<string, { at: number; polls: SubPoll[] }>();
const reading = new Map<string, { at: number; polls: Promise<SubPoll[] | null> }>();

/** A request's polls as read last; undefined before. */
export const knownSubPolls = (token: string): SubPoll[] | undefined => read.get(token)?.polls;

/** A request's polls; null when they can't be read and none were before. */
export function readSubPolls(token: string): Promise<SubPoll[] | null> {
  const last = read.get(token);
  if (last && Date.now() - last.at < FRESH_MS) return Promise.resolve(last.polls);
  const now = reading.get(token);
  // One that hangs isn't waited for for ever: asked again after a while.
  if (now && Date.now() - now.at < FRESH_MS) return now.polls;
  const polls = listSubPolls(token)
    .then(({ data, error }) => {
      if (error) return last?.polls ?? null;
      const found = open(data);
      read.set(token, { at: Date.now(), polls: found });
      return found;
    })
    .catch(() => last?.polls ?? null)
    .finally(() => reading.delete(token));
  reading.set(token, { at: Date.now(), polls });
  return polls;
}

/** My dates for a poll went, or are kept to go (`sent` false): the list and the next card know. */
export function subDatesSent(token: string, pollId: string, optionIds: string[], sent: boolean) {
  const last = read.get(token);
  if (last && sent) read.set(token, { ...last, polls: last.polls.map((p) => (p.poll_id === pollId ? { ...p, my_option_ids: optionIds, answered: true } : p)) });
  window.dispatchEvent(new CustomEvent(SUB_DATES_SENT, { detail: `${token}:${pollId}` }));
}

// A push tapped, or what was kept just went: the next look reads anew.
export function forgetSubPolls() {
  read.clear();
  reading.clear();
}
if (typeof window !== 'undefined') window.addEventListener('bw:refresh-deputy-gigs', forgetSubPolls);

const ahead = (g: DeputyGig) =>
  g.status === 'available' && !g.closed && !g.event_cancelled && g.event_type !== 'rehearsal' && String(g.event_date ?? '').slice(0, 10) >= todayLocal();

const NONE: ReadonlySet<string> = new Set();

/**
 * The booked gigs whose rehearsal date poll still waits for this person's dates (by request id). Null until first
 * read, a moment at most: what opens by itself isn't chosen before.
 */
export function useOpenPolls(gigs: readonly DeputyGig[] | null): ReadonlySet<string> | null {
  /** By request: the polls still to answer. */
  const [asked, setAsked] = React.useState<ReadonlyMap<string, string[]> | null>(null);
  React.useEffect(() => {
    if (!gigs) return;
    let live = true;
    let over = false;
    const found = new Map<string, string[]>();
    const say = () => {
      if (!live || over) return;
      over = true;
      window.clearTimeout(late);
      setAsked(new Map(found));
    };
    const late = window.setTimeout(say, WAIT_MS);
    void Promise.all(
      gigs.filter(ahead).map(async (g) => {
        const polls = await readSubPolls(g.token);
        const waiting: string[] = [];
        for (const p of polls ?? []) {
          const key = `${g.token}:${p.poll_id}`;
          if (!p.answered && !(await waitingAction('sub_dates', { requestId: key }))) waiting.push(key);
        }
        found.set(g.id, waiting);
      }),
    ).then(say, say);
    return () => {
      live = false;
      window.clearTimeout(late);
    };
  }, [gigs]);
  React.useEffect(() => {
    const sent = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      setAsked((was) => was && new Map([...was].map(([id, keys]) => [id, keys.filter((k) => k !== key)])));
    };
    window.addEventListener(SUB_DATES_SENT, sent);
    return () => window.removeEventListener(SUB_DATES_SENT, sent);
  }, []);
  const set = React.useMemo(() => asked && new Set([...asked].filter(([, keys]) => keys.length > 0).map(([id]) => id)), [asked]);
  // Nothing to read, nothing to wait for.
  return set ?? (gigs && !gigs.some(ahead) ? NONE : null);
}
