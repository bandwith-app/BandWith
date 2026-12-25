import { vi } from 'vitest';

/** The device's kept copies as a plain Map, for tests of pages opened with no signal (keptCopy.ts). */
export const keptStore = new Map<string, unknown>();
export const storageMock = async () => ({
  ...(await vi.importActual<object>('@/lib/offline/storage')),
  getCacheKey: (u: string | null | undefined, b: string | null | undefined, k: string) => `bw:${u}:${b || 'global'}:${k}`,
  getOfflineItem: async (k: string) => structuredClone(keptStore.get(k) ?? null),
  setOfflineItem: async (k: string, v: unknown) => {
    keptStore.set(k, structuredClone(v));
    return true;
  },
  removeOfflineItem: async (k: string) => void keptStore.delete(k),
  listOfflineKeys: async (p: string) => [...keptStore.keys()].filter((k) => k.startsWith(p)),
  onCachedRolesChanged: () => () => {},
});

/** The server in the same tests: its tables, and whether it can be reached. */
export const db = { online: true, tables: {} as Record<string, unknown>, rpc: {} as Record<string, unknown> };
export const supabaseMock = () => {
  const answer = (data: unknown) => (db.online ? { data: structuredClone(data ?? []), error: null } : { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
  const from = (table: string) => {
    let one = false;
    const chain: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') return (res: (v: unknown) => void) => res(answer(one ? ((db.tables[table] as unknown[]) ?? [])[0] ?? null : db.tables[table]));
        if (prop === 'maybeSingle' || prop === 'single') one = true;
        return chain;
      },
      apply: () => chain,
    });
    return chain;
  };
  const supabase = { from, rpc: async (name: string) => answer(db.rpc[name]), channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel: () => {}, auth: { onAuthStateChange: (cb: (e: string, s: unknown) => void) => { cb('INITIAL_SESSION', { user: { id: 'me' } }); return { data: { subscription: { unsubscribe: () => {} } } }; }, getSession: async () => ({ data: { session: { user: { id: 'me' } } } }), getUser: async () => ({ data: { user: { id: 'me' } } }) } };
  return { supabase, isDemoMode: false, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
};
