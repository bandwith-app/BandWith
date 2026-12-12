// Local check of migration 230 (quiet band reminder + day-7 invite reminder)
// without Docker: PGlite with stand-ins for auth, cron, the tables the sweep
// reads and bw_dispatch_email (063), which here only records its calls.
//
//   mkdir -p /tmp/pg230 && cd /tmp/pg230 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/quiet_band_nudge.pglite.mjs . && node quiet_band_nudge.pglite.mjs <repo>/supabase/migrations/230_quiet_band_nudge.sql
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const q = (sql, p) => db.query(sql, p);
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; GRANT USAGE ON SCHEMA public TO anon, authenticated;
CREATE SCHEMA auth; CREATE SCHEMA cron;
CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) ON CONFLICT (jobname) DO UPDATE SET schedule = EXCLUDED.schedule, command = EXCLUDED.command RETURNING 1::bigint $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname = n RETURNING true $$;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now(), deleted_at timestamptz, is_anonymous boolean DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE public.profiles (id uuid PRIMARY KEY, notification_preferences jsonb);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, created_at timestamptz DEFAULT now());
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true, left_at timestamptz, joined_at timestamptz DEFAULT now());
CREATE TABLE public.beta_capacity_exempt (user_id uuid PRIMARY KEY);
CREATE TABLE public.events (band_id uuid, created_at timestamptz, updated_at timestamptz);
CREATE TABLE public.setlists (band_id uuid, created_at timestamptz, updated_at timestamptz);
CREATE TABLE public.songs (band_id uuid, created_at timestamptz, updated_at timestamptz);
CREATE TABLE public.quotes (band_id uuid, created_at timestamptz, updated_at timestamptz);
CREATE TABLE public.contracts (band_id uuid, created_at timestamptz, updated_at timestamptz);
CREATE TABLE public.rehearsal_sessions (band_id uuid, created_at timestamptz, updated_at timestamptz);
CREATE TABLE public.messages (band_id uuid, created_at timestamptz);
CREATE TABLE public.band_invitations (id uuid PRIMARY KEY, band_id uuid, email text, status text DEFAULT 'pending', invited_by uuid,
  created_at timestamptz DEFAULT now(), accepted_at timestamptz, expires_at timestamptz, reminder_sent_at timestamptz, expiry_notified_at timestamptz);
