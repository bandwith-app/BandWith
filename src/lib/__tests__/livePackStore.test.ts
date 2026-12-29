// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Live packs on the device (plan §3.1–3.2): kept per user and band in the
 * offline store, removed after the event, when leaving the band, on a role
 * change and at sign-out; the old localStorage copy moves into them.
 */

// A tiny Supabase double: answers per table, records what was asked.
const answers: Record<string, (q: Q) => { data: unknown; error: unknown }> = {};
interface Q {
  table: string;
  select: string;
  filters: Array<[string, string, unknown]>;
}
const asked: Q[] = [];
const query = (table: string) => {
  const q: Q = { table, select: '', filters: [] };
  const chain: any = {
    select: (s: string) => ((q.select = s), chain),
    eq: (c: string, v: unknown) => (q.filters.push(['eq', c, v]), chain),
    in: (c: string, v: unknown) => (q.filters.push(['in', c, v]), chain),
    neq: (c: string, v: unknown) => (q.filters.push(['neq', c, v]), chain),
    order: () => chain,
    limit: () => chain,
    then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => {
      asked.push(q);
      const fn = answers[table];
      return Promise.resolve(fn ? fn(q) : { data: [], error: null }).then(ok, ko);
    },
  };
  return chain;
};
// RPCs answer from `answers['rpc:<name>']`; one not set is missing on this database (PGRST202).
const rpc = (name: string, args: unknown) => {
  asked.push({ table: `rpc:${name}`, select: '', filters: [['args', name, args]] });
  const fn = answers[`rpc:${name}`];
  return Promise.resolve(fn ? fn({ table: name, select: '', filters: [['args', name, args]] }) : { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
};
vi.mock('../supabase', () => ({
  supabase: { from: (t: string) => query(t), rpc: (n: string, a: unknown) => rpc(n, a) },
  isDemoMode: false,
}));
// The native apps fetch the gig's Bluetooth key (087).
const signedForgot = vi.hoisted(() => [] as string[]);
const keyAnswer = vi.hoisted(() => ({ value: { key: 'KEY-1' as string | null, denied: false }, asks: 0, gate: null as Promise<void> | null }));
const keysForgot = vi.hoisted(() => [] as string[]);
vi.mock('../stageBleNative', () => ({
  stageBleAvailable: () => true,
  stageKey: async () => keyAnswer.value.key,
  fetchStageKey: async () => {
    keyAnswer.asks++;
    if (keyAnswer.gate) await keyAnswer.gate;
    return keyAnswer.value;
  },
  forgetStageKeys: (e: string) => void keysForgot.push(e),
}));
// What draws the notes, in a browser (its own test: score/__tests__/engraver.test.ts).
const engraver = vi.hoisted(() => ({ keep: vi.fn(async () => true) }));
vi.mock('../score/engraver', async (real) => ({ ...(await real<typeof import('../score/engraver')>()), keepEngraver: engraver.keep }));
vi.mock('../stageSignedMemory', () => ({ forgetSignedMemory: (u: string, e: string) => void signedForgot.push(`${u}:${e}`) }));
// What the band's admins see (migration 170).
const status = vi.hoisted(() => ({ reported: [] as string[], forgotten: [] as string[] }));
vi.mock('../livePackStatus', () => ({
  reportPackStatus: async (p: { eventId: string; version: string; partial?: boolean }) =>
    void status.reported.push(`${p.eventId}@${p.version}${p.partial ? ':partial' : ''}`),
  forgetPackStatus: async (_u: string, ids?: string[]) => void status.forgotten.push(...(ids ?? ['*'])),
  saveProfileChoice: async () => undefined,
}));

// My files on the device (native): off in jsdom unless a test turns it on.
const files = vi.hoisted(() => ({
  available: false,
  local: null as { path: string; directory: string } | null,
  downloads: 0,
  removed: [] as string[],
  gone: new Set<string>(),
  /** Removing a file really takes it off the device (hasPackFile then says no). */
  removeIsReal: false,
  /** What is in the user's folder (downloads land here, removals take them off). */
  onDisk: new Set<string>(),
  /** hasPackFile waits for this (a slow file check on the phone). */
  checkGate: null as Promise<void> | null,
  /** Reading the user's folder waits for this. */
  listGate: null as Promise<void> | null,
  /** A download waits for this before its transfer starts (the signed link). */
  urlGate: null as Promise<void> | null,
  /** The user's folder can't be read or removed. */
  folderFails: false,
  /** A transfer that started waits for this before its file lands. */
  transferGate: null as Promise<void> | null,
  /** Paths whose check fails (an I/O error): there or not, it can't tell. */
  unsure: new Set<string>(),
  /** Paths of copies shorter than what is stored (1.1.0 kept a download that broke off). */
  cut: new Set<string>(),
}));
vi.mock('../livePackFiles', async (orig) => ({
  ...(await orig<typeof import('../livePackFiles')>()),
  packFilesAvailable: () => files.available,
  downloadPackFile: async (_u: string, _f: unknown, mayStart: () => boolean = () => true) => {
    // The signed link is being asked for; then the transfer starts only if still wanted.
    if (files.urlGate) await files.urlGate;
    if (!mayStart()) return null;
    // The native transfer itself, under way until this opens.
    if (files.transferGate) await files.transferGate;
    files.downloads++;
    if (files.local) {
      files.onDisk.add(files.local.path);
      files.gone.delete(files.local.path);
    }
    return files.local;
  },
  listPackFiles: async () => {
    if (files.listGate) await files.listGate;
    if (files.folderFails) throw new Error('folder not readable');
    return [...files.onDisk].map((path) => ({ path, directory: 'LIBRARY_NO_CLOUD' }));
  },
  removeUserPackFiles: async () => {
    if (files.folderFails) return;
    const paths = [...files.onDisk];
    files.removed.push(...paths);
    files.onDisk.clear();
    if (files.removeIsReal) paths.forEach((x) => files.gone.add(x));
  },
  packFileCut: async (f: { local?: { path: string } }) => !!f.local && files.cut.has(f.local.path),
  removePackFiles: async (fs: Array<{ local?: { path: string } }>) => {
    const paths = fs.filter((f) => f.local).map((f) => f.local!.path);
    files.removed.push(...paths);
    paths.forEach((x) => files.onDisk.delete(x));
    if (files.removeIsReal) paths.forEach((x) => files.gone.add(x));
  },
  // On the device unless a test removed it (the OS cleared it, the person deleted the app's data).
  hasPackFile: async (l?: { path: string }) => {
    if (files.checkGate) await files.checkGate;
    return !!l && !files.gone.has(l.path) && !files.unsure.has(l.path);
  },
  // `unsure`: the check fails (an I/O error), whatever is on the device.
  packFileState: async (l?: { path: string }) => {
    if (files.checkGate) await files.checkGate;
    if (!l || files.gone.has(l.path)) return 'gone';
    return files.unsure.has(l.path) ? 'unknown' : 'there';
  },
}));

import { getCacheKey, getOfflineItem, removeOfflineItem, setOfflineItem, syncCachedRoles, clearOfflineCache } from '../offline/storage';
import {
  deleteAllPacks,
  deletePack,
  fetchSetlistRows,
  findPack,
  listPacks,
  migrateLegacySetlists,
  packKey,
  personalFromPacks,
  readPack,
  readPackBySetlist,
  refreshPack,
  resetExtrasProbe,
  resetFileRetries,
  resetLivePackMemory,
  runLivePackPrefetch,
  savePackSongs,
  dropPacksOf,
  sweepPacks,
  packOpenedEvent,
  sweepGonePacks,
  occurrenceNotesFromPack,
  bandChartFromPacks,
} from '../livePackStore';
import { forgetPlans, setPlanUser } from '../usePlan';
import { bandChartFile, isPackReady, unavailablePackFiles, type LivePack } from '../livePack';
import { supabase } from '../supabase';
import { packFilePath } from '../livePackFiles';
import { readinessOf } from '../offline/nearbyReady';
import { writeChoice } from '../livePackConsent';
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';

const me = 'u1';
/** What the device is connected with, as the web view says it (lib/connection). */
const connectedTo = (type: string) => Object.defineProperty(navigator, 'connection', { value: Object.assign(new EventTarget(), { type }), configurable: true });
const onMobileData = () => connectedTo('cellular');
afterEach(() => Reflect.deleteProperty(navigator, 'connection'));
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const gig = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  band_id: 'b1',
  title: 'The Loft, Brooklyn',
  event_type: 'gig',
  status: 'confirmed',
  event_date: inDays(3),
  start_time: '21:00',
  venue_name: 'The Loft',
  venue_city: 'Brooklyn',
  setlist_id: 's1',
  fee: 900,
  client_name: 'Jordan Lee',
  ...over,
});
const songs = [
  { id: 'ss1', songId: 'song1', setNumber: 1, title: 'Paper Boats', lyrics: '# Verse\nfolded [G]paper' },
  { id: 'ss2', songId: 'song2', setNumber: 1, title: 'Harbor Lights' },
];
const row = (id: string, songId: string, title: string) => ({ id, song_id: songId, set_number: 1, position: 1, song: { title, lyrics: 'la', updated_at: '2026-11-20T10:00:00Z' } });

beforeEach(() => {
  localStorage.clear();
  asked.length = 0;
  for (const k of Object.keys(answers)) delete answers[k];
  resetExtrasProbe();
  resetLivePackMemory();
  status.reported.length = 0;
  status.forgotten.length = 0;
  files.available = false;
  files.local = null;
  files.downloads = 0;
  files.removed.length = 0;
  files.gone.clear();
  files.removeIsReal = false;
  files.onDisk.clear();
  files.checkGate = null;
  files.listGate = null;
  files.urlGate = null;
  files.folderFails = false;
  files.transferGate = null;
  files.unsure.clear();
  keyAnswer.gate = null;
  // The events exist and are on, unless a test says otherwise (the privacy sweep reads them).
  answers.events = (q) => ({ data: ((q.filters.find((f) => f[1] === 'id')?.[2] as string[]) ?? []).map((id) => ({ id, status: 'confirmed' })), error: null });
});

// What a test started in the background (removing files no pack uses once its refreshes end)
// finishes before the next test: it would otherwise remove that test's files of the same name.
afterEach(async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
});

/**
 * No fee and no client anywhere in a stored pack: no field named for them,
 * and neither the gig's fee (900) nor the client's name as a value. Values,
 * not a substring of the whole pack: savedAt can read "…19:00:00.900Z".
 */
const expectNoFeeOrClient = (stored: unknown) => {
  const keys: string[] = [];
  const values: unknown[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { keys.push(k); walk(x); });
    else values.push(v);
  };
  walk(stored);
  expect(keys.length).toBeGreaterThan(0);
  expect(keys.filter((k) => /fee|client/i.test(k))).toEqual([]);
  expect(values.filter((v) => v === 900 || v === '900' || (typeof v === 'string' && /Jordan/.test(v)))).toEqual([]);
};

describe('savePackSongs', () => {
  it('keeps the songs and the event basics, never the fee or the client', async () => {
    await savePackSongs({ userId: me, event: gig(), songs });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs.map((s) => s.title)).toEqual(['Paper Boats', 'Harbor Lights']);
    expect(p?.event.venue_name).toBe('The Loft');
    expectNoFeeOrClient(await getOfflineItem(packKey(me, 'b1', 'e1')));
  });

  it('the same, whatever the clock reads when it saves (a savedAt with 900 in it)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T19:00:00.900Z'));
    try {
      await savePackSongs({ userId: me, event: gig(), songs });
      expectNoFeeOrClient(await getOfflineItem(packKey(me, 'b1', 'e1')));
    } finally {
      vi.useRealTimers();
    }
  });

  it('is found by setlist (Stage with no signal) and by event (Go live)', async () => {
    await savePackSongs({ userId: me, event: gig(), songs });
    expect((await readPackBySetlist(me, 's1'))?.eventId).toBe('e1');
    expect((await findPack(me, 'e1'))?.setlistId).toBe('s1');
    expect(await findPack('u2', 'e1')).toBeNull();
  });
});

