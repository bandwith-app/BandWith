import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installIdbStub } from './idbStub';

// A band I left: what this device kept of it goes, and nothing else ever does.
const ME = 'aaaaaaaa-0000-4000-8000-000000000001';
const [VELVET, OWLS, SPACE, GUEST] = [11, 12, 13, 14].map((n) => `bbbbbbbb-0000-4000-8000-0000000000${n}`);
const h = vi.hoisted(() => ({
  who: '' as string | null,
  members: [] as string[],
  me: true,
  fails: null as null | 'members' | 'me' | 'space' | 'songs' | 'chats',
  /** The chats the server gives me. */
  chats: [] as string[],
  songs: [] as { id: string; band_id: string; audio_url: string }[],
  short: 0,
  coming: false,
  stopped: [] as string[],
  space: null as string | null,
  asked: 0,
  audio: new Set<string>(),
  /** Here, but half of it (what 1.1.0 left). */
  cut: new Set<string>(),
  stays: null as string | null,
  packs: [] as string[],
  onRemove: null as null | ((ref: string) => void),
  onPage: null as null | (() => void),
}));
vi.mock('../../supabase', () => {
  const error = { message: 'TypeError: Failed to fetch' };
  const chain = (table: string) => {
    let [places, after] = [[] as string[], ''];
    const answer = () => {
      h.asked++;
      if (table === 'songs') {
        // Two at a time, by id, as the server gives them.
        const rows = h.songs.filter((s) => places.includes(s.band_id) && s.id > after).sort((a, b) => (a.id < b.id ? -1 : 1));
        const page = h.fails === 'songs' ? { data: null, error, count: null } : { data: rows.slice(0, 2), error: null, count: rows.length + h.short };
        h.onPage?.();
        return page;
      }
      if (table === 'chats') return h.fails === 'chats' ? { data: null, error } : { data: h.chats.filter((id) => places.includes(id)).map((id) => ({ id })), error: null };
      if (table === 'band_members') return h.fails === 'members' ? { data: null, error } : { data: h.members.map((band_id) => ({ band_id })), error: null };
      return h.fails === 'me' ? { data: null, error } : { data: h.me ? { id: 'aaaaaaaa-0000-4000-8000-000000000001' } : null, error: null };
    };
    const c = { select: () => c, eq: () => c, not: () => c, order: () => c, in: (_: string, v: string[]) => ((places = v), c), gt: (_: string, v: string) => ((after = v), c), limit: () => c, maybeSingle: async () => answer(), then: (r: (v: unknown) => void) => r(answer()) };
    return c;
  };
  return { isDemoMode: false, supabase: { from: chain } };
});
vi.mock('../../sessionUser', () => ({ sessionUserId: async () => h.who }));
vi.mock('../../services/mySongs', () => ({ getMySpace: async () => (h.fails === 'space' ? { data: null, error: new Error('no answer') } : { data: h.space ? { id: h.space } : null, error: null }) }));
vi.mock('../../regiaAudio', () => ({
  cachedAudio: async (refs: string[]) => new Set(refs.filter((r) => h.audio.has(r) && !h.cut.has(r))),
  audioHere: async (refs: string[]) => new Set(refs.filter((r) => h.audio.has(r))),
  removeSavedAudio: async (ref: string) => ref !== h.stays && (h.onRemove?.(ref), h.audio.delete(ref), true),
  audioBandsNow: () => undefined,
  stopAudioOf: (bands: Iterable<string>) => (h.stopped.push(...bands), !h.coming),
  audioEnds: async () => h.coming,
}));
vi.mock('../../livePackStore', () => ({ isPackKey: (k: string) => k.includes(':live_pack:'), dropPacksOf: async (_u: string, bands: string[]) => void h.packs.push(...bands) }));
vi.mock('../../score/store', async () => {
  const { listOfflineKeys, removeOfflineItem } = await import('../storage');
  return {
    dropScoresOf: async (u: string, bands: string[]) => {
      for (const b of bands) for (const k of await listOfflineKeys(`bw:${u}:${b}:score`)) await removeOfflineItem(k);
    },
  };
});

