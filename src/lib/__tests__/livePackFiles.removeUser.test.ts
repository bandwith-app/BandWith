// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Codex re-review 12-17 round 6 (#11): "Delete all" never reports the folder gone when it may not be.
const fsState = vi.hoisted(() => ({ rmdirFails: false, readdirFails: false, deleteFails: false, folder: true, deleted: [] as string[] }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { LibraryNoCloud: 'LIBRARY_NO_CLOUD' },
  Filesystem: {
    rmdir: async () => {
      if (fsState.rmdirFails) throw new Error('rmdir failed');
    },
    stat: async () => {
      if (!fsState.folder) throw new Error('does not exist');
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

import { removeUserPackFiles } from '../livePackFiles';

describe('removeUserPackFiles', () => {
  beforeEach(() => {
    Object.assign(fsState, { rmdirFails: false, readdirFails: false, deleteFails: false, folder: true, deleted: [] });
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
});
