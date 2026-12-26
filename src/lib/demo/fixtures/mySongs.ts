/**
 * My songs in the demo (asked for with the fixture "my-songs"): a second band
 * the demo user only plays in, their own space with songs in every state, and
 * a bandmate's version waiting for them as an admin. Everything is invented.
 */
import { IDS, type DemoDB, type Row } from '../seed';

export const MY_SONGS_FIXTURE = 'my-songs';
/** The same bands, and nothing of mine yet. */
export const MY_SONGS_EMPTY_FIXTURE = 'my-songs-empty';
const id = (n: number) => `${(0x20000000 + n).toString(16)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const MY_SPACE = id(1);
export const NIGHT_OWLS = id(2);
const PRIYA = id(3);

const text = (...lines: string[]) => lines.join('\n');
const KITCHEN = text('# Verse 1', '[C]Radio low on the [Am]kitchen shelf', '[F]Singing the bass line [G]to myself', '', '# Chorus', '[F]Turn it up, [G]turn it up', '[C]Coffee going [Am]cold in the cup');
const TIDE = text('# Verse 1', '[D]Low tide, we [G]walk on the sand', '[D]Shoes in the [A]other hand', '', '# Chorus', '[G]One, two, three, [D]lead me along', '[A]Half of a waltz, [D]half of a song');
const TIDE_OLD = text('# Verse 1', '[C]Low tide, we [F]walk on the sand', '[C]Shoes in the [G]other hand');
const PORCH = text('# Verse 1', '[E]Two chairs and a [A]borrowed light', '[E]Nobody [B]sleeps on a summer night', '', '# Chorus', '[A]Play me the porch song, [E]play it slow', '[B]One more time and [E]then we go');
const PORCH_OLD = text('# Verse 1', '[E]Two chairs and a [A]borrowed light', '[E]Nobody [B]sleeps on a summer night');
const LATE = text('# Verse 1', '[Em]Late bus, [C]rain on the glass', '[G]Counting the [D]stops as they pass', '', '# Chorus', '[C]Ring the bell, [D]ring the bell', '[G]Nobody [Em]else can tell');

export function addMySongs(db: DemoDB, empty = false): boolean {
  if (db.bands.some((b) => b.id === MY_SPACE)) return false;
  const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const old = at(90);
  const band = db.bands.find((b) => b.id === IDS.band)!;
  db.profiles.push({ id: PRIYA, email: 'priya@example.com', full_name: 'Priya K.', avatar_url: null, role: 'admin', instrument: 'Keys', phone: null, sub_tier: 'free_member', user_mode: 'band', created_at: old, updated_at: old });
  db.bands.push(
    { ...band, id: NIGHT_OWLS, name: 'Night Owls', slug: 'night-owls', description: 'Late sets in small rooms.', created_by: PRIYA, plan: 'free' },
    { id: MY_SPACE, name: 'My songs', is_personal: true, personal_owner: IDS.me, created_by: null, created_at: old, updated_at: old },
  );
  db.band_members.push(
    { id: id(10), band_id: NIGHT_OWLS, user_id: PRIYA, role: 'admin', instrument: 'Keys', is_active: true, joined_at: old, created_at: old },
    { id: id(11), band_id: NIGHT_OWLS, user_id: IDS.me, role: 'member', instrument: 'Vocals', is_active: true, joined_at: old, created_at: old },
  );
  const song = (n: number, band_id: string, title: string, artist: string, key: string, bpm: number, duration_seconds: number, more: Row = {}): Row => {
    const row = { id: id(n), band_id, title, artist, key, bpm, duration_seconds, genre: null, category: 'repertoire', status: 'ready', priority: 'normal', times_played: 0, added_by: band_id === MY_SPACE ? IDS.me : PRIYA, notes: null, lyrics: null, created_at: old, updated_at: old, ...more };
    db.songs.push(row);
    return row;
  };
  // Night Owls' songs.
  const late = song(100, NIGHT_OWLS, 'Late Bus Home', 'Marlowe & Pine', 'G', 96, 204, { lyrics: LATE });
  const tide = song(101, NIGHT_OWLS, 'Low Tide Waltz', 'Ida Marsh', 'D', 84, 196, { lyrics: TIDE });
  const owlFerry = song(102, NIGHT_OWLS, 'Porch Song', 'Theo Castellan', 'E', 72, 231);
  const more = [['Silver Tuesday', 'June Calloway', 'A', 118, 187], ['Two Train Town', 'The Lantern Club', 'Bb', 124, 214], ['Winter Coats', 'Nora Whitfield', 'F', 90, 242], ['Yellow Umbrella', 'Ida Marsh', 'C', 110, 175]].map(([a, b, k, bpm, s], i) =>
    song(103 + i, NIGHT_OWLS, a as string, b as string, k as string, bpm as number, s as number),
  );
  db.setlists.push(
    { id: id(200), band_id: NIGHT_OWLS, name: 'Friday late set', description: null, is_template: false, song_count: 6, total_duration_seconds: 1235, created_by: PRIYA, created_at: old, updated_at: old },
    { id: id(201), band_id: NIGHT_OWLS, name: 'Acoustic brunch', description: null, is_template: false, song_count: 3, total_duration_seconds: 631, created_by: PRIYA, created_at: old, updated_at: old },
  );
  [late, tide, owlFerry, ...more.slice(0, 3)].forEach((s, i) => db.setlist_songs.push({ id: id(220 + i), setlist_id: id(200), song_id: s.id, position: i + 1, set_number: 1, notes: null, created_at: old }));
  [tide, owlFerry, late].forEach((s, i) => db.setlist_songs.push({ id: id(230 + i), setlist_id: id(201), song_id: s.id, position: i + 1, set_number: 1, notes: null, created_at: old }));

  // One both bands play, and I have no version of: Night Owls' is a tone up, a little slower, with a line of their own.
  const train = db.songs.find((s) => s.title === 'Last Train to Bay Ridge' && s.band_id === IDS.band)!;
  const up: Record<string, string> = { G: 'A', D: 'E', Em: 'F#m', C: 'D', Am: 'Bm' };
  song(107, NIGHT_OWLS, train.title, train.artist, 'A', 100, 222, {
    lyrics: String(train.lyrics).replace(/\[([A-G]m?)\]/g, (_, c: string) => `[${up[c]}]`).replace('Every stop', 'Every light'),
    time_signature: train.time_signature,
  });

  // Mine: one of my own, two taken from Night Owls, two from Velvet Static.
  song(300, MY_SPACE, 'Kitchen Radio', 'Leo M.', 'C', 102, 168, { lyrics: KITCHEN });
  const myLate = song(301, MY_SPACE, 'Late Bus Home', 'Marlowe & Pine', 'G', 104, 204, { lyrics: LATE.replace('Nobody [Em]else can tell', 'Nobody [Em]here will tell'), notes: 'Hold the last chord, Leo sings alone.' });
  const myTide = song(302, MY_SPACE, 'Low Tide Waltz', 'Ida Marsh', 'D', 84, 196, { lyrics: TIDE });
  const ferry = db.songs.find((s) => s.title === 'Ferry Lights' && s.band_id === IDS.band)!;
  const boats = db.songs.find((s) => s.title === 'Paper Boats' && s.band_id === IDS.band)!;
  const copy = (n: number, of: Row) => song(n, MY_SPACE, of.title, of.artist, of.key, of.bpm, of.duration_seconds, { lyrics: of.lyrics, chord_chart: of.chord_chart ?? null, band_marks: of.band_marks ?? null, notes: of.notes ?? null, time_signature: of.time_signature ?? null });
  // As long as a song: the seed's length is its 32-second test recording's.
  ferry.duration_seconds = 207;
  const myFerry = copy(303, ferry);
  const myBoats = copy(304, boats);
  db.setlists.push({ id: id(210), band_id: MY_SPACE, name: 'Solo at the Lantern', description: null, is_template: false, song_count: 4, total_duration_seconds: 760, created_by: IDS.me, created_at: old, updated_at: old });
  [myTide, myLate, myBoats, myFerry].forEach((s, i) => db.setlist_songs.push({ id: id(240 + i), setlist_id: id(210), song_id: s.id, position: i + 1, set_number: 1, notes: null, created_at: old }));

  const fields = (s: Row) => ({ title: s.title, artist: s.artist, lyrics: s.lyrics ?? null, key: s.key, bpm: s.bpm, time_signature: s.time_signature ?? null, duration_seconds: s.duration_seconds, notes: s.notes ?? null, chord_chart: s.chord_chart ?? null, band_marks: s.band_marks ?? null });
  const link = (n: number, mine: Row, of: Row, base: Row = fields(of)): Row => ({ id: id(n), song_id: mine.id, owner_id: IDS.me, band_id: of.band_id, band_name: of.band_id === NIGHT_OWLS ? 'Night Owls' : 'Velvet Static', source_song_id: of.id, base, recording: !!of.audio_url, created_at: old });
  db.song_links = [
    link(400, myLate, late),
    { ...link(401, myTide, tide), suggestion_id: id(500) },
    // The band played it slower when I took it: it has changed since.
    link(402, myFerry, ferry, fields({ ...ferry, bpm: 112 })),
    link(403, myBoats, boats),
  ];
  myFerry.bpm = 112;
  Object.assign(myBoats, { bpm: 100, notes: 'Capo 2 on acoustic. Stop before the last chorus.' });
  // One of mine in both bands: Velvet Static took my version, Night Owls hasn't answered yet.
  const porch = song(110, IDS.band, 'Porch Song', 'Theo Castellan', 'E', 76, 231, { lyrics: PORCH });
  Object.assign(owlFerry, { lyrics: PORCH_OLD });
  const myPorch = song(305, MY_SPACE, 'Porch Song', 'Theo Castellan', 'E', 76, 231, { lyrics: PORCH });
  db.song_links.push({ ...link(404, myPorch, porch), suggestion_id: id(502) }, { ...link(405, myPorch, owlFerry), suggestion_id: id(503) });
  db.song_suggestions.push(
    { id: id(502), band_id: IDS.band, song_id: porch.id, song_title: 'Porch Song', kind: 'version', proposed: { lyrics: PORCH, bpm: 76 }, original: { lyrics: PORCH_OLD, bpm: 72 }, message: null, status: 'accepted', reason: null, applied: { lyrics: PORCH, bpm: 76 }, created_by: IDS.me, created_at: at(6), reviewed_by: IDS.marta, reviewed_at: at(5) },
    { id: id(503), band_id: NIGHT_OWLS, song_id: owlFerry.id, song_title: 'Porch Song', kind: 'version', proposed: { lyrics: PORCH, bpm: 76 }, original: { lyrics: PORCH_OLD, bpm: 72 }, message: null, status: 'pending', reason: null, applied: null, created_by: IDS.me, created_at: at(1), reviewed_by: null, reviewed_at: null },
    { id: id(500), band_id: NIGHT_OWLS, song_id: tide.id, song_title: 'Low Tide Waltz', kind: 'version', proposed: { lyrics: TIDE, key: 'D' }, original: { lyrics: TIDE_OLD, key: 'C' }, message: null, status: 'accepted', reason: null, applied: { lyrics: TIDE, key: 'D' }, created_by: IDS.me, created_at: at(3), reviewed_by: PRIYA, reviewed_at: at(1) },
  );
  // Marta's version of a Velvet Static song, waiting for me. The band changed the tempo meanwhile.
  const harbor = db.songs.find((s) => s.title === 'Harbor Lights' && s.band_id === IDS.band)!;
  const was = fields(harbor);
  // The last bar of the first section goes to the relative minor.
  const herChart = JSON.parse(JSON.stringify(was.chord_chart));
  if (herChart) herChart.sections[0].bars[3].chords = ['C', 'A-7'];
  db.song_suggestions.unshift({
    id: id(501), band_id: IDS.band, song_id: harbor.id, song_title: 'Harbor Lights', kind: 'version',
    proposed: { lyrics: String(was.lyrics ?? '').split('\n').map((l, i) => (i === 4 ? 'I can hear the engines slow' : l)).join('\n'), key: 'A', bpm: 94, chord_chart: herChart },
    original: { lyrics: was.lyrics, key: was.key, bpm: 84, chord_chart: was.chord_chart }, message: 'Higher for my voice. The second line is new, and the last bar of A.', status: 'pending', reason: null, applied: null,
    created_by: IDS.marta, created_at: at(0.1), reviewed_by: null, reviewed_at: null,
  });
  if (empty) {
    db.songs = db.songs.filter((s) => s.band_id !== MY_SPACE);
    const lists = db.setlists.filter((s) => s.band_id === MY_SPACE).map((s) => s.id);
    db.setlists = db.setlists.filter((s) => s.band_id !== MY_SPACE);
    db.setlist_songs = db.setlist_songs.filter((s) => !lists.includes(s.setlist_id));
    db.song_links = [];
  }
  return true;
}