const data = installIdbStub();
import { getCacheKey, syncCachedRoles } from '../storage';
import { changeReplacedAudio, noteAudioBand, replacedAudio, savedAudioBands } from '../../savedAudioBands';
import { SAVED_AUDIO_CHANGED } from '../../savedAudioEvent';
import { holdKeepAwake } from '../../keepAwake';
import { bandsMissing, clearLeftBands, noteLent } from '../leftBands';

const key = (scope: string, what: string) => getCacheKey(ME, scope, what);
const kept = () => [...data.keys()].filter((k) => k.startsWith(`bw:${ME}:`) && !/:(cache_roles|saved_audio_bands|left_bands|replaced_audio|audio_bands_noted|my_space)$/.test(k)).sort();
const ref = (band: string, name: string) => `sb://song-files/${band}/audio/${name}.mp3`;
const song = (band: string, name: string, audio_url: string | null = ref(band, name)) => ({ id: name, band_id: band, title: name, audio_url });
const has = (band_id: string, audio_url: string) => ({ id: `${band_id}-${audio_url}`, band_id, audio_url });
/** As BandContext does each time my bands are read. */
const read = async (bands: string[], roles: Record<string, string> = Object.fromEntries(bands.map((b) => [b, 'member']))) => {
  const missing = await bandsMissing(ME, bands);
  await syncCachedRoles(ME, roles);
  return clearLeftBands(ME, missing);
};

/** A moment after what was in the way has ended. */
const quiet = () => vi.advanceTimersByTimeAsync(5000);
afterEach(async () => {
  Object.assign(h, { who: null, coming: false });
  await quiet(); // nothing is left waiting for the next one
  vi.useRealTimers();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true, advanceTimeDelta: 5 });
  data.clear();
  localStorage.clear();
  localStorage.setItem('bw-device-account', ME);
  Object.assign(h, { who: ME, members: [VELVET, OWLS], me: true, fails: null, chats: [], space: SPACE, asked: 0, stays: null, packs: [], short: 0, coming: false, stopped: [], onRemove: null, onPage: null, cut: new Set(), songs: [has(VELVET, ref(VELVET, 'one')), has(OWLS, ref(OWLS, 'two')), has(SPACE, ref(SPACE, 'mine'))], audio: new Set([ref(VELVET, 'one'), ref(OWLS, 'two'), ref(SPACE, 'mine')]) });
  data.set(key('global', 'cache_roles'), { [VELVET]: 'member', [OWLS]: 'member' });
  data.set(key('global', 'my_space'), SPACE);
  data.set(key(VELVET, 'repertoire'), { songs: [song(VELVET, 'one')], setlists: [], savedAt: 1 });
  data.set(key(OWLS, 'repertoire'), { songs: [song(OWLS, 'two')], setlists: [], savedAt: 1 });
  data.set(key(SPACE, 'repertoire'), { songs: [song(SPACE, 'mine')], setlists: [], savedAt: 1 });
  data.set(key(VELVET, 'band_files'), [{ id: 'f' }]);
  data.set(key(VELVET, 'score:one'), { songId: 'one' });
  data.set(key('global', 'setlist_a'), { id: 'a', band_id: VELVET });
  data.set(key('global', 'setlist_b'), { id: 'b', band_id: OWLS });
});
const others = () => [key(OWLS, 'repertoire'), key(SPACE, 'repertoire'), key('global', 'setlist_b')].sort();

