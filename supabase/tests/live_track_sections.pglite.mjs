// Local check of migration 215 (the sections on the song's track, plan
// docs/plans/live-ready-songs.md §6, D4) without Docker: PGlite with songs as
// 203 left it (every live column, 203's live-pack trigger on a stub that logs
// its calls).
// Failing first: with /dev/null as the migration there is no
// track_arrangement column, no check, no grant, and the trigger ignores it.
//
//   mkdir -p /tmp/pg215 && cd /tmp/pg215 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/live_track_sections.pglite.mjs . && node live_track_sections.pglite.mjs <repo> <215>
//   node live_track_sections.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/215_live_track_sections.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const SONG = '00000000-0000-0000-0000-000000000001';

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
-- songs with the columns the live-pack trigger reads (170 … 203).
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int,
  duration_seconds int, lyrics text, chord_chart text, audio_url text, time_signature text, count_in_bars int,
  pickup_beats int, backing_track boolean, line_timing jsonb, notes text, vocal_parts jsonb,
  first_downbeat_ms int, start_cue jsonb, arrangement jsonb);
-- The refresh itself (170) is not under test: a stub that logs each call.
CREATE TABLE public.pack_calls (song uuid, at timestamptz DEFAULT clock_timestamp());
CREATE FUNCTION public.bw_trg_live_pack_song() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN INSERT INTO public.pack_calls(song) VALUES (NEW.id); RETURN NEW; END $f$;
`);
// 203 as it is: tempo_map, its check, and the trigger without track_arrangement.
await db.exec(readFileSync(`${REPO}/supabase/migrations/203_live_v2_tempo_map.sql`, 'utf8'));
await db.exec(`INSERT INTO public.songs (id, title) VALUES ('${SONG}', 'Ferry Lights');`);

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
// Idempotent: a second run changes nothing and doesn't fail.
let again = true;
try { await db.exec(sql); } catch (e) { again = false; console.log('second run:', e.message); }
ok(again, '215 runs twice without an error');

const col = await db.query(`SELECT data_type FROM information_schema.columns WHERE table_name = 'songs' AND column_name = 'track_arrangement'`);
ok(col.rows[0]?.data_type === 'jsonb', 'songs.track_arrangement is jsonb');

const tries = async (value) => {
  try {
    await db.query(`UPDATE public.songs SET track_arrangement = $1::jsonb WHERE id = $2`, [value, SONG]);
    return true;
  } catch { return false; }
};
const sections = JSON.stringify({ v: 1, audio: 'song-files/b/ferry.m4a', order: [{ at: 0, label: 'Verse' }] });
ok(await tries(sections), 'an object (the sections) is accepted');
ok(await tries(null), 'NULL (the song as written) is accepted');
ok(!(await tries('[0, 1]')), 'an array is refused (songs_track_arrangement_shape)');
ok(!(await tries('"Verse"')), 'a string is refused');
const big = JSON.stringify({ v: 1, order: Array.from({ length: 400 }, (_, i) => ({ at: i, label: `Section number ${i}` })) });
ok(!(await tries(big)), 'over 8 KB is refused');
const cons = await db.query(`SELECT 1 FROM pg_constraint WHERE conname = 'songs_track_arrangement_shape'`);
ok(cons.rows.length === 1, 'one songs_track_arrangement_shape check (not doubled by the second run)');

// null when the column isn't there (before 215).
const priv = async (role, p) => {
  try {
    return (await db.query(`SELECT has_column_privilege($1, 'public.songs', 'track_arrangement', $2) AS g`, [role, p])).rows[0].g;
  } catch { return null; }
};
for (const p of ['SELECT', 'INSERT', 'UPDATE']) ok((await priv('authenticated', p)) === true, `authenticated may ${p} track_arrangement`);
ok((await priv('anon', 'SELECT')) === false, 'anon gets nothing');

// The members' packs follow the track's sections; and still every earlier column.
const calls = async () => Number((await db.query(`SELECT count(*)::int AS n FROM public.pack_calls`)).rows[0].n);
let n = await calls();
const sectionsSet = await tries(sections);
ok(sectionsSet && (await calls()) === n + 1, 'new sections refresh the live packs');
n = await calls();
ok((await tries(sections)) && (await calls()) === n, 'the same sections again: no refresh');
n = await calls();
await db.query(`UPDATE public.songs SET tempo_map = '{"v":1}'::jsonb WHERE id = $1`, [SONG]);
ok((await calls()) === n + 1, 'a tempo map still refreshes them (203 kept)');
n = await calls();
await db.query(`UPDATE public.songs SET arrangement = '{"v":1,"full":true}'::jsonb, first_downbeat_ms = 2500 WHERE id = $1`, [SONG]);
ok((await calls()) === n + 1, 'arrangement and bar 1 still refresh them (202, 201 kept)');
const trg = await db.query(`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'bw_live_pack_song'`);
ok(Number(trg.rows[0].n) === 1, 'one bw_live_pack_song trigger');

console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
