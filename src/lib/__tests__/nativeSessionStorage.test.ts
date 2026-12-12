import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNativeSessionStorage, NATIVE_SESSION_MARK, type SecureStore } from '../nativeSessionStorage';

/**
 * Owner, 12-11 (phase 0, Android emulator): a localStorage write made less
 * than ~1 s before the app is closed is lost. The sign-in library rotates the
 * refresh token and writes the new one there: closed right after, the next
 * start brings back the spent token and the server ends the session. The
 * session now lives in the phone's secure storage (Keychain / Keystore), which
 * writes at once; localStorage only for the moving-over and when it fails.
 */
const KEY = 'sb-testref-auth-token';
const session = (rt: string) => JSON.stringify({ refresh_token: rt, user: { id: 'u-1' } });

let native: Map<string, string>;
let secure: SecureStore & { set: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
let broken = false;

beforeEach(() => {
  localStorage.clear();
  native = new Map();
  broken = false;
  secure = {
    get: vi.fn(async (k: string) => {
      if (broken) throw new Error('Keystore unavailable');
      return native.get(k) ?? null;
    }),
    set: vi.fn(async (k: string, v: string) => {
      if (broken) throw new Error('Keystore unavailable');
      native.set(k, v);
    }),
    remove: vi.fn(async (k: string) => {
      if (broken) throw new Error('Keystore unavailable');
      native.delete(k);
    }),
  };
});

describe('the session in the phone’s secure storage', () => {
  it('a new token is in secure storage as soon as the write returns, not in localStorage', async () => {
    const store = createNativeSessionStorage(secure);
    await store.setItem(KEY, session('rt-2'));
    expect(native.get(KEY)).toBe(session('rt-2'));
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('a fresh start reads it back', async () => {
    native.set(KEY, session('rt-2'));
    localStorage.setItem(NATIVE_SESSION_MARK, '1');
    expect(await createNativeSessionStorage(secure).getItem(KEY)).toBe(session('rt-2'));
  });

  it('after the update: the session in localStorage moves over, once, and leaves localStorage', async () => {
    localStorage.setItem(KEY, session('rt-1'));
    const store = createNativeSessionStorage(secure);
    expect(await store.getItem(KEY)).toBe(session('rt-1'));
    expect(native.get(KEY)).toBe(session('rt-1'));
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(localStorage.getItem(NATIVE_SESSION_MARK)).toBe('1');
  });

  it('reads come from memory after the first one', async () => {
    native.set(KEY, session('rt-2'));
    localStorage.setItem(NATIVE_SESSION_MARK, '1');
    const store = createNativeSessionStorage(secure);
    await store.getItem(KEY);
    await store.getItem(KEY);
    await store.getItem(KEY);
    expect(secure.get).toHaveBeenCalledTimes(1);
  });

  it('app deleted and installed again (iOS keeps the Keychain): the old session is not brought back', async () => {
    native.set(KEY, session('rt-old'));
    // A new install: nothing in localStorage, not even the mark.
    expect(await createNativeSessionStorage(secure).getItem(KEY)).toBeNull();
    expect(native.has(KEY)).toBe(false);
  });

  it('sign-out removes it from both', async () => {
    const store = createNativeSessionStorage(secure);
    await store.setItem(KEY, session('rt-2'));
    await store.removeItem(KEY);
    expect(native.has(KEY)).toBe(false);
    expect(await store.getItem(KEY)).toBeNull();
  });

  it('secure storage not working: localStorage, as before, so nobody is signed out by it', async () => {
    broken = true;
    const store = createNativeSessionStorage(secure);
    await store.setItem(KEY, session('rt-3'));
    expect(localStorage.getItem(KEY)).toBe(session('rt-3'));
    expect(await createNativeSessionStorage(secure).getItem(KEY)).toBe(session('rt-3'));
  });

  it('other keys of the library (the sign-in code verifier) go the same way', async () => {
    const store = createNativeSessionStorage(secure);
    await store.setItem(`${KEY}-code-verifier`, 'abc');
    expect(native.get(`${KEY}-code-verifier`)).toBe('abc');
  });

  it('an older store app with the new web code (no BwSession): the session stays in localStorage, nobody signed out', async () => {
    // Capacitor rejects every call to a plugin the native app doesn't have.
    const unimplemented = Object.assign(new Error('"BwSession" plugin is not implemented on android'), { code: 'UNIMPLEMENTED' });
    const old: SecureStore = {
      get: vi.fn(async () => { throw unimplemented; }),
      set: vi.fn(async () => { throw unimplemented; }),
      remove: vi.fn(async () => { throw unimplemented; }),
    };
    localStorage.setItem(KEY, session('rt-1'));
    const store = createNativeSessionStorage(old);
    expect(await store.getItem(KEY)).toBe(session('rt-1'));
    // A refresh writes the new token where it can: localStorage, as before.
    await store.setItem(KEY, session('rt-2'));
    expect(localStorage.getItem(KEY)).toBe(session('rt-2'));
    expect(localStorage.getItem(NATIVE_SESSION_MARK)).toBeNull();
    // Next start of the same old app: still signed in.
    expect(await createNativeSessionStorage(old).getItem(KEY)).toBe(session('rt-2'));
    // Signing out still clears it, without throwing.
    await expect(store.removeItem(KEY)).resolves.toBeUndefined();
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
