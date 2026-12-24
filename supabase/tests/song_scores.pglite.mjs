// Migration 320 (owner, Dec 24): digital scores, a part for each player.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_scores.pglite.mjs <repo> [320-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/320_song_scores.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, OTHER, ADMIN, SAM, LENA, LEFT, OUTSIDER, SONG, THEIRS] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public, auth, storage TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, created_at timestamptz DEFAULT now(), UNIQUE (bucket_id, name));
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated, anon;
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, title text);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text, data jsonb, read boolean, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_display_name(p uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT full_name FROM public.profiles WHERE id = p $$;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text);
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = p_band_id AND m.user_id = p_user_id) $$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = p_band_id AND m.user_id = p_user_id AND m.role = 'admin') $$;
INSERT INTO auth.users SELECT unnest(ARRAY['${ADMIN}','${SAM}','${LENA}','${LEFT}','${OUTSIDER}']::uuid[]);
INSERT INTO public.bands VALUES ('${BAND}'), ('${OTHER}');
INSERT INTO public.songs VALUES ('${SONG}','${BAND}','Harbor Lights'), ('${THEIRS}','${OTHER}','Theirs');
INSERT INTO public.profiles VALUES ('${ADMIN}','Jonah R.','en'), ('${SAM}','Sam O.','it'), ('${LENA}','Lena P.',NULL);
INSERT INTO public.band_members VALUES ('${BAND}','${ADMIN}','admin'), ('${BAND}','${SAM}','member'), ('${BAND}','${LENA}','member'), ('${OTHER}','${OUTSIDER}','admin');
`);
const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
await db.exec(mig); // twice: safe to run again

/** One statement as a signed-in person (null: signed out): its rows, or the error's code. */
const as = async (who, sql) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${who ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${who ? JSON.stringify({ sub: who }) : ''}', true);`);
  try {
    const r = await db.query(sql);
    await db.exec('COMMIT');
    return r.affectedRows && !r.rows.length ? r.affectedRows : r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return e.code ?? e.message;
  }
};
const one = (r) => (Array.isArray(r) ? Object.values(r[0] ?? {})[0] : r);
const file = (name, band = BAND, song = SONG) => `${band}/${song}/${name}.mxl`;
const upload = (who, path) => as(who, `INSERT INTO storage.objects (bucket_id, name) VALUES ('song-scores', '${path}')`);
const objects = async () => (await db.query(`SELECT name FROM storage.objects ORDER BY name`)).rows.map((r) => r.name);
const PARTS = JSON.stringify([{ id: 'P1', name: 'Trumpet 1' }, { id: 'P2', name: 'Bass' }]);
const save = (who, path, { song = SONG, parts = PARTS, players = null, source = 'file' } = {}) =>
  as(who, `SELECT public.bw_save_score('${song}', '${path}', 'tune.mxl', '${parts}'::jsonb, '{"measures":[0]}'::jsonb, '${source}', ${players ? `'${JSON.stringify(players)}'::jsonb` : 'NULL'})`);
const players = async () => (await db.query(`SELECT user_id, part_id FROM song_score_players ORDER BY user_id`)).rows.map((r) => `${r.user_id.slice(-1)}:${r.part_id}`).join(' ');

// Files
ok((await upload(ADMIN, file('a'))) === 1, 'an admin uploads a score');
ok((await upload(SAM, file('m'))) === '42501', 'a member does not');
ok((await upload(OUTSIDER, file('o'))) === '42501', "another band's admin does not");
ok((await upload(null, file('n'))) === '42501', 'nor someone signed out');
ok((await upload(ADMIN, `${BAND}/loose.mxl`)) === '42501', 'a file outside a song folder is refused');
ok((await upload(ADMIN, 'nonsense/x/y.mxl')) === '42501', 'a folder that is no band is refused, without an error of its own');
ok((await as(SAM, `SELECT name FROM storage.objects`)).length === 1, 'a member reads the file');
ok((await as(OUTSIDER, `SELECT name FROM storage.objects`)).length === 0, 'another band does not');

