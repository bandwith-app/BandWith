import { beforeEach, describe, expect, it, vi } from 'vitest';

// Android's download writes straight where it is told and leaves what it wrote when it breaks off (review 12-26: the
// library opens a FileOutputStream on the target and deletes nothing). A recording half here counted as saved: never
// downloaded again, and it stopped partway on stage.

const nodeCrypto = 'node:crypto';
if (!globalThis.crypto?.subtle) {
  const { webcrypto } = (await import(/* @vite-ignore */ nodeCrypto)) as { webcrypto: Crypto };
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

/** The phone's storage: it outlives the app. */
const disk = vi.hoisted(() => new Map<string, Uint8Array>());
interface Answer {
  /** What the server has. */
  bytes?: Uint8Array;
  /** Only this many come, then: the signal drops, the storage is full, the app is killed, or it ends as if all were here. */
  after?: number;
  then?: 'drops' | 'full' | 'killed' | 'ends';
  /** The server doesn't say how big it is. */
  silent?: boolean;
  /** Asked for its size, a page answers (Drive's notice, a Wi-Fi sign-in). */
  page?: boolean;
}
/** Free on the phone, as the app's own plugin says it. */
const phone = vi.hoisted(() => ({ free: 9e9 }));
const net = vi.hoisted(() => ({ answer: ((_url: string) => ({})) as (url: string) => Answer, got: [] as string[], asked: [] as string[] }));

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({ room: async () => ({ bytes: phone.free }) }),
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: (u: string) => u.replace('file://', 'https://localhost/_capacitor_file_') },
  CapacitorHttp: {
    request: async () => {
      throw new Error('no answer');
    },
  },
}));
const missing = () => Object.assign(new Error('File does not exist'), { code: 'OS-PLUG-FILE-0008' });
vi.mock('@capacitor/filesystem', () => {
  const at = (o: { path: string; directory: string }) => `${o.directory}/${o.path}`;
  return {
    Directory: { Library: 'LIBRARY', LibraryNoCloud: 'NO_CLOUD', Documents: 'DOCUMENTS', Cache: 'CACHE' },
    Filesystem: {
      getUri: async (o: never) => ({ uri: `file:///${at(o)}` }),
      mkdir: async () => undefined,
      stat: async (o: never) => {
        const f = disk.get(at(o));
        if (f) return { type: 'file', size: f.length, uri: `file:///${at(o)}` };
        if ([...disk.keys()].some((k) => k.startsWith(`${at(o)}/`))) return { type: 'directory', size: 0, uri: `file:///${at(o)}` };
        throw missing();
      },
      readFile: async (o: { path: string; directory: string; offset?: number; length?: number }) => {
        const f = disk.get(at(o));
        if (!f) throw missing();
        const from = o.offset ?? 0;
        return { data: btoa(String.fromCharCode(...f.slice(from, from + (o.length ?? f.length)))) };
      },
      readdir: async (o: never) => {
        const names = [...disk.keys()].filter((k) => k.startsWith(`${at(o)}/`)).map((k) => k.slice(at(o).length + 1));
        if (!names.length) throw missing();
        return { files: names.map((name) => ({ name, type: 'file', size: disk.get(`${at(o)}/${name}`)?.length ?? 0 })) };
      },
      deleteFile: async (o: never) => {
        if (!disk.delete(at(o))) throw missing();
      },
      rmdir: async (o: never) => {
        for (const k of [...disk.keys()]) if (k.startsWith(`${at(o)}/`)) disk.delete(k);
      },
      rename: async (o: { from: string; to: string; directory: string; toDirectory?: string }) => {
        const f = disk.get(`${o.directory}/${o.from}`);
        if (!f) throw missing();
        disk.delete(`${o.directory}/${o.from}`);
        disk.set(`${o.toDirectory ?? o.directory}/${o.to}`, f);
      },
    },
  };
});
vi.mock('@capacitor/file-transfer', () => {
  const ears = new Set<(p: object) => void>();
  return {
    FileTransfer: {
      addListener: async (_: string, fn: (p: object) => void) => {
        ears.add(fn);
        return { remove: async () => void ears.delete(fn) };
      },
      downloadFile: async ({ url, path }: { url: string; path: string }) => {
        net.got.push(url);
        const a = net.answer(url);
        if (!a.bytes) throw Object.assign(new Error('Failed to connect'), { code: 'OS-PLUG-FLTR-0008' });
        const comes = a.bytes.slice(0, a.after ?? a.bytes.length);
        disk.set(path.replace('file:///', ''), comes);
        ears.forEach((l) => l({ type: 'download', url, bytes: comes.length, contentLength: a.silent ? -1 : a.bytes!.length, lengthComputable: !a.silent }));
        if (a.then === 'killed') await new Promise(() => undefined);
        if (a.then === 'drops') throw Object.assign(new Error('The operation failed with an error - unexpected end of stream'), { code: 'OS-PLUG-FLTR-0011' });
        if (a.then === 'full') throw Object.assign(new Error('The operation failed with an error - write failed: ENOSPC (No space left on device)'), { code: 'OS-PLUG-FLTR-0011' });
        return { path };
      },
    },
  };
});
vi.mock('../sessionUser', () => ({ sessionUserId: async () => 'me' }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async (ref: string) => ref.replace('sb://', 'https://files.test/'), playableAudioUrl: (u: string) => u, safeName: (n: string) => n }));
vi.mock('../supabase', () => ({ supabase: {} }));
const offline = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../offline/storage', () => ({
  listOfflineKeys: async (p: string) => [...offline.keys()].filter((k) => k.startsWith(p)),
  getOfflineItem: async (k: string) => offline.get(k) ?? null,
  getOfflineItemStrict: async (k: string) => offline.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown) => void offline.set(k, v),
  getCacheKey: (u: string, s: string, w: string) => `bw:${u}:${s}:${w}`,
  SAVED_AUDIO_BANDS_KEY: 'saved_audio_bands',
  REPLACED_AUDIO_KEY: 'replaced_audio',
}));