describe('a band I am no longer in', () => {
  it('its recordings, files, scores, setlists and repertoire go; the other band and My songs stay', async () => {
    h.members = [OWLS];
    expect(await read([OWLS])).toEqual([VELVET]);
    expect(kept()).toEqual(others());
    expect([...h.audio]).toEqual([ref(OWLS, 'two'), ref(SPACE, 'mine')]);
    expect(h.packs).toEqual([VELVET]);
    h.asked = 0;
    await read([OWLS]);
    expect(h.asked).toBe(0); // nothing left to ask about
  });
  it('a recording that is cut goes too, though it isn’t ready to play', async () => {
    h.cut.add(ref(VELVET, 'one'));
    h.members = [OWLS];
    await read([OWLS]);
    expect([...h.audio]).toEqual([ref(OWLS, 'two'), ref(SPACE, 'mine')]);
  });
  it('my last band: no bands at all is believed only beside my own profile', async () => {
    h.members = [];
    h.me = false; // signed out on the server's side: it answers nothing, with no error
    expect(await read([])).toEqual([]);
    expect(h.audio.size).toBe(3);
    h.me = true;
    expect((await read([])).sort()).toEqual([VELVET, OWLS].sort());
    expect([...h.audio]).toEqual([ref(SPACE, 'mine')]);
    expect(kept()).toEqual([key(SPACE, 'repertoire')]);
  });
  it.each(['members', 'me', 'space', 'songs'] as const)('never on an answer that failed (%s), and it goes the next time', async (what) => {
    h.members = [OWLS];
    h.fails = what;
    expect(await read([OWLS])).toEqual([]);
    expect(h.audio.size).toBe(3);
    expect(data.has(key(VELVET, 'repertoire'))).toBe(true);
    h.fails = null;
    expect(await read([OWLS])).toEqual([VELVET]);
    expect(h.audio.has(ref(VELVET, 'one'))).toBe(false);
  });
  it('never on a list of bands that came back empty or short: the server still has me in it', async () => {
    expect(await read([], { [VELVET]: 'member', [OWLS]: 'member' })).toEqual([]);
    expect(await read([OWLS])).toEqual([]);
    expect(h.audio.size).toBe(3);
    expect(data.has(key(VELVET, 'repertoire'))).toBe(true);
  });
  it('never by opening another band: nothing is even asked', async () => {
    await read([VELVET, OWLS]);
    await read([OWLS, VELVET]);
    expect(h.asked).toBe(0);
    expect(h.audio.size).toBe(3);
  });
  it('a link two of my bands, or a song of mine, use: only what the server says now counts, not what is kept here', async () => {
    const [shared, mineToo, only] = ['https://example.com/shared.mp3', 'https://example.com/mine.mp3', 'https://example.com/only.mp3'];
    for (const r of [shared, mineToo, only]) h.audio.add(r);
    // Night Owls' and my own repertoire aren't kept on this device: nothing here says they use them too.
    data.set(key(VELVET, 'repertoire'), { songs: [song(VELVET, 's', shared), song(VELVET, 'm', mineToo), song(VELVET, 'o', only)], setlists: [], savedAt: 1 });
    data.delete(key(OWLS, 'repertoire'));
    data.delete(key(SPACE, 'repertoire'));
    h.songs.push(has(OWLS, shared), has(SPACE, mineToo), has(VELVET, only));
    h.members = [OWLS];
    h.short = 1; // fewer songs came than it says there are: not all of them read
    expect(await read([OWLS])).toEqual([]);
    expect(h.audio.has(only)).toBe(true);
    h.short = 0;
    expect(await read([OWLS])).toEqual([VELVET]);
    expect([shared, mineToo, only].map((r) => h.audio.has(r))).toEqual([true, true, false]);
    expect(await savedAudioBands(ME)).toMatchObject({ [shared]: [OWLS], [mineToo]: [SPACE] });
    // Out of the second one as well: now nobody of mine has it.
    h.members = [];
    await read([]);
    expect([shared, mineToo].map((r) => h.audio.has(r))).toEqual([false, true]);
  });
  it('a link also of a band this knows nothing about, and a file in the folder of one still mine: they stay', async () => {
    const link = 'https://example.com/dep.mp3';
    h.audio.add(link);
    await noteAudioBand(ME, link, VELVET);
    await noteAudioBand(ME, link, GUEST);
    await noteAudioBand(ME, ref(OWLS, 'two'), VELVET);
    h.songs = h.songs.filter((s) => s.band_id !== OWLS);
    h.members = [OWLS];
    await read([OWLS]);
    expect([h.audio.has(link), h.audio.has(ref(OWLS, 'two'))]).toEqual([true, true]);
  });
  it('never during Live, a recording or a song’s page, nor while another recording comes down: it waits', async () => {
    h.members = [OWLS];
    const release = holdKeepAwake();
    expect(await read([OWLS])).toEqual([]);
    release();
    h.coming = true;
    expect(await read([OWLS])).toEqual([]);
    expect(h.stopped).toContain(VELVET); // one only for the band left stops
    expect([h.audio.size, h.packs.length, data.has(key(VELVET, 'repertoire'))]).toEqual([3, 0, true]);
    h.coming = false;
    // Live opens half way through: the rest waits too.
    h.audio.add(ref(VELVET, 'more'));
    await noteAudioBand(ME, ref(VELVET, 'more'), VELVET);
    let live = () => {};
    h.onRemove = () => (live = holdKeepAwake());
    expect(await read([OWLS])).toEqual([]);
    expect([h.audio.size, data.has(key(VELVET, 'repertoire'))]).toEqual([3, true]);
    h.onRemove = null;
    live();
    expect(await read([OWLS])).toEqual([VELVET]);
    expect(h.audio.size).toBe(2);
  });
  it('put off, it is done when that ends, without my bands being read again', async () => {
    h.members = [OWLS];
    const release = holdKeepAwake();
    await read([OWLS]);
    await quiet();
    expect(h.audio.has(ref(VELVET, 'one'))).toBe(true);
    h.coming = true;
    release();
    await quiet();
    expect(h.audio.has(ref(VELVET, 'one'))).toBe(true);
    h.coming = false;
    await quiet();
    expect([h.audio.has(ref(VELVET, 'one')), data.has(key(VELVET, 'repertoire')), data.has(key('global', 'left_bands'))]).toEqual([false, false, false]);
    // From one song to the next in Live there is a moment with nobody holding: not then.
    data.set(key('global', 'left_bands'), [VELVET]);
    const [first, second] = [holdKeepAwake(), () => holdKeepAwake()];
    await clearLeftBands(ME, []);
    first();
    await vi.advanceTimersByTimeAsync(300);
    const live = second();
    await quiet();
    expect(data.has(key('global', 'left_bands'))).toBe(true);
    live();
    await quiet();
    expect(data.has(key('global', 'left_bands'))).toBe(false);
  });
  it('a band that waits is not forgotten by a clean-up for something else, and goes with it', async () => {
    h.members = [OWLS];
    const release = holdKeepAwake();
    await read([OWLS]);
    h.members = []; // the server doesn't answer for me yet
    h.me = false;
    release();
    await clearLeftBands(ME, []);
    expect(data.get(key('global', 'left_bands'))).toEqual([VELVET]);
    Object.assign(h, { me: true, members: [OWLS] });
    expect(await clearLeftBands(ME, [])).toEqual([VELVET]);
    expect([h.audio.has(ref(VELVET, 'one')), data.has(key('global', 'left_bands'))]).toEqual([false, false]);
  });
  it('a song deleted while the songs are read, page by page, hides nobody else’s link', async () => {
    const link = 'https://example.com/z.mp3';
    h.audio.add(link);
    data.set(key(VELVET, 'repertoire'), { songs: [song(VELVET, 's', link)], setlists: [], savedAt: 1 });
    h.songs = [has(OWLS, 'https://example.com/a.mp3'), has(OWLS, 'https://example.com/b.mp3'), has(OWLS, link), has(OWLS, 'https://example.com/zz.mp3')];
    h.onPage = () => {
      h.onPage = null;
      h.songs.shift();
    };
    h.members = [OWLS];
    await read([OWLS]);
    expect(h.audio.has(link)).toBe(true);
  });
  it('a link I added with no signal and not sent yet, or turned down, is one I use', async () => {
    const [waits, refused, only] = ['waits', 'refused', 'only'].map((n) => `https://example.com/${n}.mp3`);
    for (const r of [waits, refused, only]) h.audio.add(r);
    data.set(key(VELVET, 'repertoire'), { songs: [song(VELVET, 'a', waits), song(VELVET, 'b', refused), song(VELVET, 'c', only)], setlists: [], savedAt: 1 });
    data.set(`bw:offline_queue:${ME}`, [{ id: 'm', type: 'edit_song', payload: { songId: 'x', draft: { audio: waits } } }]);
    localStorage.setItem(`bw:live_refused:actions:${ME}`, JSON.stringify([{ mutation: { payload: { row: { audio_url: refused } } } }]));
    h.members = [OWLS];
    await read([OWLS]);
    expect([waits, refused, only].map((r) => h.audio.has(r))).toEqual([true, true, false]);
  });
  it('saved by an app before this one, then a change of role took the copies: it still goes with the band', async () => {
    await read([VELVET, OWLS], { [VELVET]: 'member', [OWLS]: 'admin' });
    expect(data.has(key(VELVET, 'repertoire'))).toBe(false);
    h.members = [OWLS];
    await read([OWLS], { [OWLS]: 'admin' });
    expect([h.audio.has(ref(VELVET, 'one')), h.audio.has(ref(OWLS, 'two'))]).toEqual([false, true]);
  });
  it('someone else signs in half way through: it stops there', async () => {
    h.audio.add(ref(VELVET, 'more'));
    await noteAudioBand(ME, ref(VELVET, 'more'), VELVET);
    h.members = [OWLS];
    h.onRemove = () => (h.who = 'someone else');
    expect(await read([OWLS])).toEqual([]);
    expect([h.audio.size, data.has(key(VELVET, 'repertoire'))]).toEqual([3, true]);
  });
  it('the copies that hold several bands lose the left one’s rows only', async () => {
    const [gone, stays] = [{ id: 'e1', band_id: VELVET }, { id: 'e2', band_id: OWLS }];
    data.set(key('global', 'events_fallback_{}'), [gone, stays]);
    data.set(key('global', 'event_detail_e1'), gone);
    data.set(key('global', 'event_detail_e2'), stays);
    data.set(key('all', 'events_{}'), [gone, stays]);
    data.set(key('global', 'dashboard_data_fallback'), { bandId: VELVET, upcomingEvents: [gone] });
    data.set(key('global', 'event_members_map'), { e1: [{ name: 'Jonah', fee: 200 }], e2: [{ name: 'Priya' }] });
    data.set(key('global', 'kept:sub-gigs'), { v: { bands: [{ band_name: 'Velvet Static' }], gigs: [] }, at: 1 });
    data.set(key('global', 'kept:notifications'), { v: [{ id: 'n', band_id: OWLS }, { id: 'o', band_id: VELVET }], at: 1 });
    data.set(key('global', 'kept:chat:c1'), { v: [{ id: 'm' }], at: 1 }); // doesn't say whose
    data.set(key(OWLS, 'kept:members'), { v: [], at: 1 });
    data.set(key(VELVET, 'kept:members'), { v: [], at: 1 });
    h.members = [OWLS];
    await read([OWLS]);
    const at = (what: string) => data.get(key('global', what));
    expect(at('events_fallback_{}')).toEqual([stays]);
    expect([at('event_detail_e1'), at('dashboard_data_fallback'), at('kept:chat:c1')]).toEqual([undefined, undefined, undefined]);
    expect(at('event_detail_e2')).toEqual(stays);
    expect(data.get(key('all', 'events_{}'))).toEqual([stays]);
    expect(at('event_members_map')).toEqual({ e2: [{ name: 'Priya' }] });
    expect(at('kept:sub-gigs')).toBeTruthy();
    expect(at('kept:notifications')).toEqual({ v: [{ id: 'n', band_id: OWLS }], at: 1 });
    expect([data.has(key(OWLS, 'kept:members')), data.has(key(VELVET, 'kept:members'))]).toEqual([true, false]);
  });
  it('its chats’ messages go, whatever is written in them; another band’s stay; back in it later, nothing old is there and the new stays', async () => {
    const list = [{ id: 'cv', type: 'band', band_id: VELVET }, { id: 'ev', type: 'event', band_id: null }, { id: 'co', type: 'band', band_id: OWLS }];
    const line = (chat_id: string, over = {}) => ({ id: `m-${chat_id}`, chat_id, sender_id: 'u2', content: 'Load-in at 5', ...over });
    data.set(key('global', 'chats_list'), list);
    // A link to something of another band in it doesn't make the chat that band's.
    data.set(key('global', 'kept:chat:cv'), { v: [line('cv', { metadata: { bandId: OWLS } })], at: 1 });
    data.set(key('global', 'kept:chat:ev'), { v: [line('ev')], at: 1 });
    data.set(key('global', 'kept:chat:co'), { v: [line('co')], at: 1 });
    data.set(key('global', 'kept:blocked'), { v: ['u9'], at: 1 });
    const chats = () => ['cv', 'ev', 'co'].filter((c) => data.has(key('global', `kept:chat:${c}`)));
    h.members = [OWLS];
    expect(await read([OWLS])).toEqual([VELVET]);
    expect(chats()).toEqual(['co']);
    expect(data.get(key('global', 'chats_list'))).toEqual([list[1], list[2]]);
    expect(data.has(key('global', 'kept:blocked'))).toBe(true);
    h.members = [VELVET, OWLS];
    await read([VELVET, OWLS]);
    expect(chats()).toEqual(['co']);
    data.set(key('global', 'chats_list'), list);
    data.set(key('global', 'kept:chat:cv'), { v: [line('cv')], at: 2 });
    await read([VELVET, OWLS]);
    expect(await clearLeftBands(ME, [])).toEqual([]);
    expect(chats()).toEqual(['cv', 'co']);
  });
  it('a direct chat of no band that is still mine keeps its messages; one the server no longer gives me doesn’t', async () => {
    const kept = (id: string) => key('global', `kept:chat:${id}`);
    data.set(key('global', 'chats_list'), [{ id: 'd1', type: 'direct', band_id: null }, { id: 'd2', type: 'direct', band_id: null }, { id: 'ev', type: 'event', band_id: null }]);
    for (const id of ['d1', 'd2', 'ev']) data.set(kept(id), { v: [{ id: 'm', chat_id: id }], at: 1 });
    h.chats = ['d1', 'ev'];
    h.members = [OWLS];
    // No answer about them: nothing is guessed, and it waits.
    h.fails = 'chats';
    expect(await read([OWLS])).toEqual([]);
    expect(['d1', 'd2', 'ev'].filter((id) => data.has(kept(id)))).toEqual(['d1', 'd2', 'ev']);
    h.fails = null;
    expect(await clearLeftBands(ME, [])).toEqual([VELVET]);
    expect(['d1', 'd2', 'ev'].filter((id) => data.has(kept(id)))).toEqual(['d1']);
  });
  it('a short list alone takes nothing off, pages’ copies included', async () => {
    data.set(key(VELVET, 'kept:members'), { v: [], at: 1 });
    data.set(key('global', 'kept:chat:c1'), { v: [], at: 1 });
    await read([OWLS]);
    expect([data.has(key(VELVET, 'kept:members')), data.has(key('global', 'kept:chat:c1'))]).toEqual([true, true]);
  });
  it('a recording a band lent my song goes, also when I deleted my copy first', async () => {
    const [lent, before] = [ref(VELVET, 'lent'), ref(VELVET, 'copy-gone')];
    h.audio.add(lent).add(before);
    data.set(key(SPACE, 'song_links'), [{ id: 'l', band_id: VELVET, song_id: 'mine', files: { audio_url: lent } }]);
    await noteAudioBand(ME, before, VELVET); // saved from my copy's page, as the page notes it
    data.set(key(VELVET, 'repertoire'), { songs: [], setlists: [], savedAt: 2 });
    h.members = [OWLS];
    await read([OWLS]);
    expect([...h.audio].sort()).toEqual([ref(OWLS, 'two'), ref(SPACE, 'mine'), ref(VELVET, 'one')].sort());
  });
  it('a role changed in the same moment: the copies are cleared first, the recordings still found', async () => {
    h.members = [OWLS];
    await read([OWLS], { [OWLS]: 'admin' });
    expect(h.audio.has(ref(VELVET, 'one'))).toBe(false);
    expect(h.audio.has(ref(OWLS, 'two'))).toBe(true);
  });
  it('never what I changed and hasn’t been sent, nor what is in the not-saved list', async () => {
    const waiting = [`bw:offline_queue:${ME}`, `bw:live_outbox:${ME}`, `bw:rehearsal_notes_outbox:${ME}`, `bw:live_refused:${ME}`, `bw:chat_outbox:${ME}`];
    for (const k of waiting) data.set(k, [{ id: 'w', payload: { band_id: VELVET } }]);
    h.members = [OWLS];
    await read([OWLS]);
    expect(waiting.filter((k) => data.has(k))).toEqual(waiting);
  });
  it('a gig I sit in on, for a band never mine, stays', async () => {
    data.set(key(GUEST, 'gig-kit:e1'), { kits: [] });
    h.audio.add(ref(GUEST, 'dep'));
    await noteAudioBand(ME, ref(GUEST, 'dep'), GUEST);
    h.members = [OWLS];
    await read([OWLS]);
    expect(data.has(key(GUEST, 'gig-kit:e1'))).toBe(true);
    expect(h.audio.has(ref(GUEST, 'dep'))).toBe(true);
  });
  it('a file that wouldn’t go is tried again; someone else signed in meanwhile: nothing', async () => {
    h.members = [OWLS];
    h.stays = ref(VELVET, 'one');
    await read([OWLS]);
    expect(h.audio.has(ref(VELVET, 'one'))).toBe(true);
    h.stays = null;
    h.who = 'someone else';
    await read([OWLS]);
    expect(h.audio.has(ref(VELVET, 'one'))).toBe(true);
    h.who = ME;
    await read([OWLS]);
    expect(h.audio.has(ref(VELVET, 'one'))).toBe(false);
  });
});

