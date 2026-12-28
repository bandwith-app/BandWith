/** Case 4 (offline, Dec 24): Offline & sync says, for each near date, ready or what is missing. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ pack: null as unknown, have: new Set<string>(), refresh: vi.fn(), audio: vi.fn(), native: true, rows: null as unknown[] | null, behind: false, kept: null as unknown, sizes: {} as Record<string, number>, personal: {} as unknown, pages: [] as string[] }));
vi.mock('@/lib/livePackFiles', () => ({ packFilesAvailable: () => m.native, remoteFileSize: async (ref: string) => m.sizes[ref] ?? null }));
vi.mock('@/lib/livePackStore', () => ({ readPack: async () => m.pack, refreshPack: m.refresh, fetchSetlistRows: async () => ({ rows: m.rows, error: null }), fetchPersonal: async () => m.personal }));
vi.mock('@/lib/pages/store', async (orig) => ({ ...(await orig<typeof import('@/lib/pages/store')>()), loadPapers: async () => true, pagesMissing: async () => m.pages }));
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: async () => (m.kept ? { savedAt: 1 } : null), keptSetlist: () => m.kept }));
vi.mock('@/lib/offline/keptLiveSetlist', () => ({ packIsBehind: async () => m.behind }));
vi.mock('@/lib/regiaAudio', () => ({ cachedAudio: async (refs: string[]) => new Set(refs.filter((r) => m.have.has(r))), downloadAudio: m.audio }));
vi.mock('@/lib/livePackStatus', () => ({ saveProfileChoice: vi.fn(async () => undefined) }));
import { downloadDate, missingSize, nearbyDates, readinessOf, type NearbyItem } from '../nearbyReady';
import { packAllowed, readChoice } from '@/lib/livePackConsent';

const now = new Date(2026, 11, 24, 15, 0);
const gig = (o: Partial<NearbyItem> = {}): NearbyItem => ({ eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', eventType: 'gig', status: 'CONFIRMED', date: '2026-12-24', setlistId: 'sl', ...o });
const pack = { setlistId: 'sl', personal: {}, songs: [{ id: 's1', title: 'Valerie', audio: 'a.mp3' }, { id: 's2', title: 'Superstition', audio: 'b.mp3' }] };
const date = (admin = true, o: Partial<NearbyItem> = {}) => nearbyDates([gig(o)], 'me', () => admin, now)[0];

beforeEach(() => {
  localStorage.clear();
  m.pack = null;
  m.native = true;
  m.pages = [];
  m.rows = null;
  m.behind = false;
  m.kept = null;
  m.have = new Set();
  m.refresh.mockReset().mockImplementation(async () => (m.pack = pack));
  m.audio.mockReset().mockImplementation(async (r: string) => (m.have.add(r), { ok: true }));
});

describe('the near dates', () => {
  it('gigs that are on and rehearsals, today to 7 days ahead, in order; not quotes, declined or far ones', () => {
    const list = nearbyDates(
      [
        gig({ eventId: 'far', date: '2027-01-05' }),
        gig({ eventId: 'reh', eventType: 'rehearsal', status: 'REHEARSAL', date: '2026-12-26' }),
        gig(),
        gig({ eventId: 'quote', status: 'QUOTE' }),
        gig({ eventId: 'past', date: '2026-12-23' }),
        gig({ eventId: 'no', memberUserIds: ['me'], bookedUserIds: [] }),
        gig({ eventId: 'offline_1' }),
      ],
      'me',
      () => false,
      now,
    );
    expect(list.map((d) => d.eventId)).toEqual(['g1', 'reh']);
  });
  it('last night’s, still on past midnight, is there until it ends and while it runs late', () => {
    const late = { date: '2026-12-24', time: '22:00', endTime: '01:00' };
    const weekly = { ...late, eventId: 'reh', eventType: 'rehearsal', status: 'REHEARSAL', is_recurring: true, recurrence_rule: { frequency: 'weekly' } };
    const at = (h: number, min: number) => nearbyDates([gig(late), gig(weekly)], 'me', () => true, new Date(2026, 11, 25, h, min)).map((d) => `${d.eventId} ${d.date}`);
    expect(at(0, 30)).toEqual(['g1 2026-12-24', 'reh 2026-12-24']);
    expect(at(1, 0)).toEqual(['g1 2026-12-24', 'reh 2026-12-31']);
    expect(at(4, 0)).toEqual(['reh 2026-12-31']);
  });
});

describe('ready, or what is missing', () => {
  it('no setlist, songs not here, another setlist since', async () => {
    expect((await readinessOf(date(true, { setlistId: undefined }), 'me')).state).toBe('no_setlist');
    expect((await readinessOf(date(), 'me')).state).toBe('songs');
    m.pack = { ...pack, setlistId: 'old' };
    expect((await readinessOf(date(), 'me')).state).toBe('songs');
  });
  it('who leads the stage needs the recordings; a member does not', async () => {
    m.pack = pack;
    m.have.add('a.mp3');
    expect(await readinessOf(date(true), 'me')).toEqual({ state: 'recordings', missing: ['b.mp3'] });
    expect((await readinessOf(date(false), 'me')).state).toBe('ready');
    expect((await readinessOf(date(false, { stageManagerUserId: 'me' }), 'me')).state).toBe('recordings');
  });
  it('a partial copy is never "ready"', async () => {
    m.pack = { ...pack, partial: true };
    expect((await readinessOf(date(false), 'me')).state).toBe('files');
  });
  it('one tap: songs, files and recordings, only the missing ones', async () => {
    m.have.add('a.mp3');
    expect(await downloadDate(date(), 'me', 'Unknown Song')).toBe(true);
    expect(m.refresh).toHaveBeenCalledWith(expect.objectContaining({ withFiles: true, occurrenceDate: '2026-12-24' }));
    expect(m.audio.mock.calls.map((c) => c[0])).toEqual(['b.mp3']);
    expect(packAllowed(readChoice('me'), 'g1')).toBe(true);
  });
  it('a setlist with no songs: nothing is missing, and it says so', async () => {
    m.refresh.mockResolvedValue(null);
    m.rows = [];
    const empty = date(true, { setlistId: 'sl-empty' });
    expect(await downloadDate(empty, 'me', 'Unknown Song')).toBe(true);
    expect((await readinessOf(empty, 'me')).state).toBe('empty');
  });
  it('the setlist changed since the download: not ready', async () => {
    m.pack = pack;
    m.behind = true;
    expect((await readinessOf(date(false), 'me')).state).toBe('songs');
  });
  it('an old copy with no songs, songs put in since: not said to be empty', async () => {
    m.kept = { songs: [] };
    m.rows = [{}];
    const d = date(true, { setlistId: 'sl-filled' });
    expect((await readinessOf(d, 'me')).state).toBe('songs');
    m.rows = [];
    expect((await readinessOf(d, 'me')).state).toBe('empty');
  });
  it('the songs could not be read: not taken for an empty setlist', async () => {
    m.refresh.mockResolvedValue(null);
    const d = date(true, { setlistId: 'sl-unread' });
    expect(await downloadDate(d, 'me', 'Unknown Song')).toBe(false);
    expect((await readinessOf(d, 'me')).state).toBe('songs');
  });
  it('in a browser the band’s scores are kept, my own files aren’t: only then it says so', async () => {
    m.native = false;
    const f = { id: 'c1', song_id: 's1', name: 'chart.pdf', kind: 'chart', ref: 'r' };
    m.pack = { ...pack, bandCharts: { s1: f } };
    expect((await readinessOf(date(false), 'me')).state).toBe('ready');
    m.pack = { ...pack, personal: { s1: { notes: [], files: [f] } } };
    expect((await readinessOf(date(false), 'me')).state).toBe('ready_songs');
    m.native = true;
    expect((await readinessOf(date(false), 'me')).state).toBe('ready');
  });
  it('a score that is a link to another site can’t be on the device: counted, never passed over', async () => {
    m.pack = { ...pack, songs: [{ ...pack.songs[0], songId: 's1', score: 'https://drive.example/one' }, { ...pack.songs[1], songId: 's2', score: 'sb://band-files/b1/two.pdf' }] };
    expect(await readinessOf(date(false), 'me')).toMatchObject({ state: 'ready', links: 1 });
  });
  it('something didn’t come down: said', async () => {
    m.audio.mockResolvedValue({ ok: false, reason: 'offline' });
    expect(await downloadDate(date(), 'me', 'Unknown Song')).toBe(false);
  });
});

describe('how much it would bring down', () => {
  it('the recordings missing, each once; one that doesn’t say its size is told apart', async () => {
    m.pack = pack;
    m.sizes = { 'a.mp3': 6_000_000 };
    expect(await missingSize([date(), date(true, { eventId: 'g2' })], 'me')).toEqual({ bytes: 6_000_000, unknown: 1 });
  });
  it('songs not here yet: words, recordings, my files and the scores, however big', async () => {
    m.rows = [{ song_id: 's1', song: { title: 'Valerie', audio_url: 'a.mp3', chart_url: 'sb://song-files/b1/small.pdf' } }, { song_id: 's2', song: { title: 'Superstition', chart_url: 'sb://song-files/b1/big.pdf' } }];
    m.personal = { s1: { notes: [], files: [{ id: 'f', song_id: 's1', name: 'x', kind: 'pdf', ref: 'mine.pdf' }] } };
    m.pages = ['sb://song-pages/b1/s1/two.jpg'];
    m.sizes = { 'a.mp3': 6_000_000, 'sb://song-files/b1/small.pdf': 1_000_000, 'sb://song-files/b1/big.pdf': 9_000_000, 'mine.pdf': 2_000_000, 'sb://song-pages/b1/s1/two.jpg': 1_000_000 };
    const out = await missingSize([date()], 'me');
    expect(out.unknown).toBe(0);
    expect(Math.round(out.bytes / 1_000_000)).toBe(19);
  });
  it('in a browser: the scores count, my own files don’t come down', async () => {
    m.native = false;
    m.rows = [{ song_id: 's1', song: { title: 'Valerie', chart_url: 'sb://song-files/b1/big.pdf' } }];
    m.pages = ['sb://song-files/b1/big.pdf'];
    m.sizes = { 'sb://song-files/b1/big.pdf': 9_000_000 };
    const out = await missingSize([date(false)], 'me');
    expect(Math.round(out.bytes / 1_000_000)).toBe(9);
  });
});
