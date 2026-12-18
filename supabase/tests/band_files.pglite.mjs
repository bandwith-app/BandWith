// Migration 255 (audit 12-15 D-20): the band's shared files. Members see and
// download them, admins upload, rename and delete; subs and outsiders see
// nothing; anon nothing. Same rules on the storage bucket band-files.
//
// PGlite with stand-ins for Supabase's auth and storage and the real
// bw_my_band_ids, then the migration. Failing first: with /dev/null as the
// migration there is no table and every check FAILs.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node band_files.pglite.mjs <repo> [255-file]
//   node band_files.pglite.mjs <repo> /dev/null    # before: FAILs expected
//
// Then 264's read policy on the bucket (Codex delta 12-17 H6): a member reads
// an object only while its band_files row exists, an admin of the band reads
// every object of it, an outsider never. With /dev/null as the 264 file
// (fourth argument) that section fails.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/255_band_files.sql`;
const F264 = process.argv[4] ?? `${REPO}/supabase/migrations/264_quotes_privacy_audit_1217.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, OTHER_BAND, ADMIN, MEMBER, SUB, OUTSIDER, LEFT, OTHER_MEMBER] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public, auth, storage TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid DEFAULT auth.uid());
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO authenticated;

CREATE TABLE public.profiles (id uuid PRIMARY KEY);
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
-- Subs live apart (band_deputies): never band members.
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid, user_id uuid);
CREATE FUNCTION public.bw_my_band_ids() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT COALESCE(array_agg(band_id::text), '{}') FROM band_members WHERE user_id = auth.uid() AND COALESCE(is_active, true); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
GRANT EXECUTE ON FUNCTION public.bw_my_band_ids(), public.bw_is_band_admin(uuid, uuid) TO authenticated;

INSERT INTO public.profiles (id) VALUES ('${ADMIN}'), ('${MEMBER}'), ('${SUB}'), ('${OUTSIDER}'), ('${LEFT}'), ('${OTHER_MEMBER}');
INSERT INTO public.bands (id) VALUES ('${BAND}'), ('${OTHER_BAND}');
INSERT INTO public.band_members (band_id, user_id, role, is_active) VALUES
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true), ('${BAND}', '${LEFT}', 'member', false),
  ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true), ('${OTHER_BAND}', '${OTHER_MEMBER}', 'member', true);
INSERT INTO public.band_deputies (id, band_id, user_id) VALUES ('${id(50)}', '${BAND}', '${SUB}');
`);

try {
  await db.exec(readFileSync(MIG, 'utf8'));
} catch (e) {
  console.log('FAIL migration does not run:', e.message);
  fails++;
}

const as = async (user, sql) => {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claims', '${user ? JSON.stringify({ sub: user }) : ''}', false);`);
  await db.exec(user ? 'SET ROLE authenticated' : 'SET ROLE anon');
  try {
    return { rows: (await db.query(sql)).rows, error: null };
  } catch (e) {
    return { rows: [], error: e.message };
  } finally {
    await db.exec('RESET ROLE');
  }
};
const REF = (band, f) => `sb://band-files/${band}/${f}`;

// Admin uploads: object first, then the row.
let r = await as(ADMIN, `INSERT INTO storage.objects (bucket_id, name) VALUES ('band-files', '${BAND}/load-in.pdf') RETURNING name`);
ok(!r.error && r.rows.length === 1, `admin puts a file in the band's folder (${r.error ?? ''})`);
r = await as(ADMIN, `INSERT INTO public.band_files (band_id, name, mime, size, ref) VALUES ('${BAND}', 'The Loft load-in.pdf', 'application/pdf', 1200, '${REF(BAND, 'load-in.pdf')}') RETURNING id, uploaded_by`);
ok(!r.error && r.rows[0]?.uploaded_by === ADMIN, `admin adds the row, uploader = admin (${r.error ?? ''})`);
const fileId = r.rows[0]?.id;

