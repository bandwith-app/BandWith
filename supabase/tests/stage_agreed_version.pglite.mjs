// Migration 300 (Dec 20 feedback, block 8: cases 258, 259, 260): "Venue
// agreed" holds for the version the venue agreed to, and two admins on the
// same stage never overwrite each other.
//
// Before (the real 092 table and policies, 205/206/208/209's columns, 209's
// venue page and 210's answer, as w8-rider.pglite.mjs reproduced them):
//   259: the venue answers "Looks good", an admin changes the plot: agreed
//        stays true, for a stage the venue never saw.
//   260: admin B saves from a screen loaded before admin A's change and the
//        venue's answer: A's mixer and list and the venue's answer are gone.
//   258: the venue page of a rider whose stage was never saved has stage
//        null; after the app's save (the new RPC) it has the plot.
// Failing first: with /dev/null as the migration the agreement stays, the
// stale save goes through and the save RPC does not exist.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node stage_agreed_version.pglite.mjs <repo> <300-file>
//   node stage_agreed_version.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/300_stage_agreed_version.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, MEMBER, OUTSIDER, OTHER_BAND, GIG, RIDER, GIG2, RIDER2, GIG3, GIG4] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(id);
const TOKEN = 'a'.repeat(64);
const TOKEN2 = 'b'.repeat(64);
const mig = (f) => readFileSync(`${REPO}/supabase/migrations/${f}`, 'utf8');

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, settings jsonb, pricing_settings jsonb, pricing_currency text);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text, full_name text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, event_type text, title text, event_date date, date date, start_time time, time time,
  end_time time, load_in_time time, soundcheck_time time, venue_name text, venue text, venue_city text);
CREATE TABLE public.contracts (id uuid PRIMARY KEY, band_id uuid, event_id uuid, type text, title varchar(255), version int NOT NULL DEFAULT 1, content text,
  event_name varchar(255), event_date date, view_token text, status varchar(20) DEFAULT 'draft', sent_at timestamptz, viewed_at timestamptz,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text, data jsonb,
  created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_event_band_id(p_event_id uuid) RETURNS uuid
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT band_id FROM events WHERE id = p_event_id; $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.bw_is_band_admin(public.bw_event_band_id(p_event_id)); $f$;
GRANT EXECUTE ON FUNCTION public.bw_event_band_id(uuid), public.bw_can_manage_event(uuid), public.bw_is_band_admin(uuid, uuid), public.bw_is_band_member(uuid, uuid) TO authenticated, anon;
GRANT SELECT ON public.profiles TO authenticated;
`);
// event_stage as 092 made it, the venue page as 105 → 205 → 206 → 209 left it, band_stage (208), the venue's answer (210).
await db.exec(mig('092_event_stage.sql'));
const m105 = mig('105_quote_link_outcome_rider_preview.sql');
await db.exec(m105.slice(m105.indexOf('DROP FUNCTION IF EXISTS public.bw_rider_view(text);'), m105.lastIndexOf('COMMIT;')));
await db.exec(mig('205_stage_input_details.sql'));
await db.exec(mig('206_stage_plot_extras_show_info.sql'));
await db.exec(`GRANT SELECT, INSERT ON public.events TO authenticated;`);
await db.exec(mig('208_band_stage.sql'));
await db.exec(mig('209_monitor_mixes.sql'));
await db.exec(mig('210_rider_venue_answer.sql'));

await db.exec(`
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MARTA}'), ('${MEMBER}'), ('${OUTSIDER}');
INSERT INTO public.profiles VALUES ('${ADMIN}', 'en', 'Leo Marino'), ('${MARTA}', 'en', 'Marta Reyes'), ('${MEMBER}', 'en', 'Sam Lee'), ('${OUTSIDER}', 'en', 'Pat Doe');
INSERT INTO public.bands (id, name, pricing_currency) VALUES ('${BAND}', 'Velvet Static', 'USD'), ('${OTHER_BAND}', 'Other Band', 'USD');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true),
  ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true);