describe('removal', () => {
  it('goes 24 h after the event', async () => {
    await savePackSongs({ userId: me, event: gig({ event_date: inDays(-2), end_time: '23:00' }), songs });
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
    expect(await getOfflineItem(packKey(me, 'b1', 'e1'))).toBeNull();
  });

  it('goes when I am no longer in the band', async () => {
    await savePackSongs({ userId: me, event: gig(), songs });
    await savePackSongs({ userId: me, event: gig({ id: 'e2', band_id: 'b2', setlist_id: 's2' }), songs });
    expect(await sweepPacks(me)).toBe(0);
    await dropPacksOf(me, ['b1']);
    expect((await listPacks(me)).map((p) => p.eventId)).toEqual(['e2']);
  });

  it("takes along what this phone remembers of the gig's signed leaders (Claude on #288)", async () => {
    signedForgot.length = 0;
    await savePackSongs({ userId: me, event: gig(), songs });
    await savePackSongs({ userId: me, event: gig({ id: 'e2', band_id: 'b2', setlist_id: 's2' }), songs });
    await dropPacksOf(me, ['b1']);
    expect(signedForgot).toEqual([`${me}:e1`]);
  });

  it('"Delete all" takes the digital scores along', async () => {
    const kept = (b: string) => getCacheKey(me, b, 'score:s1');
    for (const b of ['b1', 'b2']) await setOfflineItem(kept(b), { songId: 's1' });
    await sweepPacks(me);
    expect(await getOfflineItem(kept('b1'))).toEqual({ songId: 's1' });
    await deleteAllPacks(me);
    expect([await getOfflineItem(kept('b1')), await getOfflineItem(kept('b2'))]).toEqual([null, null]);
  });

  it('a digital score that did not come down (320): the gig says files are missing, not ready', async () => {
    localStorage.setItem('bw-flags:b1', JSON.stringify({ platform: {}, band: { digital_scores: true } }));
    const score = { song_id: songs[0].songId, band_id: 'b1', path: `b1/${songs[0].songId}/one.mxl`, parts: [{ id: 'P1', name: 'Bass' }], form: null, song_score_players: [] };
    answers.setlist_songs = () => ({ data: songs.map((s, i) => ({ id: `r${i}`, song_id: s.songId, set_number: 1, position: i + 1, song: { title: s.title } })), error: null });
    answers.song_scores = () => ({ data: [score], error: null });
    const date = { eventId: 'e1', bandId: 'b1', title: 'Rooftop', date: inDays(1), setlistId: 's1', plays: false, row: {} };
    await refreshPack({ userId: me, event: gig(), unknownTitle: '?', withFiles: true });
    expect((await readinessOf(date, me)).state).toBe('files');
    // Its file is here: ready.
    await setOfflineItem(getCacheKey(me, 'b1', `score_file:${score.path}`), '<score-partwise/>');
    await refreshPack({ userId: me, event: gig(), unknownTitle: '?', withFiles: true });
    expect((await readinessOf(date, me)).state).toBe('ready');
  });

  it('a song with a phrase, in a browser: what draws it is kept with the gig, and without it the gig is not complete', async () => {
    const chart = { v: 1, source: 'ireal', title: 'x', sections: [{ label: 'A', bars: [{ chords: ['C'], phrase: { name: 'Guitar', xml: '<score-partwise/>', bars: 1 } }] }] } as never;
    engraver.keep.mockClear();
    await refreshPack({ userId: me, event: gig(), songs, withFiles: true });
    expect(engraver.keep).not.toHaveBeenCalled();
    engraver.keep.mockResolvedValueOnce(false);
    await refreshPack({ userId: me, event: gig(), songs: [{ ...songs[0], chart }], withFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
    await refreshPack({ userId: me, event: gig(), songs: [{ ...songs[0], chart }], withFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBeFalsy();
  });

  it('a phone with no yes to downloads: opening the gig brings no score file, as with my files', async () => {
    localStorage.setItem('bw-flags:b1', JSON.stringify({ platform: {}, band: { digital_scores: true } }));
    files.available = true;
    const read = vi.fn(async () => ({ data: null, error: new Error('x') }));
    Object.assign(supabase, { storage: { from: () => ({ download: read }) } });
    answers.song_scores = () => ({ data: [{ song_id: 'song1', band_id: 'b1', path: 'b1/song1/one.mxl', parts: [], form: null, song_score_players: [] }], error: null });
    await refreshPack({ userId: me, event: gig(), songs, withFiles: false });
    expect(read).not.toHaveBeenCalled();
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
    // With the yes they come.
    await refreshPack({ userId: me, event: gig(), songs, withFiles: true });
    expect(read).toHaveBeenCalled();
  });

  it('"Delete all" and deleting one take along the gig\'s kept keys, the private signing key included (Codex on #288)', async () => {
    keysForgot.length = 0;
    await savePackSongs({ userId: me, event: gig(), songs });
    await savePackSongs({ userId: me, event: gig({ id: 'e2', band_id: 'b2', setlist_id: 's2' }), songs });
    await deletePack(me, 'b1', 'e1');
    expect(keysForgot).toEqual(['e1']);
    await savePackSongs({ userId: me, event: gig(), songs });
    keysForgot.length = 0;
    await deleteAllPacks(me);
    expect(keysForgot.sort()).toEqual(['e1', 'e2']);
  });

  it('goes when my role changes, and at sign-out', async () => {
    await syncCachedRoles(me, { b1: 'member' });
    await savePackSongs({ userId: me, event: gig(), songs });
    await syncCachedRoles(me, { b1: 'admin' });
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
    await savePackSongs({ userId: me, event: gig(), songs });
    await clearOfflineCache();
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
  });
});

describe('refreshPack', () => {
  it('downloads songs, my notes only and the stage key; a rehearsal also its band notes', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_notes = (q) => ({
      data: q.filters.some(([, c, v]) => c === 'user_id' && v === me) ? [{ id: 'n1', song_id: 'song1', anchor: { type: 'song' }, body: 'capo 2', updated_at: '2026-11-20T12:00:00Z' }] : [],
      error: null,
    });
    answers.rehearsal_notes = (q) => ({
      data: q.filters.some(([, c]) => c === 'occurrence_date') ? [] : [],
      error: null,
    });
    const p = await refreshPack({ userId: me, event: gig({ event_type: 'rehearsal' }) });
    expect(p?.songs[0].title).toBe('Paper Boats');
    expect(p?.personal.song1.notes[0].body).toBe('capo 2');
    expect(p?.bandNotes?.date).toBe(inDays(3));
    expect((await personalFromPacks(me, 'song1'))?.notes).toHaveLength(1);
  });

  it("the pack keeps no copy of the band key (nobody read it): refreshing still asks the server, so the phone's kept key stays current (Claude round 8 on #283)", async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    keyAnswer.value = { key: 'KEY-1', denied: false };
    keyAnswer.asks = 0;
    const p = await refreshPack({ userId: me, event: gig() });
    expect(p).toBeTruthy();
    expect(p).not.toHaveProperty('stageKey');
    expect(keyAnswer.asks).toBe(1);
  });

  it('asks for the live fields of the other parts, and without them while the database has none', async () => {
    answers.setlist_songs = (q) =>
      q.select.includes('time_signature') ? { data: null, error: { message: 'column songs.time_signature does not exist', code: '42703' } } : { data: [row('ss1', 'song1', 'Paper Boats')], error: null };
    const { rows } = await fetchSetlistRows('s1');
    expect(rows).toHaveLength(1);
    const selects = asked.filter((q) => q.table === 'setlist_songs').map((q) => q.select);
    expect(selects[0]).toContain('vocal_parts');
    expect(selects[1]).not.toContain('time_signature');
  });

  it('drops only the columns the database lacks: voice parts stay when the tempo ones are missing', async () => {
    answers.setlist_songs = (q) =>
      /time_signature|count_in_bars/.test(q.select)
        ? { data: null, error: { message: `column songs.${q.select.includes('time_signature') ? 'time_signature' : 'count_in_bars'} does not exist`, code: '42703' } }
        : { data: [row('ss1', 'song1', 'Paper Boats')], error: null };
    const { rows } = await fetchSetlistRows('s1');
    expect(rows).toHaveLength(1);
    const selects = asked.filter((q) => q.table === 'setlist_songs').map((q) => q.select);
    expect(selects).toHaveLength(3);
    expect(selects[2]).toContain('vocal_parts');
    expect(selects[2]).toContain('line_timing');
    expect(selects[2]).not.toMatch(/time_signature|count_in_bars/);
  });

  it('the signal gone for a moment, in the phone’s language: the next pack still has the meter and the voice parts', async () => {
    let lost = true;
    answers.setlist_songs = (q) =>
      lost
        ? { data: null, error: { message: 'TypeError: La connessione di rete è stata persa.', code: '', details: '', hint: '' } }
        : { data: [{ ...row('ss1', 'song1', 'Paper Boats'), song: { title: 'Paper Boats', ...(q.select.includes('time_signature') ? { time_signature: '6/8' } : {}) } }], error: null };
    expect((await fetchSetlistRows('s1')).rows).toBeNull();
    lost = false;
    const p = await refreshPack({ userId: me, event: gig() });
    expect(p?.songs[0]).toMatchObject({ title: 'Paper Boats', timeSignature: '6/8' });
  });

  it('tells the admins the full pack is on this device', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    const p = await refreshPack({ userId: me, event: gig() });
    expect(status.reported).toEqual([`e1@${p?.version}`]);
  });

  it('keeps the songs it had when the setlist cannot be fetched (offline)', async () => {
    await savePackSongs({ userId: me, event: gig(), songs });
    answers.setlist_songs = () => ({ data: null, error: { message: 'Failed to fetch' } });
    const p = await refreshPack({ userId: me, event: gig() });
    expect(p?.songs).toHaveLength(2);
  });
});

describe('runLivePackPrefetch', () => {
  const ev = (id: string, date: string, over: Record<string, unknown> = {}) => ({
    eventId: id,
    bandId: 'b1',
    date,
    eventType: 'gig',
    setlistId: 's1',
    row: gig({ id, event_date: date, ...over }),
  });

  it('downloads nothing until the person said yes', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(2))], online: true })).toBe(0);
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
  });

  it('with "keep it automatic": the next 7 days, not declined, not on mobile data with Wi-Fi only', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.event_members = () => ({ data: [{ event_id: 'e3', status: 'declined' }], error: null });
    const events = [ev('e1', inDays(1)), ev('e2', inDays(9)), ev('e3', inDays(2))];
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true })).toBe(1);
    expect((await listPacks(me)).map((p) => p.eventId)).toEqual(['e1']);
    writeChoice(me, { auto: true, events: [], wifiOnly: true });
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e4', inDays(1))], online: true })).toBe(1);
    onMobileData();
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e5', inDays(1))], online: true })).toBe(0);
  });

  it('a silent push refreshes a fresh pack anyway; a pack that goes is forgotten on the server', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    const events = [ev('e1', inDays(1))];
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true })).toBe(1);
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true })).toBe(0);
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats'), row('ss2', 'song2', 'Harbor Lights')], error: null });
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true, force: ['e1'] })).toBe(1);
    expect((await readPack(me, 'b1', 'e1'))?.songs).toHaveLength(2);
    await dropPacksOf(me, ['b2']);
    expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
    await dropPacksOf(me, ['b1']);
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
    expect(status.forgotten).toEqual(['e1']);
  });

  it('"Only this gig": that event only', async () => {
    writeChoice(me, { auto: false, events: ['e2'], wifiOnly: false });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(1)), ev('e2', inDays(2))], online: true });
    expect((await listPacks(me)).map((p) => p.eventId)).toEqual(['e2']);
  });
});

// Kill switch live_pack off (docs/flags.md): it stops new downloads only.
// The tidy-up (old copies moved in, packs of left bands and past events
// removed) always runs: privacy and data migration are never switched off.
describe('runLivePackPrefetch with downloads off', () => {
  const ev = (id: string, date: string, over: Record<string, unknown> = {}) => ({
    eventId: id,
    bandId: 'b1',
    date,
    eventType: 'gig',
    setlistId: 's1',
    row: gig({ id, event_date: date, ...over }),
  });

  it('still moves the old copies in, downloads nothing; a band missing from the list keeps its packs (leftBands.ts asks first)', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await savePackSongs({ userId: me, event: gig({ id: 'e9', band_id: 'b2', setlist_id: 's9' }), songs });
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify(songs));
    const events = [ev('e1', inDays(1)), ev('e2', inDays(2), { setlist_id: 's2' })];
    events[1].setlistId = 's2';
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true, downloads: false })).toBe(0);
    expect(localStorage.getItem('bw-setlist-songs:s1')).toBeNull();
    expect((await readPack(me, 'b1', 'e1'))?.songs).toHaveLength(2); // the old copy, not a download
    expect(await readPack(me, 'b1', 'e2')).toBeNull();
    expect(await readPack(me, 'b2', 'e9')).not.toBeNull();
  });

  it('switched off while downloading: the next event is not fetched', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    const events = [ev('e1', inDays(1)), ev('e2', inDays(2))];
    // On until the first pack is saved, then switched off.
    let on = true;
    const off = () => (on = false);
    window.addEventListener('bw:live-pack-changed', off);
    const n = await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true, keepGoing: () => on });
    window.removeEventListener('bw:live-pack-changed', off);
    expect(n).toBe(1);
    expect((await listPacks(me)).map((p) => p.eventId)).toEqual(['e1']);
  });
});

// live_pack off (docs/flags.md): opening an event still keeps its songs and
// tidies the pack (deleted notes, files and band notes go), but such a pack is
// partial: never "fresh" for the prefetch, never "Offline ready", never
// reported to the admins. When the switch is on again it is completed.
describe('packOpenedEvent', () => {
  const openArgs = (on: boolean, over: Record<string, unknown> = {}) => ({
    userId: me,
    event: gig(),
    songs,
    livePackOn: on,
    fullDue: true,
    allowFiles: true,
    ...over,
  });

  it('off: songs kept and the pack tidied, but partial: not ready, reported only as partial', async () => {
    answers.song_personal_notes = () => ({ data: [{ id: 'n1', song_id: 'song1', anchor: { type: 'song' }, body: 'capo 2' }], error: null });
    await packOpenedEvent(openArgs(false));
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(2);
    expect(p?.partial).toBe(true);
    expect(isPackReady(p)).toBe(false);
    // Held but partial (round 4): the server can reach it, the admins don't count it.
    await new Promise((r) => setTimeout(r, 0));
    expect(status.reported.length).toBeGreaterThan(0);
    expect(status.reported.every((r) => r.endsWith(':partial'))).toBe(true);
    // My note deleted meanwhile: gone from the pack too, even with the switch off.
    answers.song_personal_notes = () => ({ data: [], error: null });
    await packOpenedEvent(openArgs(false));
    expect((await readPack(me, 'b1', 'e1'))?.personal.song1).toBeUndefined();
  });

  it('on again: a partial pack is not fresh, the prefetch completes it', async () => {
    await packOpenedEvent(openArgs(false));
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    const events = [{ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1', row: gig() }];
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true })).toBe(1);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBeFalsy();
    expect(isPackReady(p)).toBe(true);
  });

  it('on: the full pack as before (ready, reported)', async () => {
    await packOpenedEvent(openArgs(true));
    await new Promise((r) => setTimeout(r, 0));
    const p = await readPack(me, 'b1', 'e1');
    expect(isPackReady(p)).toBe(true);
    expect(status.reported.filter((r) => !r.endsWith(':partial'))).toHaveLength(1);
  });

  // Mirage 12-16: the setlist changed while the pack was held (songs added), inside the 5 minutes
  // between full refreshes (fullDue false). The songs were kept, partial, and nothing completed
  // them: the member's row read partial for good, never counted as ready after the reminder.
  it('on: songs not held yet are completed at once, even between full refreshes', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    await packOpenedEvent(openArgs(true, { fullDue: false }));
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(2);
    expect(isPackReady(p)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(status.reported[status.reported.length - 1].endsWith(':partial')).toBe(false);
  });

  it('on: a pack left partial before is completed on the next open, between full refreshes too', async () => {
    await packOpenedEvent(openArgs(false));
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
    await packOpenedEvent(openArgs(true, { fullDue: false }));
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });

  it('off: still partial, nothing new fetched between full refreshes', async () => {
    await packOpenedEvent(openArgs(false, { fullDue: false }));
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
  });

  it('an empty setlist drops the pack, switch on or off', async () => {
    await packOpenedEvent(openArgs(true));
    await packOpenedEvent(openArgs(false, { songs: [] }));
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
  });
});

// Review round 3 (#273): switched off, no NEW data comes down (songs only for
// an event not held yet), but what is already on the phone is kept current
// and tidied, including by the server's silent refresh.
describe('live_pack off: nothing new, held data kept current', () => {
  const ev = (over: Record<string, unknown> = {}) => ({ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1', row: gig(over) });
  const note = (id: string, body: string) => ({ id, song_id: 'song1', anchor: { type: 'song' }, body });

  it('an uncached rehearsal opened while off: songs only, no notes, files, band notes or key', async () => {
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 2')], error: null });
    answers.song_personal_files = () => ({ data: [{ id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 }], error: null });
    answers.rehearsal_notes = () => ({ data: [{ id: 'r1', band_id: 'b1', body: 'tighten the bridge', status: 'open' }], error: null });
    keyAnswer.asks = 0;
    await packOpenedEvent({ userId: me, event: gig({ event_type: 'rehearsal' }), songs, livePackOn: false, fullDue: true, allowFiles: true });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(2);
    expect(p?.personal).toEqual({});
    expect(p?.bandNotes).toBeUndefined();
    // No Bluetooth key asked for either (the pack keeps none since #283; the phone's copy is stageBleNative's).
    expect(keyAnswer.asks).toBe(0);
  });

  it('a held pack opened while off keeps its notes current, gains no new ones', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 2')], error: null });
    await refreshPack({ userId: me, event: gig() });
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 3'), note('n2', 'new while off')], error: null });
    await packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: false, fullDue: true, allowFiles: true });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1.notes.map((n) => n.body)).toEqual(['capo 3']);
  });

  it('a pack that turns partial is reported partial: not ready for the admins, still a holder for the server (round 4)', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    await new Promise((r) => setTimeout(r, 0));
    expect(status.reported).toHaveLength(1);
    expect(status.reported[0]).not.toMatch(/:partial$/);
    await packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: false, fullDue: false, allowFiles: true });
    await new Promise((r) => setTimeout(r, 0));
    // The status row stays (the server's only way to reach a held pack while off), marked partial.
    expect(status.forgotten).toEqual([]);
    expect(status.reported[status.reported.length - 1]).toMatch(/^e1@.*:partial$/);
  });

  it('an uncached open while off asks for no notes or files at all (round 4)', async () => {
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 2')], error: null });
    await packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: false, fullDue: true, allowFiles: true });
    expect(asked.filter((q) => q.table === 'song_personal_notes' || q.table === 'song_personal_files')).toEqual([]);
  });

  it('back on: a partial pack stays partial when a part fails to load (round 4)', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: false, fullDue: false, allowFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
    answers.song_personal_notes = () => ({ data: null, error: { message: 'network' } });
    await refreshPack({ userId: me, event: gig() });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBe(true);
    expect(isPackReady(p!)).toBe(false);
    expect(status.reported.every((r) => r.endsWith(':partial'))).toBe(true);
    // Everything loads: now it is complete.
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 2')], error: null });
    await refreshPack({ userId: me, event: gig() });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBeUndefined();
  });

  it('back on: a rehearsal stays partial when its band notes fail to load (round 4)', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    const reh = gig({ event_type: 'rehearsal' });
    await packOpenedEvent({ userId: me, event: reh, songs, livePackOn: false, fullDue: false, allowFiles: true });
    answers.rehearsal_notes = () => ({ data: null, error: { message: 'network' } });
    await refreshPack({ userId: me, event: reh });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
  });

  it("the server's silent refresh still tidies a held pack while off", async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 2')], error: null });
    await refreshPack({ userId: me, event: gig() });
    answers.song_personal_notes = () => ({ data: [], error: null });
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads: false, force: ['e1'] });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1).toBeUndefined();
    expect(p?.partial).toBe(true);
    // Setlist emptied: the pack goes.
    answers.setlist_songs = () => ({ data: [], error: null });
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads: false, force: ['e1'] });
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
  });

  it('a silent refresh while off never creates a pack', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads: false, force: ['e1'] });
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
  });
});

