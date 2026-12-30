import { beforeEach, describe, expect, it } from 'vitest';
import { demoMySongsRpc } from '../demoMySongs';

/* The demo keeps the server's rules (326, 327): what my_songs_proposals.pglite.mjs says there. */
type Row = Record<string, any>;
let db: Record<string, Row[]>;
let n = 0;
let uid = 'leo';
const rpc = (fn: string, args: Row): any => {
  const out = demoMySongsRpc(fn, args, {
    table: (name) => (db[name] ??= []) as never,
    persist: () => undefined,
    uuid: () => `new-${++n}`,
    uid,
    isAdmin: (band) => db.band_members.some((m) => m.band_id === band && m.user_id === uid && m.role === 'admin'),
  })!;
  return out.error ? { error: out.error.message } : out.data;
};
const song = (id: string) => db.songs.find((s) => s.id === id)!;
const linkOf = (id: string) => (rpc('bw_my_song_links', {}) as Row[]).find((l) => l.source_song_id === id)!;

describe('My songs in the demo', () => {
  beforeEach(() => {
    uid = 'leo';
    db = {
      bands: [{ id: 'v', name: 'Velvet Static' }, { id: 'mine', name: 'My songs', is_personal: true, personal_owner: 'leo' }],
      band_members: [{ band_id: 'v', user_id: 'leo', role: 'member' }, { band_id: 'v', user_id: 'priya', role: 'admin' }],
      profiles: [],
      songs: [{ id: 'h', band_id: 'v', title: 'Harbor Lights', artist: null, key: 'G', bpm: 88, lyrics: 'One', notes: 'Watch', status: 'ready' }],
    };
  });

  it('brings what I wrote on it for me, and nobody else’s', () => {
    db.song_personal_marks = [{ id: 'k1', song_id: 'h', user_id: 'leo', mark: { a: 'one|0|0', k: 'breath' } }, { id: 'k2', song_id: 'h', user_id: 'priya', mark: { a: 'one|0|0', k: 'circle' } }];
    db.song_personal_notes = [{ id: 'n1', song_id: 'h', user_id: 'leo', anchor: { type: 'song' }, body: 'Softly' }];
    db.song_band_pencil_marks = [{ id: 'b1', song_id: 'h', mark: { a: 'x|0|0', k: 'circle' } }];
    rpc('bw_bring_songs', { p_band_id: 'v', p_song_ids: ['h'] });
    const mine = linkOf('h').song_id;
    expect(db.song_personal_marks.filter((x) => x.song_id === mine).map((x) => [x.user_id, x.mark.k])).toEqual([['leo', 'breath']]);
    expect(db.song_personal_notes.filter((x) => x.song_id === mine).map((x) => x.body)).toEqual(['Softly']);
    // The band's pencil marks came as mine (365).
    expect((db.song_personal_marks ?? []).filter((x) => x.song_id === mine).map((x) => [x.user_id, (x.mark as { k: string }).k])).toEqual([['leo', 'circle']]);
  });

  it('proposes only what I changed, and accepting one part leaves the rest as it was', () => {
    rpc('bw_bring_songs', { p_band_id: 'v', p_song_ids: ['h'] });
    const mine = song(linkOf('h').song_id);
    Object.assign(mine, { bpm: 92, notes: null });
    song('h').key = 'A';
    const sent = rpc('bw_propose_song', { p_song_id: mine.id, p_band_id: 'v' });
    const g = db.song_suggestions[0];
    expect(sent.status).toBe('pending');
    expect(g.proposed).toEqual({ bpm: 92, time_signature: null, notes: null });
    uid = 'priya';
    const seen = { title: 'Harbor Lights', artist: null, lyrics: 'One', chord_chart: null, key: 'A', bpm: 88, time_signature: null, duration_seconds: null, notes: 'Watch' };
    expect(rpc('bw_review_song_version', { p_id: g.id, p_decision: 'accept', p_parts: ['tempo'], p_seen: { ...seen, bpm: 80 } }).conflict).toBe(true);
    expect(rpc('bw_review_song_version', { p_id: g.id, p_decision: 'accept', p_parts: ['tempo'], p_seen: seen }).status).toBe('accepted_edited');
    uid = 'leo';
    // The band's new key is still news, my note still mine.
    expect(song('h')).toMatchObject({ bpm: 92, key: 'A', notes: 'Watch' });
    expect(linkOf('h').base).toMatchObject({ bpm: 92, key: 'G', notes: 'Watch' });
  });

  it('a chart accepted: the copy of its signs is of that chart, as 333 does', () => {
    const chart = (cue: string) => ({ v: 1, source: 'ireal', title: 'x', sections: [{ label: 'Chorus', bars: [{ chords: ['G'], cue }] }] });
    Object.assign(song('h'), { chord_chart: chart('Build'), band_marks: { bars: [{ s: 'chorus', o: 0, b: 0, cue: 'Build' }] } });
    rpc('bw_bring_songs', { p_band_id: 'v', p_song_ids: ['h'] });
    const mine = song(linkOf('h').song_id);
    mine.chord_chart = chart('Soft');
    rpc('bw_propose_song', { p_song_id: mine.id, p_band_id: 'v' });
    uid = 'priya';
    const go = (seen: unknown) => rpc('bw_review_song_version', { p_id: db.song_suggestions[0].id, p_decision: 'accept', p_parts: ['chart'], p_seen: seen });
    expect(go(go(null).current).status).toBe('accepted');
    uid = 'leo';
    expect(song('h').band_marks).toEqual({ bars: [{ s: 'chorus', o: 0, b: 0, cue: 'Soft' }] });
  });

  it('a song the band already has by that name is linked first, not sent', () => {
    db.songs.push({ id: 'm', band_id: 'mine', title: 'harbor lights ', artist: '', bpm: 100, status: 'ready' });
    expect(rpc('bw_propose_song', { p_song_id: 'm', p_band_id: 'v' })).toEqual({ status: 'linked' });
    expect(db.song_suggestions ?? []).toEqual([]);
    expect(linkOf('h').song_id).toBe('m');
  });

  it('taking the band’s change needs the song as it was shown', () => {
    rpc('bw_bring_songs', { p_band_id: 'v', p_song_ids: ['h'] });
    const id = linkOf('h').song_id;
    const looked = { ...linkOf('h').song };
    song('h').key = 'A';
    expect(rpc('bw_take_band_song', { p_song_id: id, p_band_id: 'v', p_parts: ['key'], p_seen: looked })).toEqual({ status: 'conflict' });
    expect(rpc('bw_take_band_song', { p_song_id: id, p_band_id: 'v', p_parts: ['key'], p_seen: linkOf('h').song })).toMatchObject({ status: 'taken', song: { key: 'A' } });
  });

  it('a song of mine by the same name never had the band’s signs: the first take brings them (333)', () => {
    const band_marks = { signs: [{ a: 'one|0|0', w: 'One', l: 0, t: 'Stop' }] };
    song('h').band_marks = band_marks;
    db.songs.push({ id: 'my-h', band_id: 'mine', title: 'Harbor Lights', artist: null, key: 'G', bpm: 88, lyrics: 'My words', status: 'ready' });
    rpc('bw_bring_songs', { p_band_id: 'v', p_song_ids: ['h'] });
    expect(linkOf('h')).toMatchObject({ song_id: 'my-h', base: { band_marks: null } });
    rpc('bw_take_band_song', { p_song_id: 'my-h', p_band_id: 'v', p_parts: ['words'], p_seen: linkOf('h').song });
    expect(song('my-h')).toMatchObject({ lyrics: 'One', band_marks });
  });

  it('the band’s signs come with its words, mine stay; a proposal leaves them (333)', () => {
    const sign = (w: number, t: string) => ({ a: `one more time|0|${w}`, w: ['One', 'more', 'time'][w], l: 0, t });
    Object.assign(song('h'), { lyrics: 'One more time', band_marks: { signs: [sign(0, 'Stop')] } });
    rpc('bw_bring_songs', { p_band_id: 'v', p_song_ids: ['h'] });
    const id = linkOf('h').song_id;
    expect(song(id).band_marks).toEqual({ signs: [sign(0, 'Stop')] });
    song(id).band_marks = { signs: [sign(0, 'Stop'), sign(2, 'Soft')] };
    Object.assign(song('h'), { key: 'A', band_marks: { signs: [sign(1, 'Build')] } });
    const took = rpc('bw_take_band_song', { p_song_id: id, p_band_id: 'v', p_parts: ['key'], p_seen: linkOf('h').song });
    expect(took.song.band_marks.signs.map((x: { t: string }) => x.t).sort()).toEqual(['Soft', 'Stop']);
    song(id).bpm = 92;
    rpc('bw_propose_song', { p_song_id: id, p_band_id: 'v', p_seen: linkOf('h').song });
    expect(JSON.stringify(db.song_suggestions[0].proposed)).not.toContain('Soft');
  });
});
