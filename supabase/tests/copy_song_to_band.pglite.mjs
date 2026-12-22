// Local check of migration 284 (Dec 20 feedback, case 55: Song options ›
// "Copy to my bands") without Docker. PGlite with a songs table shaped like
// the live one (the columns the app writes, their defaults and checks),
// band_members, auth.uid() and 042's bw_is_band_admin, then 284 twice.
// Checks:
//   1. an admin of both bands copies a song: a new row in the target band
//      with everything the band shares (lyrics, chord chart, tempo map,
//      arrangement, notes, key, BPM, links…), added by them, never played;
//   2. the stored files: the refs the app copied into the target folder are
//      used; with none, a stored file is left out and a link is kept;
//   3. a suggested song arrives as learning; voice parts keep only singers
//      who are active members of the target band, with their labels, order
//      and the lines given to them by name (audit of #725, M1);
//   3b. sent again with the same id after a lost answer: the same copy, one
//      row; an id another song has is refused (M2);
//   4. refused: a member (not admin) of either band, a stranger, anon, a
//      file ref outside the target band's folder or in its suggestions
//      folder, the same band; nothing is written by a refused call;
//   5. grants: EXECUTE for authenticated, not for anon or PUBLIC.
// Failing first: with /dev/null as the migration the function is missing,
// every check FAILs.
//
//   cd <dir with @electric-sql/pglite> && node copy_song_to_band.pglite.mjs <repo> [284-file]
//   node copy_song_to_band.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/284_copy_song_to_band.sql`;
const db = new PGlite();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [VELVET, OWLS, JAM] = [1, 2, 3].map(id);
const [LEO, MARTA, SAM, STRANGER] = [11, 12, 13, 14].map(id);
const [SONG, SUGGESTED, LINKED, NOREC] = [21, 22, 23, 24].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, user_id uuid, role text, is_active boolean DEFAULT true);
-- The live songs columns (002, 025, 108, 172, live-ready songs, 197), their defaults and checks.
CREATE TABLE public.songs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL, artist varchar(255), key varchar(10), bpm integer, duration_seconds integer,
  genre varchar(100), category varchar, status varchar(20) DEFAULT 'learning' CHECK (status IN ('ready','learning','suggested','archived')),
  priority varchar(10), lyrics text, notes text, audio_url text, chart_url text, youtube_url text, spotify_id varchar, apple_music_id varchar,
  chord_chart jsonb, tempo_map jsonb, arrangement jsonb, track_arrangement jsonb, start_cue jsonb, line_timing jsonb, vocal_parts jsonb,
  first_downbeat_ms integer, time_signature text, count_in_bars smallint, pickup_beats smallint, backing_track boolean,
  source text DEFAULT 'manual' CONSTRAINT songs_source_check CHECK (source IN ('manual','import','catalog')),
  added_by uuid, times_played integer DEFAULT 0, last_played_at timestamp,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz DEFAULT now(),
  -- A column added later that names a member: it must not travel.
  updated_by uuid
);
-- 109's personal layer: never read by the copy.
CREATE TABLE public.song_personal_notes (song_id uuid, user_id uuid, body text);

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
`);

const mig = readFileSync(MIG, 'utf8');
try {
  await db.exec(mig);
  await db.exec(mig); // applied twice: same result
} catch (e) {
  ok(false, `284 applies: ${e.message}`);
}

await db.exec(`
INSERT INTO bands VALUES ('${VELVET}', 'Velvet Static'), ('${OWLS}', 'Night Owls'), ('${JAM}', 'Sunday Jam');
INSERT INTO band_members (band_id, user_id, role, is_active) VALUES
  ('${VELVET}', '${LEO}', 'admin', true), ('${OWLS}', '${LEO}', 'admin', true), ('${JAM}', '${LEO}', 'member', true),
  ('${VELVET}', '${MARTA}', 'member', true), ('${OWLS}', '${MARTA}', 'member', true),
  ('${VELVET}', '${SAM}', 'member', true), ('${OWLS}', '${SAM}', 'member', false);
INSERT INTO songs (id, band_id, title, artist, key, bpm, duration_seconds, genre, status, lyrics, notes, audio_url, chart_url, youtube_url,
                   chord_chart, tempo_map, arrangement, track_arrangement, start_cue, vocal_parts, time_signature, count_in_bars, added_by, times_played, last_played_at, source)
