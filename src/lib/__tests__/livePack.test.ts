import { describe, expect, it } from 'vitest';
import {
  EXTRA_SONG_COLUMNS,
  LIVE_PACK_WINDOW_DAYS,
  eventEndsAt,
  isPackExpired,
  legacyPacksFrom,
  packEventFrom,
  packExpiresAt,
  packRowFromItem,
  packVersion,
  prefetchCandidates,
  upcomingOccurrences,
  songFromRow,
  bandChartFile,
  type LivePackCandidate,
} from '../livePack';
import { packFilePath } from '../livePackFiles';

const row = (over: Record<string, unknown> = {}, song: Record<string, unknown> = {}) => ({
  id: 'ss-1',
  song_id: 'song-1',
  set_number: 1,
  position: 1,
  song: {
    title: 'Harbor Lights',
    artist: 'The Ferrymen',
    duration_seconds: 245,
    key: 'Am',
    bpm: 96,
    lyrics: '# Verse\n[Am]Lights on the [F]water',
    chord_chart: null,
    audio_url: 'sb://song-files/b/audio/harbor.mp3',
    updated_at: '2026-11-20T18:02:00.000Z',
    ...song,
  },
  ...over,
});

describe('songFromRow', () => {
  it('maps a setlist row the way Stage shows it', () => {
    expect(songFromRow(row(), 'Unknown Song')).toEqual({
      id: 'ss-1',
      songId: 'song-1',
      setNumber: 1,
      title: 'Harbor Lights',
      artist: 'The Ferrymen',
      duration: '4:05',
      key: 'Am',
      bpm: 96,
      lyrics: '# Verse\n[Am]Lights on the [F]water',
      chart: undefined,
      audio: 'sb://song-files/b/audio/harbor.mp3',
      updatedAt: '2026-11-20T18:02:00.000Z',
    });
  });

  it('falls back to the given title and leaves bad numbers out', () => {
    const s = songFromRow(row({}, { title: null, bpm: 0, duration_seconds: -1 }), 'Unknown Song');
    expect(s.title).toBe('Unknown Song');
    expect(s.bpm).toBeUndefined();
    expect(s.duration).toBeUndefined();
  });

  it('carries the live fields of the other parts when the columns exist', () => {
    const s = songFromRow(
      row(
        { vocal_parts: { bv: ['u2'] } },
        {
          time_signature: '6/8',
          count_in_bars: 2,
          pickup_beats: 1,
          backing_track: true,
          line_timing: { hash: 'abc', beats: [0, 8] },
          vocal_parts: { v2: ['u1'] },
        },
      ),
      'Unknown Song',
    );
    expect(s).toMatchObject({
      timeSignature: '6/8',
      countInBars: 2,
      pickupBeats: 1,
      backingTrack: true,
      lineTiming: { hash: 'abc', beats: [0, 8] },
      vocalParts: { v2: ['u1'] },
      setlistVocalParts: { bv: ['u2'] },
    });
  });

  it('ignores live fields of the wrong shape (columns not there yet, or bad data)', () => {
    const s = songFromRow(
      row({ vocal_parts: 'x' }, { time_signature: 'fast', count_in_bars: 'two', pickup_beats: -3, backing_track: 'yes', line_timing: 5, vocal_parts: [] }),
      'Unknown Song',
    );
    expect(s.timeSignature).toBeUndefined();
    expect(s.countInBars).toBeUndefined();
    expect(s.pickupBeats).toBeUndefined();
    expect(s.backingTrack).toBeUndefined();
    expect(s.lineTiming).toBeUndefined();
    expect(s.vocalParts).toBeUndefined();
    expect(s.setlistVocalParts).toBeUndefined();
  });

  it('live v2 (201): first downbeat, start cues and both notes; bad shapes dropped', () => {
    const s = songFromRow(
      row(
        { start_cue: { how: 'chord', first: 'Am' }, notes: '  Slower than the record  ' },
        { first_downbeat_ms: 2350, start_cue: { who: { instrument: 'Drums' }, how: 'drum_fill', bars: 1 }, notes: 'Key change at the last chorus' },
      ),
      'Unknown Song',
    );
    expect(s.firstDownbeatMs).toBe(2350);
    expect(s.startCue).toEqual({ who: { instrument: 'Drums' }, how: 'drum_fill', bars: 1 });
    expect(s.setlistStartCue).toEqual({ how: 'chord', first: 'Am' });
    expect(s.songNotes).toBe('Key change at the last chorus');
    expect(s.setlistNotes).toBe('Slower than the record');
    const bad = songFromRow(row({ start_cue: [], notes: '   ' }, { first_downbeat_ms: -5, start_cue: 'x', notes: 7 }), 'Unknown Song');
    expect(bad.firstDownbeatMs).toBeUndefined();
    expect(bad.startCue).toBeUndefined();
    expect(bad.setlistStartCue).toBeUndefined();
    expect(bad.songNotes).toBeUndefined();
    expect(bad.setlistNotes).toBeUndefined();
    expect(songFromRow(row({}, { first_downbeat_ms: 0 }), 'Unknown Song').firstDownbeatMs).toBeUndefined();
  });
});

