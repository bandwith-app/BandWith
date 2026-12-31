import { createClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { isDefiniteRefusal } from '../liveOutbox';
import { isOfflineError } from '../offline/networkErrors';
import { signedInFetch, TOKEN_WAIT_MS } from '../signedInFetch';

const KEY = 'sb_publishable_test';
const sent = (f: ReturnType<typeof vi.fn>, i = 0) => new Headers((f.mock.calls[i][1] as RequestInit).headers).get('Authorization');
const answer = () => vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
  new Headers(init?.headers).get('Authorization') === `Bearer ${KEY}`
    ? new Response(JSON.stringify({ code: '42501', message: 'permission denied for table events' }), { status: 401 })
    : new Response('[]', { status: 200 }));

/** The library's own client, with a token run out and a sign-in server that doesn't answer. */
function client(net: ReturnType<typeof answer>, o: { hasSession: () => Promise<boolean>; token: () => Promise<string | null> }) {
  return createClient('https://x.supabase.co', KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: signedInFetch(net as unknown as typeof fetch, { publicKey: KEY, ...o }) },
  });
}

describe('signedInFetch', () => {
  it('a change made while the sign-in is being renewed waits: it is never a refusal for good', async () => {
    const net = answer();
    const { error } = await client(net, { hasSession: async () => true, token: async () => null }).from('events').update({ title: 'a' }).eq('id', '1');
    expect(net).not.toHaveBeenCalled();
    expect(isOfflineError(error)).toBe(true);
    expect(isDefiniteRefusal(error)).toBe(false);
  });

  it('a page being read ends at once, not after three more tries', async () => {
    const net = answer();
    const token = vi.fn(async () => null);
    const { data, error } = await client(net, { hasSession: async () => true, token }).from('events').select('*');
    expect(data).toBeNull();
    expect(isOfflineError(error)).toBe(true);
    expect(token).toHaveBeenCalledTimes(1);
  });

  it('a sign-in server that never answers is not waited for all over again', async () => {
    vi.useFakeTimers();
    try {
      const asked = client(answer(), { hasSession: async () => true, token: () => new Promise(() => {}) }).from('events').insert({ id: 1 }).then((r) => r.error);
      await vi.advanceTimersByTimeAsync(TOKEN_WAIT_MS);
      expect(isOfflineError(await asked)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('renewed meanwhile, it goes out as the person', async () => {
    const net = answer();
    const { error } = await client(net, { hasSession: async () => true, token: async () => 'fresh' }).from('events').update({ title: 'a' }).eq('id', '1');
    expect(error).toBeNull();
    expect(sent(net)).toBe('Bearer fresh');
  });

  it('signed out, everything goes as before', async () => {
    const net = answer();
    const token = vi.fn(async () => null);
    await client(net, { hasSession: async () => false, token }).from('app_flags').select('*');
    expect(token).not.toHaveBeenCalled();
    expect(sent(net)).toBe(`Bearer ${KEY}`);
  });

  it('signed out while it asked: as signed out', async () => {
    const net = answer();
    let there = true;
    await client(net, { hasSession: async () => there, token: async () => { there = false; return null; } }).from('app_flags').insert({ id: 1 });
    expect(sent(net)).toBe(`Bearer ${KEY}`);
  });

  it('the sign-in service and a request with its own token are left alone', async () => {
    const net = vi.fn(async () => new Response('{}'));
    const hasSession = vi.fn(async () => true);
    const f = signedInFetch(net as unknown as typeof fetch, { publicKey: KEY, hasSession, token: async () => null });
    await f('https://x.supabase.co/auth/v1/token', { headers: { Authorization: `Bearer ${KEY}` } });
    await f('https://x.supabase.co/rest/v1/events', { headers: { Authorization: 'Bearer mine' } });
    expect(net).toHaveBeenCalledTimes(2);
    expect(hasSession).not.toHaveBeenCalled();
  });
});
