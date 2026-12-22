// Local check of migration 304 (audit of #725, M5): accepting a lyrics or
// chords correction, or a note "with changes", over a song another admin
// saved meanwhile writes nothing and answers with the song's texts now.
// Everything else is 267's bw_review_song_suggestion, unchanged.
//
// PGlite with the pieces of the schema the RPC touches, then 267, then 304
// twice. Failing first: with /dev/null as the 304 file the function is
// missing and the checks FAIL.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_suggestion_not_over_newer.pglite.mjs <repo> [304-file]
//   node song_suggestion_not_over_newer.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/304_song_suggestion_not_over_newer.sql`;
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

await db.exec(readFileSync(`${REPO}/supabase/migrations/267_song_details_review_keeps_notes.sql`, 'utf8'));
const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
await db.exec(mig); // applied twice: same result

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
const OPENED = { lyrics: 'Every horn a little louder', chord_chart: null, notes: 'Capo 2' };
const reset = async (song = OPENED) => {
  await db.exec(`DELETE FROM public.song_suggestions; DELETE FROM public.songs; DELETE FROM public.notices;`);
  await q(`INSERT INTO public.songs (id, band_id, title, status, lyrics, chord_chart, notes) VALUES ($1, $2, 'Ferry Lights', 'ready', $3, $4, $5)`,
    [SONG, BAND, song.lyrics, song.chord_chart ? JSON.stringify(song.chord_chart) : null, song.notes]);
};
const suggest = async (kind, proposed) =>
  (await q(`INSERT INTO public.song_suggestions (band_id, song_id, kind, proposed, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [BAND, SONG, kind, JSON.stringify(proposed), MEMBER])).rows[0].id;
const review = (user, sid, { decision = 'accept', applied = null, edited = false, seen = null } = {}) =>
  asUser(user, `SELECT public.bw_review_song_suggestion_seen($1, $2, NULL, $3::jsonb, $4, $5::jsonb) AS res`,
    [sid, decision, applied && JSON.stringify(applied), edited, seen && JSON.stringify(seen)]).then((x) => ({ error: x.error, res: x.r?.rows[0].res }));
const row = async () => (await q(`SELECT lyrics, chord_chart, notes FROM public.songs WHERE id = $1`, [SONG])).rows[0];
const status = async (sid) => (await q(`SELECT status FROM public.song_suggestions WHERE id = $1`, [sid])).rows[0].status;
const FIX = { lyrics: 'Every horn louder' };
const NEWER = 'Every horn a little louder\nOn the river';

// 1. Another admin saved new lyrics after this one opened the suggestion.
await reset();
let sid = await suggest('lyrics', FIX);
await q(`UPDATE public.songs SET lyrics = $1 WHERE id = $2`, [NEWER, SONG]);
let r = await review(ADMIN, sid, { seen: { lyrics: OPENED.lyrics } });
ok(r.res?.conflict === true && r.res?.current?.lyrics === NEWER, `refused, with the lyrics as they are now (${r.error?.message ?? JSON.stringify(r.res)})`);
ok((await row()).lyrics === NEWER, "the other admin's lyrics stay");
ok((await status(sid)) === 'pending', 'the suggestion stays waiting');
ok((await q(`SELECT count(*)::int AS n FROM public.notices`)).rows[0].n === 0, 'nobody is told of a change');
// Chosen after seeing both: it goes in.
r = await review(ADMIN, sid, { seen: { lyrics: NEWER } });
ok(r.res?.status === 'accepted' && (await row()).lyrics === FIX.lyrics, `chosen after seeing the newer text: accepted (${r.error?.message ?? ''})`);

// 2. "Accept with changes": the same, for the lyrics and for a note.
await reset();
sid = await suggest('lyrics', FIX);
await q(`UPDATE public.songs SET lyrics = $1 WHERE id = $2`, [NEWER, SONG]);
r = await review(ADMIN, sid, { applied: { lyrics: 'Every horn, louder' }, edited: true, seen: { lyrics: OPENED.lyrics } });
ok(r.res?.conflict === true && (await row()).lyrics === NEWER, 'accept with changes: refused too');
sid = await suggest('note', { note: 'Watch bar 8' });
await q(`UPDATE public.songs SET notes = 'Capo 3' WHERE id = $1`, [SONG]);
r = await review(ADMIN, sid, { applied: { notes: 'Capo 2, watch bar 8' }, edited: true, seen: { notes: 'Capo 2' } });
ok(r.res?.conflict === true && r.res?.current?.notes === 'Capo 3' && (await row()).notes === 'Capo 3', 'a note with changes: the newer notes stay');

// 3. The chord chart the correction replaces.
const chart = (c) => ({ v: 1, sections: [{ label: 'A', bars: [{ chords: [c] }] }] });
await reset({ ...OPENED, chord_chart: chart('D') });
sid = await suggest('chords', { ...FIX, chord_chart: chart('G') });
await q(`UPDATE public.songs SET chord_chart = $1 WHERE id = $2`, [JSON.stringify(chart('A')), SONG]);
r = await review(ADMIN, sid, { seen: { lyrics: OPENED.lyrics, chord_chart: chart('D') } });
ok(r.res?.conflict === true && (await row()).chord_chart.sections[0].bars[0].chords[0] === 'A', 'a newer chord chart stays');
await reset();
sid = await suggest('chords', { ...FIX, chord_chart: chart('G') });
r = await review(ADMIN, sid, { seen: { lyrics: OPENED.lyrics, chord_chart: null } });
ok(r.res?.status === 'accepted', `no chart then and now: accepted (${r.error?.message ?? JSON.stringify(r.res)})`);

// 4. Unchanged, or empty written two ways: as 267.
await reset({ ...OPENED, lyrics: null });
sid = await suggest('lyrics', FIX);
await q(`UPDATE public.songs SET notes = 'Something else' WHERE id = $1`, [SONG]);
r = await review(ADMIN, sid, { seen: { lyrics: '' } });
ok(r.res?.status === 'accepted' && (await row()).lyrics === FIX.lyrics && (await row()).notes === 'Something else', 'a change to another field is no conflict');
await reset();
sid = await suggest('lyrics', FIX);
await q(`UPDATE public.songs SET lyrics = $1 WHERE id = $2`, [NEWER, SONG]);
r = await review(ADMIN, sid, { decision: 'reject', seen: { lyrics: OPENED.lyrics } });
ok(r.res?.status === 'rejected' && (await row()).lyrics === NEWER, 'a rejection is never stopped');

// 5. Who: 267's refusals, and nothing of the song shown to them.
await reset();
sid = await suggest('lyrics', FIX);
r = await review(MEMBER, sid, { seen: { lyrics: 'other' } });
ok(!r.res && /Only band admins/.test(r.error?.message ?? ''), 'a member is refused and gets no text');
await review(ADMIN, sid, { seen: { lyrics: OPENED.lyrics } });
r = await review(OTHER, sid, { seen: { lyrics: 'other' } });
ok(!r.res && /already reviewed/.test(r.error?.message ?? ''), 'already reviewed: says so, no conflict');
const g = (await q(`SELECT has_function_privilege('authenticated', oid, 'EXECUTE') AS auth, has_function_privilege('anon', oid, 'EXECUTE') AS anon, prosecdef, proconfig
                      FROM pg_proc WHERE proname = 'bw_review_song_suggestion_seen'`)).rows[0];
ok(g?.auth === true && g?.anon === false, 'EXECUTE for authenticated, not anon');
ok(g?.prosecdef === true && String(g?.proconfig).includes('search_path=public'), 'SECURITY DEFINER with search_path public');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
