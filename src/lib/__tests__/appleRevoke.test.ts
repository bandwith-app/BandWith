/**
 * App Store guideline 5.1.1(v): an account made with Sign in with Apple is
 * taken off Apple's side too when it is deleted. Apple is mocked here.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appleSubject, appleKeyFrom, APPLE_APP_ID, revokeAppleLink, type AppleKey } from '../../../supabase/functions/_shared/apple-revoke';
import fn from '../../../supabase/functions/delete-account/index.ts?raw';

const b64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const b64url = (text: string) => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (text: string) => atob(text.replace(/-/g, '+').replace(/_/g, '/'));
const idToken = (claims: Record<string, unknown>) => `h.${b64url(JSON.stringify(claims))}.s`;

let pair: CryptoKeyPair;
let pem = '';
let key: AppleKey;
beforeAll(async () => {
  // jsdom has no subtle crypto; Deno and Node do.
  const nodeCrypto = 'node:crypto';
  const { webcrypto } = (await import(/* @vite-ignore */ nodeCrypto)) as { webcrypto: Crypto };
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  pem = `-----BEGIN PRIVATE KEY-----\n${b64(await crypto.subtle.exportKey('pkcs8', pair.privateKey))}\n-----END PRIVATE KEY-----`;
  key = { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem };
});

type Call = { url: string; form: URLSearchParams };
/** Apple: the exchange, then the revoke. */
const apple = (over: { token?: () => Response | Promise<Response>; revoke?: () => Response | Promise<Response> } = {}) => {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, form: new URLSearchParams(String(init.body)) });
    if (url.endsWith('/auth/token')) {
      return over.token?.() ?? Response.json({ access_token: 'acc', refresh_token: 'ref', id_token: idToken({ sub: 'apple-1', aud: APPLE_APP_ID }) });
    }
    return over.revoke?.() ?? new Response(null, { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
};

const warn = vi.fn();
beforeEach(() => {
  warn.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(warn);
});
afterEach(() => vi.restoreAllMocks());

describe('Apple: exchange the fresh code, then revoke', () => {
  it('sends the code and revokes the refresh token, both for the app’s own ID', async () => {
    const { calls, fetcher } = apple();
    expect(await revokeAppleLink({ code: 'c0de', subject: 'apple-1', key, fetcher })).toBe('revoked');
    expect(calls.map((c) => c.url)).toEqual(['https://appleid.apple.com/auth/token', 'https://appleid.apple.com/auth/revoke']);
    const [exchange, revoke] = calls.map((c) => Object.fromEntries(c.form));
    expect(exchange).toMatchObject({ client_id: 'app.bandwith.mobile', code: 'c0de', grant_type: 'authorization_code' });
    // The code came from the system sheet: there was no redirect to repeat.
    expect(exchange).not.toHaveProperty('redirect_uri');
    expect(revoke).toMatchObject({ client_id: 'app.bandwith.mobile', token: 'ref', token_type_hint: 'refresh_token' });
  });

  it('signs the client secret as Apple asks (ES256, short-lived)', async () => {
    const { calls, fetcher } = apple();
    await revokeAppleLink({ code: 'c', subject: 'apple-1', key, fetcher });
    const [head, body, sig] = calls[0].form.get('client_secret')!.split('.');
    expect(JSON.parse(fromB64url(head))).toMatchObject({ alg: 'ES256', kid: 'KEY1234567' });
    const claims = JSON.parse(fromB64url(body));
    expect(claims).toMatchObject({ iss: 'TEAM123456', sub: 'app.bandwith.mobile', aud: 'https://appleid.apple.com' });
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(600);
    const bytes = Uint8Array.from(fromB64url(sig), (c) => c.charCodeAt(0));
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, bytes, new TextEncoder().encode(`${head}.${body}`))).toBe(true);
  });

  it('takes the key as pasted in the dashboard: real lines, \\n, or one line', async () => {
    for (const privateKey of [pem, pem.replace(/\n/g, '\\n'), pem.replace(/\n/g, ' ')]) {
      const { fetcher } = apple();
      expect(await revokeAppleLink({ code: 'c', subject: 'apple-1', key: { ...key, privateKey }, fetcher })).toBe('revoked');
    }
  });

  it('with no refresh token, revokes the access token', async () => {
    const { calls, fetcher } = apple({ token: () => Response.json({ access_token: 'acc', id_token: idToken({ sub: 'apple-1', aud: APPLE_APP_ID }) }) });
    expect(await revokeAppleLink({ code: 'c', subject: 'apple-1', key, fetcher })).toBe('revoked');
    expect(Object.fromEntries(calls[1].form)).toMatchObject({ token: 'acc', token_type_hint: 'access_token' });
  });

  it('never revokes another person’s Apple Account (a shared tablet)', async () => {
    const { calls, fetcher } = apple();
    expect(await revokeAppleLink({ code: 'c', subject: 'apple-2', key, fetcher })).toBe('not_revoked');
    expect(await revokeAppleLink({ code: 'c', subject: null, key, fetcher })).toBe('not_revoked');
    expect(calls.some((c) => c.url.endsWith('/auth/revoke'))).toBe(false);
  });
});