VALUES
  ('${SONG}', '${VELVET}', 'Ferry Lights', 'The Hudson Trio', 'D', 96, 214, 'Soul', 'ready', '[D]Every horn a little louder', 'End on the chorus twice',
   'sb://song-files/${VELVET}/audio/${SONG}-ferry-lights.mp3', 'https://example.com/ferry-lights.pdf', 'https://youtu.be/ferry',
   '{"v":1,"title":"Ferry Lights","sections":[{"label":"A","bars":[{"chords":["D"]}]}]}', '{"v":1,"audio":"oldkey01","source":"click","segments":[{"at":0,"bpm":96}]}', '[{"id":"a","label":"Verse"}]',
   '{"v":1,"audio":"oldkey01","order":[{"at":0,"label":"Verse"}]}', '{"who":{"userId":"${SAM}","instrument":"Drums"},"first":"D"}',
   '{"lead":["${MARTA}"],"bv":["${SAM}"],"v2":["${STRANGER}"]}', '4/4', 1, '${MARTA}', 12, now(), 'import'),
  ('${SUGGESTED}', '${VELVET}', 'Lantern Street', 'Jonah R.', NULL, NULL, NULL, NULL, 'suggested', NULL, NULL,
   'sb://song-files/${VELVET}/suggestions/${MARTA}/audio/x-lantern.mp3', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '${MARTA}', 0, NULL, 'manual'),
  ('${LINKED}', '${VELVET}', 'Route 9 Diner', NULL, 'G', 120, NULL, NULL, 'learning', NULL, NULL,
   'https://example.com/route9.mp3', 'sb://song-files/${VELVET}/chart/${LINKED}-route9.pdf', NULL, NULL, '{"v":1,"audio":"linkkey1","source":"tap","segments":[{"at":0,"bpm":120}]}', NULL, NULL, '{"who":{"userId":"${MARTA}"}}', NULL, NULL, NULL, NULL, 0, NULL, 'manual');
UPDATE songs SET updated_by = '${MARTA}', category = 'cover', backing_track = true WHERE id = '${SONG}';
UPDATE songs SET backing_track = true,
  chart_url = 'https://xyz.supabase.co/storage/v1/object/sign/song-files/${VELVET}/chart/route9.pdf?token=t' WHERE id = '${LINKED}';
INSERT INTO songs (id, band_id, title, backing_track, status) VALUES ('${NOREC}', '${VELVET}', 'Bay Ridge Shuffle', true, 'ready');
INSERT INTO song_personal_notes VALUES ('${SONG}', '${LEO}', 'My own cue: breathe before the bridge');
`);

/** Calls the RPC as `who` (null: anon); returns { id } or { code, message }. */
const copy = async (who, song, band, audio = null, chart = null, keyFrom = null, keyTo = null, newId = null) => {
  await db.exec(who ? 'SET ROLE authenticated' : 'SET ROLE anon');
  await db.query(`SELECT set_config('request.jwt.claims', $1, false)`, [who ? JSON.stringify({ sub: who }) : '']);
  try {
    // The id only when given: the older file has no such parameter.
    const r = newId
      ? await db.query('SELECT public.bw_copy_song_to_band($1, $2, $3, $4, $5, $6, p_new_id => $7) AS id', [song, band, audio, chart, keyFrom, keyTo, newId])
      : await db.query('SELECT public.bw_copy_song_to_band($1, $2, $3, $4, $5, $6) AS id', [song, band, audio, chart, keyFrom, keyTo]);
    return { id: r.rows[0].id };
  } catch (e) {
    return { code: e.code, message: e.message };
  } finally {
    await db.exec('RESET ROLE');
  }
};
const row = async (songId) => (await db.query('SELECT * FROM songs WHERE id = $1', [songId])).rows[0];
const count = async () => Number((await db.query('SELECT count(*) AS n FROM songs')).rows[0].n);

// 1 + 2 + 3. Leo, admin of both bands, copies Ferry Lights with its recording copied by the app.
const AUDIO = `sb://song-files/${OWLS}/audio/fixed-ferry-lights.mp3`;
const r1 = await copy(LEO, SONG, OWLS, AUDIO, null, 'oldkey01', 'newkey02');
ok(!!r1.id, `admin of both bands copies the song (${r1.message ?? r1.id})`);
if (r1.id) {
  const src = await row(SONG);
  const c = await row(r1.id);
  ok(c.band_id === OWLS && c.id !== SONG, 'a new row in Night Owls');
  for (const k of ['title', 'artist', 'key', 'bpm', 'duration_seconds', 'genre', 'lyrics', 'notes', 'youtube_url', 'time_signature', 'count_in_bars', 'source', 'status'])
    ok(String(c[k]) === String(src[k]), `${k} copied (${c[k]})`);
  for (const k of ['chord_chart', 'arrangement'])
    ok(JSON.stringify(c[k]) === JSON.stringify(src[k]), `${k} copied`);
  ok(c.tempo_map?.audio === 'newkey02' && JSON.stringify(c.tempo_map.segments) === JSON.stringify(src.tempo_map.segments),
    `the tempo map follows the copied recording (${JSON.stringify(c.tempo_map)})`);
  ok(c.track_arrangement?.audio === 'newkey02' && JSON.stringify(c.track_arrangement.order) === JSON.stringify(src.track_arrangement.order),
    `the track's sections follow the copied recording (${JSON.stringify(c.track_arrangement)})`);
  ok(JSON.stringify(c.start_cue) === JSON.stringify({ who: { instrument: 'Drums' }, first: 'D' }),
    `who starts: a member not active in the target band leaves, the instrument stays (${JSON.stringify(c.start_cue)})`);
  ok(c.added_by === LEO && c.times_played === 0 && c.last_played_at === null, 'added by Leo, never played');
  ok(c.category === 'cover' && c.backing_track === true, 'category and backing track (with its recording) copied');
  ok(c.updated_by === null, `a column added later (a member id) does not travel (${c.updated_by})`);
  ok(c.audio_url === AUDIO, 'the recording: the copy the app made in the target folder');
  ok(c.chart_url === 'https://example.com/ferry-lights.pdf', 'a linked chart is kept as a link');
  ok(JSON.stringify(c.vocal_parts) === JSON.stringify({ lead: [MARTA] }), `voice parts: only active members of the target band (${JSON.stringify(c.vocal_parts)})`);
  ok(new Date(c.created_at).getTime() >= new Date(src.created_at).getTime(), 'created now');
  const personal = (await db.query('SELECT count(*) AS n FROM song_personal_notes WHERE song_id = $1', [r1.id])).rows[0];
  ok(Number(personal.n) === 0, 'My notes stay with the original song');
}