describe('songFromRow: a key for this setlist only (330)', () => {
  it('is the key it is played in; the words stay as written, with the key they are in', () => {
    const s = songFromRow(row({ key: 'F' }, { key: 'G', lyrics: '[G]Harbor lights' }), 'Unknown Song');
    expect(s).toMatchObject({ key: 'F', ownKey: 'G', lyrics: '[G]Harbor lights' });
  });
  it('the song’s label corrected from C to Am, with the same chords: as far as before, and said as a minor key', () => {
    expect(songFromRow(row({ key: 'D' }, { key: 'Am' }), 'Unknown Song')).toMatchObject({ key: 'Bm', ownKey: 'Am' });
    const s = songFromRow(row({ key: 'C' }, { key: 'Am' }), 'Unknown Song');
    expect(s.key).toBe('Am');
    expect(s).not.toHaveProperty('ownKey');
  });
  it('the song’s own, none, or one nobody can read: as before', () => {
    for (const key of ['G', null, undefined, 'x']) {
      const s = songFromRow(row({ key }, { key: 'G' }), 'Unknown Song');
      expect(s.key).toBe('G');
      expect(s).not.toHaveProperty('ownKey');
    }
    expect(songFromRow(row({ key: 'F' }, { key: null, chord_chart: null }), 'Unknown Song').key).toBeUndefined();
  });
  it('a pack kept offline is another one once the key moves', () => {
    const at = (key: string | null) => packVersion([{ id: 'r1', songId: 's1', ...songFromRow(row({ key }, { key: 'G' }), '') }], {});
    expect(at('F')).not.toBe(at(null));
    expect(at('F')).not.toBe(at('E'));
    expect(at('G')).toBe(at(null));
  });
});

describe('songFromRow: arrangements (202, plan S3)', () => {
  it('the song\'s and this gig\'s arrangement, raw; bad shapes dropped', () => {
    const song = { v: 1, order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] };
    const s = songFromRow(row({ arrangement: { v: 1, full: true } }, { arrangement: song }), 'Unknown Song');
    expect(s.arrangement).toEqual(song);
    expect(s.setlistArrangement).toEqual({ v: 1, full: true });
    const bad = songFromRow(row({ arrangement: 'short' }, { arrangement: [1, 2] }), 'Unknown Song');
    expect(bad.arrangement).toBeUndefined();
    expect(bad.setlistArrangement).toBeUndefined();
  });

  it('the live pack asks for songs.arrangement (dropped while a database lacks it)', () => {
    expect(EXTRA_SONG_COLUMNS.split(',').map((c) => c.trim())).toContain('arrangement');
  });
});

