/**
 * The setlist's files that have to be made (another key, or the click on the right), one at a time, from the song up
 * next on. Play waits for its own: the file as it is never takes its place.
 */
import React from 'react';
import { prepareLiveTrack } from './live';
import { mustBeMade, signOf, type Playing } from './playing';

export type MixState = 'preparing' | 'ready' | 'unsupported' | 'failed' | 'long';
export interface MixJob {
  ref: string;
  songId: string | null;
  how: Playing;
}
export const jobSign = (j: Pick<MixJob, 'ref' | 'how'>) => signOf(j.ref, j.how);

export type Make = (job: MixJob, signal: AbortSignal) => Promise<'ready' | 'unsupported' | 'failed' | 'long'>;
const make: Make = async (job, signal) => {
  const blob = await prepareLiveTrack(job.ref, job.songId, job.how, signal);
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
  stop(): void;
}

export function preparer(changed: () => void, makeIt: Make = make): Preparer {
  let wanted: MixJob[] = [];
  const states = new Map<string, MixState>();
  let running: { sign: string; stop: AbortController } | null = null;
  const next = () => {
    if (running) return;
    const job = wanted.find((j) => !states.has(jobSign(j)));
    if (!job) return;
    const sign = jobSign(job);
    const run = (running = { sign, stop: new AbortController() });
    void makeIt(job, run.stop.signal)
      .catch(() => 'failed' as const)
      .then((state) => {
        if (running !== run) return;
        running = null;
        states.set(sign, state);
        changed();
        next();
      });
  };
  const drop = () => {
    running?.stop.abort();
    running = null;
  };
  return {
    want(jobs) {
      wanted = jobs.filter((j) => mustBeMade(j.how));
      // Another song is in front now: what is being made goes on only if it is that one, or the one after it.
      if (running && !wanted.slice(0, 2).some((j) => jobSign(j) === running!.sign)) drop();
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
    stop: drop,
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
    window.addEventListener('online', its.again);
    return () => window.removeEventListener('online', its.again);
  }, [its]);
  return its;
}