describe('migrateLegacySetlists', () => {
  it('moves the old localStorage copy into the pack, then removes it', async () => {
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify(songs));
    localStorage.setItem('bw-setlist-songs:old', JSON.stringify(songs));
    const events = [{ eventId: 'e1', bandId: 'b1', date: inDays(2), eventType: 'gig', setlistId: 's1' }];
    await migrateLegacySetlists(me, events, new Map([['e1', gig()]]), false);
    expect((await readPack(me, 'b1', 'e1'))?.songs).toHaveLength(2);
    // Switched off: songs only, partial, never "Offline ready" until a full download.
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
    expect(localStorage.getItem('bw-setlist-songs:s1')).toBeNull();
    expect(localStorage.getItem('bw-setlist-songs:old')).toBeNull();
  });
});

describe('migrateLegacySetlists, device full (Codex review 12-13 A2)', () => {
  it('a pack the device would not store keeps the old copy for the next try', async () => {
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify(songs));
    const events = [{ eventId: 'e1', bandId: 'b1', date: inDays(2), eventType: 'gig', setlistId: 's1' }];
    const real = window.localStorage.setItem.bind(window.localStorage);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k.includes('live_pack:')) throw new DOMException('full', 'QuotaExceededError');
      real(k, v);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await migrateLegacySetlists(me, events, new Map([['e1', gig()]]), false);
    spy.mockRestore();
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
    expect(localStorage.getItem('bw-setlist-songs:s1')).not.toBeNull();
  });
});

describe('migrateLegacySetlists with live_pack on (round 4)', () => {
  it('a moved copy keeps the status it had before the switch existed', async () => {
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify(songs));
    const events = [{ eventId: 'e1', bandId: 'b1', date: inDays(2), eventType: 'gig', setlistId: 's1' }];
    await migrateLegacySetlists(me, events, new Map([['e1', gig()]]), true);
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBeUndefined();
  });
});

it('pack keys live under the user and band (what logout and role changes clear)', () => {
  expect(packKey(me, 'b1', 'e1')).toBe(getCacheKey(me, 'b1', 'live_pack:e1'));
  void setOfflineItem;
});

// Review #273 round 5.
describe('round 5 (review #273)', () => {
  const ev = (over: Record<string, unknown> = {}) => ({ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1', row: gig(over) });
  const note = (id: string, body: string) => ({ id, song_id: 'song1', anchor: { type: 'song' }, body });
  const pdf = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 };
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('a file that fails to download keeps the pack partial; it is full once every file is on the device', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    let p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBe(true);
    expect(isPackReady(p)).toBe(false);
    await tick();
    expect(status.reported.every((r) => r.endsWith(':partial'))).toBe(true);
    files.local = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
    window.dispatchEvent(new Event('online')); // round 8: the next try waits; a reconnect tries at once
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBeUndefined();
    expect(p?.personal.song1.files[0].local?.path).toBe('live-pack/u1/f1-chart.pdf');
  });

  it('a full pack whose new file fails to download turns partial (not "ready" without it)', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBeUndefined();
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
  });

  it('an uncached open with the switch on: the songs-only copy is partial until the full pack loads', async () => {
    // (Since 12-17 the full pack loads at once after it: here my notes can't be read, so it stays partial.)
    answers.song_personal_notes = () => ({ data: null, error: { message: 'no answer' } });
    await packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: true, fullDue: false, allowFiles: true });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBe(true);
    expect(isPackReady(p)).toBe(false);
    await tick();
    expect(status.reported.every((r) => r.endsWith(':partial'))).toBe(true);
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_notes = () => ({ data: [], error: null });
    await packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: true, fullDue: true, allowFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBeUndefined();
  });

  it('switched off: coming back still sweeps held packs (a note deleted elsewhere goes), not only on a push', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 2')], error: null });
    await refreshPack({ userId: me, event: gig() });
    answers.song_personal_notes = () => ({ data: [], error: null });
    const later = new Date(Date.now() + 31 * 60 * 1000);
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads: false, now: later })).toBe(1);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1).toBeUndefined();
    expect(p?.partial).toBe(true);
  });

  it('switched off: a pack swept a moment ago is not fetched again on the next resume', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    asked.length = 0;
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads: false })).toBe(0);
    expect(asked.filter((q) => q.table === 'setlist_songs')).toEqual([]);
  });

  it('switched off, Wi-Fi only and on mobile data: a silent push fetches nothing', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: true });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    asked.length = 0;
    onMobileData();
    expect(await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads: false, force: ['e1'] })).toBe(0);
    expect(asked.filter((q) => q.table === 'setlist_songs')).toEqual([]);
  });
});

// Dec 24: "Wi-Fi only" said automatic downloads wait, but opening a gig brought its files on mobile data.
describe('"Wi-Fi only" and what comes down by itself', () => {
  const file = (id: string, song: string) => ({ id, song_id: song, name: `${id}.pdf`, kind: 'pdf', ref: `r-${id}`, size: 10 });
  const ev = (id: string, date: string) => ({ eventId: id, bandId: 'b1', date, eventType: 'gig', setlistId: 's1', row: gig({ id, event_date: date }) });
  beforeEach(() => {
    resetFileRetries();
    files.available = true;
    files.local = { path: 'live-pack/u1/f1.pdf', directory: 'LIBRARY_NO_CLOUD' };
    writeChoice(me, { auto: true, events: [], wifiOnly: true });
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [file('f1', 'song1')], error: null });
  });
  const open = () => packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: true, fullDue: true, allowFiles: true });

  it('a gig opened on mobile data keeps its words, and none of its files', async () => {
    onMobileData();
    await open();
    expect(files.downloads).toBe(0);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(2);
    expect(isPackReady(p)).toBe(false);
  });
  it('back on Wi-Fi they come', async () => {
    connectedTo('wifi');
    await open();
    expect(files.downloads).toBe(1);
  });
  it('asked for by hand: they come on mobile data too', async () => {
    onMobileData();
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(files.downloads).toBe(1);
  });
  it('asked for by hand while an automatic run goes: it doesn’t end with that run’s missing files', async () => {
    connectedTo('wifi');
    let open: () => void = () => undefined;
    files.transferGate = new Promise((r) => (open = r));
    answers.song_personal_files = () => ({ data: [file('f1', 'song1'), file('f2', 'song1')], error: null });
    const auto = refreshPack({ userId: me, event: gig(), withFiles: true, byItself: true });
    await new Promise((r) => setTimeout(r, 30));
    onMobileData();
    const byHand = refreshPack({ userId: me, event: gig(), withFiles: true });
    open();
    expect(isPackReady(await auto)).toBe(false);
    expect(isPackReady(await byHand)).toBe(true);
    expect(files.downloads).toBe(2);
  });
  it('asked for by hand, then overtaken by an automatic run that stops for want of Wi-Fi: its files still come', async () => {
    connectedTo('wifi');
    let go: () => void = () => undefined;
    files.transferGate = new Promise((r) => (go = r));
    answers.song_personal_files = () => ({ data: [file('f1', 'song1'), file('f2', 'song1')], error: null });
    const byHand = refreshPack({ userId: me, event: gig(), withFiles: true });
    await new Promise((r) => setTimeout(r, 30));
    const auto = refreshPack({ userId: me, event: gig(), songs, withFiles: true, byItself: true });
    onMobileData();
    go();
    expect(isPackReady(await auto)).toBe(false);
    expect(isPackReady(await byHand)).toBe(true);
  });
  it('the Wi-Fi comes back while a check on mobile data still goes: what waits comes after it', async () => {
    onMobileData();
    await open(); // its words are here, its file isn't
    const events = [ev('e1', inDays(1))];
    const go = (wifiBack?: boolean) => runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true, wifiBack });
    let back: Promise<number> | undefined;
    // The first run is asking the server about that gig when the Wi-Fi comes.
    answers.events = () => {
      connectedTo('wifi');
      back ??= go(true);
      return { data: [{ id: 'e1', status: 'CONFIRMED', event_date: inDays(1) }], error: null };
    };
    expect(await go()).toBe(0);
    expect(files.downloads).toBe(0);
    expect(await back).toBe(1);
    expect(files.downloads).toBe(1);
  });
  it('signed out while a file comes down: it doesn’t stay on the device, nor does the next one start', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    setDeviceAccount(me);
    answers.song_personal_files = () => ({ data: [file('f1', 'song1'), file('f2', 'song1')], error: null });
    let open: () => void = () => undefined;
    files.transferGate = new Promise((r) => (open = r));
    const run = refreshPack({ userId: me, event: gig(), withFiles: true });
    await new Promise((r) => setTimeout(r, 30));
    setDeviceAccount(null);
    // What was kept until then goes with the sign-out; nothing comes after it.
    await clearOfflineCache();
    open();
    await run;
    await new Promise((r) => setTimeout(r, 30));
    __resetDeviceAccount();
    expect(files.downloads).toBe(1);
    expect([...files.onDisk]).toEqual([]);
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
  });
  it('the Wi-Fi goes in the middle: the next file doesn’t start, nor the next gig', async () => {
    connectedTo('wifi');
    answers.song_personal_files = () => ({ data: [file('f1', 'song1'), file('f2', 'song1')], error: null });
    let open: () => void = () => undefined;
    files.transferGate = new Promise((r) => (open = r));
    const events = [ev('e1', inDays(1)), ev('e2', inDays(2))];
    const run = runLivePackPrefetch({ userId: me, bandIds: ['b1'], events, online: true });
    await new Promise((r) => setTimeout(r, 30));
    onMobileData();
    open();
    await run;
    expect(files.downloads).toBe(1);
    expect(await readPack(me, 'b1', 'e2')).toBeNull();
  });
});

// Review #273 round 6.
describe('round 6 (review #273)', () => {
  const note = (id: string, body: string) => ({ id, song_id: 'song1', anchor: { type: 'song' }, body });
  const pdf = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 };

  it('switched off: resume keeps a recurring rehearsal on its upcoming date, never the series start (rule 0)', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_notes = () => ({ data: [note('n1', 'capo 2')], error: null });
    const reh = gig({ event_type: 'rehearsal', event_date: inDays(-7) });
    await refreshPack({ userId: me, event: reh, occurrenceDate: inDays(1) });
    expect((await readPack(me, 'b1', 'e1'))?.event.event_date).toBe(inDays(1));
    // The list has every occurrence of the series, the first one last week.
    const occ = (date: string) => ({ eventId: 'e1', bandId: 'b1', date, eventType: 'rehearsal', setlistId: 's1', row: reh });
    const later = new Date(Date.now() + 31 * 60 * 1000);
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [occ(inDays(-7)), occ(inDays(1)), occ(inDays(8))], online: true, downloads: false, now: later });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.event.event_date).toBe(inDays(1));
    expect(p?.songs).toHaveLength(1);
  });

  it('on a phone, a file of mine not on the device keeps the pack partial even before the download yes', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
    await packOpenedEvent({ userId: me, event: gig(), songs, livePackOn: true, fullDue: true, allowFiles: false });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBe(true);
    expect(isPackReady(p)).toBe(false);
  });

  it('a setlist replaced meanwhile: the new songs are partial until they load, even over a full pack', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBeUndefined();
    const newSongs = [{ id: 'ss9', songId: 'song9', setNumber: 1, title: 'Hudson Line' }];
    // (Since 12-17 the full pack loads at once after it: here my notes can't be read, so it stays partial.)
    answers.song_personal_notes = () => ({ data: null, error: { message: 'no answer' } });
    await packOpenedEvent({ userId: me, event: gig({ setlist_id: 's2' }), songs: newSongs, livePackOn: true, fullDue: false, allowFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
    // Same setlist, songs changed (one added): partial too.
    answers.song_personal_notes = () => ({ data: [], error: null });
    await refreshPack({ userId: me, event: gig() });
    answers.song_personal_notes = () => ({ data: null, error: { message: 'no answer' } });
    await packOpenedEvent({ userId: me, event: gig(), songs: [...songs, newSongs[0]], livePackOn: true, fullDue: false, allowFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
  });
});

// Review #273 round 7 (Claude).
describe('round 7 (review #273)', () => {
  const ev = (over: Record<string, unknown> = {}) => ({ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1', row: gig(over) });
  const pdf = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 };
  const held = async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
  };

  for (const downloads of [true, false]) {
    describe(`privacy: a pack goes at once, not 24 h after (live_pack ${downloads ? 'on' : 'off'})`, () => {
      it('the event was cancelled', async () => {
        await held();
        answers.events = () => ({ data: [{ id: 'e1', status: 'cancelled' }], error: null });
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads });
        expect(await readPack(me, 'b1', 'e1')).toBeNull();
        expect(status.forgotten).toContain('e1');
      });

      it('the event was deleted', async () => {
        await held();
        answers.events = () => ({ data: [], error: null });
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [], online: true, downloads });
        expect(await readPack(me, 'b1', 'e1')).toBeNull();
      });

      it('I declined it', async () => {
        await held();
        answers.event_members = () => ({ data: [{ event_id: 'e1', status: 'declined' }], error: null });
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads });
        expect(await readPack(me, 'b1', 'e1')).toBeNull();
      });
    });
  }

  it('no answer from the server (offline, an error): nothing is removed on a guess', async () => {
    await held();
    answers.events = () => ({ data: null, error: { message: 'Failed to fetch' } });
    answers.event_members = () => ({ data: null, error: { message: 'Failed to fetch' } });
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: true, downloads: true });
    expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev()], online: false, downloads: true });
    expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
  });

  it('Delete all while a refresh is running: the refresh saves nothing and reports nothing', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    answers.setlist_songs = () => gate.then(() => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null })) as never;
    const run = refreshPack({ userId: me, event: gig() });
    await new Promise((r) => setTimeout(r, 0));
    await deleteAllPacks(me);
    open();
    expect(await run).toBeNull();
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
    expect(status.reported).toEqual([]);
  });

  // Round 8 (item 4) replaced "ready except a dead link": a missing file always keeps the pack partial.
  it('a file of mine that keeps failing: never marked unavailable, the pack stays partial (not "Offline ready")', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
    for (let i = 0; i < 4; i++) {
      window.dispatchEvent(new Event('online')); // a reconnect each time: tried each time
      await refreshPack({ userId: me, event: gig(), withFiles: true });
    }
    const p = await readPack(me, 'b1', 'e1');
    expect(files.downloads).toBe(4);
    expect(p?.partial).toBe(true);
    expect(isPackReady(p)).toBe(false);
    expect(unavailablePackFiles(p)).toEqual([]);
  });

  it('a file replaced (new link) is tried again', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
    for (let i = 0; i < 3; i++) await refreshPack({ userId: me, event: gig(), withFiles: true });
    answers.song_personal_files = () => ({ data: [{ ...pdf, ref: 'r2' }], error: null });
    files.local = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const p = await readPack(me, 'b1', 'e1');
    expect(unavailablePackFiles(p)).toEqual([]);
    expect(p?.personal.song1.files[0].local?.path).toBe('live-pack/u1/f1-chart.pdf');
  });

  it('offline (my files could not be listed): a failed download is not counted as a try', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    answers.song_personal_files = () => ({ data: null, error: { message: 'Failed to fetch' } });
    for (let i = 0; i < 4; i++) await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(unavailablePackFiles(await readPack(me, 'b1', 'e1'))).toEqual([]);
  });
});

