// Local check of migration 267 (Codex final audit 12-18, songs #8): a key /
// tempo / length suggestion applied in Song info is marked handled with
// p_applied '{}' and never writes the band notes: notes another admin saved
// after the suggestion was opened stay. Every other review is as 197 made it.
//
// PGlite with the pieces of the schema the RPC touches, then 197's
// bw_review_song_suggestion (the live body), then 267. Failing first: with
// /dev/null as the 267 file the "notes stay" checks FAIL.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_details_review_keeps_notes.pglite.mjs <repo> <267-file>
//   node song_details_review_keeps_notes.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/267_song_details_review_keeps_notes.sql`;
const db = new PGlite();
const q = (sql, p) => db.query(sql, p);
let fails = 0;
const ok = (cond, msg) => {
  if (!cond) {
    fails++;
    console.log('FAIL', msg);
  } else console.log('ok  ', msg);
};

const BAND = '00000000-0000-0000-0000-0000000000b1';
const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const OTHER = '00000000-0000-0000-0000-0000000000a2';
const MEMBER = '00000000-0000-0000-0000-0000000000c1';
const SONG = '00000000-0000-0000-0000-00000000005a';

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, status text, audio_url text, chart_url text,
  notes text, lyrics text, chord_chart jsonb, bpm int);
CREATE TABLE public.song_suggestions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, song_id uuid, kind text,
  proposed jsonb NOT NULL DEFAULT '{}', original jsonb NOT NULL DEFAULT '{}', applied jsonb, message text, reason text,
  status text DEFAULT 'pending', created_by uuid, reviewed_by uuid, reviewed_at timestamptz);
CREATE TABLE public.notices (song_id uuid, fields text[]);
CREATE FUNCTION public.bw_notify_song_suggestion_outcome(uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;
CREATE FUNCTION public.bw_notify_song_updated(p_song uuid, p_fields text[]) RETURNS void LANGUAGE sql
  AS $$ INSERT INTO public.notices VALUES (p_song, p_fields) $$;
CREATE FUNCTION public.bw_song_files_claim_for(text[], uuid, boolean, uuid) RETURNS text[] LANGUAGE sql AS $$ SELECT '{}'::text[] $$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
GRANT EXECUTE ON FUNCTION public.bw_is_band_admin(uuid, uuid) TO authenticated;
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${OTHER}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true);
`);

// The live body: 197's bw_review_song_suggestion.
const m197 = readFileSync(`${REPO}/supabase/migrations/197_song_files_adopted.sql`, 'utf8');
const from = m197.indexOf('CREATE OR REPLACE FUNCTION public.bw_review_song_suggestion(');
const to = m197.indexOf('\n', m197.indexOf('GRANT EXECUTE ON FUNCTION public.bw_review_song_suggestion(', from)) + 1;
await db.exec(m197.slice(from, to));
await db.exec(readFileSync(MIG, 'utf8'));

const asUser = async (user, sql, params) => {
  await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', true); SET LOCAL ROLE authenticated;`);
  try {
    const r = await q(sql, params);
    await db.exec('COMMIT');
    return { r };
  } catch (error) {
    await db.exec('ROLLBACK');
    return { error };
  }
};
const reset = async (notes) => {
  await db.exec(`DELETE FROM public.song_suggestions; DELETE FROM public.songs; DELETE FROM public.notices;`);
  await q(`INSERT INTO public.songs (id, band_id, title, status, notes, bpm) VALUES ($1, $2, 'Queensboro', 'ready', $3, 92)`, [SONG, BAND, notes]);
};
const suggest = async (proposedNote) => {
  const r = await q(
    `INSERT INTO public.song_suggestions (band_id, song_id, kind, proposed, original, message, created_by)
     VALUES ($1, $2, 'note', $3, '{"notes":"Capo 2"}', $4, $5) RETURNING id`,
    [BAND, SONG, JSON.stringify({ note: proposedNote }), '<!--bw:details {"bpm":96}-->', MEMBER],
  );
  return r.rows[0].id;
};
const review = (user, id, applied, edited = true) =>
  asUser(user, `SELECT public.bw_review_song_suggestion($1, 'accept', NULL, $2::jsonb, $3) AS res`, [id, applied == null ? null : JSON.stringify(applied), edited]);
const row = async () => (await q(`SELECT notes FROM public.songs WHERE id = $1`, [SONG])).rows[0];
const sug = async (id) => (await q(`SELECT status, applied FROM public.song_suggestions WHERE id = $1`, [id])).rows[0];

// 1. The audit's case: a BPM suggestion opened with notes "Capo 2"; another admin then saves
// new notes; the first admin applies the BPM in Song info, then the review marks it handled.
await reset('Capo 2');
let id = await suggest('BPM: 92 to 96');
await db.exec(`UPDATE public.songs SET notes = 'Capo 2 · count in on the hi-hat' WHERE id = '${SONG}'`);
let res = await review(ADMIN, id, {});
ok(!res.error, `handled with '{}': no error (${res.error?.message ?? ''})`);
ok((await row()).notes === 'Capo 2 · count in on the hi-hat', "the other admin's newer notes stay (not the snapshot, not the suggestion's text)");
const s1 = await sug(id);
ok(s1.status === 'accepted_edited', `the suggestion is accepted (edited): ${s1.status}`);
ok(JSON.stringify(s1.applied) === '{}', `nothing recorded as applied: ${JSON.stringify(s1.applied)}`);
ok((await q(`SELECT count(*)::int AS n FROM public.notices`)).rows[0].n === 0, 'no "song updated" notice (nothing in the song changed here)');

// 2. Notes that were empty stay empty (the old snapshot path could write null over new notes too).
await reset(null);
id = await suggest('Key: Bb to C');
res = await review(ADMIN, id, {});
ok(!res.error && (await row()).notes === null, 'empty notes stay empty: the suggestion text is not appended');

// 3. Unchanged: a plain note accepted as it is is appended; an edited one replaces the notes.
await reset('Capo 2');
id = await suggest('Watch the stop in bar 8');
res = await review(ADMIN, id, null, false);
ok(!res.error && (await row()).notes === 'Capo 2\n\nWatch the stop in bar 8', 'a plain note accepted as it is is added to the notes, as before');
await reset('Capo 2');
id = await suggest('Watch the stop in bar 8');
res = await review(ADMIN, id, { notes: 'Edited by the admin' });
ok(!res.error && (await row()).notes === 'Edited by the admin', 'an edited note replaces the notes, as before');

// 4. Still admins only.
await reset('Capo 2');
id = await suggest('BPM: 92 to 96');
res = await review(MEMBER, id, {});
ok(!!res.error && /Only band admins/.test(res.error.message), 'a member still cannot review');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