/** A synthetic MP3: silent frames of 417 bytes at 128 kbps, 26 ms each. */
const mp3 = (seconds: number) => {
  const n = Math.round(seconds / (1152 / 44100));
  const b = new Uint8Array(n * 417);
  for (let i = 0; i < n; i++) b.set([0xff, 0xfb, 0x90, 0x64], i * 417);
  return b;
};
/** A synthetic WAV (silence): its header says how long it is. */
const wav = (seconds: number) => {
  const data = seconds * 8000;
  const b = new Uint8Array(44 + data);
  const v = new DataView(b.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + data, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, 'data');
  v.setUint32(40, data, true);
  return b;
};
const SONG = 'sb://song-files/b1/harbor-lights.mp3';
const OTHER = 'sb://song-files/b1/paper-boats.mp3';
const whole = mp3(60);
const half = Math.floor(whole.length / 2);

const online = (on: boolean) => {
  Object.defineProperty(navigator, 'onLine', { value: on, configurable: true });
  if (on) window.dispatchEvent(new Event('online'));
};
/** The app opened (again): nothing in memory from before, and the one before hears nothing any more. */
const ears: [string, EventListenerOrEventListenerObject][] = [];
const listen = window.addEventListener.bind(window);
window.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, o?: AddEventListenerOptions) => {
  ears.push([type, fn]);
  listen(type, fn, o);
}) as typeof window.addEventListener;
const launch = async () => {
  ears.splice(0).forEach(([type, fn]) => window.removeEventListener(type, fn));
  vi.resetModules();
  const m = await import('../regiaAudio');
  await m.finishPendingAudioCleanup();
  return m;
};
const audioFiles = () => [...disk.keys()].filter((k) => k.includes('regia-audio-by-owner'));
/** What 1.1.0 left in the folder. */
const from110 = async (ref: string, bytes: Uint8Array) => {
  const { audioKey } = await import('../regiaAudio');
  disk.set(`NO_CLOUD/regia-audio-by-owner/me/${await audioKey(ref)}`, bytes);
};
const settle = () => new Promise((r) => setTimeout(r, 60));