// A stored file the app did not copy is left out; a linked recording is kept.
const r2 = await copy(LEO, LINKED, OWLS);
ok(!!r2.id, 'a song with a stored chart and a linked recording copies');
if (r2.id) {
  const c = await row(r2.id);
  ok(c.chart_url === null, 'a storage link to the first band\u2019s chart is left out (never a link into the other band)');
  ok(c.audio_url === 'https://example.com/route9.mp3', 'a linked recording is kept');
  ok(c.vocal_parts === null, 'no voice parts stay none');
  ok(c.tempo_map?.audio === 'linkkey1', 'a linked recording keeps its tempo map as it is');
  ok(JSON.stringify(c.start_cue) === JSON.stringify({ who: { userId: MARTA } }), 'who starts: an active member of the target band stays');
}

// A suggested song arrives as learning.
const r3 = await copy(LEO, SUGGESTED, OWLS);
ok(!!r3.id && (await row(r3.id)).status === 'learning', 'a suggested song arrives as learning');
ok(!!r3.id && (await row(r3.id)).audio_url === null, 'its suggestion file is left out');
ok(!!r3.id && (await row(r3.id)).backing_track === false, 'the source recording didn\u2019t travel: not a backing track');

// A backing track with no recording (played from another device on stage) stays one.
const r4 = await copy(LEO, NOREC, OWLS);
ok(!!r4.id && (await row(r4.id)).backing_track === true, 'a backing track with no recording stays');