describe('Codex round (review #273, 11-22)', () => {
  const pdf = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 };
  const PATH = 'live-pack/u1/f1-chart.pdf';
  const later = () => new Date(Date.now() + 31 * 60 * 1000);
  const ev = (id: string, date: string, over: Record<string, unknown> = {}) => ({
    eventId: id, bandId: 'b1', date, eventType: 'gig', setlistId: 's1', row: gig({ id, event_date: date, ...over }),
  });
  const withFile = () => {
    files.available = true;
    files.local = { path: PATH, directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
  };

  describe('B2: a gig that moved is refreshed on its date on the server', () => {
    for (const downloads of [true, false]) {
      it(`live_pack ${downloads ? 'on' : 'off'}: the server's date, not the one held (nor the app's cached list)`, async () => {
        writeChoice(me, { auto: true, events: [], wifiOnly: false });
        answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
        await refreshPack({ userId: me, event: gig() });
        // Moved from +3 to +5 days; the app's list still says +3.
        answers.events = () => ({ data: [{ id: 'e1', status: 'confirmed', event_date: inDays(5), is_recurring: false }], error: null });
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3))], online: true, downloads, now: later() });
        expect((await readPack(me, 'b1', 'e1'))?.event.event_date).toBe(inDays(5));
      });
    }

    it('a recurring rehearsal keeps the occurrence it holds (the series row has its first date)', async () => {
      const reh = gig({ event_type: 'rehearsal', event_date: inDays(-14) });
      answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
      answers.rehearsal_notes = () => ({ data: [], error: null });
      await refreshPack({ userId: me, event: reh, occurrenceDate: inDays(1) });
      answers.events = () => ({ data: [{ id: 'e1', status: 'confirmed', event_date: inDays(-14), is_recurring: true }], error: null });
      await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [{ ...ev('e1', inDays(1)), eventType: 'rehearsal', row: reh }], online: true, downloads: false, now: later() });
      expect((await readPack(me, 'b1', 'e1'))?.event.event_date).toBe(inDays(1));
    });

    it('no answer from the server: the date held is kept', async () => {
      answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
      await refreshPack({ userId: me, event: gig() });
      answers.events = () => ({ data: null, error: { message: 'Failed to fetch' } });
      await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(4))], online: true, downloads: false, now: later() });
      expect((await readPack(me, 'b1', 'e1'))?.event.event_date).toBe(inDays(3));
    });
  });

  describe('B3: two gigs with the same song share one file of mine', () => {
    it('the first pack to go leaves the file for the other', async () => {
      withFile();
      await refreshPack({ userId: me, event: gig({ id: 'e1', event_date: inDays(1) }), withFiles: true });
      await refreshPack({ userId: me, event: gig({ id: 'e2', event_date: inDays(6) }), withFiles: true });
      expect((await readPack(me, 'b1', 'e2'))?.personal.song1.files[0].local?.path).toBe(PATH);
      // e1 is over (24 h after the event): its pack goes, the file stays for e2.
      await sweepPacks(me, new Date(Date.now() + 3 * 24 * 3600 * 1000));
      expect(await readPack(me, 'b1', 'e1')).toBeNull();
      expect(await readPack(me, 'b1', 'e2')).not.toBeNull();
      expect(files.removed).not.toContain(PATH);
      // The last one to use it takes it with it.
      await deleteAllPacks(me);
      expect(files.removed).toContain(PATH);
    });

    it('a refresh that drops the song from one gig leaves the file for the other', async () => {
      withFile();
      await refreshPack({ userId: me, event: gig({ id: 'e1' }), withFiles: true });
      await refreshPack({ userId: me, event: gig({ id: 'e2', event_date: inDays(4), setlist_id: 's2' }), withFiles: true });
      answers.setlist_songs = (q) =>
        q.filters.some((f) => f[2] === 's1') ? { data: [row('ss2', 'song2', 'Harbor Lights')], error: null } : { data: [row('ss1', 'song1', 'Paper Boats')], error: null };
      answers.song_personal_files = (q) => ({ data: (q.filters.find((f) => f[1] === 'song_id')?.[2] as string[]).includes('song1') ? [{ ...pdf }] : [], error: null });
      await refreshPack({ userId: me, event: gig({ id: 'e1' }), withFiles: true });
      expect(files.removed).not.toContain(PATH);
    });

    it('a saved file no longer on the device: downloaded again, never "Offline ready" without it', async () => {
      withFile();
      await refreshPack({ userId: me, event: gig(), withFiles: true });
      expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
      files.gone.add(PATH);
      files.local = null; // the new download fails
      await refreshPack({ userId: me, event: gig(), withFiles: true });
      const p = await readPack(me, 'b1', 'e1');
      expect(files.downloads).toBe(2);
      expect(p?.partial).toBe(true);
      expect(isPackReady(p)).toBe(false);
    });
  });
});

describe('Codex round MINOR (EventDetail:464): a song added to a ready setlist', () => {
  it('is not "Offline ready" until its notes and files are fetched; a reorder or a removal keeps ready', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    // The admin saves the setlist with a second song (EventDetail onSaved).
    await savePackSongs({ userId: me, event: gig(), songs });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
    // The full refresh completes it.
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats'), row('ss2', 'song2', 'Harbor Lights')], error: null });
    await refreshPack({ userId: me, event: gig() });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    // Same songs reordered, or one taken out: nothing new to fetch, still ready.
    await savePackSongs({ userId: me, event: gig(), songs: [songs[1], songs[0]] });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    await savePackSongs({ userId: me, event: gig(), songs: [songs[0]] });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });
});

// Review #273 round 8 (reviewers' decisions, 11-22).
describe('round 8 (review #273)', () => {
  const PATH = 'live-pack/u1/f1-chart.pdf';
  const pdf = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 };
  const later = (min = 31) => new Date(Date.now() + min * 60 * 1000);
  const ev = (id: string, date: string, over: Record<string, unknown> = {}) => ({
    eventId: id, bandId: 'b1', date, eventType: String(over.event_type ?? 'gig'), setlistId: 's1', row: gig({ id, event_date: date, ...over }),
  });
  const confirmed = (q: Q) => ({ data: ((q.filters.find((f) => f[1] === 'id')?.[2] as string[]) ?? []).map((id) => ({ id, status: 'confirmed' })), error: null });
  const songsOk = () => (answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null }));

  describe('1: what the sweep removes is not downloaded again', () => {
    for (const how of ['cancelled', 'hidden'] as const) {
      it(`${how}: not in the same run, nor the next, while it stays so; back when it is on again`, async () => {
        writeChoice(me, { auto: true, events: [], wifiOnly: false });
        songsOk();
        await refreshPack({ userId: me, event: gig() });
        answers.events = () => ({ data: how === 'cancelled' ? [{ id: 'e1', status: 'cancelled' }] : [], error: null });
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3))], online: true });
        expect(await readPack(me, 'b1', 'e1')).toBeNull();
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3))], online: true, now: later() });
        expect(await readPack(me, 'b1', 'e1')).toBeNull();
        answers.events = confirmed;
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3))], online: true, now: later(62) });
        expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
      });
    }

    it('the sweep returns the events it deleted', async () => {
      songsOk();
      await refreshPack({ userId: me, event: gig() });
      await refreshPack({ userId: me, event: gig({ id: 'e2', event_date: inDays(4) }) });
      answers.events = () => ({ data: [{ id: 'e1', status: 'confirmed' }, { id: 'e2', status: 'cancelled' }], error: null });
      expect(await sweepGonePacks(me)).toEqual(['e2']);
    });
  });

  describe('2: no longer in the lineup (bw_live_pack_keep)', () => {
    it('signed out, or another account in by then: nothing is asked about the last one\u2019s gigs', async () => {
      songsOk();
      await refreshPack({ userId: me, event: gig() });
      for (const leave of [() => forgetPlans(), () => setPlanUser('someone-else')]) {
        leave();
        asked.length = 0;
        expect(await sweepGonePacks(me)).toEqual([]);
        expect(asked).toEqual([]);
      }
      setPlanUser(me);
      await sweepGonePacks(me);
      expect(asked.map((q) => q.table)).toContain('events');
    });

    for (const downloads of [true, false]) {
      it(`removed from the rehearsal: pack, my notes and the Bluetooth key go (live_pack ${downloads ? 'on' : 'off'})`, async () => {
        const reh = gig({ event_type: 'rehearsal' });
        songsOk();
        answers.song_personal_notes = () => ({ data: [{ id: 'n1', song_id: 'song1', anchor: { type: 'song' }, body: 'capo 2' }], error: null });
        answers.rehearsal_notes = () => ({ data: [], error: null });
        await refreshPack({ userId: me, event: reh });
        keysForgot.length = 0;
        expect((await personalFromPacks(me, 'song1'))?.notes).toHaveLength(1);
        expect(await occurrenceNotesFromPack(me, 'e1', inDays(3))).toEqual([]);
        answers['rpc:bw_live_pack_keep'] = () => ({ data: [], error: null });
        await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3), { event_type: 'rehearsal' })], online: true, downloads });
        expect(await readPack(me, 'b1', 'e1')).toBeNull();
        expect(await personalFromPacks(me, 'song1')).toBeNull();
        expect(await occurrenceNotesFromPack(me, 'e1', inDays(3))).toBeNull();
        // Every key kept for the gig goes (band key, public key, an admin's private one: forgetStageKeys, #288).
        expect(keysForgot).toContain('e1');
        expect(status.forgotten).toContain('e1');
        const keepCall = asked.find((q) => q.table === 'rpc:bw_live_pack_keep');
        expect((keepCall?.filters[0][2] as { p_event_ids: string[] }).p_event_ids).toContain('e1');
      });
    }

    it('dropped from the gig: not downloaded again either', async () => {
      writeChoice(me, { auto: true, events: [], wifiOnly: false });
      songsOk();
      answers['rpc:bw_live_pack_keep'] = () => ({ data: [], error: null });
      await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3))], online: true });
      expect(await readPack(me, 'b1', 'e1')).toBeNull();
    });

    // Codex review 12-13 A1: the wizard saves the kind of gig as its type.
    it('a wizard gig (type wedding): downloaded while in the lineup, and the lineup rule asked for it', async () => {
      writeChoice(me, { auto: true, events: [], wifiOnly: false });
      songsOk();
      const wedding = { ...ev('e1', inDays(3), { event_type: 'wedding' }), eventType: 'wedding', status: 'CONFIRMED' };
      answers['rpc:bw_live_pack_keep'] = (q) => ({ data: (q.filters[0][2] as { p_event_ids: string[] }).p_event_ids, error: null });
      await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [wedding], online: true });
      expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
      answers['rpc:bw_live_pack_keep'] = () => ({ data: [], error: null });
      await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [wedding], online: true, now: later() });
      expect(await readPack(me, 'b1', 'e1')).toBeNull();
    });

    it('still in the lineup: kept. The function missing (198 not applied): the rule before. Any other error: kept', async () => {
      songsOk();
      await refreshPack({ userId: me, event: gig() });
      answers['rpc:bw_live_pack_keep'] = (q) => ({ data: (q.filters[0][2] as { p_event_ids: string[] }).p_event_ids, error: null });
      expect(await sweepGonePacks(me)).toEqual([]);
      delete answers['rpc:bw_live_pack_keep']; // PGRST202
      expect(await sweepGonePacks(me)).toEqual([]);
      answers['rpc:bw_live_pack_keep'] = () => ({ data: null, error: { code: '42883', message: 'function public.bw_live_pack_keep(uuid[]) does not exist' } });
      expect(await sweepGonePacks(me)).toEqual([]);
      answers['rpc:bw_live_pack_keep'] = () => ({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
      expect(await sweepGonePacks(me)).toEqual([]);
      expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
    });

    it('many events: asked in batches of up to 200 (the server answers NULL above 500), and a batch answers for its own ids', async () => {
      songsOk();
      await refreshPack({ userId: me, event: gig() });
      const others = Array.from({ length: 600 }, (_, i) => ({ eventId: `x${i}`, eventType: 'gig' }));
      answers['rpc:bw_live_pack_keep'] = (q) => {
        const ids = (q.filters[0][2] as { p_event_ids: string[] }).p_event_ids;
        return { data: ids.length > 500 ? null : ids.filter((id) => id !== 'e1'), error: null };
      };
      answers.events = (q) => ({ data: ((q.filters.find((f) => f[0] === 'in')?.[2] as string[]) ?? []).map((id) => ({ id, status: 'confirmed' })), error: null });
      expect(await sweepGonePacks(me, undefined, others)).toEqual(['e1']);
      const calls = asked.filter((q) => q.table === 'rpc:bw_live_pack_keep').map((q) => (q.filters[0][2] as { p_event_ids: string[] }).p_event_ids.length);
      expect(calls.length).toBeGreaterThan(1);
      expect(Math.max(...calls)).toBeLessThanOrEqual(200);
      expect(calls.reduce((a, b) => a + b, 0)).toBe(601);
    });

    it('one batch without an answer: nothing is deleted on the lineup rule', async () => {
      songsOk();
      await refreshPack({ userId: me, event: gig() });
      const others = Array.from({ length: 300 }, (_, i) => ({ eventId: `x${i}`, eventType: 'gig' }));
      let n = 0;
      answers['rpc:bw_live_pack_keep'] = () => (n++ === 1 ? { data: null, error: { code: '57014', message: 'timeout' } } : { data: [], error: null });
      answers.events = (q) => ({ data: ((q.filters.find((f) => f[0] === 'in')?.[2] as string[]) ?? []).map((id) => ({ id, status: 'confirmed' })), error: null });
      expect(await sweepGonePacks(me, undefined, others)).toEqual([]);
      expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
    });
  });

  it("cancelled reads as the server reads it: 'Cancelled ' and 'canceled' go too (198 not applied)", async () => {
    for (const status of ['Cancelled ', 'canceled']) {
      songsOk();
      await refreshPack({ userId: me, event: gig() });
      answers.events = () => ({ data: [{ id: 'e1', status }], error: null });
      expect(await sweepGonePacks(me)).toEqual(['e1']);
    }
  });

  it('4: a failed file waits (backoff) between automatic tries; a reconnect or a refresh tries at once; never ready without it', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    files.available = true;
    songsOk();
    answers.song_personal_files = () => ({ data: [{ ...pdf }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(files.downloads).toBe(1);
    // Opened again a moment later: waits.
    await refreshPack({ userId: me, event: gig(), withFiles: true, byItself: true });
    expect(files.downloads).toBe(1);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(false);
    // Back online: tried at once.
    window.dispatchEvent(new Event('online'));
    await refreshPack({ userId: me, event: gig(), withFiles: true, byItself: true });
    expect(files.downloads).toBe(2);
    // App open / resume (a refresh): tried at once, and this time it comes down.
    files.local = { path: PATH, directory: 'LIBRARY_NO_CLOUD' };
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3))], online: true });
    expect(files.downloads).toBe(3);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });

  it('4: an old pack "ready except" a dead link (round 7) is not "Offline ready"', () => {
    const p = { v: 1 as const, eventId: 'e1', bandId: 'b1', userId: me, setlistId: 's1', event: gig() as never, songs, version: 'v', savedAt: '', expiresAt: '',
      personal: { song1: { notes: [], files: [{ ...pdf, unavailable: true, tries: 3 }] } } };
    expect(isPackReady(p)).toBe(false);
  });

  it('5: notes that fail to load in a refresh turn a full pack partial', async () => {
    songsOk();
    await refreshPack({ userId: me, event: gig() });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    answers.song_personal_notes = () => ({ data: null, error: { code: '500', message: 'Internal Server Error' } });
    await refreshPack({ userId: me, event: gig() });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
  });

  it('5: band notes that fail to load turn a full rehearsal pack partial', async () => {
    const reh = gig({ event_type: 'rehearsal' });
    songsOk();
    answers.rehearsal_notes = () => ({ data: [], error: null });
    await refreshPack({ userId: me, event: reh });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    answers.rehearsal_notes = () => ({ data: null, error: { code: '500', message: 'Internal Server Error' } });
    await refreshPack({ userId: me, event: reh });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
  });

  it('6: a file another pack removed meanwhile is not saved as on the device', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = { path: PATH, directory: 'LIBRARY_NO_CLOUD' };
    songsOk();
    answers.song_personal_files = (q) => ({ data: (q.filters.find((f) => f[1] === 'song_id')?.[2] as string[]).includes('song1') ? [{ ...pdf }] : [], error: null });
    // e1 (gig, setlist s1) holds the file.
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    // e2 (rehearsal, setlist s2) gets the same file, then waits on its band notes.
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    answers.rehearsal_notes = () => gate.then(() => ({ data: [], error: null })) as never;
    answers.setlist_songs = (q) =>
      q.filters.some((f) => f[2] === 's1') ? { data: [row('ss2', 'song2', 'Harbor Lights')], error: null } : { data: [row('ss1', 'song1', 'Paper Boats')], error: null };
    const b = refreshPack({ userId: me, event: gig({ id: 'e2', event_type: 'rehearsal', setlist_id: 's2', event_date: inDays(4) }), withFiles: true });
    for (let i = 0; i < 50 && !asked.some((q) => q.table === 'rehearsal_notes'); i++) await new Promise((r) => setTimeout(r, 0));
    // Meanwhile e1 drops the song. Since round 5 (12-17) a file goes only once no refresh uses the
    // files: e2's is still running with it, so it stays, and e2 keeps it (never a pack pointing to
    // a file that is gone).
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(files.gone.has(PATH)).toBe(false);
    open();
    await b;
    await new Promise((r) => setTimeout(r, 0));
    const p2 = await readPack(me, 'b1', 'e2');
    expect(p2?.personal.song1.files[0].local?.path).toBe(PATH);
    expect(files.gone.has(PATH)).toBe(false);
    expect(isPackReady(p2)).toBe(true);
  });

  it('7: the date on the server is coalesce(event_date, date)', async () => {
    songsOk();
    await refreshPack({ userId: me, event: gig() });
    answers.events = () => ({ data: [{ id: 'e1', status: 'confirmed', event_date: null, date: inDays(5), is_recurring: false }], error: null });
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(3))], online: true, downloads: false, now: later() });
    expect((await readPack(me, 'b1', 'e1'))?.event.event_date).toBe(inDays(5));
    // A row with only `date` still makes a pack.
    await savePackSongs({ userId: me, event: gig({ id: 'e3', event_date: undefined, date: inDays(2) }), songs });
    expect((await readPack(me, 'b1', 'e3'))?.event.event_date).toBe(inDays(2));
  });
});

