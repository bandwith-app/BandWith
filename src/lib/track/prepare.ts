/**
 * The setlist's files that have to be made (another key, or the click on the right), one at a time, from the song up
 * next on. Play waits for its own: the file as it is never takes its place.
 */
import React from 'react';
import { prepareLiveTrack } from './live';
import { keepRoomFor, keptFile } from './store';
import { mustBeMade, signOf, type Playing } from './playing';

/** `later`: there is no room for it beside the songs before it: made as the gig goes on. */
export type MixState = 'preparing' | 'ready' | 'unsupported' | 'failed' | 'long' | 'later';
export interface MixJob {
  ref: string;
  songId: string | null;
  how: Playing;
}
export const jobSign = (j: Pick<MixJob, 'ref' | 'how'>) => signOf(j.ref, j.how);

export type Make = (job: MixJob, signal: AbortSignal) => Promise<Exclude<MixState, 'preparing'>>;
/** Is its file really there? `front`: the song in front, which the one in memory serves too. */
export type There = (job: MixJob, front: boolean) => Promise<boolean>;

const there: There = async (job, front) => {
  if (await keptFile(jobSign(job))) return true;
  return front && (await import('./mix')).inMemory(job.ref, job.how);
};

const make: Make = async (job, signal) => {
  const blob = await prepareLiveTrack(job.ref, job.songId, job.how, signal);
  // Said ready or `later` by the preparer, which knows what is in front.
  if (blob) return 'ready';
  const { whyNot } = await import('./mix');
  return whyNot(job.ref, job.how) ?? 'failed';
};

export interface Preparer {
  /** In the order they will be needed: the first is the song in front. */
  want(jobs: MixJob[]): void;
  state(job: Pick<MixJob, 'ref' | 'how'>): MixState;
  retry(job: Pick<MixJob, 'ref' | 'how'>): void;
  /** Every one that failed, again: the internet is back. */
  again(): void;
  /** What was said ready is looked for again (the device may have dropped it). */
  check(): Promise<void>;
  /** Not every file of this setlist fits on the device at once. */
  full(): boolean;
  stop(): void;
}

export function preparer(changed: () => void, makeIt: Make = make, isThere: There = makeIt === make ? there : async () => true): Preparer {
  let wanted: MixJob[] = [];
  const states = new Map<string, MixState>();
  let running: { sign: string; stop: AbortController } | null = null;
  let order = '';
  let songs = '';
  let full = false;
  const isFront = (sign: string) => !!wanted[0] && jobSign(wanted[0]) === sign;
  const next = () => {
    if (running) return;
    let job: MixJob | undefined;
    for (const j of wanted) {
      const state = states.get(jobSign(j));
      // What comes after one that doesn't fit doesn't either.
      if (state === 'later') return;
      if (!state) {
        job = j;
        break;
      }
    }
    if (!job) return;
    const sign = jobSign(job);
    const run = (running = { sign, stop: new AbortController() });
    const its = job;
    void makeIt(its, run.stop.signal)
      .catch(() => 'failed' as const)
      .then(async (said) => {
        const state: MixState = said === 'ready' && !(await isThere(its, isFront(sign)).catch(() => false)) ? 'later' : said;
        if (running !== run) return;
        states.set(sign, state);
        if (state === 'later') full = true;
        // Making room for it may have taken another.
        await forgetGone();
        if (running !== run) return;
        running = null;
        changed();
        next();
      });
  };
  const forgetGone = async () => {
    let gone = false;
    for (const job of wanted) {
      const sign = jobSign(job);
      if (states.get(sign) !== 'ready' || (await isThere(job, isFront(sign)).catch(() => false))) continue;
      states.delete(sign);
      gone = true;
    }
    return gone;
  };
  const check = async () => {
    if (await forgetGone()) {
      changed();
      next();
    }
  };
  const drop = () => {
    running?.stop.abort();
    running = null;
  };
  return {
    want(jobs) {
      const before = order;
      wanted = jobs.filter((j) => mustBeMade(j.how));
      const signs = wanted.map(jobSign);
      order = signs.join('\n');
      const all = [...signs].sort().join('\n');
      if (all !== songs) full = false;
      songs = all;
      // An idle one leaves the room as another set it.
      if (order || before) keepRoomFor(signs);
      // The songs moved on: there may be room now.
      if (order !== before) for (const [sign, state] of states) if (state === 'later') states.delete(sign);
      // Another song is in front now: what is being made goes on only if it is that one, or the one after it.
      if (running && !signs.slice(0, 2).includes(running.sign)) drop();
      void check();
      next();
    },
    state: (job) => states.get(jobSign(job)) ?? 'preparing',
    retry(job) {
      states.delete(jobSign(job));
      changed();
      next();
    },
    again() {
      for (const [sign, state] of states) if (state === 'failed') states.delete(sign);
      changed();
      next();
    },
    check,
    full: () => full,
    stop() {
      drop();
      if (order) keepRoomFor([]);
      order = '';
    },
  };
}

/** `jobs` while this device plays the gig; empty otherwise. */
export function usePreparer(jobs: MixJob[]): Preparer {
  const [, setDone] = React.useState(0);
  const [its] = React.useState(() => preparer(() => setDone((n) => n + 1)));
  const signs = jobs.map(jobSign).join('\n');
  React.useEffect(() => {
    its.want(jobs);
  }, [its, signs]); // eslint-disable-line react-hooks/exhaustive-deps -- the signs say which jobs
  React.useEffect(() => () => its.stop(), [its]);
  React.useEffect(() => {
    const back = () => void its.check();
    window.addEventListener('online', its.again);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('online', its.again);
      document.removeEventListener('visibilitychange', back);
    };
  }, [its]);
  return its;
}