describe('packEventFrom', () => {
  it('keeps the basics and never the money, the client or the contract', () => {
    const e = packEventFrom({
      id: 'e1',
      band_id: 'b1',
      title: 'The Loft, Brooklyn',
      event_type: 'gig',
      status: 'confirmed',
      event_date: '2026-11-28',
      start_time: '21:00',
      end_time: '23:30',
      load_in_time: '18:00',
      soundcheck_time: '19:00',
      venue_name: 'The Loft',
      venue_city: 'Brooklyn',
      venue_address: '12 Water St',
      setlist_id: 's1',
      fee: 1200,
      deposit_amount: 300,
      deposit_paid: true,
      payment_status: 'paid',
      client_name: 'Jordan Lee',
      client_email: 'jordan@example.com',
      client_phone: '+1 555',
      contract_url: 'sb://contracts/x.pdf',
      internal_notes: 'secret',
    });
    expect(e).toEqual({
      id: 'e1',
      band_id: 'b1',
      title: 'The Loft, Brooklyn',
      event_type: 'gig',
      status: 'confirmed',
      event_date: '2026-11-28',
      start_time: '21:00',
      end_time: '23:30',
      load_in_time: '18:00',
      soundcheck_time: '19:00',
      venue_name: 'The Loft',
      venue_city: 'Brooklyn',
      venue_address: '12 Water St',
      setlist_id: 's1',
    });
    expect(JSON.stringify(e)).not.toMatch(/1200|300|Jordan|example\.com|contract|secret|paid"/);
  });
});

describe('packVersion', () => {
  const songs = [
    { id: 'a', songId: 's1', title: 'One', updatedAt: '2026-11-20T10:00:00Z' },
    { id: 'b', songId: 's2', title: 'Two', updatedAt: '2026-11-20T11:00:00Z' },
  ];
  const personal = { s1: { notes: [{ id: 'n1', updated_at: '2026-11-20T12:00:00Z' }], files: [] } };

  it('is the same for the same content', () => {
    expect(packVersion(songs, personal)).toBe(packVersion(songs.map((s) => ({ ...s })), { ...personal }));
  });

  it('changes when the order, a song or a personal note changes', () => {
    const v = packVersion(songs, personal);
    expect(packVersion([songs[1], songs[0]], personal)).not.toBe(v);
    expect(packVersion([songs[0], { ...songs[1], updatedAt: '2026-11-21T09:00:00Z' }], personal)).not.toBe(v);
    expect(packVersion(songs, { s1: { notes: [{ id: 'n1', updated_at: '2026-11-21T09:00:00Z' }], files: [] } })).not.toBe(v);
  });

  it('changes with this gig’s note or start cue (setlist row, no updated_at), and not without them', () => {
    const v = packVersion(songs, personal);
    expect(packVersion(songs.map((x) => ({ ...x, setlistNotes: undefined, setlistStartCue: undefined })), personal)).toBe(v);
    const noted = packVersion([{ ...songs[0], setlistNotes: 'Slower' }, songs[1]], personal);
    expect(noted).not.toBe(v);
    expect(packVersion([{ ...songs[0], setlistNotes: 'Faster' }, songs[1]], personal)).not.toBe(noted);
    expect(packVersion([{ ...songs[0], setlistStartCue: { how: 'pad' } }, songs[1]], personal)).not.toBe(v);
  });

  it('changes with this gig\'s arrangement (S3), and not without one', () => {
    const v = packVersion(songs, personal);
    expect(packVersion(songs.map((x) => ({ ...x, setlistArrangement: undefined })), personal)).toBe(v);
    expect(packVersion([{ ...songs[0], setlistArrangement: { v: 1, order: [{ at: 1, label: 'Chorus' }] } }, songs[1]], personal)).not.toBe(v);
  });
});

describe('expiry', () => {
  it('ends at the end time, or the end of the day with none', () => {
    expect(eventEndsAt({ event_date: '2026-11-28', start_time: '21:00', end_time: '23:30' }).getTime()).toBe(
      new Date(2026, 10, 28, 23, 30).getTime(),
    );
    expect(eventEndsAt({ event_date: '2026-11-28', start_time: '21:00' }).getTime()).toBe(new Date(2026, 10, 28, 23, 59).getTime());
  });

  it('a show past midnight ends the next day', () => {
    expect(eventEndsAt({ event_date: '2026-11-28', start_time: '22:00', end_time: '01:30' }).getTime()).toBe(
      new Date(2026, 10, 29, 1, 30).getTime(),
    );
  });

  it('a pack goes 24 hours after the event ends', () => {
    const at = packExpiresAt({ event_date: '2026-11-28', start_time: '21:00', end_time: '23:30' });
    expect(new Date(at).getTime()).toBe(new Date(2026, 10, 29, 23, 30).getTime());
    expect(isPackExpired({ expiresAt: at }, new Date(2026, 10, 29, 23, 0))).toBe(false);
    expect(isPackExpired({ expiresAt: at }, new Date(2026, 10, 29, 23, 31))).toBe(true);
  });
});

describe('prefetchCandidates', () => {
  const now = new Date(2026, 10, 21, 15, 0);
  const ev = (over: Partial<LivePackCandidate>): LivePackCandidate => ({
    eventId: 'e',
    bandId: 'b1',
    date: '2026-11-24',
    eventType: 'gig',
    setlistId: 's',
    ...over,
  });

  it('takes band gigs and rehearsals with a setlist in the next 7 days', () => {
    const list = [
      ev({ eventId: 'today', date: '2026-11-21' }),
      ev({ eventId: 'rehearsal', eventType: 'rehearsal', date: '2026-11-23' }),
      ev({ eventId: 'day7', date: '2026-11-28' }),
      ev({ eventId: 'day8', date: '2026-11-29' }),
      ev({ eventId: 'past', date: '2026-11-20' }),
      ev({ eventId: 'quote', eventType: 'quote' }),
      ev({ eventId: 'nosetlist', setlistId: undefined }),
      ev({ eventId: 'personal', bandId: undefined }),
      ev({ eventId: 'declined', declined: true }),
      ev({ eventId: 'nodate', date: '' }),
    ];
    expect(prefetchCandidates(list, now).map((e) => e.eventId)).toEqual(['today', 'rehearsal', 'day7']);
    expect(LIVE_PACK_WINDOW_DAYS).toBe(7);
  });

  it('lists a recurring event once (its next occurrence)', () => {
    const list = [ev({ eventId: 'weekly', date: '2026-11-27' }), ev({ eventId: 'weekly', date: '2026-11-22' })];
    expect(prefetchCandidates(list, now)).toEqual([ev({ eventId: 'weekly', date: '2026-11-22' })]);
  });

  // Codex review 12-13 A1: the wizard saves the kind of gig (wedding, club,
  // pub…) as event_type; only personal gigs and demo data say 'gig'.
  it('takes band gigs whatever their kind (wizard types), never quotes or drafts', () => {
    const kinds = ['wedding', 'club', 'pub', 'festival', 'corporate', 'private', 'other', 'gig', 'rehearsal'];
    const list = kinds.map((k) => ev({ eventId: k, eventType: k, status: k === 'rehearsal' ? 'REHEARSAL' : 'CONFIRMED' }));
    expect(prefetchCandidates(list, now).map((e) => e.eventId).sort()).toEqual([...kinds].sort());
    const out = [
      ev({ eventId: 'quote-type', eventType: 'quote' }),
      ev({ eventId: 'quote-status', eventType: 'wedding', status: 'QUOTE' }),
      ev({ eventId: 'draft', eventType: 'club', status: 'DRAFT' }),
      ev({ eventId: 'tentative', eventType: 'club', status: 'tentative' }),
      ev({ eventId: 'cancelled', eventType: 'pub', status: 'cancelled' }),
    ];
    expect(prefetchCandidates(out, now)).toEqual([]);
    // A raw server row reads the same way.
    expect(prefetchCandidates([ev({ eventId: 'raw', eventType: 'wedding', status: 'confirmed' })], now).map((e) => e.eventId)).toEqual(['raw']);
  });
});

describe('prefetchCandidates past midnight', () => {
  it('last night’s gig, still on, comes down until it ends; three hours late, with no end until 6', () => {
    const ev = (eventId: string, date: string, end_time?: string) => ({ eventId, bandId: 'b1', setlistId: 's', eventType: 'gig', date, row: { event_date: date, start_time: '22:00', end_time } });
    const list = [ev('on', '2026-11-20', '01:00'), ev('older', '2026-11-19', '01:00'), ev('no-end', '2026-11-20')];
    const at = (h: number, m: number) => prefetchCandidates(list, new Date(2026, 10, 21, h, m)).map((e) => e.eventId);
    expect(at(0, 30)).toEqual(['on', 'no-end']);
    expect(at(4, 0)).toEqual(['no-end']);
    expect(at(6, 0)).toEqual([]);
  });
});

// Codex review 12-13 A11: the app's event list holds a series once, on its
// first date; the pack must come down for the next date still on.
describe('upcomingOccurrences', () => {
  const now = new Date(2026, 11, 13, 15, 0);
  const weekly = { eventId: 'weekly', date: '2026-12-07', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };

  it('moves a weekly rehearsal that started last week to its next date', () => {
    const out = upcomingOccurrences([weekly], now);
    expect(out.map((e) => e.date)).toEqual(['2026-12-14']);
    expect(prefetchCandidates(out.map((e) => ({ eventId: e.eventId, bandId: 'b1', setlistId: 's', eventType: 'rehearsal', date: e.date })), now)).toHaveLength(1);
  });

  it('keeps today, leaves out a deleted date and a series that ended', () => {
    expect(upcomingOccurrences([{ ...weekly, date: '2026-12-13' }], now).map((e) => e.date)).toEqual(['2026-12-13']);
    const skipped = { ...weekly, recurrence_rule: { frequency: 'weekly', skip_dates: ['2026-12-14'] } };
    expect(upcomingOccurrences([skipped], now).map((e) => e.date)).toEqual(['2026-12-21']);
    const ended = { ...weekly, recurrence_rule: { frequency: 'weekly', until: '2026-12-10' } };
    expect(upcomingOccurrences([ended], now)).toEqual([]);
  });

  it('a night still on past midnight is last night’s until it ends, not next week’s', () => {
    const late = { ...weekly, time: '22:00', endTime: '01:00' };
    const on = (h: number, m: number) => upcomingOccurrences([late], new Date(2026, 11, 15, h, m)).map((e) => e.date);
    expect([on(0, 30), on(0, 59), on(1, 0)]).toEqual([['2026-12-14'], ['2026-12-14'], ['2026-12-21']]);
    // The first night of all, and one taken out.
    expect(upcomingOccurrences([late], new Date(2026, 11, 8, 0, 30))).toEqual([late]);
    const off = { ...late, recurrence_rule: { frequency: 'weekly', skip_dates: ['2026-12-14'] } };
    expect(upcomingOccurrences([off], new Date(2026, 11, 15, 0, 30)).map((e) => e.date)).toEqual(['2026-12-21']);
  });

  it('leaves events that do not repeat as they are', () => {
    const once = { eventId: 'once', date: '2026-12-01' };
    expect(upcomingOccurrences([once], now)).toEqual([once]);
  });
});

describe('legacyPacksFrom', () => {
  it('moves each old setlist copy to the events that use it, and drops the rest', () => {
    const legacy = { 's1': [{ title: 'Paper Boats', lyrics: 'x' }], 'gone': [{ title: 'Old' }] };
    const events = [
      { eventId: 'e1', bandId: 'b1', setlistId: 's1', date: '2026-11-24', eventType: 'gig' },
      { eventId: 'e2', bandId: 'b1', setlistId: 's2', date: '2026-11-25', eventType: 'gig' },
    ];
    expect(legacyPacksFrom(legacy, events)).toEqual([{ eventId: 'e1', bandId: 'b1', setlistId: 's1', songs: [{ title: 'Paper Boats', lyrics: 'x' }] }]);
  });
});

describe('packRowFromItem', () => {
  it('turns the event on screen into the pack row (no time when none was set)', () => {
    expect(
      packRowFromItem({
        eventId: 'e1',
        band_id: 'b1',
        title: 'Weekly rehearsal',
        eventType: 'rehearsal',
        status: 'REHEARSAL',
        date: '2026-11-24',
        time: '19:00',
        timeSet: false,
        endTime: '22:00',
        venueName: 'Rehearsal Room 4, Bushwick',
        venueCity: 'Brooklyn',
        setlistId: 's1',
        price: '900',
        clientName: 'Jordan Lee',
      } as Parameters<typeof packRowFromItem>[0]),
    ).toEqual({
      id: 'e1',
      band_id: 'b1',
      title: 'Weekly rehearsal',
      event_type: 'rehearsal',
      event_date: '2026-11-24',
      start_time: undefined,
      end_time: '22:00',
      load_in_time: undefined,
      soundcheck_time: undefined,
      venue_name: 'Rehearsal Room 4, Bushwick',
      venue_city: 'Brooklyn',
      venue_address: undefined,
      setlist_id: 's1',
    });
  });
});

describe('pack size on the consent sheet', () => {
  it('counts the songs’ text, shown in MB with one decimal, never 0', async () => {
    const { estimatePackBytes, packSizeMb } = await import('../livePack');
    const song = { id: 's', songId: 'x', setNumber: 1, title: 'Empire State of Mind', lyrics: 'x'.repeat(4000) } as never;
    const bytes = estimatePackBytes([song, song]);
    expect(bytes).toBeGreaterThan(8000);
    expect(packSizeMb(bytes)).toBe('0.1');
    expect(packSizeMb(2_340_000)).toBe('2.3');
  });
});

describe('songFromRow: tempo map (part T)', () => {
  it('the song\'s tempo map, raw (tempoMap.tempoMapFor checks it against the file); bad shapes dropped', () => {
    const map = { v: 1, audio: 'a1b2c3d4', source: 'midi', segments: [{ at: 0, bpm: 120 }] };
    expect(songFromRow(row({}, { tempo_map: map }), 'Unknown Song').tempoMap).toEqual(map);
    expect(songFromRow(row({}, { tempo_map: [1, 2] }), 'Unknown Song').tempoMap).toBeUndefined();
  });

  it('the live pack asks for songs.tempo_map (dropped while a database lacks it)', () => {
    expect(EXTRA_SONG_COLUMNS.split(',').map((c) => c.trim())).toContain('tempo_map');
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4): the sections the track plays.
describe('songFromRow: the sections on the track (215)', () => {
  it("the track's sections, raw (arrangement.trackArrangementFor checks them against the file); bad shapes dropped", () => {
    const sections = { v: 1, audio: 'a1b2c3d4', order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] };
    expect(songFromRow(row({}, { track_arrangement: sections }), 'Unknown Song').trackArrangement).toEqual(sections);
    expect(songFromRow(row({}, { track_arrangement: 'x' }), 'Unknown Song').trackArrangement).toBeUndefined();
  });

  it('the live pack asks for songs.track_arrangement (dropped while a database lacks it)', () => {
    expect(EXTRA_SONG_COLUMNS.split(',').map((c) => c.trim())).toContain('track_arrangement');
  });
});

// Codex delta 12-17 H13: a replaced chart is another file on the device (its own id and path).
describe('bandChartFile identity', () => {
  it('follows the stored file, not just the song', () => {
    const a = bandChartFile('song1', 'sb://song-files/b1/chart/0b6f7c1e-2a3b-4c5d-8e9f-a0b1c2d3e4f5-paper-boats.pdf');
    const b = bandChartFile('song1', 'sb://song-files/b1/chart/9a8b7c6d-1e2f-4a3b-8c4d-e5f6a7b8c9d0-paper-boats.pdf');
    expect(a.name).toBe('paper-boats.pdf');
    expect(b.name).toBe('paper-boats.pdf');
    expect(a.id).not.toBe(b.id);
    expect(a.id.startsWith('chart2-song1-')).toBe(true);
    expect(bandChartFile('song1', a.ref).id).toBe(a.id);
  });

  // Round 4: an 8-digit fingerprint collided for these two stored files (same pack, wrong bytes).
  it('never collides for different stored files (a strong digest of the ref)', () => {
    const base = 'sb://song-files/58c376ab-36ea-46d6-8509-d26f2c8bc98d/chart/';
    const a = bandChartFile('song1', `${base}00000000-0000-4000-8000-0000000088eb-score.pdf`);
    const b = bandChartFile('song1', `${base}00000000-0000-4000-8000-000000043938-score.pdf`);
    expect(a.id).not.toBe(b.id);
  });

  // Round 5: an older build's id (`chart-<song>`) plus a file name that starts with the new digest
  // spelled the new path, so the old bytes were taken for the new chart.
  it('never shares a path with a chart an older build kept', () => {
    const f = bandChartFile('song1', 'sb://song-files/b1/chart/0b6f7c1e-2a3b-4c5d-8e9f-a0b1c2d3e4f5-score.pdf');
    const digest = f.id.slice(f.id.lastIndexOf('-') + 1);
    const legacy = packFilePath('u1', { id: 'chart-song1', name: `${digest}-score.pdf` });
    expect(packFilePath('u1', f)).not.toBe(legacy);
  });
});
