// Migration 360: a song on its bars (Track). On top of 215's refresh trigger, 235's stale one, the two copies of a
// song (284, 326) and 333, which changes the same lists.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_track_plan.pglite.mjs <repo> [360-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const path = (f) => `${REPO}/supabase/migrations/${f}`;
const file = (f) => readFileSync(path(f), 'utf8');
const MIG = process.argv[3] ? readFileSync(process.argv[3], 'utf8') : file('360_song_track_plan.sql');
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [VELVET, OWLS] = [1, 2].map(id);
const [LEO, MARTA, STRANGER] = [11, 12, 14].map(id);
const [SONG, PLAIN] = [21, 22].map(id);
const COLS = `id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid NOT NULL,
  title varchar(255) NOT NULL, artist varchar(255), key varchar(10), bpm integer, duration_seconds integer,
  genre varchar(100), category varchar, status varchar(20) DEFAULT 'learning', priority varchar(10), lyrics text, notes text,
  audio_url text, chart_url text, youtube_url text, spotify_id varchar, apple_music_id varchar,
  chord_chart jsonb, tempo_map jsonb, arrangement jsonb, start_cue jsonb, line_timing jsonb, vocal_parts jsonb,
  first_downbeat_ms integer, time_signature text, count_in_bars smallint, pickup_beats smallint, backing_track boolean, source text DEFAULT 'manual',
  added_by uuid, times_played integer DEFAULT 0, last_played_at timestamp, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz DEFAULT now()`;

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.songs (${COLS});
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $f$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin'); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $f$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band_id AND user_id = p_user_id); $f$;
-- What the two triggers were told.
CREATE TABLE public.told (what text, song uuid);
CREATE FUNCTION public.bw_trg_live_pack_song() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN INSERT INTO public.told VALUES ('refresh', NEW.id); RETURN NULL; END $$;
CREATE FUNCTION public.bw_live_pack_mark_stale(uuid, uuid, p_song_id uuid) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ INSERT INTO public.told VALUES ('stale', p_song_id) $$;

ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;
CREATE POLICY songs_read ON public.songs FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
CREATE POLICY songs_write ON public.songs FOR UPDATE TO authenticated USING (public.bw_is_band_admin(band_id));
CREATE POLICY songs_add ON public.songs FOR INSERT TO authenticated WITH CHECK (public.bw_is_band_admin(band_id));
-- Column by column, as the app's database grants them: a new column has none.
GRANT SELECT (id, band_id, title, lyrics, chord_chart, updated_at), UPDATE (title, lyrics, chord_chart, updated_at), INSERT (id, band_id, title, lyrics) ON public.songs TO authenticated;
INSERT INTO bands VALUES ('${VELVET}', 'Velvet Static'), ('${OWLS}', 'Night Owls');
INSERT INTO band_members VALUES ('${VELVET}', '${LEO}', 'admin'), ('${OWLS}', '${LEO}', 'admin'), ('${VELVET}', '${MARTA}', 'member');
INSERT INTO songs (id, band_id, title, lyrics) VALUES ('${SONG}', '${VELVET}', 'Ferry Lights', E'# Verse\\n[D]Every horn a little louder'), ('${PLAIN}', '${VELVET}', 'Route 9 Diner', 'Coffee at the counter');
`);

const early = await db.exec(MIG).then(() => 'ran', (e) => e.message);
await db.exec('ROLLBACK').catch(() => {});
ok(/360 needs/.test(early), `360 before 333 is refused (${early.slice(0, 60)})`);
await db.exec(file('215_live_track_sections.sql'));
const s235 = file('235_live_pack_stale.sql');
await db.exec(s235.match(/CREATE OR REPLACE FUNCTION public\.bw_trg_live_pack_stale_song\(\)[\s\S]*?\n\$\$;/)[0]);
await db.exec(s235.match(/CREATE TRIGGER bw_live_pack_stale_song\n[\s\S]*?;\n/)[0]);
await db.exec(file('284_copy_song_to_band.sql'));
const s326 = file('326_my_songs_links.sql');
const fn = (name) => s326.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`))[0];
await db.exec(fn('bw_vocal_parts_of'));
await db.exec(fn('bw_copy_song_row'));
// What 333 reads and changes of My songs' links (used on the whole schema in song_band_marks_take.pglite.mjs).
await db.exec('CREATE TABLE public.song_links (id uuid, song_id uuid, owner_id uuid, band_id uuid, source_song_id uuid, base jsonb, recording boolean, updated_at timestamptz)');
// The last four are only patched here (run in song_band_marks_take.pglite.mjs): their tables aren't there.
await db.exec('SET check_function_bodies = off');
for (const f of ['bw_song_fields', 'bw_song_part_fields', 'bw_same_song_part', 'bw_song_as_seen', 'bw_write_song_parts', 'bw_take_band_song', 'bw_bring_songs']) await db.exec(fn(f));
await db.exec(file('327_my_songs_proposals.sql').match(/CREATE OR REPLACE FUNCTION public\.bw_propose_song\([\s\S]*?\n\$\$;/)[0]);
await db.exec(file('327_my_songs_proposals.sql').match(/CREATE OR REPLACE FUNCTION public\.bw_accept_song_parts\([\s\S]*?\n\$\$;/)[0]);
await db.exec(file('267_song_details_review_keeps_notes.sql').match(/CREATE OR REPLACE FUNCTION public\.bw_review_song_suggestion\([\s\S]*?\n\$\$;/)[0]);

await db.exec(file('333_song_band_marks.sql'));

const before = JSON.stringify((await db.query('SELECT * FROM songs ORDER BY id')).rows);
const schemaBefore = await schemaOf(db);
await db.exec(MIG);
await db.exec(MIG); // twice: safe to run again
ok(before === JSON.stringify((await db.query('SELECT * FROM songs ORDER BY id')).rows.map(({ track_plan, ...r }) => r)), 'no song is changed by it');
ok((await db.query('SELECT count(*)::int n FROM told')).rows[0].n === 0, 'no phone is told anything');

const as = async (who, sql, p) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${who ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${who ? JSON.stringify({ sub: who, role: 'authenticated' }) : ''}', true);`);
  try {
    const r = await db.query(sql, p);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return e.code ?? e.message;
  }
};
const PLAN = { v: 1, file: 'sb://song-files/a.mp3', bpm: 92, segments: [{ at: 0, bpm: 92 }], bar1: 0, from: 'audio', ok: { grid: true, sections: true, lyrics: false }, sections: [{ name: 'Verse', bars: 8, lines: [{ i: 0, t: 0 }] }], key: 'D', track: 1, click: 0.8 };
const sorted = (x) => JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : 1))) : v));
const read = async (song) => sorted((await db.query('SELECT track_plan FROM songs WHERE id = $1', [song])).rows[0].track_plan);
const write = (who, song, m) => as(who, 'UPDATE songs SET track_plan = $2, updated_at = clock_timestamp() WHERE id = $1 RETURNING id', [song, m === null ? null : JSON.stringify(m)]);