describe('a recording lent to a song of mine', () => {
  const link = (audio_url: string | null, over: object = {}) => ({ id: 'l', band_id: VELVET, song_id: 'mine', source_song_id: 'theirs', member: true, files: { audio_url }, ...over }) as never;
  const other = (audio_url: string | null) => link(audio_url, { id: 'l2', song_id: 'mine2', source_song_id: 'theirs2' });
  const [was, is] = [ref(VELVET, 'was'), ref(VELVET, 'is')];
  beforeEach(() => void h.audio.add(was));
  const again = async (before: never[], now: never[]) => {
    const some = await noteLent(ME, before, now);
    data.set(key(SPACE, 'song_links'), now); // as keepLinks does
    if (some) await clearLeftBands(ME, []);
    return some;
  };
  it('replaced by the band: the old file stays until the new one is here, then goes by itself', async () => {
    expect(await again([link(was)], [link(is)])).toBe(true);
    expect(h.audio.has(was)).toBe(true);
    await read([VELVET, OWLS]);
    expect(h.audio.has(was)).toBe(true);
    h.audio.add(is);
    window.dispatchEvent(new Event(SAVED_AUDIO_CHANGED));
    await quiet();
    expect([h.audio.has(was), h.audio.has(is)]).toEqual([false, true]);
    expect(await replacedAudio(ME)).toEqual({});
    expect(await again([link(is)], [link(is)])).toBe(false);
  });
  it('replaced twice: the one here stands in for the last; back to the first, it is simply the recording', async () => {
    const third = ref(VELVET, 'third');
    await again([link(was)], [link(is)]);
    await again([link(is)], [link(third)]);
    expect(await replacedAudio(ME)).toEqual({ l: { songs: ['mine', 'theirs'], was: [was], is: third } }); // `is` was never here, and nothing asks for it
    await again([link(third)], [link(was)]);
    expect(await replacedAudio(ME)).toEqual({});
    expect(h.audio.has(was)).toBe(true);
  });
  it('a recording moved from one song to another: never the other song’s previous one, whatever the order they are read in', async () => {
    const third = ref(VELVET, 'third');
    await again([link(was), other(is)], [link(is), other(third)]);
    const own = { l: { songs: ['mine', 'theirs'], was: [was], is } };
    expect(await replacedAudio(ME)).toEqual(own);
    await changeReplacedAudio(ME, (all) => Object.keys(all).forEach((k) => delete all[k]));
    await again([link(was), other(is)], [link(is), other(is)]);
    await again([link(is), other(is)], [link(is), other(third)]);
    expect(await replacedAudio(ME)).toEqual(own);
  });
  it('another song’s file attached by mistake, then put right: only its own earlier one is its previous, and the other song keeps its file', async () => {
    const [one, two] = [ref(VELVET, 'one-more'), 'https://drive.example.com/rehearsal'];
    h.audio.add(one);
    await again([link(one), other(two)], [link(two), other(two)]);
    await again([link(two), other(two)], [link(is), other(two)]);
    expect((await replacedAudio(ME)).l).toMatchObject({ was: [one], is });
    h.audio.add(two).add(is);
    h.songs.push(has(VELVET, two));
    await clearLeftBands(ME, []);
    expect(h.audio.has(two)).toBe(true);
  });
  it('a backing track beside the recording (335): added or turned it replaces nothing; replaced, only its own is the previous one', async () => {
    const [track, track2] = ['t1', 't2'].map((n) => `sb://song-files/${VELVET}/track/${n}.wav`);
    const two = (front: string, other: string | null, backing = false) => link(null, { files: { audio_url: front, other_audio_url: other, backing_track: backing } });
    h.audio.add(was).add(track);
    expect(await again([link(was)], [two(was, track)])).toBe(false);
    expect(await again([two(was, track)], [two(track, was, true)])).toBe(false);
    expect(await replacedAudio(ME)).toEqual({});
    expect([was, track].map((r) => h.audio.has(r))).toEqual([true, true]);
    expect(await again([two(track, was, true)], [two(track2, was, true)])).toBe(true);
    expect(await replacedAudio(ME)).toEqual({ 'l:track': { songs: ['mine', 'theirs'], was: [track], is: track2 } });
    await again([two(track2, was, true)], [two(track2, is, true)]);
    expect(Object.keys(await replacedAudio(ME)).sort()).toEqual(['l', 'l:track']);
  });
  it('the new one here, the old one gone: known for as long as a gig pack still asks for the old one', async () => {
    const pack = key(VELVET, 'live_pack:e1');
    data.set(pack, { songs: [{ id: 'r', songId: 'theirs', audio: was }] });
    await again([link(was)], [link(is)]);
    h.audio.add(is);
    await clearLeftBands(ME, []);
    expect(h.audio.has(was)).toBe(false);
    expect(await replacedAudio(ME)).toEqual({ l: { songs: ['mine', 'theirs'], was: [was], is } });
    data.set(pack, { songs: [{ id: 'r', songId: 'theirs', audio: is }] });
    await clearLeftBands(ME, []);
    expect(await replacedAudio(ME)).toEqual({});
  });
  it('replaced, and then I delete my song: nothing kept here plays it any more, it goes', async () => {
    await again([link(was)], [link(is)]);
    data.set(key(SPACE, 'song_links'), []);
    await read([VELVET, OWLS]);
    expect(h.audio.has(was)).toBe(false);
  });
  it('replaced, and then I am out of the band: it goes with the band, new one here or not', async () => {
    await again([link(was)], [link(is)]);
    h.members = [OWLS];
    await read([OWLS]);
    expect(h.audio.has(was)).toBe(false);
  });
  it.each([
    ['my copy was deleted', [] as never[]],
    ['the band took it off', [link(null)]],
    ['I am out of the band', [link(null, { member: false, files: null })]],
  ])('%s: it isn’t a new one, the file stays', async (_n, now) => {
    expect(await again([link(was)], now)).toBe(false);
    expect(h.audio.has(was)).toBe(true);
    expect((await savedAudioBands(ME))[was]).toEqual([VELVET]); // and it goes with the band, later
    h.members = [OWLS];
    await read([OWLS]);
    expect(h.audio.has(was)).toBe(false);
  });
  it('still played somewhere of mine, or by a band in Live now: it stays', async () => {
    h.audio.add(is);
    h.songs.push(has(OWLS, was));
    await again([link(was)], [link(is)]);
    expect(h.audio.has(was)).toBe(true);
    h.songs.pop();
    const release = holdKeepAwake();
    await again([link(was)], [link(is)]);
    expect(h.audio.has(was)).toBe(true);
    release();
    await quiet();
    expect(h.audio.has(was)).toBe(false);
  });
});
