import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bar, plain } from './helpers';

const h = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[], answer: (_b: Record<string, unknown>): unknown => ({ data: {}, error: null }) }));
vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: async (name: string, o: { body: Record<string, unknown> }) => (h.calls.push({ name, ...o.body }), h.answer(o.body)) } },
}));
vi.mock('../pagePicture', () => ({ base64Of: async () => 'AAAA' }));

import { readPages, ReadError } from '../client';

const reading = plain([bar('C5:w')]);
const photo = (id: string) => ({ id, jpeg: new Blob(['x']), width: 100, height: 200 });
const ok = (data: unknown) => ({ data, error: null });
const refuse = (status: number, body: unknown) => ({ data: null, error: Object.assign(new Error('x'), { context: new Response(JSON.stringify(body), { status }) }) });
const run = (more: Partial<Parameters<typeof readPages>[0]> = {}) =>
  readPages({ bandId: 'b1', job: null, pages: [photo('p1')], signal: new AbortController().signal, onJob: () => undefined, onProgress: () => undefined, every: 1, ...more });
const ops = () => h.calls.map((c) => c.op);

beforeEach(() => {
  h.calls = [];
});

describe('having pages read', () => {
  it('starts, sends each page and waits for both readings', async () => {
    let looks = 0;
    h.answer = (b) => {
      if (b.op === 'start') return ok({ jobId: 'j1', left: 18 });
      if (b.op === 'read') return ok({ state: 'reading' });
      const done = ++looks > 1;
      return ok({ pages: [1, 2].map((page) => (done ? { page, state: 'done', first: reading, second: reading } : { page, state: 'reading' })) });
    };
    const jobs: unknown[] = [];
    const all = await run({ pages: [photo('p1'), photo('p2')], onJob: (j) => jobs.push(j) });
    expect(jobs).toEqual([{ id: 'j1', pages: ['p1', 'p2'] }]);
    expect(ops()).toEqual(['start', 'read', 'read', 'status', 'status']);
    expect(h.calls[0]).toMatchObject({ name: 'score-photo', bandId: 'b1', pages: 2, rights: true });
    expect(Object.entries(all).map(([id, p]) => [id, p.state, !!p.first, !!p.second])).toEqual([['p1', 'done', true, true], ['p2', 'done', true, true]]);
  });

  it('goes on after a restart with only the page the server does not have', async () => {
    let sent = false;
    h.answer = (b) => {
      if (b.op === 'read') return (sent = true), ok({ state: 'reading' });
      return ok({ pages: [{ page: 1, state: 'done', first: reading, second: null }, ...(sent ? [{ page: 2, state: 'done', first: reading, second: reading }] : [])] });
    };
    const all = await run({ job: { id: 'j1', pages: ['p1', 'p2'] }, pages: [photo('p1'), photo('p2')] });
    expect(ops()).toEqual(['status', 'read', 'status']);
    expect(h.calls[1]).toMatchObject({ page: 2 });
    expect(Object.values(all).every((p) => p.state === 'done')).toBe(true);
  });

  it('asks only for the pages still wanted, by their place in the job', async () => {
    let sent = false;
    h.answer = (b) => (b.op === 'read' ? ((sent = true), ok({})) : ok({ pages: [{ page: 1, state: 'reading' }, ...(sent ? [{ page: 3, state: 'done', first: reading, second: reading }] : [])] }));
    const all = await run({ job: { id: 'j1', pages: ['gone', 'p1', 'p2'] }, pages: [photo('p2')] });
    expect(h.calls[1]).toMatchObject({ op: 'read', page: 3 });
    expect(all).toMatchObject({ p2: { state: 'done' } });
    expect(Object.keys(all)).toEqual(['p2']);
  });

  it('starts over when the server forgot the work', async () => {
    h.answer = (b) => {
      if (b.jobId === 'old') return refuse(404, { code: 'gone' });
      if (b.op === 'start') return ok({ jobId: 'new' });
      return b.op === 'read' ? ok({}) : ok({ pages: [{ page: 1, state: 'done', first: reading, second: reading }] });
    };
    expect((await run({ job: { id: 'old', pages: ['x', 'p1'] } })).p1.state).toBe('done');
    expect(ops()).toEqual(['status', 'start', 'read', 'status']);
  });

  it.each([
    ['the server has no key', ok({ configured: false }), 'off'],
    ['no pages left', refuse(429, { code: 'allowance', left: 0 }), 'allowance'],
    ['not a member', refuse(403, { code: 'member' }), 'member'],
    ['the network never got there', { data: null, error: new Error('fetch') }, 'offline'],
    ['an answer nobody expects', refuse(500, 'oops'), 'failed'],
  ])('%s', async (_, answer, problem) => {
    h.answer = () => answer;
    const e = await run().catch((x) => x);
    expect(e).toBeInstanceOf(ReadError);
    expect(e.problem).toBe(problem);
  });

  it('waits out a lost connection: the server goes on reading', async () => {
    let looks = 0;
    h.answer = (b) => {
      if (b.op === 'start') return ok({ jobId: 'j1' });
      if (b.op === 'read') return ok({});
      return ++looks < 3 ? { data: null, error: new Error('fetch') } : ok({ pages: [{ page: 1, state: 'done', first: reading, second: reading }] });
    };
    expect((await run()).p1.state).toBe('done');
    expect(looks).toBe(3);
  });

  it('a reading that is not one counts as failed, never as an empty score', async () => {
    h.answer = (b) => (b.op === 'status' ? ok({ pages: [{ page: 1, state: 'done', first: { nonsense: 1 }, second: null }] }) : ok({ jobId: 'j1' }));
    expect((await run()).p1).toMatchObject({ state: 'failed', first: null });
  });
});