INSERT INTO public.events (id, band_id, title, event_date) VALUES
  ('${GIG}', '${BAND}', 'Rooftop Session', current_date + 20),
  ('${GIG2}', '${BAND}', 'Hoboken Late Show', current_date + 30),
  ('${GIG3}', '${BAND}', 'Montclair Jazz Night', current_date + 40),
  ('${GIG4}', '${BAND}', 'Brooklyn Bowl', current_date + 50);
INSERT INTO public.contracts (id, band_id, event_id, type, title, version, view_token, status) VALUES
  ('${RIDER}', '${BAND}', '${GIG}', 'rider', 'Technical rider', 1, '${TOKEN}', 'sent'),
  ('${RIDER2}', '${BAND}', '${GIG2}', 'rider', 'Technical rider', 1, '${TOKEN2}', 'draft');
`);

const realNow = Date.now.bind(Date);
const clock = { ahead: 0 };
Date.now = () => realNow() + clock.ahead;
const tick = () => { clock.ahead += 10; };

const sql = readFileSync(MIG, 'utf8');
const ran = await db.exec(sql).then(() => null, (e) => e.message);
ok(!ran, `runs${ran ? `: ${ran}` : ''}`);
const twice = await db.exec(sql).then(() => null, (e) => e.message);
ok(!twice, `runs twice${twice ? `: ${twice}` : ''}`);

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE ${user ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${user ? `{"sub":"${user}"}` : ''}', false);`);
  // Back to the owner, with no user: the setup writes below are the database's own.
  try { return await db.query(q, params); } finally { await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claims', '', false);`); }
};
/** A write expected to go through; a failure shows up in the checks after it. */
const asSafe = (user, q, params = []) => as(user, q, params).catch((e) => e);
const err = async (user, q, params = []) => { try { await as(user, q, params); return null; } catch (e) { return e; } };
const row = async (gig) => (await db.query(`SELECT * FROM public.event_stage WHERE event_id = $1`, [gig])).rows[0] ?? null;
/** The app's save of 092–299: an upsert of the whole row (saveEventStage). */
const upsert = (who, gig, r) => as(who,
  `INSERT INTO public.event_stage (event_id, band_id, plots, inputs, mixer, band_brings, venue_provides, venue_agreed)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
   ON CONFLICT (event_id) DO UPDATE SET plots = EXCLUDED.plots, inputs = EXCLUDED.inputs, mixer = EXCLUDED.mixer,
     band_brings = EXCLUDED.band_brings, venue_provides = EXCLUDED.venue_provides, venue_agreed = EXCLUDED.venue_agreed RETURNING event_id`,
  [gig, BAND, JSON.stringify(r?.plots ?? []), JSON.stringify(r?.inputs ?? []), r?.mixer ?? 'XR18', JSON.stringify(r?.brings ?? []), JSON.stringify(r?.provides ?? []), r?.agreed ?? false])
  .then((x) => x.rows.length, (e) => e);
/** The app's save from 300 on. */
const save = async (who, gig, stage, expected) => {
  tick();
  try { return (await as(who, `SELECT public.bw_save_event_stage($1, $2, $3) AS v`, [gig, JSON.stringify(stage), expected])).rows[0].v; } catch (e) { return { error: e }; }
};
const answer = async (token, a, version = 1) => {
  tick();
  try { return (await as(null, `SELECT public.bw_rider_answer($1, $2, 'Jane Doyle', 'Production manager', $3, $4) AS v`, [token, a, a === 'changes' ? 'Move the drums' : null, version])).rows[0].v; } catch (e) { return { error: e }; }
};
const PLOT = [{ id: 'p1', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [{ id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.2 }] }];
const PLOT_WIDER = [{ ...PLOT[0], width_m: 12.2 }];

