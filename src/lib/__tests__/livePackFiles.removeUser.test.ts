// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Codex re-review 12-17 round 6 (#11): "Delete all" never reports the folder gone when it may not be.
const fsState = vi.hoisted(() => ({ rmdirFails: false, readdirFails: false, deleteFails: false, statFails: false, folder: true, deleted: [] as string[] }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { LibraryNoCloud: 'LIBRARY_NO_CLOUD' },
  Filesystem: {
    rmdir: async () => {
      if (fsState.rmdirFails) throw new Error('rmdir failed');
    },
    stat: async () => {
      if (fsState.statFails) throw Object.assign(new Error('I/O error'), { code: 'OS-PLUG-FILE-0005' });
      if (!fsState.folder) throw Object.assign(new Error("'stat' failed because file does not exist."), { code: 'OS-PLUG-FILE-0008' });
      return { size: 0 };
    },
    readdir: async () => {
      if (fsState.readdirFails) throw new Error('readdir failed');
      return { files: [{ name: 'f1-chart.pdf', type: 'file' }] };
    },
    deleteFile: async (l: { path: string }) => {
      if (fsState.deleteFails) throw new Error('delete failed');
      fsState.deleted.push(l.path);
    },
  },
}));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async () => null, safeName: (n: string) => n }));

import { packFileState, removeUserPackFiles } from '../livePackFiles';

describe('removeUserPackFiles', () => {
  beforeEach(() => {
    Object.assign(fsState, { rmdirFails: false, readdirFails: false, deleteFails: false, statFails: false, folder: true, deleted: [] });
  });

  it('the folder goes at once when it can', async () => {
    await expect(removeUserPackFiles('u1')).resolves.toBeUndefined();
  });

  it('no folder at all: nothing to remove', async () => {
    fsState.rmdirFails = true;
    fsState.folder = false;
    await expect(removeUserPackFiles('u1')).resolves.toBeUndefined();
  });

  it('the folder won\'t go: each file goes instead', async () => {
    fsState.rmdirFails = true;
    await removeUserPackFiles('u1');
    expect(fsState.deleted).toEqual(['live-pack/u1/f1-chart.pdf']);
  });

  it('the folder won\'t go and can\'t be read: an error, not "done"', async () => {
    fsState.rmdirFails = true;
    fsState.readdirFails = true;
    await expect(removeUserPackFiles('u1')).rejects.toThrow();
  });

  it('a file that won\'t go: an error, not "done"', async () => {
    fsState.rmdirFails = true;
    fsState.deleteFails = true;
    await expect(removeUserPackFiles('u1')).rejects.toThrow();
  });

  // Round 7 #8: only a folder surely missing is "nothing there".
  it('the folder won\'t go and can\'t be looked at: an error, not "done"', async () => {
    fsState.rmdirFails = true;
    fsState.statFails = true;
    await expect(removeUserPackFiles('u1')).rejects.toThrow();
    expect(fsState.deleted).toEqual([]);
  });

  // Round 8 (#5): a check that fails is not "gone".
  it('a file check: there, surely gone, or can\'t tell', async () => {
    const local = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
    expect(await packFileState(local)).toBe('gone'); // size 0
    fsState.statFails = true;
    expect(await packFileState(local)).toBe('unknown');
    fsState.statFails = false;
    fsState.folder = false;
    expect(await packFileState(local)).toBe('gone');
  });
});
