// @vitest-environment jsdom
/**
 * Offline study, Dec 24: on a venue's Wi-Fi with no internet behind it the phone says it is online.
 * Reads never ended (endless spinners, "Setlist …"), the app never said it was offline, and the
 * copies on the phone were not used.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LATE_ANSWER_MS, READ_FUNCTIONS, READ_SLOW_MS, readDeadlineFetch, resetReadDeadlineForTests } from '../readDeadline';
import { SERVER_BACK, answerNotingFetch, getIsNetworkOnline, reportNetworkStatus, setServerProbe } from '../offline/networkState';
import { isOfflineError } from '../offline/networkErrors';

const REST = 'https://x.supabase.co/rest/v1/events?select=*';
const hung = () => vi.fn((_i: unknown, init?: RequestInit) => new Promise<Response>((_, no) => init?.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError')))));
const probe = vi.fn<() => Promise<boolean>>();

beforeEach(() => {
  vi.useFakeTimers();
  resetReadDeadlineForTests();
  probe.mockReset().mockResolvedValue(false);
  setServerProbe(probe);
  reportNetworkStatus(true);
});
afterEach(() => {
  setServerProbe(null);
  reportNetworkStatus(true);
  vi.useRealTimers();
});

describe('a read on a Wi-Fi with no internet', () => {
  it('ends after a few seconds as "no signal", and the app is offline', async () => {
    const inner = hung();
    const said = readDeadlineFetch(inner as never)(REST).catch((e) => e);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS - 1);
    expect(probe).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(isOfflineError(await said)).toBe(true);
    expect(getIsNetworkOnline()).toBe(false);
  });

  it('is closed in the end: left open, dead reads took every connection and the app stayed offline (Dec 24)', async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const never = vi.fn((_i: unknown, init?: RequestInit) => (signals.push(init?.signal), new Promise<Response>((_, no) => init?.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))))));
    void readDeadlineFetch(never as never)(REST).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS);
    expect(getIsNetworkOnline()).toBe(false);
    // For a while a late answer still counts.
    expect(signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(LATE_ANSWER_MS);
    expect(signals[0]?.aborted).toBe(true);
  });
  it('its answer comes late: it is noted, and the rest of it is not waited for', async () => {
    let answer!: (r: Response) => void;
    let signal: AbortSignal | null | undefined;
    const slow = (_i: unknown, init?: RequestInit) => ((signal = init?.signal), new Promise<Response>((ok) => (answer = ok)));
    void readDeadlineFetch(slow as never)(REST).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS);
    answer(new Response('[]'));
    await vi.advanceTimersByTimeAsync(0);
    expect(getIsNetworkOnline()).toBe(true);
    expect(signal?.aborted).toBe(true);
  });
  it('the screen that asked goes away: the request is closed with it', async () => {
    const own = new AbortController();
    const said = readDeadlineFetch(hung() as never)(REST, { signal: own.signal }).catch((e) => e);
    own.abort();
    expect((await said).name).toBe('AbortError');
  });

  it('a function that only reads ends the same way; one that writes does not', async () => {
    const f = readDeadlineFetch(hung() as never);
    const rpc = (name: string) => f(`https://x.supabase.co/rest/v1/rpc/${name}`, { method: 'POST', body: '{}' });
    let wrote = 'waiting';
    void rpc('bw_save_event_stage').then(() => (wrote = 'done'), () => (wrote = 'given up'));
    const said = rpc('bw_event_rider').catch((e) => e);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS);
    expect(isOfflineError(await said)).toBe(true);
    // Offline already: over at once.
    expect(isOfflineError(await rpc('bw_my_deputy_gigs').catch((e) => e))).toBe(true);
    expect(wrote).toBe('waiting');
  });
  it('every one of those functions writes nothing (STABLE in the last migration that has it)', () => {
    const files = import.meta.glob('/supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const last = new Map<string, boolean>();
    for (const name of Object.keys(files).sort()) {
      for (const m of files[name].matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?(\w+)\s*\([\s\S]*?\bas\s+(\$\w*\$)/gi)) {
        if (READ_FUNCTIONS.has(m[1])) last.set(m[1], /\b(stable|immutable)\b/i.test(m[0]));
      }
    }
    expect([...READ_FUNCTIONS].filter((f) => !last.get(f))).toEqual([]);
  });

  it('an answer that comes after the app stopped waiting: back online, and the next reads wait longer', async () => {
    let answer!: (r: Response) => void;
    const slow = vi.fn(() => new Promise<Response>((ok) => (answer = ok)));
    const said = readDeadlineFetch(slow as never)(REST).catch((e) => e);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS);
    expect(isOfflineError(await said)).toBe(true);
    expect(getIsNetworkOnline()).toBe(false);
    answer(new Response('[]'));
    await vi.advanceTimersByTimeAsync(0);
    expect(getIsNetworkOnline()).toBe(true);
    const next = readDeadlineFetch(slow as never)(REST);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS * 3);
    expect(getIsNetworkOnline()).toBe(true);
    answer(new Response('[1]'));
    expect((await next).status).toBe(200);
  });

  it('many at once ask the server one question', async () => {
    const f = readDeadlineFetch(hung() as never);
    const all = Promise.allSettled([f(REST), f(REST), f(REST)]);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS + 10);
    expect((await all).every((r) => r.status === 'rejected')).toBe(true);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('the next reads end at once, with nothing sent; a later one asks again and goes', async () => {
    reportNetworkStatus(true);
    const f = readDeadlineFetch(hung() as never);
    const first = f(REST).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS);
    await first;
    const inner = vi.fn(async () => new Response('[]'));
    await expect(readDeadlineFetch(inner as never)(REST)).rejects.toThrow('Failed to fetch');
    expect(inner).not.toHaveBeenCalled();
    probe.mockResolvedValue(true);
    await vi.advanceTimersByTimeAsync(6_000);
    expect((await readDeadlineFetch(inner as never)(REST)).status).toBe(200);
    expect(getIsNetworkOnline()).toBe(true);
  });

  it('refused at once (a sign-in page in front of it): offline too, with no more tries by the library', async () => {
    const { createClient } = await import('@supabase/supabase-js');
    vi.useRealTimers();
    const inner = vi.fn(async () => { throw new TypeError('Load failed'); });
    const c = createClient('https://x.supabase.co', 'k', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: readDeadlineFetch(inner as never) } });
    const { data, error } = await c.from('events').select('*');
    expect(data).toBeNull();
    expect(isOfflineError(error)).toBe(true);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(getIsNetworkOnline()).toBe(false);
  });
});

describe('what is only slow is waited for', () => {
  it('the server is there: the read goes on and gives its answer', async () => {
    probe.mockResolvedValue(true);
    let answer!: (r: Response) => void;
    const got = readDeadlineFetch((() => new Promise<Response>((r) => (answer = r))) as never)(REST);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS + 100);
    expect(getIsNetworkOnline()).toBe(true);
    answer(new Response('[]'));
    expect((await got).status).toBe(200);
    // Over: nothing keeps asking.
    probe.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).not.toHaveBeenCalled();
  });

  it('a save is never given up here: the app says offline, the save ends by its own limit', async () => {
    const inner = hung();
    let over = false;
    void readDeadlineFetch(inner as never)(REST, { method: 'POST' }).finally(() => (over = true)).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(READ_SLOW_MS + 100);
    expect(getIsNetworkOnline()).toBe(false);
    expect(over).toBe(false);
  });

  it('files and signing in are left alone', async () => {
    const inner = vi.fn(async () => new Response(''));
    await readDeadlineFetch(inner as never)('https://x.supabase.co/storage/v1/object/a.mp3');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(probe).not.toHaveBeenCalled();
  });
});

it('back: the first answer tells the screens that read again on "online"', async () => {
  const back = vi.fn();
  window.addEventListener('online', back);
  reportNetworkStatus(false);
  await answerNotingFetch(async () => new Response('[]'))(REST);
  window.removeEventListener('online', back);
  expect(back).toHaveBeenCalledTimes(1);
  expect((back.mock.calls[0][0] as CustomEvent).detail).toBe(SERVER_BACK);
});