// ── 259: the venue agreed, then the plot changed (the old whole-row upsert) ──
await upsert(ADMIN, GIG, { plots: PLOT, brings: ['PA'], provides: ['Power 2x 20A'] });
await answer(TOKEN, 'ok');
ok((await row(GIG))?.venue_agreed === true, '259 setup: "Looks good" sets venue agreed');
tick();
await upsert(ADMIN, GIG, { plots: PLOT_WIDER, brings: ['PA'], provides: ['Power 2x 20A'], agreed: true });
let r = await row(GIG);
ok(r?.venue_agreed === false, '259: a change to the plot after the venue agreed turns "Venue agreed" off (old app path too)');
ok(r?.agreed_reset_at != null, '259: and marks the stage "changed after the venue agreed"');
ok(r?.plots?.[0]?.width_m === 12.2, '259: the change itself is kept');

// A new rider version (Send the new version) takes the mark away; the venue answers it.
await db.query(`UPDATE public.contracts SET version = 2, status = 'draft', sent_at = NULL WHERE id = $1`, [RIDER]);
r = await row(GIG);
ok(r?.agreed_reset_at == null && r?.venue_agreed === false, 'a new rider version: the mark goes, waiting for the venue');
await answer(TOKEN, 'ok', 2);
r = await row(GIG);
ok(r?.venue_agreed === true && r?.agreed_reset_at == null, 'the venue agrees to the new version: agreed, no mark');
tick();
await upsert(ADMIN, GIG, { plots: PLOT, brings: ['PA', 'Lights'], provides: ['Power 2x 20A'], agreed: true });
r = await row(GIG);
ok(r?.agreed_reset_at != null && r?.venue_agreed === false, 'band brings changed after the agreement: off again, marked');
// The venue's "Needs changes" on a new version clears it too.
await db.query(`UPDATE public.contracts SET version = 3 WHERE id = $1`, [RIDER]);
await db.query(`UPDATE public.event_stage SET venue_agreed = true WHERE event_id = $1`, [GIG]);
await upsert(ADMIN, GIG, { plots: PLOT_WIDER, brings: ['PA', 'Lights'], provides: ['Power 2x 20A'], agreed: true });
ok((await row(GIG))?.agreed_reset_at != null, 'marked again');
await answer(TOKEN, 'changes', 3);
r = await row(GIG);
ok(r?.venue_agreed === false, 'the venue asks for changes: not agreed');

// Audit 12-21 (1): the answer is for what the venue has on its page. The page sends back the
// key it was given with it; anything on it changed since: not recorded, "stale".
{
  const key = async () => (await as(null, `SELECT public.bw_rider_answer_view($1) AS v`, [TOKEN])).rows[0].v?.seen;
  const say = async (a, seen) => {
    tick();
    try {
      return (await as(null, `SELECT public.bw_rider_answer(p_token => $1, p_answer => $2, p_name => 'Ann Lee', p_role => 'Owner', p_note => $3, p_version => 3, p_seen => $4) AS v`,
        [TOKEN, a, a === 'changes' ? 'Fewer wedges' : null, seen])).rows[0].v;
    } catch (e) { return { error: e.message }; }
  };
  const count = async () => Number((await db.query(`SELECT count(*) AS n FROM public.rider_answers WHERE contract_id = $1`, [RIDER])).rows[0].n);
  const seen = await key();
  ok(typeof seen === 'string' && seen.length === 32, `the page gets a key of what it shows (${seen})`);
  const n = await count();
  await asSafe(ADMIN, `UPDATE public.event_stage SET mixer = 'Wing' WHERE event_id = $1`, [GIG]);
  const stale = await say('ok', seen);
  ok(stale?.stale === true && (await count()) === n && (await row(GIG))?.venue_agreed === false, `the mixer changed: "Looks good" is not recorded (${JSON.stringify(stale)})`);
  await db.query(`UPDATE public.contracts SET content = 'Three circuits' WHERE id = $1`, [RIDER]);
  ok((await key()) !== seen, 'the notes count too');
  const now = await key();
  await db.query(`UPDATE public.event_stage SET venue_agreed = true WHERE event_id = $1`, [GIG]);
  await db.query(`UPDATE public.event_stage SET venue_agreed = false WHERE event_id = $1`, [GIG]);
  ok((await key()) === now, 'the agreement itself does not');
  const done = await say('ok', now);
  ok(!done?.stale && !done?.error && (await row(GIG))?.venue_agreed === true, `with the key of the page as it is: agreed (${JSON.stringify(done)})`);
  // A page open since before 300, or an older one, sends no key: as before.
  ok(!(await say('changes', null))?.stale && (await row(GIG))?.venue_agreed === false, 'without a key: recorded, as before');
  const fns = (await db.query(`SELECT count(*) AS n FROM pg_proc WHERE proname = 'bw_rider_answer'`)).rows[0].n;
  ok(Number(fns) === 1, `one bw_rider_answer, so the call without a key finds it (${fns})`);
  ok((await db.query(`SELECT has_function_privilege('anon', p.oid, 'EXECUTE') AS a FROM pg_proc p WHERE proname = 'bw_rider_seen_key'`)).rows[0]?.a === false, 'the key by contract id is not for clients');
}

