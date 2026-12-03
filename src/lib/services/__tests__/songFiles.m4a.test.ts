import { describe, it, expect, vi, beforeEach } from 'vitest';

// Partner 12-02: an .m4a (phone voice memo, AAC) could not be attached, and
// files picked from Google Drive failed on Save with "Check your connection".
// - Storage gets a File as a multipart part: its OWN type travels, the
//   `contentType` option is ignored. An .m4a the phone calls "video/mp4"
//   (or anything the bucket refuses) was rejected even though the app had
//   worked out "audio/x-m4a".
// - A file from Drive / iCloud on a phone is read only when it is sent: when
//   the provider can't give it then, the upload fails like a dropped
//   connection ("Load failed"), minutes after it was picked.
const h = vi.hoisted(() => ({
  uploads: [] as { bucket: string; path: string; body: Blob; opts: Record<string, unknown> }[],
  uploadError: null as unknown,
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
    from: () => {
      const b: Record<string, unknown> = {};
      b.insert = () => Promise.resolve({ data: null, error: null });
      return b;
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Blob, opts: Record<string, unknown>) => {
          h.uploads.push({ bucket, path, body, opts });
          return h.uploadError ? { data: null, error: h.uploadError } : { data: { path }, error: null };
        },
        remove: async () => ({ data: [], error: null }),
      }),
    },
  },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

import { prepareSongFile, uploadSongFile } from '../songFiles';

const ftyp = () => new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0, 0, 0, 0]);

beforeEach(() => {
  h.uploads.length = 0;
  h.uploadError = null;
});

describe('uploadSongFile sends the type the bucket accepts', () => {
  it('an .m4a the phone calls video/mp4 goes up as audio/x-m4a', async () => {
    const file = new File([ftyp()], 'Voice memo 12.m4a', { type: 'video/mp4' });
    const res = await uploadSongFile('band-1', file);
    expect(res.error).toBeNull();
    expect(h.uploads).toHaveLength(1);
    // The part's own type is what Storage checks, not the option.
    expect(h.uploads[0].body.type).toBe('audio/x-m4a');
    expect(h.uploads[0].body.size).toBe(16);
  });

  it('AAC from WhatsApp with a type the bucket refuses goes up as audio/aac', async () => {
    const file = new File([new Uint8Array([0xff, 0xf1, 0x50, 0x80])], 'PTT-20261202.aac', { type: 'audio/x-hx-aac-adts' });
    await uploadSongFile('band-1', file);
    expect(h.uploads[0].body.type).toBe('audio/aac');
  });

  it('a failed send says what to try, not only the connection', async () => {
    h.uploadError = { name: 'StorageUnknownError', message: 'Load failed' };
    const file = new File([ftyp()], 'take.m4a', { type: 'audio/x-m4a' });
    const res = await uploadSongFile('band-1', file);
    expect(res.error?.message).toMatch(/download it to your device first/);
    expect((res.error as { userFacing?: boolean }).userFacing).toBe(true);
  });
});

describe('prepareSongFile reads the picked file at once', () => {
  it('a Drive file with no name or type becomes an .m4a held in memory', async () => {
    const res = await prepareSongFile(new File([ftyp()], 'Recording', { type: 'application/octet-stream' }));
    expect(res.error).toBeNull();
    expect(res.file?.name).toBe('Recording.m4a');
    expect(res.file?.type).toBe('audio/x-m4a');
    expect(res.file?.size).toBe(16);
  });

  it('keeps a usable name and fixes the type', async () => {
    const res = await prepareSongFile(new File([ftyp()], 'memo.m4a', { type: 'video/mp4' }));
    expect(res.file?.name).toBe('memo.m4a');
    expect(res.file?.type).toBe('audio/x-m4a');
  });

  it('a file the phone cannot read now says so when it is picked', async () => {
    const file = new File([ftyp()], 'take.m4a', { type: 'audio/x-m4a' });
    Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.reject(new DOMException('The requested file could not be read', 'NotReadableError')) });
    const res = await prepareSongFile(file);
    expect(res.file).toBeNull();
    expect(res.error).toMatch(/Google Drive or iCloud/);
  });

  it('an unsupported file keeps the clear type message', async () => {
    const res = await prepareSongFile(new File(['GIF89a'], 'loop.gif', { type: 'image/gif' }));
    expect(res.file).toBeNull();
    expect(res.error).toMatch(/not supported/);
  });
});

describe('addPersonalFile (My notes) sends the accepted type too', () => {
  it('an .m4a typed video/mp4 goes up as audio/x-m4a', async () => {
    const { supabase } = await import('@/lib/supabase');
    (supabase.auth as unknown as { getUser: () => Promise<unknown> }).getUser = async () => ({ data: { user: { id: 'me' } } });
    const { addPersonalFile } = await import('../personalLayer');
    const res = await addPersonalFile('song-1', new File([ftyp()], 'memo.m4a', { type: 'video/mp4' }));
    expect(res.error).toBeNull();
    expect(h.uploads[0].bucket).toBe('personal-files');
    expect(h.uploads[0].body.type).toBe('audio/x-m4a');
  });
});

describe('songFileAccept: the picker filter', () => {
  it('iOS gets no filter (it greys out files whose type it does not know, like an extensionless Drive m4a)', async () => {
    const { Capacitor } = await import('@capacitor/core');
    const { songFileAccept, SONG_FILE_ACCEPT } = await import('../songFiles');
    const spy = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    expect(songFileAccept()).toBeUndefined();
    spy.mockReturnValue('android');
    expect(songFileAccept()).toBe(SONG_FILE_ACCEPT);
    expect(SONG_FILE_ACCEPT).toContain('.m4a');
    expect(SONG_FILE_ACCEPT).toContain('audio/*');
    spy.mockRestore();
  });
});
