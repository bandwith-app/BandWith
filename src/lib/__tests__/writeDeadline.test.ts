import { afterEach, describe, expect, it, vi } from 'vitest';
import { WRITE_DEADLINE_MS, WRITE_TIMED_OUT, writeDeadlineFetch } from '../writeDeadline';
import { isNoAnswer } from '../offline/networkErrors';
import { userMessage } from '../userError';

const REST = 'https://x.supabase.co/rest/v1/songs?id=eq.1';
/** Never answers; ends only when its signal is aborted. */
const hung = () => vi.fn((_i: unknown, init?: RequestInit) => new Promise<Response>((_, no) => init?.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError')))));
afterEach(() => vi.useRealTimers());

describe('a write always ends (Dec 23)', () => {
  it('no answer: an error after the deadline, the request given up', async () => {
    vi.useFakeTimers();
    const inner = hung();
    const said = writeDeadlineFetch(inner as never)(REST, { method: 'PATCH' }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(WRITE_DEADLINE_MS - 1);
    expect(inner.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const e = await said;
    expect(e).toBeInstanceOf(TypeError);
    expect(e.message).toBe(WRITE_TIMED_OUT);
    expect(inner.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('the real client gives it as "no answer", and it is said as such', async () => {
    const { createClient } = await import('@supabase/supabase-js');
    const c = createClient('https://x.supabase.co', 'k', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: writeDeadlineFetch(hung() as never, 20) } });
    const { error } = await c.from('songs').update({ title: 'x' }).eq('id', '1');
    expect(isNoAnswer(error)).toBe(true);
    expect(userMessage(error, 'Not saved')).toBe('Not saved. No answer from the server. It may have been saved: check before you try again.');
  });

  it.each([
    ['a read', REST, 'GET'],
    ['a file', 'https://x.supabase.co/storage/v1/object/songs/a.mp3', 'POST'],
    ['a server function', 'https://x.supabase.co/functions/v1/delete-account', 'POST'],
    ['signing in', 'https://x.supabase.co/auth/v1/token', 'POST'],
  ])('%s has no such limit', async (_n, url, method) => {
    const inner = vi.fn(async () => new Response('{}'));
    const init = { method };
    await writeDeadlineFetch(inner as never)(url, init);
    expect(inner).toHaveBeenCalledWith(url, init);
  });

  it('answered in time: the answer, and the caller’s own cancel still works', async () => {
    const own = new AbortController();
    const inner = hung();
    const p = writeDeadlineFetch(inner as never)(REST, { method: 'POST', signal: own.signal }).catch((e) => e);
    own.abort();
    expect((await p).name).toBe('AbortError');
    const ok = new Response('[]');
    expect(await writeDeadlineFetch((async () => ok) as never)(REST, { method: 'POST' })).toBe(ok);
  });
});
