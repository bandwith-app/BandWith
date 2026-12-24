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
  onCachedRolesChanged: () => () => {},
});
