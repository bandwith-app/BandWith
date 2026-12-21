// Local check of migration 285 (who saved a song last, Dec 20 feedback #251)
// without Docker: PGlite with songs and the member/admin policies.
// Failing first: with /dev/null as the migration there is no updated_by, so
// the editor can't say "Marta changed these notes".
//
//   mkdir -p /tmp/pg285 && cd /tmp/pg285 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/song_updated_by.pglite.mjs . && node song_updated_by.pglite.mjs <repo>
//   node song_updated_by.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/285_song_updated_by.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN_A, MARTA, MEMBER, SONG] = [1, 2, 3, 4, 20].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, notes text, bpm int,
  updated_at timestamptz DEFAULT now());
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN NEW.updated_at = clock_timestamp(); RETURN NEW; END; $f$;
CREATE TRIGGER update_songs_updated_at BEFORE UPDATE ON public.songs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Band members can view songs" ON public.songs FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
CREATE POLICY songs_admin_update ON public.songs FOR UPDATE TO authenticated
  USING (public.bw_is_band_admin(band_id)) WITH CHECK (public.bw_is_band_admin(band_id));
CREATE POLICY songs_admin_insert ON public.songs FOR INSERT TO authenticated WITH CHECK (public.bw_is_band_admin(band_id));
GRANT SELECT, INSERT, UPDATE ON public.songs TO authenticated;
GRANT SELECT ON public.band_members TO authenticated;
INSERT INTO band_members VALUES ('${BAND}','${ADMIN_A}','admin',true), ('${BAND}','${MARTA}','admin',true), ('${BAND}','${MEMBER}','member',true);
INSERT INTO songs (id, band_id, title, notes, bpm) VALUES ('${SONG}', '${BAND}', 'Paper Boats', 'Capo 2 on acoustic.', 96);
`);

async function as(user, fn) {
  await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', true); SET LOCAL ROLE authenticated;`);
  try { const r = await fn(); await db.exec('COMMIT'); return r; } catch (e) { await db.exec('ROLLBACK'); throw e; }
}
const row = async () => (await db.query(`SELECT * FROM songs WHERE id = $1`, [SONG])).rows[0];

await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8')); // idempotent
ok(true, 'migration runs twice');

const before = await row();
ok('updated_by' in before && before.updated_by === null, `no backfill: an older song has nobody (${before.updated_by})`);
ok(before.notes === 'Capo 2 on acoustic.' && before.bpm === 96, 'the migration changes no row');

// The editor's guarded save: A loaded the song, Marta saved first.
const loadedAt = (await as(ADMIN_A, () => db.query(`SELECT updated_at FROM songs WHERE id = $1`, [SONG]))).rows[0].updated_at;
await as(MARTA, () => db.query(`UPDATE songs SET notes = 'Start on the bass' WHERE id = $1`, [SONG]));
const mine = await as(ADMIN_A, () => db.query(`UPDATE songs SET notes = 'Slow intro' WHERE id = $1 AND updated_at = $2 RETURNING id`, [SONG, loadedAt]));
ok(mine.rows.length === 0, 'A\'s save over the copy A loaded writes nothing after Marta\'s');
const seen = (await as(ADMIN_A, () => db.query(`SELECT notes, updated_by FROM songs WHERE id = $1`, [SONG]))).rows[0];
ok(seen?.updated_by === MARTA && seen.notes === 'Start on the bass', `A reads who saved meanwhile: Marta (${seen?.updated_by})`);

// A member reads it too (the band sees the song as it is).
const asMember = (await as(MEMBER, () => db.query(`SELECT updated_by FROM songs WHERE id = $1`, [SONG]))).rows[0];
ok(asMember?.updated_by === MARTA, 'a member reads who saved last');

// A client can't name someone else: the trigger writes the caller.
await as(ADMIN_A, () => db.query(`UPDATE songs SET notes = 'Start on the bass\nSlow intro', updated_by = $2 WHERE id = $1`, [SONG, MARTA]));
ok((await row()).updated_by === ADMIN_A, 'a sent updated_by is replaced by the caller');

// A new song names its author.
await as(MARTA, () => db.query(`INSERT INTO songs (id, band_id, title) VALUES ($1, $2, 'Harbor Lights')`, [id(21), BAND]));
ok((await db.query(`SELECT updated_by FROM songs WHERE id = $1`, [id(21)])).rows[0]?.updated_by === MARTA, 'an inserted song names who added it');

// A server write (no user) names nobody.
await db.query(`UPDATE songs SET bpm = 100 WHERE id = $1`, [SONG]);
ok((await row()).updated_by === null, 'a server write names nobody');

// Members still can't write songs (RLS unchanged).
const refused = await as(MEMBER, () => db.query(`UPDATE songs SET notes = 'x' WHERE id = $1 RETURNING id`, [SONG]));
ok(refused.rows.length === 0, 'a member still writes nothing');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