// Audit 12-15 D-21: "Open chart" failed in a basement: the band's chart PDF
// wasn't in the pack. Now it comes down with my files (same yes, same store).
describe('the band chart in the pack (D-21)', () => {
  const chartRef = 'sb://song-files/b1/chart/0b6f7c1e-2a3b-4c5d-8e9f-a0b1c2d3e4f5-paper-boats.pdf';
  const withChart = () => ({ ...row('ss1', 'song1', 'Paper Boats'), song: { ...row('ss1', 'song1', 'Paper Boats').song, chart_url: chartRef } });

  it('asks for chart_url and keeps the chart on the device; not ready without it', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [withChart()], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(asked.find((q) => q.table === 'setlist_songs')?.select).toContain('chart_url');
    let p = await readPack(me, 'b1', 'e1');
    expect(p?.bandCharts?.song1).toMatchObject({ name: 'paper-boats.pdf', ref: chartRef });
    expect(p?.bandCharts?.song1?.id).toMatch(/^chart2-song1-[0-9a-f]{32}$/);
    expect(p?.partial).toBe(true);
    const at = packFilePath(me, bandChartFile('song1', chartRef));
    files.local = { path: at, directory: 'LIBRARY_NO_CLOUD' };
    window.dispatchEvent(new Event('online'));
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBeUndefined();
    expect(isPackReady(p)).toBe(true);
    expect((await bandChartFromPacks(me, 'song1', chartRef))?.local?.path).toBe(at);
  });

  // 1.1.0 left a chart over 5 MB online only and said ready: the musician found out on stage (12-26).
  it('a pack 1.1.0 called ready without a big chart isn’t; the chart comes down with the next refresh, by itself', async () => {
    files.available = true;
    const at = packFilePath(me, bandChartFile('song1', chartRef));
    files.local = { path: at, directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart()], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const k = packKey(me, 'b1', 'e1');
    const then = (await getOfflineItem<any>(k))!;
    then.bandCharts.song1 = { ...then.bandCharts.song1, big: true, local: undefined };
    await setOfflineItem(k, then);
    // Nothing of it is lost, and it is not said to be ready.
    let p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(1);
    expect(isPackReady(p)).toBe(false);
    files.downloads = 0;
    // A copy of moments ago: the prefetch doesn't take it for fresh.
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.events = () => ({ data: [{ id: 'e1', status: 'confirmed', event_date: inDays(3), is_recurring: false }], error: null });
    await runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [{ eventId: 'e1', bandId: 'b1', setlistId: 's1', date: inDays(3), eventType: 'gig', status: 'confirmed', row: gig() } as never], online: true });
    expect(files.downloads).toBe(1);
    p = await readPack(me, 'b1', 'e1');
    expect(p?.bandCharts?.song1?.big).toBeUndefined();
    expect(p?.bandCharts?.song1?.local?.path).toBe(at);
    expect(isPackReady(p)).toBe(true);
  });

  it('a pack that lists a chart and has no file for it is never ready on a phone', async () => {
    files.available = true;
    files.local = { path: packFilePath(me, bandChartFile('song1', chartRef)), directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart()], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const k = packKey(me, 'b1', 'e1');
    const { bandCharts: _gone, ...then } = (await getOfflineItem<any>(k))!;
    await setOfflineItem(k, then);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(false);
  });

  it('in a browser: ready only with the chart kept too, whatever the pack says', async () => {
    const kept = `bw:${me}:b1:score_page:${chartRef}`;
    answers.setlist_songs = () => ({ data: [withChart()], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const k = packKey(me, 'b1', 'e1');
    const { partial: _p, ...asReady } = (await getOfflineItem<any>(k))!;
    await setOfflineItem(k, asReady);
    await removeOfflineItem(kept);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(false);
    await setOfflineItem(kept, 'x');
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });

  it('a chart 1.1.0 kept half downloaded comes down again; until it is here the pack isn’t ready and the old copy stays', async () => {
    files.available = true;
    const at = packFilePath(me, bandChartFile('song1', chartRef));
    files.local = { path: at, directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart()], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(files.downloads).toBe(1);
    files.cut.add(at);
    try {
      // The signal drops again.
      files.local = null;
      await refreshPack({ userId: me, event: gig(), withFiles: true });
      let p = await readPack(me, 'b1', 'e1');
      expect(isPackReady(p)).toBe(false);
      expect(p?.bandCharts?.song1?.local?.path).toBe(at);
      expect(files.removed).toEqual([]);
      files.local = { path: at, directory: 'LIBRARY_NO_CLOUD' };
      window.dispatchEvent(new Event('online'));
      await refreshPack({ userId: me, event: gig(), withFiles: true });
      p = await readPack(me, 'b1', 'e1');
      expect(files.downloads).toBe(3);
      expect(isPackReady(p)).toBe(true);
    } finally {
      files.cut.clear();
    }
  });

  it('a chart link to another site is never downloaded', async () => {
    files.available = true;
    files.local = { path: 'x', directory: 'LIBRARY_NO_CLOUD' };
    const r = withChart();
    r.song.chart_url = 'https://drive.example.com/file/d/abc/view';
    answers.setlist_songs = () => ({ data: [r], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.bandCharts).toBeUndefined();
    expect(files.downloads).toBe(0);
  });

  it('deleting the pack removes the chart file too', async () => {
    files.available = true;
    files.local = { path: 'live-pack/u1/chart-song1-paper-boats.pdf', directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart()], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    await deletePack(me, 'b1', 'e1');
    expect(files.removed).toContain('live-pack/u1/chart-song1-paper-boats.pdf');
  });
});

// Codex delta review 12-17.
describe('H13: a replaced band chart never opens the old copy', () => {
  const ref1 = 'sb://song-files/b1/chart/0b6f7c1e-2a3b-4c5d-8e9f-a0b1c2d3e4f5-paper-boats.pdf';
  const ref2 = 'sb://song-files/b1/chart/9a8b7c6d-1e2f-4a3b-8c4d-e5f6a7b8c9d0-paper-boats.pdf';
  const withChart = (ref: string) => ({ ...row('ss1', 'song1', 'Paper Boats'), song: { ...row('ss1', 'song1', 'Paper Boats').song, chart_url: ref } });
  // Each chart at its own (versioned) path: a copy elsewhere leaves the pack partial (round 3).
  const OLD = packFilePath(me, bandChartFile('song1', ref1));
  const NEW = packFilePath(me, bandChartFile('song1', ref2));

  it('the corrected chart comes down again; the old copy is not reused and goes', async () => {
    files.available = true;
    files.local = { path: OLD, directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart(ref1)], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect((await readPack(me, 'b1', 'e1'))?.bandCharts?.song1?.local?.path).toBe(OLD);
    // The admin replaces the chart (same file name, new stored file).
    answers.setlist_songs = () => ({ data: [withChart(ref2)], error: null });
    files.local = { path: NEW, directory: 'LIBRARY_NO_CLOUD' };
    const downloads = files.downloads;
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.bandCharts?.song1?.ref).toBe(ref2);
    expect(p?.bandCharts?.song1?.local?.path).toBe(NEW);
    expect(files.downloads).toBe(downloads + 1);
    // The old copy goes once the event's refreshes have ended (round 5).
    await new Promise((r) => setTimeout(r, 0));
    expect(files.removed).toContain(OLD);
    expect(isPackReady(p)).toBe(true);
  });

  // Re-review 12-17: an older build stored the new ref against the old bytes (the original bug),
  // at the unversioned path. That copy is never trusted: downloaded again, the old one goes.
  it('a copy at an unversioned path (an older build) is not trusted: downloaded again, not opened offline', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [withChart(ref2)], error: null });
    files.local = { path: NEW, directory: 'LIBRARY_NO_CLOUD' };
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const k = packKey(me, 'b1', 'e1');
    const stored = (await getOfflineItem<any>(k))!;
    stored.bandCharts.song1 = { id: 'chart-song1', song_id: 'song1', name: 'paper-boats.pdf', kind: 'chart', ref: ref2, local: { path: 'live-pack/u1/chart-song1-paper-boats.pdf', directory: 'LIBRARY_NO_CLOUD' } };
    await setOfflineItem(k, stored);
    expect(await bandChartFromPacks(me, 'song1', ref2)).toBeNull();
    const good = { path: packFilePath(me, bandChartFile('song1', ref2)), directory: 'LIBRARY_NO_CLOUD' };
    files.local = good;
    const downloads = files.downloads;
    await refreshPack({ userId: me, event: gig({ title: 'again' }), withFiles: true });
    const p = await readPack(me, 'b1', 'e1');
    expect(files.downloads).toBe(downloads + 1);
    expect(p?.bandCharts?.song1?.local?.path).toBe(good.path);
    await new Promise((r) => setTimeout(r, 0));
    expect(files.removed).toContain('live-pack/u1/chart-song1-paper-boats.pdf');
    expect((await bandChartFromPacks(me, 'song1', ref2))?.local?.path).toBe(good.path);
  });

  // Round 3: such a pack isn't ready either, so the prefetch completes it.
  it('a pack holding a chart at an unversioned path reads partial, not ready', async () => {
    files.available = true;
    files.local = { path: NEW, directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart(ref2)], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    const k = packKey(me, 'b1', 'e1');
    const stored = (await getOfflineItem<any>(k))!;
    stored.bandCharts.song1 = { id: 'chart-song1', song_id: 'song1', name: 'paper-boats.pdf', kind: 'chart', ref: ref2, local: { path: 'live-pack/u1/chart-song1-paper-boats.pdf', directory: 'LIBRARY_NO_CLOUD' } };
    await setOfflineItem(k, stored);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(false);
    expect((await listPacks(me))[0]?.partial).toBe(true);
  });

  it('offline "Open chart" takes only the copy of the chart asked for', async () => {
    files.available = true;
    const at = packFilePath(me, bandChartFile('song1', ref1));
    files.local = { path: at, directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart(ref1)], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect((await bandChartFromPacks(me, 'song1', ref1))?.local?.path).toBe(at);
    expect(await bandChartFromPacks(me, 'song1', ref2)).toBeNull();
    expect(await bandChartFromPacks(me, 'song1', null)).toBeNull();
  });

  it('a chart replaced while the pack is held: the songs-only save is not ready until the new one is here', async () => {
    files.available = true;
    files.local = { path: OLD, directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [withChart(ref1)], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    await savePackSongs({ userId: me, event: gig(), songs: [{ id: 'ss1', songId: 'song1', setNumber: 1, title: 'Paper Boats', chartRef: ref2 }] });
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBe(true);
  });
});