// Members see and download; they can't upload, rename or delete.
r = await as(MEMBER, `SELECT name FROM public.band_files`);
ok(r.rows.length === 1 && r.rows[0].name === 'The Loft load-in.pdf', 'a member sees the band file');
r = await as(MEMBER, `SELECT name FROM storage.objects WHERE bucket_id = 'band-files'`);
ok(r.rows.length === 1, 'a member can download it from storage');
r = await as(MEMBER, `INSERT INTO public.band_files (band_id, name, ref) VALUES ('${BAND}', 'mine.pdf', '${REF(BAND, 'mine.pdf')}')`);
ok(!!r.error, 'a member cannot add a row');
r = await as(MEMBER, `INSERT INTO storage.objects (bucket_id, name) VALUES ('band-files', '${BAND}/mine.pdf')`);
ok(!!r.error, 'a member cannot upload to the bucket');
r = await as(MEMBER, `UPDATE public.band_files SET name = 'x' RETURNING id`);
ok(!r.error && r.rows.length === 0, 'a member cannot rename');
r = await as(MEMBER, `DELETE FROM public.band_files RETURNING id`);
ok(!r.error && r.rows.length === 0, 'a member cannot delete a row');
r = await as(MEMBER, `DELETE FROM storage.objects WHERE bucket_id = 'band-files' RETURNING id`);
ok(!r.error && r.rows.length === 0, 'a member cannot delete the stored file');

// Subs, people who left, other bands and anon: nothing.
for (const [who, name] of [[SUB, 'a sub'], [LEFT, 'someone who left'], [OUTSIDER, 'another band\'s admin'], [OTHER_MEMBER, 'another band\'s member']]) {
  r = await as(who, `SELECT id FROM public.band_files`);
  ok(r.rows.length === 0, `${name} sees no band file`);
  r = await as(who, `SELECT id FROM storage.objects WHERE bucket_id = 'band-files'`);
  ok(r.rows.length === 0, `${name} cannot download it`);
}
r = await as(OUTSIDER, `INSERT INTO public.band_files (band_id, name, ref) VALUES ('${BAND}', 'x.pdf', '${REF(BAND, 'x.pdf')}')`);
ok(!!r.error, "another band's admin cannot add to this band");
r = await as(OUTSIDER, `INSERT INTO storage.objects (bucket_id, name) VALUES ('band-files', '${BAND}/x.pdf')`);
ok(!!r.error, "another band's admin cannot upload to this band's folder");
// Nobody but this band's admins can upload or add a row (hub condition for 255).
for (const [who, name] of [[SUB, 'a sub'], [OTHER_MEMBER, "another band's member"], [LEFT, 'someone who left']]) {
  r = await as(who, `INSERT INTO storage.objects (bucket_id, name) VALUES ('band-files', '${BAND}/${name.length}.pdf')`);
  ok(!!r.error, `${name} cannot upload to this band's folder`);
  r = await as(who, `INSERT INTO public.band_files (band_id, name, ref) VALUES ('${BAND}', 'y.pdf', '${REF(BAND, 'y.pdf')}')`);
  ok(!!r.error, `${name} cannot add a row`);
}
r = await as(null, `SELECT id FROM public.band_files`);
ok(!!r.error, 'anon has no access');
r = await as(null, `SELECT id FROM storage.objects WHERE bucket_id = 'band-files'`);
ok(!!r.error || r.rows.length === 0, `anon cannot list the bucket (${r.error ?? r.rows.length})`);
r = await as(null, `INSERT INTO storage.objects (bucket_id, name) VALUES ('band-files', '${BAND}/anon.pdf')`);
ok(!!r.error, 'anon cannot upload');

// The row must point into its own band's folder.
r = await as(OUTSIDER, `INSERT INTO public.band_files (band_id, name, ref) VALUES ('${OTHER_BAND}', 'x.pdf', '${REF(BAND, 'x.pdf')}')`);
ok(!!r.error, "a row can't point into another band's folder");

// Rename: the name changes, nothing else can.
r = await as(ADMIN, `UPDATE public.band_files SET name = 'Load-in, The Loft.pdf', ref = '${REF(BAND, 'other.pdf')}', uploaded_by = '${MEMBER}' WHERE id = '${fileId}' RETURNING name, ref, uploaded_by`);
ok(!r.error && r.rows[0]?.name === 'Load-in, The Loft.pdf' && r.rows[0]?.ref === REF(BAND, 'load-in.pdf') && r.rows[0]?.uploaded_by === ADMIN,
  `admin renames; ref and uploader stay (${r.error ?? JSON.stringify(r.rows[0])})`);

