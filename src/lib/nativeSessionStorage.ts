import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Where the native apps keep the sign-in session: the phone's secure storage
 * (iOS Keychain, Android Keystore), not the web view's localStorage.
 *
 * Why (owner, 12-11, phase 0 on the Android emulator): a localStorage write
 * made less than ~1 s before the app is closed is lost. The sign-in library
 * rotates the refresh token on every refresh and writes the new one; closed
 * right after, the next start brought back the spent token, and the server
 * ended the session: "I can't get in". Secure storage writes at once.
 *
 * - Reads come from memory after the first one (the library reads the session
 *   before every request).
 * - After the update, a session still in localStorage moves over once.
 * - The Keychain outlives the app on iOS: a session found there on a new
 *   install (no mark in localStorage) belongs to a deleted app and goes.
 * - Secure storage not working (a broken Keystore): localStorage, as before,
 *   so nobody is signed out by it.
 */

/** Set in localStorage once this install keeps the session in secure storage. */
export const NATIVE_SESSION_MARK = 'bw-native-session-v1';

export interface SecureStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const local = {
  get: (k: string): string | null => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage not available */
    }
  },
  remove: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* storage not available */
    }
  },
};

export function createNativeSessionStorage(secure: SecureStore): SessionStorage {
  const memory = new Map<string, string | null>();
  /** Secure storage failed once: localStorage for the rest of this run. */
  let fallback = false;

  const read = async (key: string): Promise<string | null> => {
    if (fallback) return local.get(key);
    const legacy = local.get(key);
    let kept: string | null;
    try {
      kept = await secure.get(key);
    } catch {
      fallback = true;
      return legacy;
    }
    if (legacy !== null) {
      // Moving over (first start after the update), or written to localStorage
      // while secure storage failed: the localStorage copy is the newer one.
      try {
        await secure.set(key, legacy);
        local.remove(key);
        local.set(NATIVE_SESSION_MARK, '1');
      } catch {
        fallback = true;
      }
      return legacy;
    }
    if (kept !== null && local.get(NATIVE_SESSION_MARK) === null) {
      // The app was deleted and installed again: what the Keychain kept goes.
      await secure.remove(key).catch(() => undefined);
      return null;
    }
    return kept;
  };

  return {
    async getItem(key) {
      if (memory.has(key)) return memory.get(key) ?? null;
      const value = await read(key);
      memory.set(key, value);
      return value;
    },
    async setItem(key, value) {
      memory.set(key, value);
      if (!fallback) {
        try {
          await secure.set(key, value);
          local.set(NATIVE_SESSION_MARK, '1');
          local.remove(key);
          return;
        } catch {
          fallback = true;
        }
      }
      local.set(key, value);
    },
    async removeItem(key) {
      memory.set(key, null);
      local.remove(key);
      await secure.remove(key).catch(() => undefined);
    },
  };
}

interface BwSessionPlugin {
  get(o: { key: string }): Promise<{ value: string | null }>;
  set(o: { key: string; value: string }): Promise<void>;
  remove(o: { key: string }): Promise<void>;
}
let bwSession: BwSessionPlugin | null = null;

/**
 * The real secure storage. Android: the app's own BwSession (commit(), AES key
 * in the Keystore): the secure-storage plugin writes with apply(), and 3 of 9
 * writes made just before a forced close were lost on the emulator (12-11).
 * iOS: the Keychain (the plugin the quick sign-in already uses), which writes
 * at once.
 */
export function capacitorSecureStore(): SecureStore {
  if (Capacitor.getPlatform() === 'android') {
    const plugin = () => (bwSession ??= registerPlugin<BwSessionPlugin>('BwSession'));
    return {
      get: async (key) => (await plugin().get({ key })).value ?? null,
      set: (key, value) => plugin().set({ key, value }),
      remove: (key) => plugin().remove({ key }),
    };
  }
  const plugin = () => import('@aparajita/capacitor-secure-storage');
  return {
    async get(key) {
      const { SecureStorage } = await plugin();
      const v = await SecureStorage.get(key, false);
      return v === null || v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v);
    },
    async set(key, value) {
      const { SecureStorage, KeychainAccess } = await plugin();
      // After the first unlock: a refresh while the phone is locked (Stage
      // playing at a gig) can still write the new token. Never synced to iCloud.
      await SecureStorage.set(key, value, false, false, KeychainAccess.afterFirstUnlockThisDeviceOnly);
    },
    async remove(key) {
      const { SecureStorage } = await plugin();
      await SecureStorage.remove(key);
    },
  };
}
