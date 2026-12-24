/**
 * The app's side of the `score-photo` edge function: start, send the pages,
 * wait for both readings. A page takes a minute or more, so the server reads
 * on its own and the app asks how far it is.
 */
import { supabase } from '@/lib/supabase';
import type { Job } from './draft';
import { parseReading, type PageReading } from './format';
import { base64Of } from './pagePicture';

export type ReadProblem =
  /** Not switched on for this server (no key), or switched off. */
  | 'off'
  /** Not a member of this band (any more). */
  | 'member'
  /** No pages left this month. */
  | 'allowance'
  /** The work was started too long ago: the server forgot it. */
  | 'gone'
  | 'offline'
  /** Three tries on the same page. */
  | 'tries'
  | 'failed';

export class ReadError extends Error {
  constructor(
    readonly problem: ReadProblem,
    readonly left: number | null = null,
  ) {
    super(problem);
    this.name = 'ReadError';
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const CODES: Record<string, ReadProblem> = { off: 'off', member: 'member', allowance: 'allowance', gone: 'gone', tries: 'tries' };

async function call(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ReadError('offline');
  const { data, error } = await supabase.functions.invoke('score-photo', { body });
  if (error) {
    // A refusal's body is on error.context (a Response); without one the network never got there.
    const context = (error as { context?: unknown }).context;
    const said = context instanceof Response ? await context.json().catch(() => null) : null;
    const code = isObj(said) && typeof said.code === 'string' ? said.code : '';
    if (code === 'busy') return { busy: true };
    if (!(context instanceof Response)) throw new ReadError('offline');
    throw new ReadError(CODES[code] ?? 'failed', isObj(said) && typeof said.left === 'number' ? said.left : null);
  }
  if (!isObj(data)) throw new ReadError('failed');
  if (data.configured === false) throw new ReadError('off');
  return data;
}

export interface PageState {
  state: 'waiting' | 'reading' | 'done' | 'failed';
  canRetry: boolean;
  first: PageReading | null;
  second: PageReading | null;
}

export const waitingPage = (): PageState => ({ state: 'waiting', canRetry: true, first: null, second: null });

export async function startReading(bandId: string, pages: number): Promise<{ jobId: string; left: number | null }> {
  const r = await call({ op: 'start', bandId, pages, rights: true });
  if (typeof r.jobId !== 'string') throw new ReadError('failed');
  return { jobId: r.jobId, left: typeof r.left === 'number' ? r.left : null };
}

/** Hands one page over. The answer comes later, through `readingState`. */
export async function sendPage(jobId: string, page: number, photo: { jpeg: Blob; width: number; height: number }): Promise<void> {
  await call({ op: 'read', jobId, page, width: photo.width, height: photo.height, image: await base64Of(photo.jpeg) });
}

/** How far each page is, first page first. */
export async function readingState(jobId: string, pages: number): Promise<PageState[]> {
  const r = await call({ op: 'status', jobId });
  const out = Array.from({ length: pages }, waitingPage);
  for (const p of Array.isArray(r.pages) ? r.pages : []) {
    if (!isObj(p) || typeof p.page !== 'number' || !out[p.page - 1]) continue;
    const state = p.state === 'done' || p.state === 'failed' || p.state === 'reading' ? p.state : 'failed';
    const first = state === 'done' ? parseReading(p.first) : null;
    out[p.page - 1] = {
      state: state === 'done' && !first ? 'failed' : state,
      canRetry: p.canRetry !== false,
      first,
      second: state === 'done' ? parseReading(p.second) : null,
    };
  }
  return out;
}

/** Accepted or discarded: the server deletes the readings now. Best effort, they go after two days anyway. */
export async function closeReading(jobId: string, accepted: boolean): Promise<void> {
  await call({ op: 'close', jobId, accepted }).catch(() => undefined);
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });

export interface ReadPagesOptions {
  bandId: string;
  /** From an earlier try, with these pages in it: goes on with the same job. */
  job: Job | null;
  /** The pages still to be read. All of them are in the job when there is one. */
  pages: { id: string; jpeg: Blob; width: number; height: number }[];
  signal: AbortSignal;
  /** Another job than the one given: a first one, or the server forgot the old one. */
  onJob: (job: Job) => void;
  onProgress: (pages: Record<string, PageState>) => void;
  /** Milliseconds between two looks (tests, demo). */
  every?: number;
}

/**
 * Reads the pages and stays until each one is done or failed. Going on after
 * a restart sends only what the server doesn't have. A lost connection is
 * waited out: the server goes on reading meanwhile.
 */
export async function readPages(o: ReadPagesOptions): Promise<Record<string, PageState>> {
  const every = o.every ?? 4000;
  let job = o.job;
  let states: Record<string, PageState> = Object.fromEntries(o.pages.map((p) => [p.id, waitingPage()]));
  const look = async (j: Job) => {
    const all = await readingState(j.id, j.pages.length);
    states = Object.fromEntries(o.pages.map((p) => [p.id, all[j.pages.indexOf(p.id)] ?? waitingPage()]));
  };
  if (job) {
    try {
      await look(job);
    } catch (e) {
      // Forgotten by the server: from the start, as a new one.
      if (!(e instanceof ReadError) || e.problem !== 'gone') throw e;
      job = null;
    }
  }
  if (!job) {
    job = { id: (await startReading(o.bandId, o.pages.length)).jobId, pages: o.pages.map((p) => p.id) };
    o.onJob(job);
  }
  for (const page of o.pages) {
    if (o.signal.aborted) return states;
    const s = states[page.id];
    if (s.state === 'done' || s.state === 'reading' || (s.state === 'failed' && !s.canRetry)) continue;
    await sendPage(job.id, job.pages.indexOf(page.id) + 1, page);
    states = { ...states, [page.id]: { ...waitingPage(), state: 'reading' } };
    o.onProgress(states);
  }
  o.onProgress(states);
  let misses = 0;
  while (!o.signal.aborted && Object.values(states).some((s) => s.state === 'reading' || s.state === 'waiting')) {
    await sleep(every, o.signal);
    if (o.signal.aborted) break;
    try {
      await look(job);
      misses = 0;
      o.onProgress(states);
    } catch (e) {
      if (e instanceof ReadError && e.problem !== 'offline' && e.problem !== 'failed') throw e;
      // About two minutes without an answer.
      if (++misses * every > 120_000) throw e;
    }
  }
  return states;
}