CREATE TABLE public.bw_email_log (user_id uuid NOT NULL, kind text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, kind));
CREATE TABLE public.dispatched (n serial, type text, data jsonb);
CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.dispatched (type, data) VALUES (p_type, p_data) $$;
`);
const mig = readFileSync(process.argv[2], 'utf8');
await db.exec(mig);
await db.exec(mig);
ok(true, 'migration runs twice');
ok((await q(`SELECT count(*)::int n FROM cron.job WHERE jobname = 'bw-band-nudges' AND schedule = '0 15 * * *'`)).rows[0].n === 1, 'daily job at 15:00 UTC, once');
ok((await q(`SELECT count(*)::int n FROM public.dispatched`)).rows[0].n === 0, 'the migration itself sends nothing');

const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = async (n, email, prefs = null) => {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [U(n), email]);
  await q(`INSERT INTO public.profiles (id, notification_preferences) VALUES ($1, $2)`, [U(n), prefs]);
};
const band = async (n, name, daysAgo, admins, members = []) => {
  const at = `now() - interval '${daysAgo} days'`;
  await db.exec(`INSERT INTO public.bands (id, name, created_at) VALUES ('${U(100 + n)}', '${name}', ${at})`);
  for (const a of admins) await db.exec(`INSERT INTO public.band_members (band_id, user_id, role, joined_at) VALUES ('${U(100 + n)}', '${U(a)}', 'admin', ${at})`);
  for (const m of members) await db.exec(`INSERT INTO public.band_members (band_id, user_id, role, joined_at) VALUES ('${U(100 + n)}', '${U(m)}', 'member', ${at})`);
};
const sweep = async () => {
  await db.exec(`DELETE FROM public.dispatched`);
  const sent = (await q(`SELECT public.bw_band_nudge_sweep() AS n`)).rows[0].n;
  const calls = (await q(`SELECT type, data FROM public.dispatched ORDER BY n`)).rows;
  const nudges = calls.flatMap((c) => c.data.nudges);
  return { sent, calls, nudges, to: (n) => nudges.find((x) => x.userId === U(n)) };
};

await user(1, 'ana@gmail.com');            // quiet band, gets it
await user(2, 'ben@gmail.com');            // three quiet bands: one email
await user(3, 'cleo@gmail.com');           // active band: nothing
await user(4, 'owner@aol.com');            // our team (exempt)
await user(5, 'dan@gmail.com');            // in a band with our team member as admin
await user(6, 'eve@gmail.com', { product_updates: false }); // opted out
await user(7, 'fay@gmail.com', { email: false });           // email off
await user(8, 'gus@example.com');          // test address
await user(9, 'hal@gmail.com');            // test band only
await user(10, 'ivy@gmail.com');           // member, not admin
await db.exec(`INSERT INTO public.beta_capacity_exempt VALUES ('${U(4)}')`);

await band(1, 'Night Shift', 12, [1], [10]);
await band(2, 'One', 20, [2]);
await band(3, 'Two', 10, [2]);
await band(4, 'Three', 30, [2]);
await band(5, 'Busy', 30, [3]);
await db.exec(`INSERT INTO public.events VALUES ('${U(105)}', now() - interval '20 days', now() - interval '2 days')`);
await band(6, 'Mirage Music', 30, [4, 5]);
await band(7, 'Quiet Opt Out', 30, [6]);
await band(8, 'Quiet Email Off', 30, [7]);
await band(9, 'Quiet Test Mail', 30, [8]);
await band(10, 'Velvet Static', 30, [9]);
await band(11, 'App Review Band 2', 30, [9]);
await band(12, 'Fresh', 3, [1]);
// A song edited 8 days ago: band 1 is still quiet.
await db.exec(`INSERT INTO public.songs VALUES ('${U(101)}', now() - interval '12 days', now() - interval '8 days')`);

let r = await sweep();
ok(r.calls.every((c) => c.type === 'band_nudge'), 'dispatches band_nudge');
ok(r.sent === 2 && r.nudges.length === 2, `two people get one email each (${r.sent}: ${r.nudges.map((x) => x.userId.slice(-2)).join(', ')})`);
ok(r.to(1)?.bandIds.join() === U(101), 'admin of a band quiet for 8 days gets it; their fresh band is not named');
ok(r.to(2)?.bandIds.join() === [U(103), U(102), U(104)].join(), 'three quiet bands in one email, most recently active first');
for (const [n, why] of [[3, 'active band'], [4, 'our team'], [5, 'band with a team admin'], [6, 'product news off'], [7, 'email off'], [8, 'test address'], [9, 'test bands'], [10, 'member, not admin']]) {
  ok(!r.to(n), `no email: ${why}`);
}
ok((await q(`SELECT count(*)::int n FROM public.bw_email_log WHERE kind LIKE 'band_nudge:%'`)).rows[0].n === 4, 'each band logged for its quiet spell');

r = await sweep();
ok(r.sent === 0 && r.calls.length === 0, 'next day: nothing again for the same quiet spell');

// Something new happens in band 1 (still more than 7 days ago here): a new
// quiet spell, but the 7-day gap per person still holds.
await db.exec(`INSERT INTO public.events VALUES ('${U(101)}', now() - interval '9 days', now() - interval '8 days' + interval '1 hour')`);
r = await sweep();
ok(!r.to(1), 'a new quiet spell within 7 days of the last reminder waits');
await db.exec(`UPDATE public.bw_email_log SET sent_at = now() - interval '8 days' WHERE user_id = '${U(1)}'`);
r = await sweep();
ok(r.to(1)?.bandIds.join() === U(101), 'after 7 days, the new quiet spell gets its one reminder');

// Many people: batches of 20.
for (let i = 200; i < 245; i++) {
  await user(i, `p${i}@gmail.com`);
  await band(i, `Band ${i}`, 15, [i]);
}
r = await sweep();
ok(r.sent === 45 && r.calls.length === 3 && r.calls.every((c) => c.data.nudges.length <= 20), `45 people in 3 calls of up to 20 (${r.calls.map((c) => c.data.nudges.length).join('+')})`);

// ---- invites: day-7 renewal + reminder, once
const inv = async (n, created, expires, extra = '') =>
  db.exec(`INSERT INTO public.band_invitations (id, band_id, email, invited_by, created_at, expires_at ${extra ? ', ' + extra.split('=')[0] : ''})
           VALUES ('${U(300 + n)}', '${U(101)}', 'x${n}@gmail.com', '${U(1)}', now() - interval '${created} days', now() + interval '${expires}' ${extra ? ', ' + extra.split('=')[1] : ''})`);
await inv(1, 7, '-2 hours');                 // ran out today, never reminded → renew + remind
await inv(2, 5, '2 days');                   // 2 days left: no longer reminded on day 5
await inv(3, 14, '-2 hours', 'reminder_sent_at=now() - interval \'7 days\''); // renewed one runs out → admin notified
await inv(4, 30, '-23 days');                // old: never revived
await db.exec(`DELETE FROM public.dispatched`);
await q(`SELECT public.bw_email_invite_sweep()`);
const calls = (await q(`SELECT type, data->>'invitationId' AS id FROM public.dispatched ORDER BY n`)).rows;
const sentTo = (type) => calls.filter((c) => c.type === type).map((c) => c.id.slice(-2)).join();
ok(sentTo('onboarding_reminder') === '01', `day 7: only the invite that just ran out is reminded (${sentTo('onboarding_reminder')})`);
const renewed = (await q(`SELECT expires_at > now() + interval '6 days 23 hours' AS fresh, reminder_sent_at IS NOT NULL AS marked FROM public.band_invitations WHERE id = '${U(301)}'`)).rows[0];
ok(renewed.fresh && renewed.marked, 'it gets 7 more days, marked as renewed');
ok(sentTo('invite_expired') === '03', `the renewed invite that ran out tells the admin (${sentTo('invite_expired')})`);
await db.exec(`DELETE FROM public.dispatched`);
await q(`SELECT public.bw_email_invite_sweep()`);
ok((await q(`SELECT count(*)::int n FROM public.dispatched`)).rows[0].n === 0, 'next day: nothing twice');
await db.exec(`UPDATE public.band_invitations SET expires_at = now() - interval '1 hour' WHERE id = '${U(301)}'`);
await q(`SELECT public.bw_email_invite_sweep()`);
const last = (await q(`SELECT type FROM public.dispatched ORDER BY n`)).rows.map((x) => x.type).join();
ok(last === 'invite_expired', `renewed only once: on day 14 the admin hears it expired (${last})`);

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log('\nall ok');