beforeEach(() => {
  disk.clear();
  offline.clear();
  localStorage.clear();
  localStorage.setItem('bw-regia-audio:legacy', 'done');
  ears.splice(0).forEach(([type, fn]) => window.removeEventListener(type, fn));
  net.got = [];
  net.asked = [];
  net.answer = () => ({ bytes: whole });
  offline.set('bw:me:b1:songs', [
    { id: 's1', audio_url: SONG, duration_seconds: 60 },
    { id: 's2', audio_url: OTHER, duration_seconds: 60 },
  ]);
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  vi.stubGlobal('fetch', async (url: string, o?: { method?: string }) => {
    if (url.startsWith('https://localhost/_capacitor_file_/')) return new Response(disk.get(url.replace('https://localhost/_capacitor_file_/', ''))!.slice());
    if (navigator.onLine === false) throw new TypeError('Failed to fetch');
    if (o?.method === 'HEAD') net.asked.push(url);
    const a = net.answer(url);
    if (a.page) return new Response(null, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': '2400' } });
    return new Response(null, { status: a.bytes ? 200 : 404, headers: a.silent || !a.bytes ? {} : { 'content-length': String(a.bytes.length) } });
  });
});

describe('A recording half downloaded is never one that is saved', () => {
  it.each([
    ['the signal drops', 'drops'],
    ['the storage is full', 'full'],
    ['it ends before it is all here, and nothing says so', 'ends'],
  ] as const)('%s in the middle: not saved, nothing of it stays, and it comes down again', async (_, then) => {
    const m = await launch();
    net.answer = () => ({ bytes: whole, after: half, then });
    expect(await m.downloadAudio(SONG)).toEqual({ ok: false, reason: 'failed' });
    expect(await m.cachedAudio([SONG])).toEqual(new Set());
    expect(await m.savedAudioUrl(SONG)).toBeNull();
    expect(audioFiles()).toEqual([]);

    net.answer = () => ({ bytes: whole });
    expect(await m.downloadAudio(SONG)).toEqual({ ok: true });
    expect(audioFiles().map((f) => disk.get(f)!.length)).toEqual([whole.length]);
    expect(await m.cachedAudio([SONG])).toEqual(new Set([SONG]));
  });

  it('the app is killed in the middle: opened again, it is not saved, what was left is swept, and it comes down', async () => {
    const before = await launch();
    net.answer = () => ({ bytes: whole, after: half, then: 'killed' });
    void before.downloadAudio(SONG);
    await vi.waitFor(() => expect(audioFiles()).toHaveLength(1));

    const m = await launch();
    expect(await m.cachedAudio([SONG])).toEqual(new Set());
    expect(audioFiles()).toEqual([]);
    expect(await m.savedAudioSpace()).toEqual({ count: 0, bytes: 0 });
    net.answer = () => ({ bytes: whole });
    expect(await m.downloadAudio(SONG)).toEqual({ ok: true });
  });

  it('while it comes down it is not saved, nor counted', async () => {
    const m = await launch();
    net.answer = () => ({ bytes: whole, after: half, then: 'killed' });
    void m.downloadAudio(SONG);
    await vi.waitFor(() => expect(audioFiles()).toHaveLength(1));
    expect(await m.cachedAudio([SONG])).toEqual(new Set());
    expect(await m.savedAudioSpace()).toEqual({ count: 0, bytes: 0 });
  });

  it('the one that broke off comes down by itself when the internet is back', async () => {
    const m = await launch();
    net.answer = () => ({ bytes: whole, after: half, then: 'drops' });
    await m.downloadAudio(SONG);
    net.answer = () => ({ bytes: whole });
    online(true);
    await vi.waitFor(async () => expect(await m.cachedAudio([SONG])).toEqual(new Set([SONG])));
  });
});

describe('What 1.1.0 left on the phone', () => {
  it('a truncated one is found at the first launch and comes down again; a good one is left alone; neither is asked about twice', async () => {
    await from110(SONG, whole.slice(0, half));
    await from110(OTHER, whole);
    const m = await launch();
    await vi.waitFor(() => expect(audioFiles().map((f) => disk.get(f)!.length)).toEqual([whole.length, whole.length]));
    await vi.waitFor(async () => expect(await m.cachedAudio([SONG, OTHER])).toEqual(new Set([SONG, OTHER])));
    expect(net.got).toEqual(['https://files.test/song-files/b1/harbor-lights.mp3']);

    net.asked = [];
    const again = await launch();
    await again.cachedAudio([SONG, OTHER]);
    await settle();
    expect(net.asked).toEqual([]);
    expect(net.got).toHaveLength(1);
  });

  it('with no signal nothing is deleted and it still plays; back online it is found', async () => {
    online(false);
    await from110(SONG, whole.slice(0, half));
    const m = await launch();
    await settle();
    expect(audioFiles()).toHaveLength(1);
    expect(await m.cachedAudio([SONG])).toEqual(new Set([SONG]));
    expect((await m.playableUrl(SONG, 's1'))?.local).toBe(true);

    online(true);
    await vi.waitFor(() => expect(audioFiles().map((f) => disk.get(f)!.length)).toEqual([whole.length]));
  });

  it('truncated and the new one doesn’t come: not said to be ready, not deleted, and heard only when the link fails', async () => {
    await from110(SONG, whole.slice(0, half));
    net.answer = () => ({ bytes: whole, after: 5000, then: 'drops' });
    const m = await launch();
    await vi.waitFor(async () => expect(await m.cachedAudio([SONG])).toEqual(new Set()));
    await vi.waitFor(() => expect(net.got.length).toBeGreaterThan(0));
    expect(audioFiles().map((f) => disk.get(f)!.length)).toEqual([half]);
    // What a band I left takes away: it is here all the same.
    expect(await m.audioHere([SONG, OTHER])).toEqual(new Set([SONG]));
    expect((await m.playableUrl(SONG, 's1'))?.local).toBe(false);
    // The phone says it is online, and the venue's Wi-Fi carries nothing.
    expect((await m.playableUrl(SONG, 's1', true))?.local).toBe(true);
    expect(await m.savedAudioUrl(SONG)).toBeNull();
    expect(await m.savedAudioUrl(SONG, true)).toContain('regia-audio-by-owner');
    online(false);
    expect((await m.playableUrl(SONG, 's1'))?.local).toBe(true);
    expect(await m.removeSavedAudio(SONG)).toBe(true);
    expect(audioFiles()).toEqual([]);
  });

  it('a link that doesn’t say its size: the length typed for the song says nothing, the file itself does', async () => {
    // 60 seconds typed; this take lasts 30 and is all here.
    net.answer = (url) => ({ bytes: url.includes('harbor') ? mp3(30) : wav(60), silent: true });
    await from110(SONG, mp3(30));
    await from110(OTHER, wav(60).slice(0, 100_000));
    const m = await launch();
    await vi.waitFor(() => expect(net.got).toEqual(['https://files.test/song-files/b1/paper-boats.mp3']));
    await vi.waitFor(async () => expect(await m.cachedAudio([SONG, OTHER])).toEqual(new Set([SONG, OTHER])));
    await settle();
    expect(net.got).toHaveLength(1);
  });

  it('a page that answers for the file says nothing of its size: the file itself is looked at', async () => {
    net.answer = () => ({ bytes: wav(60), page: true });
    await from110(SONG, wav(60).slice(0, 100_000));
    await launch();
    await vi.waitFor(() => expect(audioFiles().map((f) => disk.get(f)!.length)).toEqual([wav(60).length]));
  });

  it('one the server can’t say anything about now is kept, and asked about another time', async () => {
    net.answer = () => ({});
    await from110(SONG, whole);
    const m = await launch();
    await settle();
    expect(await m.cachedAudio([SONG])).toEqual(new Set([SONG]));
    expect(net.got).toEqual([]);
  });
});

describe('The same for what the live pack keeps', () => {
  const chart = { id: 'f1', song_id: 's1', name: 'chart.pdf', kind: 'chart', ref: 'sb://personal-files/me/chart.pdf' };
  const at = 'NO_CLOUD/live-pack/me/f1-chart.pdf';
  const pack = async () => {
    vi.resetModules();
    return import('../livePackFiles');
  };

  it.each(['drops', 'full', 'ends'] as const)('%s in the middle: not here, nothing stays, and it comes down again', async (then) => {
    const p = await pack();
    net.answer = () => ({ bytes: whole, after: half, then });
    expect(await p.downloadPackFile('me', chart)).toBeNull();
    expect([...disk.keys()]).toEqual([]);
    net.answer = () => ({ bytes: whole });
    expect(await p.downloadPackFile('me', chart)).toMatchObject({ path: 'live-pack/me/f1-chart.pdf' });
    expect(disk.get(at)!.length).toBe(whole.length);
  });

  it('a 20 MB score, as big as one can be uploaded, comes down whole', async () => {
    const p = await pack();
    const scan = new Uint8Array(20 * 1024 * 1024).fill(7);
    net.answer = () => ({ bytes: scan });
    expect(await p.downloadPackFile('me', chart)).toMatchObject({ path: 'live-pack/me/f1-chart.pdf' });
    expect(disk.get(at)!.length).toBe(scan.length);
  });

  it('the phone is full: said as that, whatever words the system used; a lost signal is not', async () => {
    const p = await pack();
    const room = await import('../deviceRoom');
    const scan = new Uint8Array(20 * 1024 * 1024).fill(7);
    const from = Date.now();
    phone.free = 9e9;
    net.answer = () => ({ bytes: scan, after: 1000, then: 'drops' });
    expect(await p.downloadPackFile('me', chart)).toBeNull();
    expect(room.deviceFullSince(from)).toBe(false);
    phone.free = 12 * 1024 * 1024;
    expect(await p.downloadPackFile('me', chart)).toBeNull();
    expect(room.deviceFullSince(from)).toBe(true);
    expect([...disk.keys()]).toEqual([]);
    phone.free = 9e9;
  });

  it('killed in the middle: the file is not there, and what is left is among those no pack uses (they go at launch)', async () => {
    const p = await pack();
    net.answer = () => ({ bytes: whole, after: half, then: 'killed' });
    void p.downloadPackFile('me', chart);
    await vi.waitFor(() => expect(disk.size).toBe(1));
    const next = await pack();
    expect(await next.packFileState({ path: 'live-pack/me/f1-chart.pdf', directory: 'NO_CLOUD' })).toBe('gone');
    expect((await next.listPackFiles('me')).map((f) => f.path)).toEqual([[...disk.keys()][0].replace('NO_CLOUD/', '')]);
  });

  it('a truncated one from 1.1.0 is found once online and comes down again; a good one doesn’t', async () => {
    const p = await pack();
    const local = { path: 'live-pack/me/f1-chart.pdf', directory: 'NO_CLOUD' };
    disk.set(at, whole.slice(0, half));
    online(false);
    expect(await p.packFileCut({ ...chart, local })).toBe(false);
    online(true);
    expect(await p.packFileCut({ ...chart, local })).toBe(true);
    const now = await p.downloadPackFile('me', chart);
    expect(disk.get(at)!.length).toBe(whole.length);
    expect(net.got).toHaveLength(1);

    net.asked = [];
    expect(await p.packFileCut({ ...chart, local: now! })).toBe(false);
    expect(net.asked).toEqual([]);

    // One no pack knows (it broke off before the pack was saved), whole this time.
    expect(await p.downloadPackFile('me', chart)).toMatchObject(local);
    expect(net.got).toHaveLength(1);
  });
});