ok((await write(LEO, SONG, PLAN)).length === 1 && (await read(SONG)) === sorted(PLAN), 'an admin sets the band’s song');
ok((await write(MARTA, SONG, {})).length === 0 && (await read(SONG)) === sorted(PLAN), 'a member can’t');
ok(sorted((await as(MARTA, 'SELECT track_plan FROM songs WHERE id = $1', [SONG]))[0].track_plan) === sorted(PLAN), 'a member reads it');
ok((await as(STRANGER, 'SELECT track_plan FROM songs')).length === 0, 'someone outside the band doesn’t');
ok((await as(null, 'SELECT track_plan FROM songs')) === '42501', 'nobody signed out');
for (const [m, what] of [['[]', 'a list'], ['"x"', 'a word'], [JSON.stringify({ x: 'y'.repeat(70000) }), 'more than 64 KB']])
  ok((await as(LEO, 'UPDATE songs SET track_plan = $2::jsonb WHERE id = $1', [SONG, m])) === '23514', `${what} is refused`);
ok((await write(LEO, PLAIN, null)).length === 1, 'and nothing at all is fine');
const told = sorted((await db.query('SELECT what, count(*)::int n FROM told WHERE song = $1 GROUP BY what ORDER BY what', [SONG])).rows);
ok(told === sorted([{ what: 'refresh', n: 1 }, { what: 'stale', n: 1 }]), `the offline copies are refreshed, once (${told})`);

const [{ c }] = await as(LEO, 'SELECT public.bw_copy_song_to_band($1, $2) AS c', [SONG, OWLS]);
ok((await read(c)) === sorted(PLAN), 'the copy in another band has it');
const mine = (await db.query(`SELECT public.bw_copy_song_row(s, '${OWLS}', '${LEO}', 'ready', true) AS c FROM songs s WHERE id = $1`, [SONG])).rows[0].c;
ok((await read(mine)) === sorted(PLAN), 'and the one in My songs');

// With its recording: the plan names the file the copy plays.
const OF = (band) => `sb://song-files/${band}/a.mp3`;
await db.query('UPDATE songs SET audio_url = $2, track_plan = $3 WHERE id = $1', [SONG, OF(VELVET), JSON.stringify({ ...PLAN, file: OF(VELVET) })]);
const [{ c: withFile }] = await as(LEO, 'SELECT public.bw_copy_song_to_band($1, $2, $3) AS c', [SONG, OWLS, OF(OWLS)]);
ok((await read(withFile)) === sorted({ ...PLAN, file: OF(OWLS) }), 'a copy with its recording: the plan is of the copied file');
const [{ c: without }] = await as(LEO, 'SELECT public.bw_copy_song_to_band($1, $2) AS c', [SONG, OWLS]);
ok((await read(without)) === sorted({ ...PLAN, file: OF(VELVET) }), 'without it, the plan stays as it was made');

// Taken off as written in its header.
await db.exec(undoOf(path('360_song_track_plan.sql')));
const diff = schemaDiff(schemaBefore, await schemaOf(db));
ok(diff.length === 0, `the undo leaves the database as it was (${diff.join('; ') || 'same'})`);
await db.exec(undoOf(path('360_song_track_plan.sql')));
ok(true, 'and can be run twice');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
