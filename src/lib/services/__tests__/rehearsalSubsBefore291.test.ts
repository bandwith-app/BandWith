/**
 * The new build on a database without 291 (the first half of the release is
 * in, the stores review the build): a gig, a poll and New rehearsal show no
 * error, and a poll for a gig still reaches the band. Any other error stays.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const answer = vi.hoisted(() => ({ error: null as { code: string; message: string } | null }));
vi.mock('../../supabase', () => {
  const result = () => Promise.resolve({ data: null, error: answer.error });
  const chain: Record<string, unknown> = { then: (...a: Parameters<Promise<unknown>['then']>) => result().then(...a) };
  for (const m of ['select', 'eq', 'order', 'update', 'in']) chain[m] = () => chain;
  return { supabase: { rpc: result, from: () => chain } };
});
import { linkPollToGig, listGigRehearsals, listGigSubsForRehearsal, listPollSubAnswers } from '../rehearsalSubs';

const noFunction = (fn: string) => ({ code: 'PGRST202', message: `Could not find the function public.${fn}(p_x) in the schema cache` });
const reads: [string, () => Promise<{ error: unknown }>, { code: string; message: string }][] = [
  ['the gig’s subs', () => listGigSubsForRehearsal('g'), noFunction('bw_gig_subs_for_rehearsal')],
  ['the subs’ answers to a poll', () => listPollSubAnswers('p'), noFunction('bw_poll_sub_answers')],
  ['the gig’s rehearsals', () => listGigRehearsals('g'), { code: '42703', message: 'column events.for_event_id does not exist' }],
  ['the poll’s gig', () => linkPollToGig('p', 'g'), { code: 'PGRST204', message: "Could not find the 'for_event_id' column of 'rehearsal_polls' in the schema cache" }],
];

describe('a database without 291', () => {
  beforeEach(() => { answer.error = null; });
  it.each(reads)('%s: nothing there, no error', async (_n, read, missing) => {
    answer.error = missing;
    expect((await read()).error).toBeNull();
  });
  it.each(reads)('%s: any other error is still an error', async (_n, read, missing) => {
    answer.error = { code: '57014', message: 'canceling statement due to statement timeout' };
    expect((await read()).error).toBeTruthy();
    // The same code about something else (a column 291's function itself reads).
    answer.error = { ...missing, message: 'column e.other does not exist' };
    expect((await read()).error).toBeTruthy();
  });
});