// Saving
ok((await save(SAM, file('a'))) === '42501', 'a member cannot save a score');
ok((await save(OUTSIDER, file('a'))) === '42501', "another band's admin cannot either");
ok((await save(ADMIN, file('missing'))) === '22023', 'a file that is not there is refused');
ok((await save(ADMIN, file('a'), { song: THEIRS })) === '42501', "nor a score on another band's song");
await db.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('song-scores', '${file('t', OTHER, THEIRS)}')`);
ok((await save(ADMIN, file('t', OTHER, THEIRS))) === '22023', "another band's file is refused");
ok((await save(ADMIN, file('a'), { source: 'fax' })) === '23514', 'an unknown source is refused');
ok(one(await save(ADMIN, file('a'), { players: { P1: [SAM], P2: [LENA, ADMIN] } }))?.unused.length === 0, 'an admin saves it, with its players');
ok((await players()) === '3:P2 4:P1 5:P2', 'two people can share a part');
ok((await as(SAM, `SELECT path FROM song_scores`)).length === 1 && (await as(SAM, `SELECT * FROM song_score_players`)).length === 3, 'members see the score and who plays what');
ok((await as(OUTSIDER, `SELECT path FROM song_scores`)).length === 0 && (await as(OUTSIDER, `SELECT * FROM song_score_players`)).length === 0, 'another band sees neither');
ok((await as(null, `SELECT path FROM song_scores`)) === '42501', 'signed out: no access');
ok((await as(ADMIN, `UPDATE song_scores SET file_name = 'x'`)) === '42501', 'nobody writes the table directly');
ok((await as(ADMIN, `SELECT public.bw_set_score_players('${SONG}', '{}'::jsonb)`)) === '42501', 'nor calls the inner function');

// Who is told
const told = async () => {
  const r = (await db.query(`SELECT user_id, title, body, data FROM notifications ORDER BY user_id, created_at`)).rows;
  await db.exec('DELETE FROM notifications');
  return r;
};
const first = await told();
ok(first.length === 2 && first.every((n) => n.user_id !== ADMIN), 'the members given a part are told, not who gave it');
ok(first[0].title === 'La tua parte · Harbor Lights' && first[0].body === 'Jonah R. ti ha dato Trumpet 1. È pronta nel brano.', 'in their language');
ok(first[1].body === 'Jonah R. gave you Bass. It’s ready to play in the song.' && first[1].data.kind === 'summary' && first[1].data.song_id === SONG, 'pushed as a song summary, which opens the song');

// Giving out the parts
const assign = (who, p) => as(who, `SELECT public.bw_assign_score_parts('${SONG}', '${JSON.stringify(p)}'::jsonb)`);
ok((await assign(SAM, { P2: [SAM] })) === '42501', 'a member cannot give out the parts');
ok((await assign(ADMIN, { P9: [SAM] })) === '22023', 'a part the score does not have is refused');
ok((await assign(ADMIN, { P1: SAM })) === '22023', 'a wrong shape is refused');
ok((await assign(ADMIN, [])) === '22023' && (await players()) === '3:P2 4:P1 5:P2', 'and what was there stays');
await assign(ADMIN, { P1: [LEFT, LENA, 'nobody'], P2: [LENA] });
ok((await told()).map((n) => n.user_id).join() === LENA, 'only who has another part now is told');
await assign(ADMIN, { P1: [LENA] });
ok((await told()).length === 0, 'the same part again tells nobody');
ok((await players()) === '5:P1', 'who is not in the band is skipped, and nobody plays two parts');

// A corrected file
await assign(ADMIN, { P1: [SAM], P2: [LENA] });
await told();
await upload(ADMIN, file('b'));
await upload(ADMIN, file('half'));
await upload(ADMIN, file('now'));
await db.query(`UPDATE storage.objects SET created_at = now() - interval '2 hours' WHERE name = '${file('half')}'`);
ok(one(await save(ADMIN, file('b'), { parts: JSON.stringify([{ id: 'P1', name: 'Trumpet 1' }]) }))?.unused.join() === [file('a'), file('half')].join(), 'a new file answers with the old one, and with an upload that was never saved (not one of a moment ago)');
ok((await players()) === '4:P1', 'who plays a part it still has keeps it');
// The same id is another instrument now: nobody finds a flute under their name.
await save(ADMIN, file('b'), { parts: JSON.stringify([{ id: 'P1', name: 'Flute' }, { id: 'P2', name: 'Trumpet 1' }]) });
ok((await players()) === '', 'a part id that is another instrument now is nobody’s');
await save(ADMIN, file('b'), { parts: JSON.stringify([{ id: 'P1', name: 'Trumpet 1' }, { id: 'P2', name: 'Bass' }]), players: { P1: [SAM] } });
await told();
await save(ADMIN, file('b'), { parts: JSON.stringify([{ id: 'P1', name: 'Flute' }, { id: 'P2', name: 'Trumpet 1' }]), players: { P2: [SAM] } });
ok((await told()).length === 0, 'the same part under another id tells nobody');
await save(ADMIN, file('b'), { parts: JSON.stringify([{ id: 'P1', name: 'Trumpet 1' }, { id: 'P2', name: 'Bass' }]), players: { P2: [SAM] } });
ok((await told()).length === 1, 'another part under the same id tells them');
await save(ADMIN, file('b'), { players: { P1: [SAM] } });
await told();
// Room for a few uploads per song, for a song of the band.
await db.exec(`INSERT INTO storage.objects (bucket_id, name) SELECT 'song-scores', '${BAND}/${SONG}/x' || n || '.mxl' FROM generate_series(1, 20) n`);
ok((await upload(ADMIN, file('more'))) === '42501', 'a song’s folder is not filled without end');
await db.exec(`UPDATE storage.objects SET created_at = now() - interval '2 hours' WHERE name LIKE '%/x%'`);
ok((await upload(ADMIN, file('later'))) === 1, 'and can again an hour later: files left behind never lock a song');
await db.exec(`DELETE FROM storage.objects WHERE name LIKE '%/x%' OR name IN ('${file('half')}', '${file('now')}')`);
ok((await upload(ADMIN, file('t', BAND, THEIRS))) === '42501', 'nor a file kept under a song that is not the band’s');
const drop = (who, name) => as(who, `DELETE FROM storage.objects WHERE name = '${name}'`);
await drop(ADMIN, file('b'));
ok((await objects()).includes(file('b')), 'a file in use is not deleted');
await drop(SAM, file('a'));
ok((await objects()).includes(file('a')), 'nor by a member');
await drop(ADMIN, file('a'));
ok(!(await objects()).includes(file('a')), 'the old one is');

// Removing
ok((await as(SAM, `SELECT public.bw_remove_score('${SONG}')`)) === '42501', 'a member cannot remove it');
ok(one(await as(ADMIN, `SELECT public.bw_remove_score('${SONG}')`))?.unused.join() === file('b'), 'an admin can, and gets the file back');
ok((await players()) === '', 'the players go with it');
ok(one(await as(ADMIN, `SELECT public.bw_remove_score('${SONG}')`))?.unused.length === 0, 'twice is fine');
await save(ADMIN, file('b'), { players: { P1: [SAM] } });
await db.query(`DELETE FROM songs WHERE id = '${SONG}'`);
ok((await db.query(`SELECT 1 FROM song_scores`)).rows.length === 0, 'a deleted song takes its score along');
await drop(ADMIN, file('b'));
ok(!(await objects()).includes(file('b')), 'and its file can go');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
