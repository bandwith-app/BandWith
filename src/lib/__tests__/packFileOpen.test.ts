/** Eleventh walk: an offline chart opened the share sheet instead of showing itself. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  open: vi.fn(async (_o: unknown) => {}),
  share: vi.fn(async (_o: unknown) => {}),
  copy: vi.fn(async (o: { to: string }) => ({ uri: `file:///cache/${o.to}` })),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: (name: string) => (name === 'BwFileOpener' ? { open: h.open } : {}),
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', LibraryNoCloud: 'NO_CLOUD' },
  Filesystem: { copy: h.copy, deleteFile: async () => {}, stat: async () => ({ type: 'file', size: 10 }), getUri: async () => ({ uri: 'file:///pack/x.pdf' }) },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: h.share } }));

import { openPackFile } from '@/lib/livePackFiles';

const file = { id: '1', name: 'Città di notte', ref: 'sb://song-files/a.pdf', local: { path: 'live-pack/u/1-citta.pdf', directory: 'NO_CLOUD' } };

describe('a chart kept on the device', () => {
  beforeEach(() => vi.clearAllMocks());

  it('opens in the viewer, from a copy in the cache, under its own name', async () => {
    expect(await openPackFile(file as never)).toBe(true);
    expect(h.copy).toHaveBeenCalledWith({ from: 'live-pack/u/1-citta.pdf', directory: 'NO_CLOUD', to: 'Città di notte.pdf', toDirectory: 'CACHE' });
    expect(h.open).toHaveBeenCalledWith({ path: 'file:///cache/Città di notte.pdf', mimeType: 'application/pdf' });
    expect(h.share).not.toHaveBeenCalled();
  });

  it('with no viewer, the share sheet', async () => {
    h.open.mockRejectedValueOnce(new Error('NO_APP'));
    expect(await openPackFile(file as never)).toBe(true);
    expect(h.share).toHaveBeenCalledWith({ title: 'Città di notte.pdf', files: ['file:///cache/Città di notte.pdf'] });
  });
});