describe('H14: the setlist editor\'s rows never complete a pack', () => {
  const full = { ...row('ss2', 'song2', 'Harbor Lights'), set_number: 1, position: 2 };
  full.song = { ...full.song, lyrics: '# Verse\nlights on the water' };

  it('a song added in the editor: the pack is ready only from the setlist read back, never from the draft rows', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    // The editor's rows (title and artist only), and the setlist can't be read back now.
    const draft = [
      { songId: 'song1', setNumber: 1, title: 'Paper Boats' },
      { songId: 'song2', setNumber: 1, title: 'Harbor Lights' },
    ];
    answers.setlist_songs = () => ({ data: null, error: { message: 'no answer' } });
    await packOpenedEvent({ userId: me, event: gig(), songs: draft, livePackOn: true, fullDue: false, allowFiles: true, optimistic: true });
    let p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(2);
    expect(isPackReady(p)).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(status.reported[status.reported.length - 1].endsWith(':partial')).toBe(true);
    // Read back: the full rows, ready.
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats'), full], error: null });
    await packOpenedEvent({ userId: me, event: gig(), songs: draft, livePackOn: true, fullDue: false, allowFiles: true, optimistic: true });
    p = await readPack(me, 'b1', 'e1');
    expect(isPackReady(p)).toBe(true);
    expect(p?.songs.find((s) => s.songId === 'song2')?.lyrics).toContain('lights on the water');
  });

  it('newer songs while a refresh runs: the older run is not ready, the newer one completes the pack', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    answers.song_personal_notes = () => gate.then(() => ({ data: [], error: null })) as never;
    const older = [songs[0]];
    const a = refreshPack({ userId: me, event: gig(), songs: older });
    await new Promise((r) => setTimeout(r, 0));
    const b = refreshPack({ userId: me, event: gig(), songs });
    release();
    const [pa, pb] = await Promise.all([a, b]);
    // Both callers get the newer pack.
    expect(pb?.songs).toHaveLength(2);
    expect(pa).toEqual(pb);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(2);
    expect(isPackReady(p)).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    // The older run saved nothing; only the newer content was ever reported ready.
    const ready = status.reported.filter((r) => !r.endsWith(':partial'));
    expect(ready).toEqual([`e1@${p!.version}`]);
  });

  // Round 3: a read joined while still the latest (the consent sheet and the prefetch ask together;
  // a second read used to throw the first one's download away). A push (reread) reads again.
  it('the same read asked twice joins: one download, one pack, even if the network then goes', async () => {
    const chartRef = 'sb://song-files/b1/chart/0b6f7c1e-2a3b-4c5d-8e9f-a0b1c2d3e4f5-paper-boats.pdf';
    files.available = true;
    files.local = { path: packFilePath(me, bandChartFile('song1', chartRef)), directory: 'LIBRARY_NO_CLOUD' };
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let reads = 0;
    const withChart = { ...row('ss1', 'song1', 'Paper Boats'), song: { ...row('ss1', 'song1', 'Paper Boats').song, chart_url: chartRef } };
    answers.setlist_songs = () => (++reads === 1 ? gate.then(() => ({ data: [withChart], error: null })) : { data: null, error: { message: 'offline' } }) as never;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true, unknownTitle: 'Unknown Song' });
    await new Promise((r) => setTimeout(r, 0));
    const b = refreshPack({ userId: me, event: { ...gig() }, occurrenceDate: inDays(3), withFiles: true });
    release();
    await Promise.all([a, b]);
    expect(reads).toBe(1);
    expect(files.downloads).toBe(1);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });

  it('a push that the setlist changed (reread) reads it again instead of joining', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    answers.setlist_songs = () => gate.then(() => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig() });
    await new Promise((r) => setTimeout(r, 0));
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats'), full], error: null });
    const b = refreshPack({ userId: me, event: gig(), reread: true });
    release();
    await Promise.all([a, b]);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs).toHaveLength(2);
    expect(isPackReady(p)).toBe(true);
  });

  // Round 3: an empty answer read before the editor's save removes nothing.
  it('an older refresh that read an empty setlist never removes the songs saved meanwhile', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    answers.setlist_songs = () => gate.then(() => ({ data: [], error: null })) as never;
    await savePackSongs({ userId: me, event: gig(), songs: [songs[0]] });
    const a = refreshPack({ userId: me, event: gig() });
    await new Promise((r) => setTimeout(r, 0));
    const draft = [
      { songId: 'song1', setNumber: 1, title: 'Paper Boats' },
      { songId: 'song2', setNumber: 1, title: 'Harbor Lights' },
    ];
    const b = packOpenedEvent({ userId: me, event: gig(), songs: draft, livePackOn: true, fullDue: false, allowFiles: true, optimistic: true });
    await new Promise((r) => setTimeout(r, 0));
    answers.setlist_songs = () => ({ data: null, error: { message: 'no answer' } });
    release();
    await Promise.all([a, b]);
    expect((await readPack(me, 'b1', 'e1'))?.songs.map((s) => s.songId)).toEqual(['song1', 'song2']);
  });

  it('an empty refresh still waiting when newer songs are saved never runs', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    answers.song_personal_notes = () => gate.then(() => ({ data: [], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    await new Promise((r) => setTimeout(r, 0));
    const empty = refreshPack({ userId: me, event: gig(), songs: [] });
    await savePackSongs({ userId: me, event: gig(), songs });
    release();
    await Promise.all([a, empty]);
    expect((await readPack(me, 'b1', 'e1'))?.songs).toHaveLength(2);
  });

  // Round 3: the event reload's rows (same song ids as the pack) are newer than a refresh still running.
  it('an older refresh never overwrites the reload saved meanwhile, even with the same song ids', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig(), songs: [{ ...songs[0], lyrics: 'old words' }, songs[1]] });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    answers.song_personal_notes = () => gate.then(() => ({ data: [], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [{ ...songs[0], lyrics: 'old words' }, songs[1]], withFiles: true });
    await new Promise((r) => setTimeout(r, 0));
    const fixed = [{ ...songs[0], lyrics: 'corrected words' }, songs[1]];
    // (Since round 4 the reload completes what it displaced, after the older run: not awaited before release.)
    const reload = packOpenedEvent({ userId: me, event: gig(), songs: fixed, livePackOn: true, fullDue: false, allowFiles: true });
    await new Promise((r) => setTimeout(r, 0));
    release();
    await Promise.all([a, reload]);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs[0].lyrics).toBe('corrected words');
    expect(isPackReady(p)).toBe(true);
  });

  // Re-review 12-17: an older refresh finishing after the editor's save must not put back its songs.
  it('an older refresh never overwrites the newer songs saved meanwhile, even when the read-back fails', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    answers.song_personal_notes = () => gate.then(() => ({ data: [], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    await new Promise((r) => setTimeout(r, 0));
    const draft = [
      { songId: 'song1', setNumber: 1, title: 'Paper Boats' },
      { songId: 'song2', setNumber: 1, title: 'Harbor Lights' },
    ];
    answers.setlist_songs = () => ({ data: null, error: { message: 'no answer' } });
    const b = packOpenedEvent({ userId: me, event: gig(), songs: draft, livePackOn: true, fullDue: false, allowFiles: true, optimistic: true });
    release();
    await Promise.all([a, b]);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs.map((s) => s.songId)).toEqual(['song1', 'song2']);
    expect(p?.partial).toBe(true);
  });

  it('"Delete all" while a refresh runs and another waits: nothing comes back', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    answers.song_personal_notes = () => gate.then(() => ({ data: [], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    await new Promise((r) => setTimeout(r, 0));
    const b = refreshPack({ userId: me, event: gig(), songs });
    await deleteAllPacks(me);
    const reported = status.reported.length;
    release();
    await Promise.all([a, b]);
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(status.reported.length).toBe(reported);
  });

  it('the same refresh asked twice at once still runs once', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    const a = refreshPack({ userId: me, event: gig(), songs });
    const b = refreshPack({ userId: me, event: gig(), songs });
    expect(b).toBe(a);
    await a;
  });
});

describe('M7: my own big files come down too', () => {
  // Re-review 12-17: a pack an older build completed without my big file is not ready.
  it('a pack held with my file marked big and not on the device reads partial (prefetch completes it)', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig() });
    const k = packKey(me, 'b1', 'e1');
    const stored = (await getOfflineItem<any>(k))!;
    stored.personal = { song1: { notes: [], files: [{ id: 'f9', song_id: 'song1', name: 'arrangement.pdf', kind: 'chart', ref: 'r9', big: true }] } };
    delete stored.partial;
    await setOfflineItem(k, stored);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.partial).toBe(true);
    expect(isPackReady(p)).toBe(false);
    expect(isPackReady((await listPacks(me))[0])).toBe(false);
  });

  const big = { id: 'f9', song_id: 'song1', name: 'arrangement.pdf', kind: 'chart', ref: 'sb://song-personal/u1/song1/chart/x-arrangement.pdf', size: 8 * 1024 * 1024 };

  it('my own 8 MB chart is downloaded with the pack; not here, the pack is not ready', async () => {
    files.available = true;
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [big], error: null });
    // The download fails: not ready, not skipped.
    files.local = null;
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    let p = await readPack(me, 'b1', 'e1');
    expect(files.downloads).toBe(1);
    expect(p?.personal.song1.files[0].big).toBeUndefined();
    expect(isPackReady(p)).toBe(false);
    // It comes down: ready.
    files.local = { path: 'live-pack/u1/f9-arrangement.pdf', directory: 'LIBRARY_NO_CLOUD' };
    window.dispatchEvent(new Event('online'));
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1.files[0].local?.path).toBe('live-pack/u1/f9-arrangement.pdf');
    expect(isPackReady(p)).toBe(true);
  });
});

// Codex re-review round 4 (#702).
describe('round 4: one claim per request, files and expiry', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const gated = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    return { gate, release };
  };
  const full2 = { ...row('ss2', 'song2', 'Harbor Lights'), position: 2 };

  it('1: an open whose save lost to the editor never starts a refresh of its own', async () => {
    files.available = true;
    files.local = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const { gate, release } = gated();
    files.checkGate = gate;
    const opened = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: true, allowFiles: true });
    await tick();
    const draft = [
      { songId: 'song1', setNumber: 1, title: 'Paper Boats' },
      { songId: 'song2', setNumber: 1, title: 'Harbor Lights' },
    ];
    answers.setlist_songs = () => ({ data: null, error: { message: 'no answer' } });
    const edited = packOpenedEvent({ userId: me, event: gig(), songs: draft, livePackOn: true, fullDue: false, allowFiles: true, optimistic: true });
    await tick();
    files.checkGate = null;
    release();
    await Promise.all([opened, edited]);
    expect((await readPack(me, 'b1', 'e1'))?.songs.map((s) => s.songId)).toEqual(['song1', 'song2']);
  });

  it('3: "Delete all" while a first download is saving: no pack is left', async () => {
    files.available = true;
    files.local = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    answers.song_personal_files = () => ({ data: [{ id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 }], error: null });
    const { gate, release } = gated();
    // The download is done; the check right before saving (the only one: nothing held yet) is slow.
    files.checkGate = gate;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    for (let i = 0; i < 10 && files.downloads === 0; i++) await tick();
    await tick();
    const del = deleteAllPacks(me);
    await tick();
    files.checkGate = null;
    release();
    await Promise.all([a, del]);
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
    expect(files.onDisk.size).toBe(0);
  });

  it('4: a download a newer refresh no longer needs is removed, and Delete all leaves nothing', async () => {
    files.available = true;
    files.local = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
    answers.song_personal_files = (q) => ({
      data: ((q.filters.find((f) => f[1] === 'song_id')?.[2] as string[]) ?? []).includes('song1')
        ? [{ id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r', size: 10 }]
        : [],
      error: null,
    });
    const { gate, release } = gated();
    keyAnswer.gate = gate;
    const a = refreshPack({ userId: me, event: gig(), songs, withFiles: true });
    for (let i = 0; i < 10 && files.downloads === 0; i++) await tick();
    expect(files.onDisk.has('live-pack/u1/f1-chart.pdf')).toBe(true);
    const b = refreshPack({ userId: me, event: gig(), songs: [songs[1]], withFiles: true });
    keyAnswer.gate = null;
    release();
    await Promise.all([a, b]);
    await tick();
    expect(files.onDisk.has('live-pack/u1/f1-chart.pdf')).toBe(false);
    await deleteAllPacks(me);
    expect(files.onDisk.size).toBe(0);
  });

  it('5: a reload with the same songs that displaces a full refresh still completes my files', async () => {
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
    await refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    const { gate, release } = gated();
    let asks = 0;
    const f9 = { id: 'f9', song_id: 'song1', name: 'new-chart.pdf', kind: 'pdf', ref: 'r9', size: 10 };
    answers.song_personal_files = () => (++asks === 1 ? gate.then(() => ({ data: [f9], error: null })) : { data: [f9], error: null }) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    await tick();
    const reload = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: false, allowFiles: true });
    await tick();
    release();
    await Promise.all([a, reload]);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1?.files.map((f) => f.id)).toEqual(['f9']);
    expect(isPackReady(p)).toBe(true);
  });

  it('6: the expired pack of the last occurrence never stops the next one from saving', async () => {
    await savePackSongs({ userId: me, event: gig({ event_type: 'rehearsal' }), occurrenceDate: inDays(-3), songs });
    expect(await getOfflineItem(packKey(me, 'b1', 'e1'))).not.toBeNull();
    answers.setlist_songs = () => ({ data: [row('ss1', 'song1', 'Paper Boats'), full2], error: null });
    const p = await refreshPack({ userId: me, event: gig({ event_type: 'rehearsal' }), occurrenceDate: inDays(4) });
    expect(p?.event.event_date).toBe(inDays(4));
    expect((await readPack(me, 'b1', 'e1'))?.event.event_date).toBe(inDays(4));
  });
});

