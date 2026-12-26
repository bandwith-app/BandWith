import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installIdbStub } from './idbStub';

// A band I left: what this device kept of it goes, and nothing else ever does.
const ME = 'aaaaaaaa-0000-4000-8000-000000000001';
const [VELVET, OWLS, SPACE, GUEST] = [11, 12, 13, 14].map((n) => `bbbbbbbb-0000-4000-8000-0000000000${n}`);
const h = vi.hoisted(() => ({
  who: '' as string | null,
  members: [] as string[],
  me: true,
  fails: null as null | 'members' | 'me' | 'space',
  space: null as string | null,
  asked: 0,
  audio: new Set<string>(),
  stays: null as string | null,
  packs: [] as string[],
}));
vi.mock('../../supabase', () => {
  const error = { message: 'TypeError: Failed to fetch' };
  const chain = (table: string) => {
    const answer = () => {
      h.asked++;
      if (table === 'band_members') return h.fails === 'members' ? { data: null, error } : { data: h.members.map((band_id) => ({ band_id })), error: null };
      return h.fails === 'me' ? { data: null, error } : { data: h.me ? { id: 'aaaaaaaa-0000-4000-8000-000000000001' } : null, error: null };
    };
    const c = { select: () => c, eq: () => c, maybeSingle: async () => answer(), then: (r: (v: unknown) => void) => r(answer()) };
    return c;
  };
  return { isDemoMode: false, supabase: { from: chain } };
});
vi.mock('../../sessionUser', () => ({ sessionUserId: async () => h.who }));
vi.mock('../../services/mySongs', () => ({ getMySpace: async () => (h.fails === 'space' ? { data: null, error: new Error('no answer') } : { data: h.space ? { id: h.space } : null, error: null }) }));
vi.mock('../../regiaAudio', () => ({
  cachedAudio: async (refs: string[]) => new Set(refs.filter((r) => h.audio.has(r))),
  removeSavedAudio: async (ref: string) => ref !== h.stays && (h.audio.delete(ref), true),
}));
vi.mock('../../livePackStore', () => ({ dropPacksOf: async (_u: string, bands: string[]) => void h.packs.push(...bands) }));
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
import { noteAudioBand } from '../../savedAudioBands';
import { bandsMissing, clearLeftBands } from '../leftBands';

const key = (scope: string, what: string) => getCacheKey(ME, scope, what);
const kept = () => [...data.keys()].filter((k) => k.startsWith(`bw:${ME}:`) && !/:(cache_roles|saved_audio_bands|left_bands|my_space)$/.test(k)).sort();
const ref = (band: string, name: string) => `sb://song-files/${band}/audio/${name}.mp3`;
const song = (band: string, name: string, audio_url: string | null = ref(band, name)) => ({ id: name, band_id: band, title: name, audio_url });
/** As BandContext does each time my bands are read. */
const read = async (bands: string[], roles: Record<string, string> = Object.fromEntries(bands.map((b) => [b, 'member']))) => {
  const missing = await bandsMissing(ME, bands);
  await syncCachedRoles(ME, roles);
  return clearLeftBands(ME, missing);
};

beforeEach(async () => {
  data.clear();
  localStorage.clear();
  localStorage.setItem('bw-device-account', ME);
  Object.assign(h, { who: ME, members: [VELVET, OWLS], me: true, fails: null, space: SPACE, asked: 0, stays: null, packs: [], audio: new Set([ref(VELVET, 'one'), ref(OWLS, 'two'), ref(SPACE, 'mine')]) });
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
  it.each(['members', 'me', 'space'] as const)('never on an answer that failed (%s), and it goes the next time', async (what) => {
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
  it('never what another of my bands, or a song of mine, uses too', async () => {
    const [shared, mineToo] = ['https://example.com/shared.mp3', 'https://example.com/mine.mp3'];
    for (const r of [shared, mineToo]) h.audio.add(r);
    data.set(key(VELVET, 'repertoire'), { songs: [song(VELVET, 'one'), song(VELVET, 's', shared), song(VELVET, 'm', mineToo)], setlists: [], savedAt: 1 });
    data.set(key(OWLS, 'repertoire'), { songs: [song(OWLS, 'two'), song(OWLS, 's', shared)], setlists: [], savedAt: 1 });
    data.set(key(SPACE, 'repertoire'), { songs: [song(SPACE, 'm', mineToo)], setlists: [], savedAt: 1 });
    h.members = [OWLS];
    await read([OWLS]);
    expect([...h.audio].sort()).toEqual([shared, mineToo, ref(OWLS, 'two'), ref(SPACE, 'mine')].sort());
    // Out of the second one as well: now nobody lends it.
    h.members = [];
    await read([]);
    expect([...h.audio].sort()).toEqual([mineToo, ref(SPACE, 'mine')].sort());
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