// Every content column counts; the day of show does not.
const rev0 = (await row(GIG))?.revision;
for (const [col, val] of [['inputs', '[{"id":"c1","source":"Kick","mic":"Beta 52","kind":"mic","who":"Leo"}]'], ['input_details', '{"c1":{"phantom":true}}'],
  ['plot_extras', '{"p1":[{"id":"r","kind":"riser","x":0.5,"y":0.2}]}'], ['monitor_mixes', '[{"id":"m1","kind":"wedge","who":"Leo"}]'], ['mixer', 'X32'], ['venue_provides', '["Power 2x 20A","Two wedges"]']]) {
  await db.query(`UPDATE public.event_stage SET venue_agreed = true WHERE event_id = $1`, [GIG]);
  const isText = col === 'mixer';
  await asSafe(ADMIN, `UPDATE public.event_stage SET ${col} = $1${isText ? '' : '::jsonb'} WHERE event_id = $2`, [val, GIG]);
  r = await row(GIG);
  ok(r?.venue_agreed === false && r?.agreed_reset_at != null, `259: a change to ${col} undoes the agreement`);
}
await db.query(`UPDATE public.event_stage SET venue_agreed = true WHERE event_id = $1`, [GIG]);
await asSafe(ADMIN, `UPDATE public.event_stage SET show_info = '{"doors":"19:30"}' WHERE event_id = $1`, [GIG]);
ok((await row(GIG))?.venue_agreed === true, 'the day of show (contact, doors, curfew) is the band’s own: the agreement stays');
ok(Number((await row(GIG))?.revision) > Number(rev0), 'every change the band sees raises the revision');