describe('Apple doesn’t answer: an answer all the same, and nothing personal in the log', () => {
  const cases: [string, Parameters<typeof apple>[0]][] = [
    ['the code is spent', { token: () => Response.json({ error: 'invalid_grant' }, { status: 400 }) }],
    ['Apple is down', { token: () => new Response('<html>apple-1 c0de</html>', { status: 503 }) }],
    ['no network', { token: () => Promise.reject(new TypeError('fetch failed c0de')) }],
    ['the answer is not JSON', { token: () => new Response('hello') }],
    ['no tokens in the answer', { token: () => Response.json({}) }],
    ['the revoke is refused', { revoke: () => Response.json({ error: 'invalid_client' }, { status: 400 }) }],
    ['the revoke never lands', { revoke: () => Promise.reject(new Error('reset ref')) }],
  ];
  it.each(cases)('%s', async (_name, over) => {
    const { fetcher } = apple(over);
    expect(await revokeAppleLink({ code: 'c0de', subject: 'apple-1', key, fetcher })).toBe('not_revoked');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/c0de|apple-1|\bref\b|\bacc\b|PRIVATE/);
  });

  it('waits a few seconds at most', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = ((_u: string, init: RequestInit) =>
        new Promise((_r, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
      const out = revokeAppleLink({ code: 'c', subject: 'apple-1', key, fetcher });
      // The key is signed outside the fake clock.
      await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
      await vi.advanceTimersByTimeAsync(6000);
      expect(await out).toBe('not_revoked');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a key that can’t be read', async () => {
    const { calls, fetcher } = apple();
    expect(await revokeAppleLink({ code: 'c', subject: 'apple-1', key: { ...key, privateKey: 'nope' }, fetcher })).toBe('not_revoked');
    expect(calls).toEqual([]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('nope');
  });
});

describe('the secrets and the person', () => {
  const env = (o: Record<string, string>) => (n: string) => o[n];
  it('any secret missing or empty: no key, so nothing changes', () => {
    const all = { APNS_TEAM_ID: 'T', APPLE_SIGNIN_KEY_ID: 'K', APPLE_SIGNIN_PRIVATE_KEY: 'P' };
    expect(appleKeyFrom(env(all))).toEqual({ teamId: 'T', keyId: 'K', privateKey: 'P' });
    for (const name of Object.keys(all)) expect(appleKeyFrom(env({ ...all, [name]: ' ' }))).toBeNull();
    expect(appleKeyFrom(env({}))).toBeNull();
  });

  it('finds the account’s Apple ID among its sign-ins', () => {
    expect(appleSubject([{ provider: 'google', identity_data: { sub: 'g' } }, { provider: 'apple', identity_data: { sub: 'a' } }])).toBe('a');
    expect(appleSubject([{ provider: 'apple', id: 'a2' }])).toBe('a2');
    expect(appleSubject([{ provider: 'email', id: 'e' }])).toBeNull();
    expect(appleSubject(undefined)).toBeNull();
  });
});

describe('delete-account', () => {
  const at = (s: string) => {
    const i = fn.indexOf(s);
    expect(i, s).toBeGreaterThan(-1);
    return i;
  };
  it('revokes only once the deletion can no longer be refused, and before the sign-in is gone', () => {
    const revoke = at('await revokeApple(admin, caller.id, body?.appleCode)');
    expect(revoke).toBeGreaterThan(at('if (prepError) throw prepError;'));
    expect(revoke).toBeLessThan(at('await finishCommitted(deletionServer(admin), caller.id)'));
  });

  it('says how it went, also when the server finishes later; nothing without a code or the secrets', () => {
    expect(fn).toMatch(/return json\(\{ success: true, \.\.\.apple \}\)/);
    expect(fn).toMatch(/notReady\(result\.what, result\.detail, true, apple\)/);
    expect(fn).toMatch(/if \(!key \|\| typeof code !== "string" \|\| !code \|\| code\.length > \d+\) return \{\};/);
  });
});
