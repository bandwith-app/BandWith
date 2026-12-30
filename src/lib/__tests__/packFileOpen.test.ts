/** Eleventh walk: an offline chart opened the share sheet instead of showing itself; its copy goes at sign-out. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  head: '',
  open: vi.fn(async (_o: unknown) => {}),
  share: vi.fn(async (_o: unknown) => {}),
  copy: vi.fn(async (o: { to: string }) => ({ uri: `file:///cache/${o.to}` })),
  rmdir: vi.fn(async (_o: unknown) => {}),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
  registerPlugin: (name: string) => (name === 'BwFileOpener' ? { open: h.open } : {}),
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', LibraryNoCloud: 'NO_CLOUD' },
  Filesystem: {
    copy: h.copy,
    rmdir: h.rmdir,
    mkdir: async () => {},
    readFile: async () => ({ data: btoa(h.head) }),
    readdir: async () => ({ files: [] }),
    stat: async () => ({ type: 'file', size: 10 }),
  },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: h.share } }));

import { openPackFile, removePackFilesExcept } from '@/lib/livePackFiles';

const file = (name: string, path: string) => ({ id: '1', name, ref: 'sb://song-files/a', local: { path, directory: 'NO_CLOUD' } }) as never;

describe('a file kept on the device', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.head = '';
  });

  it('opens in the viewer, from a copy in the cache, under its own name', async () => {
    expect(await openPackFile(file('Città di notte', 'live-pack/u/1-Citta.pdf'))).toBe(true);
    expect(h.copy).toHaveBeenCalledWith({ from: 'live-pack/u/1-Citta.pdf', directory: 'NO_CLOUD', to: 'opened/Citta di notte.pdf', toDirectory: 'CACHE' });
    expect(h.open).toHaveBeenCalledWith({ path: 'file:///cache/opened/Citta di notte.pdf', mimeType: 'application/pdf' });
    expect(h.share).not.toHaveBeenCalled();
  });

  it('with no ending, its first bytes say what it is', async () => {
    h.head = '\x89PNG\r\n\x1a\n';
    await openPackFile(file('Foto', 'live-pack/u/1-Foto'));
    expect(h.open).toHaveBeenCalledWith({ path: 'file:///cache/opened/Foto.png', mimeType: 'image/png' });
  });

  it('one that says nothing goes to the share sheet, never opened as a PDF', async () => {
    h.head = 'PK\x03\x04';
    await openPackFile(file('Parti', 'live-pack/u/1-Parti'));
    expect(h.open).not.toHaveBeenCalled();
    expect(h.share).toHaveBeenCalledWith({ title: 'Parti', files: ['file:///cache/opened/Parti'] });
  });

  it('with no viewer, the share sheet', async () => {
    h.open.mockRejectedValueOnce(new Error('NO_APP'));
    expect(await openPackFile(file('Set', 'live-pack/u/1-Set.pdf'))).toBe(true);
    expect(h.share).toHaveBeenCalledWith({ title: 'Set.pdf', files: ['file:///cache/opened/Set.pdf'] });
  });

  it('the copy goes with the files of an account that left', async () => {
    expect(await removePackFilesExcept(() => null)).toBe(true);
    expect(h.rmdir).toHaveBeenCalledWith({ path: 'opened', directory: 'CACHE', recursive: true });
  });
});