// Codex re-review 12-17 round 5 (rev2-livepack-REPORT.r5.md): one write order per event, files
// removed only when nothing uses them, "Delete all" ends what was running.
describe('round 5: write order, files and "Delete all"', () => {
  // Each test starts with no pack (IndexedDB outlives localStorage.clear) and no file waiting for a try.
  beforeEach(async () => {
    resetFileRetries();
    await clearOfflineCache();
    files.removed.length = 0;
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const ticks = async (n = 10) => {
    for (let i = 0; i < n; i++) await tick();
  };
  const gated = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    return { gate, release };
  };
  const P1 = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
  const P2 = { path: 'live-pack/u1/f2-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
  const f1 = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r1', size: 10 };
  const f2 = { id: 'f2', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r2', size: 10 };
  const one = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
  const full = (pack: unknown) => !!pack && isPackReady(pack as never);

  it('1: a refresh that lost to newer songs while saving stores and reports nothing', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const k = gated();
    keyAnswer.gate = k.gate;
    const base = keyAnswer.asks;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true, reread: true });
    for (let i = 0; i < 20 && keyAnswer.asks < base + 1; i++) await tick();
    // Its commit waits on the check right before saving; newer songs come meanwhile.
    const c = gated();
    files.checkGate = c.gate;
    keyAnswer.gate = null;
    k.release();
    await ticks();
    const mark = status.reported.length;
    const newer = savePackSongs({ userId: me, event: gig(), songs: [songs[0], songs[1]] });
    // The setlist can't be read again now.
    answers.setlist_songs = () => ({ data: null, error: { message: 'offline' } });
    files.checkGate = null;
    c.release();
    await Promise.all([a, newer]);
    await ticks();
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.songs.map((s) => s.songId)).toEqual(['song1', 'song2']);
    // Only the newer songs were ever reported ready (completed on them), never the older run's.
    expect(status.reported.slice(mark).filter((r) => !r.endsWith(':partial'))).toEqual(p?.partial ? [] : [`e1@${p!.version}`]);
  });

  it('2: a replacement the device would not store keeps the stored pack and its file', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    files.local = P2;
    answers.song_personal_files = () => ({ data: [{ ...f2 }], error: null });
    const real = window.localStorage.setItem.bind(window.localStorage);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, v: string) => {
      if (key.includes('live_pack:')) throw new DOMException('full', 'QuotaExceededError');
      real(key, v);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    spy.mockRestore();
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1?.files.map((f) => f.id)).toEqual(['f1']);
    expect(files.gone.has(P1.path)).toBe(false);
    expect(files.onDisk.has(P1.path)).toBe(true);
  });

  it('3: the old copies moving in never take the place of a download asked for meanwhile', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const k = gated();
    keyAnswer.gate = k.gate;
    const base = keyAnswer.asks;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    for (let i = 0; i < 20 && keyAnswer.asks < base + 1; i++) await tick();
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify([songs[0]]));
    const events = [{ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1' }];
    await migrateLegacySetlists(me, events, new Map([['e1', gig()]]), true);
    keyAnswer.gate = null;
    k.release();
    const got = await a;
    expect(got?.personal.song1?.files.map((f) => f.id)).toEqual(['f1']);
    expect((await readPack(me, 'b1', 'e1'))?.personal.song1?.files.map((f) => f.id)).toEqual(['f1']);
  });

  it('4: a prefetch under way when "Delete all" runs downloads no other gig', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = one;
    const ev = (id: string, date: string) => ({ eventId: id, bandId: 'b1', date, eventType: 'gig', setlistId: 's1', row: gig({ id, event_date: date }) });
    const k = gated();
    keyAnswer.gate = k.gate;
    const base = keyAnswer.asks;
    const run = runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(1)), ev('e2', inDays(2))], online: true });
    for (let i = 0; i < 50 && keyAnswer.asks < base + 1; i++) await tick();
    const del = deleteAllPacks(me);
    await tick();
    keyAnswer.gate = null;
    k.release();
    await Promise.all([run, del]);
    await ticks();
    expect(await listPacks(me)).toEqual([]);
  });

  it('5: a refresh still reading my files when "Delete all" runs downloads nothing', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    const m = gated();
    answers.song_personal_files = () => m.gate.then(() => ({ data: [{ ...f1 }], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    const del = deleteAllPacks(me);
    await ticks();
    m.release();
    await Promise.all([a, del]);
    await ticks();
    expect(files.downloads).toBe(0);
    expect(files.onDisk.size).toBe(0);
    expect(await readPack(me, 'b1', 'e1')).toBeNull();
  });

  it('6: "Delete all" removes the packs\' files even when the folder can\'t be read', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(files.onDisk.has(P1.path)).toBe(true);
    files.folderFails = true;
    await deleteAllPacks(me);
    expect(files.removed).toContain(P1.path);
  });

  it('7: a tidy-up that can\'t read the stored packs removes no file another gig uses', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = (q) => ({
      data: ((q.filters.find((f) => f[1] === 'song_id')?.[2] as string[]) ?? []).includes('song1') ? [{ ...f1 }] : [],
      error: null,
    });
    // Two gigs with the same song: one file (B3).
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    await refreshPack({ userId: me, event: gig({ id: 'e2', setlist_id: 's2' }), withFiles: true });
    // e1's setlist no longer has the song; the store's keys can't be listed meanwhile.
    answers.setlist_songs = () => ({ data: [row('ss2', 'song2', 'Harbor Lights')], error: null });
    const spy = vi.spyOn(window.localStorage, 'key').mockImplementation(() => {
      throw new Error('storage not readable');
    });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    spy.mockRestore();
    expect(files.gone.has(P1.path)).toBe(false);
    expect(isPackReady(await readPack(me, 'b1', 'e2'))).toBe(true);
  });

  it('8: a file the tidy-up is about to remove, downloaded again by another gig meanwhile, stays', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.song_personal_files = (q) => ({
      data: ((q.filters.find((f) => f[1] === 'song_id')?.[2] as string[]) ?? []).includes('song1') ? [{ ...f1 }] : [],
      error: null,
    });
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    // e1 drops the song: its file is left over, and the tidy-up reading the folder is slow.
    const l = gated();
    files.listGate = l.gate;
    answers.setlist_songs = () => ({ data: [row('ss2', 'song2', 'Harbor Lights')], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    // Another gig with that song downloads it meanwhile.
    answers.setlist_songs = one;
    const b = refreshPack({ userId: me, event: gig({ id: 'e2', setlist_id: 's2' }), withFiles: true });
    await ticks();
    files.listGate = null;
    l.release();
    await b;
    await ticks();
    expect(isPackReady(await readPack(me, 'b1', 'e2'))).toBe(true);
    expect(files.gone.has(P1.path)).toBe(false);
  });

  it('9: the expiry sweep never removes a pack saved after it listed the keys', async () => {
    await savePackSongs({ userId: me, event: gig(), songs });
    const key = packKey(me, 'b1', 'e1');
    const real = window.localStorage.getItem.bind(window.localStorage);
    // Read as absent at that moment (being saved again).
    const spy = vi.spyOn(window.localStorage, 'getItem').mockImplementation((k: string) => (k === key ? null : real(k)));
    const swept = sweepPacks(me);
    await tick();
    spy.mockRestore();
    await swept;
    expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
  });

  it('10: two reloads in a row never drop what a full refresh was bringing', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    const { gate, release } = gated();
    let asks = 0;
    const f9 = { id: 'f9', song_id: 'song1', name: 'new-chart.pdf', kind: 'pdf', ref: 'r9', size: 10 };
    answers.song_personal_files = () => (++asks === 1 ? gate.then(() => ({ data: [f9], error: null })) : { data: [f9], error: null }) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    await tick();
    const o1 = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: false, allowFiles: true });
    const o2 = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: false, allowFiles: true });
    await tick();
    release();
    await Promise.all([a, o1, o2]);
    await ticks();
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1?.files.map((f) => f.id)).toEqual(['f9']);
    expect(isPackReady(p)).toBe(true);
  });

  it('11: a download a reload overtook hands its caller the completed pack', async () => {
    answers.setlist_songs = one;
    const k = gated();
    keyAnswer.gate = k.gate;
    const base = keyAnswer.asks;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    for (let i = 0; i < 20 && keyAnswer.asks < base + 1; i++) await tick();
    const o = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: false, allowFiles: true });
    keyAnswer.gate = null;
    k.release();
    const [got] = await Promise.all([a, o]);
    expect(full(got)).toBe(true);
  });

  // A run that lost completes on what the newer request brought, never its own (older) setlist.
  it('a refresh that lost to another setlist completes on that setlist', async () => {
    const { gate, release } = gated();
    answers.song_personal_notes = () => gate.then(() => ({ data: [], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    await tick();
    await savePackSongs({ userId: me, event: gig({ setlist_id: 's2' }), songs: [songs[1]] });
    answers.song_personal_notes = () => ({ data: [], error: null });
    release();
    const got = await a;
    expect(got?.setlistId).toBe('s2');
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.setlistId).toBe('s2');
    expect(p?.songs.map((s) => s.songId)).toEqual(['song2']);
  });

  it('12: a refresh overtaken after the yes was taken back downloads nothing new', async () => {
    files.available = true;
    files.local = P1;
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = one;
    const m = gated();
    answers.song_personal_files = () => m.gate.then(() => ({ data: [{ ...f1 }], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    // The yes is taken back; the event is opened again without it.
    writeChoice(me, { auto: false, events: [], wifiOnly: false });
    const o = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: true, allowFiles: false });
    await ticks();
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    m.release();
    await Promise.all([a, o]);
    await ticks();
    expect(files.downloads).toBe(0);
  });
});

// Codex re-review 12-17 round 6 (rev2-livepack-REPORT.r6.md).
describe('round 6: every write checks its place, lost work completes at the winner\'s place', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const ticks = async (n = 10) => {
    for (let i = 0; i < n; i++) await tick();
  };
  const gated = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    return { gate, release };
  };
  const P1 = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
  const f1 = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r1', size: 10 };
  const one = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
  const key = () => packKey(me, 'b1', 'e1');
  /** Writes of packs fail (device full) while `on`, after `room` more have been stored. */
  const fullStore = () => {
    const real = window.localStorage.setItem.bind(window.localStorage);
    const state = { on: false, room: 0 };
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (state.on && k.includes('live_pack:') && state.room-- <= 0) throw new DOMException('full', 'QuotaExceededError');
      real(k, v);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    return { state, spy };
  };
  beforeEach(async () => {
    resetFileRetries();
    await clearOfflineCache();
    files.removed.length = 0;
  });

  it('1: a songs-only save overtaken while checking my files never writes', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const c = gated();
    files.checkGate = c.gate;
    const a = savePackSongs({ userId: me, event: gig(), songs: [songs[0], songs[1]] });
    await ticks();
    // B announces newer songs; the device then has room for one more pack write only.
    const full = fullStore();
    const b = savePackSongs({ userId: me, event: gig(), songs: [songs[1]] });
    full.state.on = true;
    full.state.room = 1;
    files.checkGate = null;
    c.release();
    await Promise.all([a, b]);
    full.spy.mockRestore();
    // That one write is B's: A (older) never writes.
    expect((await readPack(me, 'b1', 'e1'))?.songs.map((s) => s.songId)).toEqual(['song2']);
  });

  it('2: an empty read overtaken while reading the pack removes nothing', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig() });
    answers.setlist_songs = () => ({ data: [], error: null });
    asked.length = 0;
    const full = fullStore();
    const real = window.localStorage.getItem.bind(window.localStorage);
    let fired = false;
    const spy = vi.spyOn(window.localStorage, 'getItem').mockImplementation((k: string) => {
      // The removal's own read (the setlist came back empty): newer songs come right then.
      if (!fired && k === key() && asked.some((q) => q.table === 'setlist_songs')) {
        fired = true;
        full.state.on = true;
        void savePackSongs({ userId: me, event: gig(), songs });
      }
      return real(k);
    });
    await refreshPack({ userId: me, event: gig() });
    await ticks();
    spy.mockRestore();
    full.spy.mockRestore();
    expect(fired).toBe(true);
    expect(await readPack(me, 'b1', 'e1')).not.toBeNull();
  });

  it('3a: a lost run\'s completion never takes a place newer than a reload made meanwhile', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    const g = gated();
    answers.song_personal_notes = () => g.gate.then(() => ({ data: [], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    await tick();
    await savePackSongs({ userId: me, event: gig(), songs: [songs[0], songs[1]] });
    const c = packOpenedEvent({ userId: me, event: gig(), songs: [songs[1]], livePackOn: true, fullDue: false, allowFiles: false });
    answers.song_personal_notes = () => ({ data: [], error: null });
    g.release();
    await Promise.all([a, c]);
    await ticks();
    expect((await readPack(me, 'b1', 'e1'))?.songs.map((s) => s.songId)).toEqual(['song2']);
  });

  it('3b: an older open\'s completion never puts back what a newer server read corrected', async () => {
    await refreshPack({ userId: me, event: gig(), songs: [{ ...songs[0], lyrics: 'old words' }] });
    const g = gated();
    const corrected = { ...row('ss1', 'song1', 'Paper Boats'), song: { ...row('ss1', 'song1', 'Paper Boats').song, lyrics: 'corrected words' } };
    answers.setlist_songs = () => g.gate.then(() => ({ data: [corrected], error: null })) as never;
    const o = packOpenedEvent({ userId: me, event: gig(), songs: [{ ...songs[0], lyrics: 'old words' }], livePackOn: true, fullDue: true, allowFiles: false });
    const r = refreshPack({ userId: me, event: gig(), reread: true });
    await ticks();
    g.release();
    await Promise.all([o, r]);
    await ticks();
    expect((await readPack(me, 'b1', 'e1'))?.songs[0].lyrics).toBe('corrected words');
  });

  it('4: a full open overtaken before its refresh started still completes the pack', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    const f9 = { id: 'f9', song_id: 'song1', name: 'new-chart.pdf', kind: 'pdf', ref: 'r9', size: 10 };
    answers.song_personal_files = () => ({ data: [{ ...f9 }], error: null });
    const a = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: true, allowFiles: true });
    const b = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: false, allowFiles: true });
    await Promise.all([a, b]);
    await ticks();
    expect((await readPack(me, 'b1', 'e1'))?.personal.song1?.files.map((f) => f.id)).toEqual(['f9']);
  });

  it('5: a download overtaken at its final check hands its caller the completed pack', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const k = gated();
    keyAnswer.gate = k.gate;
    const base = keyAnswer.asks;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    for (let i = 0; i < 20 && keyAnswer.asks < base + 1; i++) await tick();
    const c = gated();
    files.checkGate = c.gate;
    keyAnswer.gate = null;
    k.release();
    await ticks();
    const o = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: false, allowFiles: true });
    await ticks();
    files.checkGate = null;
    c.release();
    const [got] = await Promise.all([a, o]);
    expect(isPackReady(got)).toBe(true);
  });

  it('6: the old copies never move in over a pack that can\'t be read right then', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig(), songs: [songs[0], songs[1]] });
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify([songs[0]]));
    const real = window.localStorage.getItem.bind(window.localStorage);
    const spy = vi.spyOn(window.localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === key()) throw new Error('not readable');
      return real(k);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const events = [{ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1' }];
    await migrateLegacySetlists(me, events, new Map([['e1', gig()]]), true);
    spy.mockRestore();
    expect((await readPack(me, 'b1', 'e1'))?.songs).toHaveLength(2);
    expect(localStorage.getItem('bw-setlist-songs:s1')).not.toBeNull();
  });

  it('7: an old copy stays when the save asked for its event didn\'t store anything', async () => {
    const full = fullStore();
    full.state.on = true;
    await savePackSongs({ userId: me, event: gig(), songs });
    full.spy.mockRestore();
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify([songs[0]]));
    const events = [{ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1' }];
    await migrateLegacySetlists(me, events, new Map([['e1', gig()]]), true);
    expect(localStorage.getItem('bw-setlist-songs:s1') !== null || (await readPack(me, 'b1', 'e1')) !== null).toBe(true);
  });

  it('8: a forced prefetch queued before "Delete all" brings nothing back', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = one;
    const ev = (id: string, date: string) => ({ eventId: id, bandId: 'b1', date, eventType: 'gig', setlistId: 's1', row: gig({ id, event_date: date }) });
    const k = gated();
    keyAnswer.gate = k.gate;
    const base = keyAnswer.asks;
    const first = runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e1', inDays(1))], online: true });
    for (let i = 0; i < 50 && keyAnswer.asks < base + 1; i++) await tick();
    const queued = runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev('e2', inDays(2))], online: true, force: ['e2'] });
    await deleteAllPacks(me);
    keyAnswer.gate = null;
    k.release();
    await Promise.all([first, queued]);
    await ticks();
    expect(await listPacks(me)).toEqual([]);
  });

  it('9: a transfer still asking for its link when "Delete all" ends never starts', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const u = gated();
    files.urlGate = u.gate;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    await deleteAllPacks(me);
    files.urlGate = null;
    u.release();
    await a;
    await ticks();
    expect(files.downloads).toBe(0);
    expect(files.onDisk.size).toBe(0);
  });

  it('10: the yes taken back while a refresh reads my files: nothing comes down', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    const m = gated();
    answers.song_personal_files = () => m.gate.then(() => ({ data: [{ ...f1 }], error: null })) as never;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    writeChoice(me, { auto: false, events: [], wifiOnly: false });
    m.release();
    await a;
    await ticks();
    expect(files.downloads).toBe(0);
  });

  it('13: "Delete all" that can\'t list the packs removes no file and says so', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const spy = vi.spyOn(window.localStorage, 'key').mockImplementation(() => {
      throw new Error('storage not readable');
    });
    await expect(deleteAllPacks(me)).rejects.toThrow();
    spy.mockRestore();
    expect(files.gone.has(P1.path)).toBe(false);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });

  it('14: a refresh asked for during "Delete all" never keeps a file it removes', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    const del = deleteAllPacks(me);
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    await Promise.all([del, a]);
    await ticks();
    const p = await readPack(me, 'b1', 'e1');
    const local = p?.personal.song1?.files[0]?.local;
    if (local) expect(files.gone.has(local.path)).toBe(false);
    if (isPackReady(p)) expect(local).toBeTruthy();
  });
});

