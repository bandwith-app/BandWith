/** Case 4 (offline, Dec 24): Offline & live says, for each near date, ready or what is missing. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ pack: null as unknown, have: new Set<string>(), refresh: vi.fn(), audio: vi.fn(), reset: vi.fn(), native: true, rows: null as unknown[] | null, behind: false, kept: null as unknown }));
vi.mock('@/lib/livePackFiles', () => ({ packFilesAvailable: () => m.native }));
vi.mock('@/lib/livePackStore', () => ({ readPack: async () => m.pack, refreshPack: m.refresh, resetFileRetries: m.reset, fetchSetlistRows: async () => ({ rows: m.rows, error: null }) }));
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: async () => (m.kept ? { savedAt: 1 } : null), keptSetlist: () => m.kept }));
vi.mock('@/lib/offline/keptLiveSetlist', () => ({ packIsBehind: async () => m.behind }));
vi.mock('@/lib/regiaAudio', () => ({ cachedAudio: async (refs: string[]) => new Set(refs.filter((r) => m.have.has(r))), downloadAudio: m.audio }));
vi.mock('@/lib/livePackStatus', () => ({ saveProfileChoice: vi.fn(async () => undefined) }));
import { downloadDate, nearbyDates, readinessOf, type NearbyItem } from '../nearbyReady';
import { packAllowed, readChoice } from '@/lib/livePackConsent';

const now = new Date(2026, 11, 24, 15, 0);
const gig = (o: Partial<NearbyItem> = {}): NearbyItem => ({ eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', eventType: 'gig', status: 'CONFIRMED', date: '2026-12-24', setlistId: 'sl', ...o });
const pack = { setlistId: 'sl', personal: {}, songs: [{ id: 's1', title: 'Valerie', audio: 'a.mp3' }, { id: 's2', title: 'Superstition', audio: 'b.mp3' }] };
const date = (admin = true, o: Partial<NearbyItem> = {}) => nearbyDates([gig(o)], 'me', () => admin, now)[0];

beforeEach(() => {
  localStorage.clear();
  m.pack = null;
  m.native = true;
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
  it('in a browser, with a chart: the songs are ready, the chart isn’t said to be', async () => {
    m.native = false;
    m.pack = { ...pack, bandCharts: { s1: { id: 'c1', song_id: 's1', name: 'chart.pdf', kind: 'chart', ref: 'r' } } };
    expect((await readinessOf(date(false), 'me')).state).toBe('ready_songs');
    m.native = true;
    expect((await readinessOf(date(false), 'me')).state).toBe('ready');
  });
  it('asked by hand: a file that just failed is tried again at once', async () => {
    await downloadDate(date(), 'me', 'Unknown Song');
    expect(m.reset).toHaveBeenCalled();
  });
  it('something didn’t come down: said', async () => {
    m.audio.mockResolvedValue({ ok: false, reason: 'offline' });
    expect(await downloadDate(date(), 'me', 'Unknown Song')).toBe(false);
  });
});
