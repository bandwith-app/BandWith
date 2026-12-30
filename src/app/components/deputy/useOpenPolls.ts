/**
 * The sub's rehearsal date polls. One read per booked gig still ahead, shared by the list's marks and the card that
 * answers them. A list waits a moment for it, never longer: what comes later is put where it moves nothing.
 */
import React from 'react';
import { listSubPolls, type SubPoll } from '@/lib/services/rehearsalSubs';
import { waitingAction } from '@/lib/offline/keptActions';
import { isPollDatePassed } from '@/lib/pollDates';
import { todayLocal } from '@/lib/dates';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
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
const listeners = new Set<() => void>();
const put = (token: string, polls: SubPoll[], at = Date.now()) => {
  read.set(token, { at, polls });
  listeners.forEach((l) => l());
};

/** A request's polls as read last; undefined before. */
export const knownSubPolls = (token: string): SubPoll[] | undefined => read.get(token)?.polls;

/** The same, followed: a poll read later shows. */
export function useSubPolls(token: string): SubPoll[] | undefined {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => read.get(token)?.polls,
  );
}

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
      put(token, found);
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
  if (last && sent) put(token, last.polls.map((p) => (p.poll_id === pollId ? { ...p, my_option_ids: optionIds, answered: true } : p)), last.at);
  window.dispatchEvent(new CustomEvent(SUB_DATES_SENT, { detail: `${token}:${pollId}` }));
}

export function forgetSubPolls() {
  read.clear();
  reading.clear();
}
// What one person was asked goes with their account.
onDeviceAccountLeaves(forgetSubPolls);
// A push tapped, or what was kept just went: the next look reads anew. What is on screen stays meanwhile.
if (typeof window !== 'undefined')
  window.addEventListener('bw:refresh-deputy-gigs', () => {
    read.forEach((r) => (r.at = 0));
    reading.clear();
  });

const ahead = (g: DeputyGig) =>
  g.status === 'available' && !g.closed && !g.event_cancelled && g.event_type !== 'rehearsal' && String(g.event_date ?? '').slice(0, 10) >= todayLocal();

/** By request id. */
export interface OpenPolls {
  /** Those whose rehearsal date poll waits for this person's dates, as read so far. */
  open: ReadonlySet<string>;
  /** The same as first shown: what opens by itself and the order of the rows go by this, and don't change. */
  first: ReadonlySet<string>;
  /** Still being read after the list was first shown: their rows hold a line for the mark. */
  late: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();
const NOTHING: OpenPolls = { open: NONE, first: NONE, late: NONE };
const marked = (found: ReadonlyMap<string, string[]>) => new Set([...found].filter(([, keys]) => keys.length > 0).map(([id]) => id));

/** The polls of the booked gigs still ahead. Null until first read, a moment at most: the list is drawn after. */
export function useOpenPolls(gigs: readonly DeputyGig[] | null): OpenPolls | null {
  /** By request: the polls still to answer. */
  const found = React.useRef(new Map<string, string[]>());
  const [asked, setAsked] = React.useState<ReadonlySet<string>>(NONE);
  const [shown, setShown] = React.useState<Pick<OpenPolls, 'first' | 'late'> | null>(null);
  React.useEffect(() => {
    if (!gigs) return;
    let live = true;
    const wanted = gigs.filter(ahead);
    const show = () => {
      if (!live) return;
      window.clearTimeout(wait);
      const next = { first: marked(found.current), late: new Set(wanted.filter((g) => !found.current.has(g.id)).map((g) => g.id)) };
      setShown((was) => was ?? next);
    };
    const wait = window.setTimeout(show, WAIT_MS);
    void Promise.all(
      wanted.map(async (g) => {
        const polls = await readSubPolls(g.token);
        if (!polls) {
          // Can't be read: nothing to hold a line for.
          if (!live || found.current.has(g.id)) return;
          found.current.set(g.id, []);
          setAsked(marked(found.current));
          return;
        }
        const waiting: string[] = [];
        for (const p of polls) {
          const key = `${g.token}:${p.poll_id}`;
          if (!p.answered && !(await waitingAction('sub_dates', { requestId: key }))) waiting.push(key);
        }
        if (!live) return;
        found.current.set(g.id, waiting);
        setAsked(marked(found.current));
      }),
    ).then(show, show);
    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [gigs]);
  React.useEffect(() => {
    const sent = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      found.current.forEach((keys, id) => found.current.set(id, keys.filter((k) => k !== key)));
      setAsked(marked(found.current));
    };
    window.addEventListener(SUB_DATES_SENT, sent);
    return () => window.removeEventListener(SUB_DATES_SENT, sent);
  }, []);
  // (`asked` is new at each read: who is still waited for is looked up again.)
  const value = React.useMemo(() => shown && { first: shown.first, late: new Set([...shown.late].filter((id) => !found.current.has(id))), open: asked }, [shown, asked]);
  // Nothing to read, nothing to wait for.
  return value ?? (gigs && !gigs.some(ahead) ? NOTHING : null);
}