// A tick in the same save as a change is the admin's word; an untick clears the mark.
await db.query(`UPDATE public.event_stage SET venue_agreed = false WHERE event_id = $1`, [GIG]);
await asSafe(ADMIN, `UPDATE public.event_stage SET mixer = 'XR18', venue_agreed = true WHERE event_id = $1`, [GIG]);
ok((await row(GIG))?.venue_agreed === true, 'ticking "The venue agreed" while changing the stage keeps the tick');
await asSafe(ADMIN, `UPDATE public.event_stage SET mixer = 'SQ5' WHERE event_id = $1`, [GIG]);
ok((await row(GIG))?.agreed_reset_at != null, 'then a change marks it');
// An app from before 300 sends its stale "agreed" again with its next save: still off, still marked.
await upsert(ADMIN, GIG, { plots: PLOT_WIDER, brings: ['PA', 'Lights'], provides: ['Power 2x 20A', 'Two wedges'], agreed: true, mixer: 'SQ5' });
r = await row(GIG);
ok(r?.venue_agreed === false && r?.agreed_reset_at != null, 'an old app re-sending "agreed" after the reset does not turn it back on');
await asSafe(ADMIN, `UPDATE public.event_stage SET venue_agreed = true WHERE event_id = $1`, [GIG]);
ok((await row(GIG))?.venue_agreed === false, 'nor a direct tick while the stage is marked');
const noTick = await save(ADMIN, GIG, { mixer: 'XR18' }, Number((await row(GIG))?.revision));
r = await row(GIG);
ok(noTick?.saved === true && r?.venue_agreed === false && r?.agreed_reset_at != null, 'a save of 300 that leaves the tick out keeps "not confirmed" and the mark');
const tickSave = await save(ADMIN, GIG, { venue_agreed: true }, Number((await row(GIG))?.revision));
r = await row(GIG);
ok(tickSave?.saved === true && r?.venue_agreed === true && r?.agreed_reset_at == null, 'a hand tick through the save of 300 counts, and clears the mark');
// The mark is the server's.
await asSafe(ADMIN, `UPDATE public.event_stage SET agreed_reset_at = now() - interval '1 day' WHERE event_id = $1`, [GIG]);
ok((await row(GIG))?.agreed_reset_at == null, 'a client cannot set the mark');

// A save that changes nothing keeps the revision and who changed it last.
r = await row(GIG);
await asSafe(MARTA, `UPDATE public.event_stage SET mixer = mixer WHERE event_id = $1`, [GIG]);
const same = await row(GIG);
ok(Number(same?.revision) === Number(r?.revision) && same?.updated_by === r?.updated_by, 'a save that changes nothing keeps the revision and updated_by');

// ── 260: two admins on the same stage ──
await db.query(`DELETE FROM public.event_stage WHERE event_id = $1`, [GIG2]);
const first = await save(ADMIN, GIG2, { plots: PLOT, inputs: [], mixer: 'XR18', band_brings: ['PA'], venue_provides: ['Power'], venue_agreed: false }, null);
ok(first?.saved === true && first.revision != null, `260: the first save of a gig makes its row (${JSON.stringify(first?.error?.message ?? '')})`);
const loaded = Number(first?.revision ?? 0);
// Marta and Leo both have revision `loaded` on screen. Marta changes the mixer and the list.
const marta = await save(MARTA, GIG2, { mixer: 'X32', band_brings: ['PA', 'Lights'] }, loaded);
ok(marta?.saved === true && Number(marta.revision) === loaded + 1, "260: Marta's save goes through and raises the revision");
// Leo, from his older screen, changes one line of venue provides.
const leo = await save(ADMIN, GIG2, { plots: PLOT, inputs: [], mixer: 'XR18', band_brings: ['PA'], venue_provides: ['Power', 'Two wedges'], venue_agreed: false }, loaded);
ok(leo?.saved === false, '260: the second save sees the other change before writing');
ok(leo?.by === MARTA && leo?.by_name === 'Marta Reyes', `260: and says who changed it (${leo?.by_name})`);
ok(leo?.stage?.mixer === 'X32' && JSON.stringify(leo?.stage?.band_brings) === '["PA","Lights"]', "260: with Marta's stage, to show both");
r = await row(GIG2);
ok(r?.mixer === 'X32' && JSON.stringify(r?.band_brings) === '["PA","Lights"]' && JSON.stringify(r?.venue_provides) === '["Power"]', "260: nothing of Leo's older screen was written");
// "Use mine": Leo saves his line over Marta's revision.
const mine = await save(ADMIN, GIG2, { venue_provides: ['Power', 'Two wedges'] }, Number(leo?.stage?.revision));
r = await row(GIG2);
ok(mine?.saved === true && r?.mixer === 'X32' && JSON.stringify(r?.venue_provides) === '["Power","Two wedges"]', '"Use mine" writes over the revision on screen, keeping what it does not change');