// Voice parts with labels, an order and lines given by name (12-21): only Sam and the stranger leave.
const voices = {
  bv: [LEO, SAM], lead: [MARTA],
  singers: [{ id: SAM, parts: ['bv'] }, { id: MARTA, parts: ['lead'], label: 'Melody' }, { id: LEO, parts: ['bv'], label: 'Harmony above' }, { id: STRANGER, parts: [], label: 'Guest' }],
  lines: { 'every horn a little louder': LEO, 'on the water': 'all', 'home by ten': SAM },
};
await db.query('UPDATE songs SET vocal_parts = $1 WHERE id = $2', [JSON.stringify(voices), NOREC]);
const r5 = await copy(LEO, NOREC, OWLS);
const v5 = r5.id ? (await row(r5.id)).vocal_parts : null;
const flat = (list) => JSON.stringify((list ?? []).map((x) => [x.id, x.parts, x.label]));
ok(flat(v5?.singers) === flat([voices.singers[1], voices.singers[2]]), `singers keep their order and labels (${JSON.stringify(v5?.singers)})`);
ok(v5?.lines?.['every horn a little louder'] === LEO && v5?.lines?.['on the water'] === 'all' && Object.keys(v5?.lines ?? {}).length === 2, `lines given by name stay (${JSON.stringify(v5?.lines)})`);
ok(JSON.stringify([v5?.lead, v5?.bv]) === JSON.stringify([[MARTA], [LEO]]), 'the part lists as before');
// Only a voice of their own: still a singer in the copy.
await db.query('UPDATE songs SET vocal_parts = $1 WHERE id = $2', [JSON.stringify({ singers: [{ id: LEO, parts: [], label: 'Whistle' }] }), NOREC]);
const r6 = await copy(LEO, NOREC, OWLS);
ok(r6.id && (await row(r6.id)).vocal_parts?.singers?.[0]?.label === 'Whistle', 'a singer with only a voice of their own travels');
await db.query('UPDATE songs SET vocal_parts = $1 WHERE id = $2', [JSON.stringify({ singers: [{ id: SAM, parts: ['bv'] }], bv: [SAM], lines: { a: SAM } }), NOREC]);
const r7 = await copy(LEO, NOREC, OWLS);
ok(r7.id && (await row(r7.id)).vocal_parts === null, 'no singer in the target band: no voice parts');

// 3b. The answer is lost and the app asks again, with the same id.
const COPY_ID = id(77);
const n0 = await count();
const first = await copy(LEO, SONG, OWLS, null, null, null, null, COPY_ID);
const again = await copy(LEO, SONG, OWLS, null, null, null, null, COPY_ID);
ok(first.id === COPY_ID && again.id === COPY_ID && (await count()) === n0 + 1, `asked twice, one copy (${first.id ?? first.message} / ${again.id ?? again.message})`);
const taken = await copy(LEO, LINKED, OWLS, null, null, null, null, SONG);
ok(!taken.id && taken.code === '23505' && (await count()) === n0 + 1, `another song's id is refused (${taken.code})`);
const demoted = await copy(MARTA, SONG, OWLS, null, null, null, null, COPY_ID);
ok(!demoted.id && demoted.code === '42501', 'the id of a copy tells a member nothing');

// 4. Refusals, nothing written.
const before = await count();
const refused = async (label, r, code) => ok(!r.id && r.code === code, `${label}: refused ${code} (${r.code} ${r.message ?? ''})`);
await refused('a member (not admin) of the target band', await copy(LEO, SONG, JAM), '42501');
await refused('a member of both bands', await copy(MARTA, SONG, OWLS), '42501');
await refused('a stranger', await copy(STRANGER, SONG, OWLS), '42501');
await refused('a song that does not exist', await copy(LEO, id(99), OWLS), '42501');
await refused('a file in the first band’s folder', await copy(LEO, SONG, OWLS, `sb://song-files/${VELVET}/audio/${SONG}-ferry-lights.mp3`), '22023');
await refused('a file in the target’s suggestions folder', await copy(LEO, SONG, OWLS, `sb://song-files/${OWLS}/suggestions/${LEO}/audio/x.mp3`), '22023');
await refused('a file path that climbs out', await copy(LEO, SONG, OWLS, `sb://song-files/${OWLS}/../${VELVET}/audio/x.mp3`), '22023');
await refused('a chart elsewhere', await copy(LEO, SONG, OWLS, null, 'https://example.com/x.pdf'), '22023');
await refused('the same band', await copy(LEO, SONG, VELVET), '22023');
const anon = await copy(null, SONG, OWLS);
ok(!anon.id && (anon.code === '42501'), `anon: refused (${anon.code} ${anon.message ?? ''})`);
ok((await count()) === before, 'a refused call writes nothing');

// 5. Grants.
const g = (await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_copy_song_to_band(uuid,uuid,text,text,text,text,uuid)', 'EXECUTE') AS auth,
                                  has_function_privilege('anon', 'public.bw_copy_song_to_band(uuid,uuid,text,text,text,text,uuid)', 'EXECUTE') AS anon`).catch(() => ({ rows: [{}] }))).rows[0];
ok(g.auth === true, 'EXECUTE granted to authenticated');
ok(g.anon === false, 'no EXECUTE for anon');
const sd = (await db.query(`SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'bw_copy_song_to_band'`)).rows[0];
ok(sd?.prosecdef === true && String(sd?.proconfig).includes('search_path=public'), 'SECURITY DEFINER with search_path public');

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