// Codex re-review 12-17 round 7 (rev2-livepack-REPORT.r7.md).
describe('round 7: storage failures, transfers under way, completions', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const ticks = async (n = 10) => {
    for (let i = 0; i < n; i++) await tick();
  };
  const gated = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    return { gate, release };
  };
  const P1 = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
  const f1 = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r1', size: 10 };
  const one = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
  const key = (e = 'e1') => packKey(me, 'b1', e);
  const legacyEvents = [{ eventId: 'e1', bandId: 'b1', date: inDays(3), eventType: 'gig', setlistId: 's1' }];
  beforeEach(async () => {
    resetFileRetries();
    await clearOfflineCache();
    files.removed.length = 0;
    keysForgot.length = 0;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1: a pack that won\'t go keeps the file it shares with one that went', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    await refreshPack({ userId: me, event: gig({ id: 'e2' }), withFiles: true });
    const real = window.localStorage.removeItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'removeItem').mockImplementation((k: string) => {
      if (k !== key('e2')) real(k);
    });
    await expect(deleteAllPacks(me)).rejects.toThrow();
    vi.restoreAllMocks();
    const p2 = await readPack(me, 'b1', 'e2');
    expect(isPackReady(p2)).toBe(true);
    expect(files.gone.has(P1.path)).toBe(false);
  });

  it('2: a transfer under way when "Delete all" runs: its file is gone when "Delete all" ends', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const t = gated();
    files.transferGate = t.gate;
    const a = refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    const del = deleteAllPacks(me);
    await ticks();
    t.release();
    await del;
    expect(files.onDisk.has(P1.path)).toBe(false);
    await a;
    await ticks();
    expect(files.onDisk.has(P1.path)).toBe(false);
  });

  it('4: a first read that fails never costs my notes and files', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    // My files can't be listed now, and the pack's first read fails once.
    answers.song_personal_files = () => ({ data: null, error: { message: 'offline' } });
    const real = window.localStorage.getItem.bind(window.localStorage);
    let failed = false;
    asked.length = 0;
    vi.spyOn(window.localStorage, 'getItem').mockImplementation((k: string) => {
      // Busy until the setlist has been asked for (the refresh's first read).
      if (k === key() && !asked.some((q) => q.table === 'setlist_songs')) {
        failed = true;
        throw new Error('busy');
      }
      return real(k);
    });
    await refreshPack({ userId: me, event: gig(), withFiles: true, reread: true });
    await ticks();
    vi.restoreAllMocks();
    expect(failed).toBe(true);
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.personal.song1?.files[0]?.local?.path).toBe(P1.path);
    expect(files.gone.has(P1.path)).toBe(false);
  });

  it('6: the old copy moves in over an expired pack of the last occurrence (never both lost)', async () => {
    await savePackSongs({ userId: me, event: gig({ event_date: inDays(-5) }), songs });
    resetLivePackMemory(); // the app starts again
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify([songs[0]]));
    await migrateLegacySetlists(me, legacyEvents, new Map([['e1', gig()]]), true);
    const p = await readPack(me, 'b1', 'e1');
    expect(p !== null || localStorage.getItem('bw-setlist-songs:s1') !== null).toBe(true);
    expect(p?.songs.map((x) => x.songId)).toEqual(['song1']);
  });

  it('6b: the old copy stays when the pack held is another setlist\'s', async () => {
    await savePackSongs({ userId: me, event: gig({ setlist_id: 's9' }), songs });
    resetLivePackMemory();
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify([songs[0]]));
    await migrateLegacySetlists(me, legacyEvents, new Map([['e1', gig()]]), true);
    expect(localStorage.getItem('bw-setlist-songs:s1')).not.toBeNull();
  });

  it('7: "Delete all" takes the old copies too (they never come back after a restart)', async () => {
    localStorage.setItem('bw-setlist-songs:s1', JSON.stringify([songs[0]]));
    await deleteAllPacks(me);
    expect(localStorage.getItem('bw-setlist-songs:s1')).toBeNull();
    resetLivePackMemory();
    await migrateLegacySetlists(me, legacyEvents, new Map([['e1', gig()]]), true);
    expect(await listPacks(me)).toEqual([]);
  });

  it('9: a removal that can\'t be checked still forgets the gig (a retry can\'t find it)', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig() });
    const real = window.localStorage.getItem.bind(window.localStorage);
    const realRemove = window.localStorage.removeItem.bind(window.localStorage);
    let removed = false;
    vi.spyOn(window.localStorage, 'removeItem').mockImplementation((k: string) => {
      if (k === key()) removed = true;
      realRemove(k);
    });
    vi.spyOn(window.localStorage, 'getItem').mockImplementation((k: string) => {
      if (removed && k === key()) throw new Error('busy');
      return real(k);
    });
    await expect(deleteAllPacks(me)).rejects.toThrow();
    vi.restoreAllMocks();
    expect(keysForgot).toContain('e1');
  });

  it('10: a completion that lost to a refresh already saved ready gets that pack, never a worse one', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    // My notes answer once more, then fail.
    let noteAsks = 0;
    answers.song_personal_notes = () => (++noteAsks > 1 ? { data: null, error: { message: 'offline' } } : { data: [], error: null });
    const o = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: true, allowFiles: false });
    const r = refreshPack({ userId: me, event: gig(), reread: true });
    const [, reread] = await Promise.all([o, r]);
    await ticks();
    expect(reread?.partial).toBeFalsy();
    expect((await readPack(me, 'b1', 'e1'))?.partial).toBeFalsy();
  });

  it('11: a full open that lost never rides on a server read that fails', async () => {
    answers.setlist_songs = one;
    await refreshPack({ userId: me, event: gig(), songs: [songs[0]] });
    // A note of mine added on another device.
    answers.song_personal_notes = () => ({
      data: [{ id: 'n1', song_id: 'song1', anchor: { type: 'song' }, body: 'breathe', created_at: '2026-12-17T10:00:00Z', updated_at: '2026-12-17T10:00:00Z' }],
      error: null,
    });
    const g = gated();
    answers.setlist_songs = () => g.gate.then(() => ({ data: null, error: { message: 'offline' } })) as never;
    const o1 = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: true, allowFiles: false });
    const o2 = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: false, allowFiles: false });
    const r = refreshPack({ userId: me, event: gig(), reread: true });
    await ticks();
    g.release();
    await Promise.all([o1, o2, r]);
    await ticks(20);
    const p = await readPack(me, 'b1', 'e1');
    expect(JSON.stringify(p?.personal.song1 ?? {})).toContain('breathe');
  });

  it('12: a transfer called off for a newer request leaves no wait for the one that took over', async () => {
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const u = gated();
    files.urlGate = u.gate;
    const a = refreshPack({ userId: me, event: gig(), songs: [songs[0], songs[1]], withFiles: true });
    await ticks();
    const b = refreshPack({ userId: me, event: gig(), songs: [songs[0]], withFiles: true });
    files.urlGate = null;
    u.release();
    await Promise.all([a, b]);
    await ticks();
    expect(files.downloads).toBe(1);
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });

  it('13: an automatic download whose yes went while the lineup was asked about: nothing comes down', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const g = gated();
    const events = answers.events;
    answers.events = (q) => g.gate.then(() => events(q)) as never;
    const ev = { eventId: 'e1', bandId: 'b1', date: inDays(1), eventType: 'gig', setlistId: 's1', row: gig({ event_date: inDays(1) }) };
    const run = runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev], online: true });
    await ticks();
    writeChoice(me, { auto: false, events: [], wifiOnly: false });
    g.release();
    await run;
    await ticks();
    expect(files.downloads).toBe(0);
  });

  it('13b: a download asked for with the yes, waiting its turn when the yes goes: nothing comes down', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    files.available = true;
    files.local = P1;
    const g = gated();
    answers.setlist_songs = () => g.gate.then(one) as never;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const a = refreshPack({ userId: me, event: gig() });
    const b = refreshPack({ userId: me, event: gig(), withFiles: true });
    await ticks();
    writeChoice(me, { auto: false, events: [], wifiOnly: false });
    g.release();
    await Promise.all([a, b]);
    await ticks();
    expect(files.downloads).toBe(0);
  });
});

// Codex re-review 12-17 round 8 (rev2-livepack-REPORT.r8.md), the owner's targeted round.
describe('round 8: real-use items', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const ticks = async (n = 10) => {
    for (let i = 0; i < n; i++) await tick();
  };
  const gated = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    return { gate, release };
  };
  const P1 = { path: 'live-pack/u1/f1-chart.pdf', directory: 'LIBRARY_NO_CLOUD' };
  const f1 = { id: 'f1', song_id: 'song1', name: 'chart.pdf', kind: 'pdf', ref: 'r1', size: 10 };
  const one = () => ({ data: [row('ss1', 'song1', 'Paper Boats')], error: null });
  beforeEach(async () => {
    resetFileRetries();
    await clearOfflineCache();
    files.removed.length = 0;
  });

  it('1: a file check that fails (not "missing") never removes the file or forgets it', async () => {
    files.available = true;
    files.removeIsReal = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
    files.unsure.add(P1.path);
    await refreshPack({ userId: me, event: gig(), withFiles: true, reread: true });
    await savePackSongs({ userId: me, event: gig(), songs: [songs[0]] });
    await ticks();
    expect(files.gone.has(P1.path)).toBe(false);
    expect(files.removed).not.toContain(P1.path);
    expect((await readPack(me, 'b1', 'e1'))?.personal.song1?.files[0]?.local?.path).toBe(P1.path);
    // Checked fine again: ready, with the same file.
    files.unsure.clear();
    await refreshPack({ userId: me, event: gig(), withFiles: true, reread: true });
    expect(isPackReady(await readPack(me, 'b1', 'e1'))).toBe(true);
  });

  it('2: a prefetch holding an older setlist never replaces (or removes) the one opened meanwhile', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    // On the server the event now uses s2 (one song); the prefetch still holds the row with s1, empty.
    answers.setlist_songs = (q) =>
      q.filters.some((f) => f[1] === 'setlist_id' && f[2] === 's2') ? { data: [row('ss2', 'song2', 'Harbor Lights')], error: null } : { data: [], error: null };
    const g = gated();
    const events = answers.events;
    answers.events = (q) => g.gate.then(() => events(q)) as never;
    const ev = { eventId: 'e1', bandId: 'b1', date: inDays(1), eventType: 'gig', setlistId: 's1', row: gig({ event_date: inDays(1) }) };
    const run = runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev], online: true });
    await ticks();
    // The person opens the gig, now on setlist s2; its completion is still reading my notes.
    const n = gated();
    answers.song_personal_notes = () => n.gate.then(() => ({ data: [], error: null })) as never;
    const o = packOpenedEvent({ userId: me, event: gig({ setlist_id: 's2', event_date: inDays(1) }), songs: [songs[1]], livePackOn: true, fullDue: true, allowFiles: false });
    await ticks();
    // The prefetch goes on meanwhile (the s2 pack is partial: not fresh).
    g.release();
    await ticks();
    n.release();
    await Promise.all([o, run]);
    await ticks();
    const p = await readPack(me, 'b1', 'e1');
    expect(p?.setlistId).toBe('s2');
    expect(p?.songs.map((x) => x.songId)).toEqual(['song2']);
  });

  it('3: an open whose yes goes before its completion starts: nothing comes down', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    files.available = true;
    files.local = P1;
    answers.setlist_songs = one;
    answers.song_personal_files = () => ({ data: [{ ...f1 }], error: null });
    const o = packOpenedEvent({ userId: me, event: gig(), songs: [songs[0]], livePackOn: true, fullDue: true, allowFiles: true });
    // Taken back while the open reads and saves the songs.
    writeChoice(me, { auto: false, events: [], wifiOnly: false });
    await o;
    await ticks();
    expect(files.downloads).toBe(0);
  });

  it('9: a push\'s reread still happens when an open with older songs (same setlist) came meanwhile', async () => {
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    const corrected = { ...row('ss1', 'song1', 'Paper Boats'), song: { ...row('ss1', 'song1', 'Paper Boats').song, lyrics: 'corrected words' } };
    answers.setlist_songs = () => ({ data: [corrected], error: null });
    const g = gated();
    const events = answers.events;
    answers.events = (q) => g.gate.then(() => events(q)) as never;
    const ev = { eventId: 'e1', bandId: 'b1', date: inDays(1), eventType: 'gig', setlistId: 's1', row: gig({ event_date: inDays(1) }) };
    const run = runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [ev], online: true, force: ['e1'] });
    await ticks();
    // An event read started before the push answers now, with the older words.
    await packOpenedEvent({ userId: me, event: gig({ event_date: inDays(1) }), songs: [{ ...songs[0], lyrics: 'old words' }], livePackOn: true, fullDue: false, allowFiles: false });
    g.release();
    await run;
    await ticks();
    expect((await readPack(me, 'b1', 'e1'))?.songs[0].lyrics).toBe('corrected words');
  });
});


describe('the gig’s setlist is swapped for another', () => {
  const shared = { path: 'live-packs/u1/f1', directory: 'LIBRARY_NO_CLOUD' };
  const note = { id: 'n1', song_id: 'song1', anchor: { kind: 'song' }, body: 'capo 2', updated_at: 't' };
  const chart = 'sb://song-files/b1/chart/one.pdf';
  const rows = (id: string, ...ids: string[]) => ids.map((s, i) => ({ ...row(`${id}-${i}`, s, s), song: { title: s, lyrics: 'la', updated_at: 't', ...(s === 'song1' ? { chart_url: chart } : {}) } }));
  const at = packFilePath(me, bandChartFile('song1', chart));
  const open = () => runLivePackPrefetch({ userId: me, bandIds: ['b1'], events: [], online: false });
  const kept = async () => {
    const p = await readPack(me, 'b1', 'e1');
    return { setlist: p?.setlistId, note: p?.personal.song1?.notes[0]?.body, file: p?.personal.song1?.files[0]?.local?.path, chart: p?.bandCharts?.song1?.local?.path, other: p?.personal.song2, ready: isPackReady(p) };
  };
  beforeEach(async () => {
    files.available = true;
    writeChoice(me, { auto: true, events: [], wifiOnly: false });
    answers.setlist_songs = (q) => ({ data: q.filters[0][2] === 's1' ? rows('a', 'song1', 'song2') : rows('b', 'song3', 'song1'), error: null });
    answers.song_personal_notes = () => ({ data: [note, { ...note, id: 'n2', song_id: 'song2' }], error: null });
    answers.song_personal_files = () => ({ data: [{ id: 'f1', song_id: 'song1', name: 'horns.pdf', kind: 'chart', ref: 'sb://personal-files/u1/f1' }], error: null });
    files.local = shared;
    await refreshPack({ userId: me, event: gig(), withFiles: true });
    // The band's chart lies at its own path (this double lands every file at one).
    const p = (await getOfflineItem<LivePack>(packKey(me, 'b1', 'e1')))!;
    p.bandCharts!.song1.local = { path: at, directory: 'LIBRARY_NO_CLOUD' };
    await setOfflineItem(packKey(me, 'b1', 'e1'), p);
    files.onDisk.add(at);
    expect(await kept()).toMatchObject({ setlist: 's1', note: 'capo 2', file: shared.path, chart: at, ready: true });
  });

  it('the app closed right after its words are saved: my notes, files and charts of the songs in both are here', async () => {
    // Closed while my notes are asked for: nothing of the rest is ever saved.
    answers.song_personal_notes = () => new Promise(() => {}) as never;
    void refreshPack({ userId: me, event: gig({ setlist_id: 's2' }), withFiles: true });
    await vi.waitFor(async () => expect((await kept()).setlist).toBe('s2'));
    resetLivePackMemory();
    await open();
    expect(await kept()).toEqual({ setlist: 's2', note: 'capo 2', file: shared.path, chart: at, other: undefined, ready: false });
    expect([...files.onDisk].sort()).toEqual([shared.path, at].sort());
  });
  it('the signal goes after the songs are read: the same', async () => {
    answers.song_personal_notes = () => ({ data: null, error: new Error('Failed to fetch') });
    await refreshPack({ userId: me, event: gig({ setlist_id: 's2' }), withFiles: true });
    resetLivePackMemory();
    await open();
    expect(await kept()).toMatchObject({ setlist: 's2', note: 'capo 2', file: shared.path, chart: at, ready: false });
  });
});