// The venue's answer counts as a change too: an admin's older screen never overwrites it.
const before = Number((await row(GIG2))?.revision);
await db.query(`UPDATE public.contracts SET view_token = $1, status = 'sent' WHERE id = $2`, [TOKEN2, RIDER2]);
await answer(TOKEN2, 'ok');
r = await row(GIG2);
ok(r?.venue_agreed === true && Number(r?.revision) === before + 1 && r?.updated_by === null, "the venue's answer raises the revision (by: nobody's account)");
const stale = await save(ADMIN, GIG2, { venue_agreed: false, mixer: 'X32' }, before);
ok(stale?.saved === false && stale?.by === null && (await row(GIG2))?.venue_agreed === true, "260: a save from before the venue's answer does not undo it");

// The same check on any other door: an update that sets an older revision is refused.
const direct = await err(ADMIN, `UPDATE public.event_stage SET mixer = 'SQ5', revision = $1 WHERE event_id = $2`, [before, GIG2]);
ok(direct?.code === '40001' && (await row(GIG2))?.mixer === 'X32', `an update with a stale revision is refused (${direct?.code ?? 'went through'})`);

// Two first saves at once: the second compares instead of writing over.
await db.query(`DELETE FROM public.event_stage WHERE event_id = $1`, [GIG3]);
const a = await save(MARTA, GIG3, { plots: PLOT, mixer: 'X32' }, null);
const b = await save(ADMIN, GIG3, { plots: PLOT_WIDER, mixer: 'XR18' }, null);
ok(a?.saved === true && b?.saved === false && (await row(GIG3))?.mixer === 'X32', 'two first saves: the second one compares, nothing overwritten');

// Who may save: admins of the gig's band only.
const member = await save(MEMBER, GIG3, { mixer: 'Kazoo' }, Number((await row(GIG3))?.revision));
ok(!!member?.error && (await row(GIG3))?.mixer === 'X32', `a member cannot save the stage (${member?.error?.code})`);
await db.query(`DELETE FROM public.event_stage WHERE event_id = $1`, [GIG4]);
await asSafe(ADMIN, `INSERT INTO public.event_stage (event_id, band_id, revision) VALUES ($1, $2, 9223372036854775807)`, [GIG4, BAND]);
ok(Number((await row(GIG4))?.revision) === 0, 'a new row starts at revision 0, whatever the client sends');
await db.query(`DELETE FROM public.event_stage WHERE event_id = $1`, [GIG4]);
const memberNew = await save(MEMBER, GIG4, { mixer: 'Kazoo' }, null);
ok(!!memberNew?.error && (await row(GIG4)) === null, `nor make one (${memberNew?.error?.code})`);
const outsider = await save(OUTSIDER, GIG3, { mixer: 'Kazoo' }, Number((await row(GIG3))?.revision));
ok(!!outsider?.error && (await row(GIG3))?.mixer === 'X32', 'an admin of another band cannot either');
const anonSave = await save(null, GIG3, { mixer: 'Kazoo' }, 0);
ok(!!anonSave?.error, 'nor someone signed out');
const badKey = await save(ADMIN, GIG3, { band_id: OTHER_BAND }, Number((await row(GIG3))?.revision));
ok(badKey?.error?.code === '22023' && (await row(GIG3))?.band_id === BAND, 'only stage fields can be saved (band_id refused)');