// Delete.
r = await as(ADMIN, `DELETE FROM storage.objects WHERE bucket_id = 'band-files' RETURNING id`);
ok(!r.error && r.rows.length === 1, 'admin deletes the stored file');
r = await as(ADMIN, `DELETE FROM public.band_files RETURNING id`);
ok(!r.error && r.rows.length === 1, 'admin deletes the row');

// The bucket is private.
r = await db.query(`SELECT public FROM storage.buckets WHERE id = 'band-files'`);
ok(r.rows[0]?.public === false, 'the band-files bucket is private');
r = await db.query(`SELECT file_size_limit::bigint AS lim, allowed_mime_types AS types FROM storage.buckets WHERE id = 'band-files'`);
ok(Number(r.rows[0]?.lim) === 25 * 1024 * 1024, `25 MB a file (${r.rows[0]?.lim})`);
const types = [...(r.rows[0]?.types ?? [])].sort();
ok(types.includes('application/pdf') && types.includes('image/jpeg') && types.includes('audio/mpeg') && types.includes('text/plain')
  && types.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'pdf, pictures, recordings, text and Word are allowed');
ok(types.every((m) => m === 'application/pdf' || m === 'text/plain' || m.startsWith('image/') || m.startsWith('audio/')
  || m === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), `nothing else: no spreadsheets, csv or old Office (${types.join(', ')})`);

// Safe to run twice.
try {
  await db.exec(readFileSync(MIG, 'utf8'));
  ok(true, 'runs a second time');
} catch (e) {
  ok(false, `runs a second time: ${e.message}`);
}

// ── 264 (H6): a member reads an object only while its row exists ──
{
  const src = readFileSync(F264, 'utf8');
  const at = src.indexOf('CREATE INDEX IF NOT EXISTS band_files_ref_idx');
  if (at >= 0) await db.exec(src.slice(at, src.indexOf('\n  );\n', at) + 5));
  // A file whose row was deleted while its storage removal failed (an orphan), and one still listed.
  await as(ADMIN, `INSERT INTO storage.objects (bucket_id, name) VALUES ('band-files', '${BAND}/orphan.pdf'), ('band-files', '${BAND}/w9.pdf')`);
  await as(ADMIN, `INSERT INTO public.band_files (band_id, name, ref) VALUES ('${BAND}', 'W-9.pdf', '${REF(BAND, 'w9.pdf')}')`);
  const seen = async (who) => (await as(who, `SELECT name FROM storage.objects WHERE bucket_id = 'band-files' ORDER BY name`)).rows.map((x) => x.name);
  let names = await seen(MEMBER);
  ok(!names.includes(`${BAND}/orphan.pdf`), `264: a member can't read an object with no row (${names.join(', ')})`);
  ok(names.includes(`${BAND}/w9.pdf`), '264: a member reads an object with its row');
  names = await seen(ADMIN);
  ok(names.includes(`${BAND}/orphan.pdf`) && names.includes(`${BAND}/w9.pdf`), `264: an admin reads both (${names.join(', ')})`);
  r = await as(ADMIN, `DELETE FROM storage.objects WHERE bucket_id = 'band-files' AND name = '${BAND}/orphan.pdf' RETURNING name`);
  ok(!r.error && r.rows.length === 1, '264: and can still clean the orphan up (delete … returning)');
  for (const [who, name] of [[OUTSIDER, "another band's admin"], [OTHER_MEMBER, "another band's member"], [SUB, 'a sub'], [LEFT, 'someone who left']]) {
    ok((await seen(who)).length === 0, `264: ${name} reads none of them`);
  }
  try {
    if (at >= 0) await db.exec(src.slice(at, src.indexOf('\n  );\n', at) + 5));
    ok(true, '264: its part runs a second time');
  } catch (e) {
    ok(false, `264: its part runs a second time: ${e.message}`);
  }
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