// ── 258: the venue sees what the app saved ──
await db.query(`DELETE FROM public.event_stage WHERE event_id = $1`, [GIG]);
const view = async () => (await as(null, `SELECT public.bw_rider_view($1) AS v`, [TOKEN])).rows[0].v;
ok((await view())?.stage === null, '258 setup: a stage never saved: the venue page has none');
const suggested = { plots: PLOT, inputs: [{ id: 'c1', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Leo' }], mixer: '', band_brings: [], venue_provides: [], venue_agreed: false };
const saved258 = await save(ADMIN, GIG, suggested, null);
const v = await view();
ok(saved258?.saved === true && v?.stage?.plots?.[0]?.name === 'Full band' && v?.stage?.inputs?.length === 1, '258: saved before sharing, the venue page shows the same plot and inputs');

// ── 259: after a reset, the venue's same "Looks good" on the same link counts again ──
const count = async (q) => Number((await db.query(q)).rows[0].n);
const answers = () => count(`SELECT count(*) AS n FROM public.rider_answers WHERE contract_id = '${RIDER2}'`);
const notices = () => count(`SELECT count(*) AS n FROM public.notifications WHERE data->>'contract_id' = '${RIDER2}'`);
const admins = 2;
tick();
await asSafe(ADMIN, `UPDATE public.event_stage SET mixer = 'CQ18T' WHERE event_id = $1`, [GIG2]);
ok((await row(GIG2))?.agreed_reset_at != null, '259 setup: changed after the venue agreed, marked');
let [a0, n0] = [await answers(), await notices()];
await answer(TOKEN2, 'ok');
r = await row(GIG2);
ok(r?.venue_agreed === true && r?.agreed_reset_at == null, '259: the same "Looks good" again after a reset: agreed, the mark is gone');
ok((await answers()) === a0 + 1 && (await notices()) === n0 + admins, '259: recorded, with one notice per admin, as any answer');
await answer(TOKEN2, 'ok');
ok((await answers()) === a0 + 1 && (await notices()) === n0 + admins, 'a double tap after that is still recorded once');
// The same "Needs changes" sent again after the band ticked and changed the stage.
await answer(TOKEN2, 'changes');
await asSafe(ADMIN, `UPDATE public.event_stage SET venue_agreed = true WHERE event_id = $1`, [GIG2]);
tick();
await asSafe(ADMIN, `UPDATE public.event_stage SET mixer = 'DM3' WHERE event_id = $1`, [GIG2]);
a0 = await answers();
await answer(TOKEN2, 'changes');
ok((await answers()) === a0 + 1, '259: the same "Needs changes" after a reset is recorded again');
await answer(TOKEN2, 'changes');
ok((await answers()) === a0 + 1, 'and a double tap of it once, while the mark is still there');

// Grants: the save for signed-in users, the trigger functions for no client.
const g = (await db.query(`SELECT has_function_privilege('anon', 'public.bw_save_event_stage(uuid, jsonb, bigint)', 'EXECUTE') AS anon_save,
  has_function_privilege('authenticated', 'public.bw_save_event_stage(uuid, jsonb, bigint)', 'EXECUTE') AS auth_save,
  has_function_privilege('authenticated', 'public.bw_trg_event_stage_revision()', 'EXECUTE') AS trg1,
  has_function_privilege('authenticated', 'public.bw_trg_rider_version_unmark()', 'EXECUTE') AS trg2,
  has_column_privilege('authenticated', 'public.event_stage', 'revision', 'SELECT') AS col`).catch(() => ({ rows: [{}] }))).rows[0];
ok(g.anon_save === false && g.auth_save === true && g.trg1 === false && g.trg2 === false && g.col === true, `grants (${JSON.stringify(g)})`);

// A deleted account leaves no id behind (092's ON DELETE SET NULL runs through the trigger).
ok((await row(GIG3))?.updated_by === MARTA, 'setup: Marta changed GIG3 last');
const gone = await db.query(`DELETE FROM auth.users WHERE id = $1`, [MARTA]).catch((e) => e);
ok(!(gone instanceof Error) && (await row(GIG3))?.updated_by === null, `a deleted account's id is cleared from the stage${gone instanceof Error ? `: ${gone.message}` : ''}`);

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
