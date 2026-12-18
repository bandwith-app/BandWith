// Migration 248 (owner L2, 12-15): members mark the days they can't make.
// A marked day is busy all day in the band's free counts (bw_band_free_slots:
// date pickers, the Calendar day panel, polls). A member writes only their
// own days; members of a band they share read them; no one else, never anon.
//
// PGlite with the pieces 248 builds on, taken from their migrations (073
// bw_is_band_member / bw_shares_band, 111 bw_event_is_quote, 178's free
// slots; the date-hold check stubbed: not under test), then the migration.
// Failing first: with /dev/null as the migration the table is missing and a
// marked day is counted free.
//
//   cd <dir with @electric-sql/pglite> && node member_busy_days.pglite.mjs <repo> [248-file]
//
// Then 261's bw_band_free_slots (Codex audit 12-17, 01 #12): a marked day is
// busy from its midnight, so the night before's window past midnight counts
// that member busy; the day before as a whole, and its evening, do not.
// With /dev/null as a fourth argument (after the 248 file) 261 is not loaded
// and those checks fail.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/248_member_busy_days.sql`;
const F261 = process.argv[4] ?? `${REPO}/supabase/migrations/261_audit_1217_logic.sql`;
const migration = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
/** One function's definition, as its migration writes it ($$ or $function$). */
const fnFrom = (file, name) => {
  const src = migration(file);
  const start = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`${name} not in ${file}`);
  const tag = src.slice(start).match(/AS (\$[a-z]*\$)/)[1];
  const end = src.indexOf(`\n${tag};`, start);
  return src.slice(start, end + tag.length + 2);
};

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADA, MARTA, SAM, OTHER_BAND, STRANGER, EV] = [1, 2, 3, 4, 5, 6, 7].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, user_id uuid, role text DEFAULT 'member',
  is_active boolean DEFAULT true, left_at timestamptz);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, created_by uuid, title text, status varchar DEFAULT 'confirmed',
  event_type text DEFAULT 'rehearsal', event_date date, date date, start_time time, "time" time, end_time time, duration_hours numeric,
  quote_id uuid, recurrence_rule jsonb);
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text DEFAULT 'confirmed');
-- Supabase's default grants.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
CREATE FUNCTION public.bw_date_hold_live(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
`);
for (const [file, name] of [
  ['073_baseline_live_policies.sql', 'bw_is_band_member'],
  ['073_baseline_live_policies.sql', 'bw_shares_band'],
  ['111_quote_events_private.sql', 'bw_event_is_quote'],
  ['178_date_on_hold.sql', 'bw_band_free_slots'],
]) await db.exec(fnFrom(file, name));

await db.exec(`
INSERT INTO auth.users VALUES ('${ADA}'), ('${MARTA}'), ('${SAM}'), ('${STRANGER}');
INSERT INTO band_members (band_id, user_id, role) VALUES
  ('${BAND}', '${ADA}', 'admin'), ('${BAND}', '${MARTA}', 'member'), ('${BAND}', '${SAM}', 'member'),
  ('${OTHER_BAND}', '${STRANGER}', 'member');
-- Sam plays a rehearsal on the 10th, 8–10 PM.
INSERT INTO events (id, band_id, event_date, start_time, end_time) VALUES ('${EV}', '${BAND}', '2099-03-10', '20:00', '22:00');
INSERT INTO event_members (event_id, user_id) VALUES ('${EV}', '${SAM}');
`);

const as = async (uid, sql, params) => {
  try {
    const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : '';
    await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};
const freeOn = async (uid, day, start = null, end = null) => {
  const r = await as(uid, `SELECT free_count, total_count FROM bw_band_free_slots($1, $2, $2, $3, $4, NULL, NULL)`, [BAND, day, start, end]);
  return r.rows[0] ? `${r.rows[0].free_count}/${r.rows[0].total_count}` : r.error;
};

ok((await freeOn(ADA, '2099-03-12')) === '3/3', 'before: everyone free on the 12th');

try {
  await db.exec(readFileSync(MIG, 'utf8'));
} catch (e) {
  ok(false, `the migration runs (${e.message})`);
}

// ── Writing: only your own days ─────────────────────────────────────────────
let r = await as(MARTA, `INSERT INTO member_busy_days (user_id, day) VALUES ($1, '2099-03-12') RETURNING day`, [MARTA]);
ok(!r.error && r.rows.length === 1, `Marta marks the 12th busy (${r.error ?? 'ok'})`);
r = await as(MARTA, `INSERT INTO member_busy_days (user_id, day) VALUES ($1, '2099-03-13')`, [SAM]);
ok(!!r.error, 'Marta cannot mark a day for Sam');
r = await as(null, `INSERT INTO member_busy_days (user_id, day) VALUES ($1, '2099-03-14')`, [MARTA]);
ok(!!r.error, 'anon cannot write');
r = await as(MARTA, `INSERT INTO member_busy_days (user_id, day) VALUES ($1, '2099-03-12')`, [MARTA]);
ok(!!r.error, 'the same day twice is one row');

// ── Reading: band-mates, not strangers ──────────────────────────────────────
r = await as(SAM, `SELECT user_id, day::text FROM member_busy_days`);
ok(r.rows.length === 1 && r.rows[0].user_id === MARTA && r.rows[0].day === '2099-03-12', `a band-mate sees Marta's day (${JSON.stringify(r.rows)})`);
r = await as(STRANGER, `SELECT * FROM member_busy_days`);
ok(!r.error && r.rows.length === 0, 'someone in another band sees nothing');
r = await as(null, `SELECT * FROM member_busy_days`);
ok(!!r.error || r.rows.length === 0, 'anon reads nothing');
const cols = (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'member_busy_days' ORDER BY 1`)).rows.map((x) => x.column_name);
ok(cols.join(',') === 'created_at,day,user_id', `no reason stored (${cols})`);

// ── Counting: a marked day is busy all day ──────────────────────────────────
ok((await freeOn(ADA, '2099-03-12')) === '2/3', `the 12th: 2 of 3 free (${await freeOn(ADA, '2099-03-12')})`);
ok((await freeOn(ADA, '2099-03-12', '20:00', '22:00')) === '2/3', 'in any window too');
ok((await freeOn(ADA, '2099-03-10', '20:00', '22:00')) === '2/3', `the band calendar still counts (Sam's rehearsal: ${await freeOn(ADA, '2099-03-10', '20:00', '22:00')})`);
await as(SAM, `INSERT INTO member_busy_days (user_id, day) VALUES ($1, '2099-03-10')`, [SAM]);
ok((await freeOn(ADA, '2099-03-10', '20:00', '22:00')) === '2/3', 'busy twice is still one member busy');
await as(STRANGER, `INSERT INTO member_busy_days (user_id, day) VALUES ($1, '2099-03-12')`, [STRANGER]);
ok((await freeOn(ADA, '2099-03-12')) === '2/3', "another band's member doesn't change this band's count");

// ── 261: the night before a marked day ──────────────────────────────────────
{
  const src = readFileSync(F261, 'utf8');
  const at = src.indexOf('CREATE OR REPLACE FUNCTION public.bw_band_free_slots(');
  if (at >= 0) await db.exec(src.slice(at, src.indexOf('\n$$;', at) + 4));
  // Marta marked the 12th. The 11th, 11 PM–1 AM, runs into it.
  const late = await freeOn(ADA, '2099-03-11', '23:00', '01:00');
  ok(late === '2/3', `261: the 11th 11 PM–1 AM meets Marta's 12th (${late})`);
  ok((await freeOn(ADA, '2099-03-11')) === '3/3', `261: the 11th as a whole day stays free (${await freeOn(ADA, '2099-03-11')})`);
  ok((await freeOn(ADA, '2099-03-11', '20:00', '23:59')) === '3/3', '261: an evening that ends before midnight stays free');
  ok((await freeOn(ADA, '2099-03-12', '23:00', '01:00')) === '2/3', '261: the marked day itself is busy as before');
  const slots = await as(ADA, `SELECT slot_start::text AS s, free_count AS f FROM bw_band_free_slots($1, '2099-03-11', '2099-03-11', '22:00', '01:00', 60, NULL) ORDER BY free_count DESC, slot_start`, [BAND]);
  const bySlot = Object.fromEntries(slots.rows.map((x) => [x.s.slice(0, 5), x.f]));
  ok(bySlot['22:00'] === 3 && bySlot['23:00'] === 3 && bySlot['00:00'] === 2, `261: by the hour, only the slot after midnight is short (${JSON.stringify(bySlot)})`);
  ok((await freeOn(ADA, '2099-03-10', '20:00', '22:00')) === '2/3' && (await freeOn(ADA, '2099-03-12')) === '2/3', '261: the counts above are unchanged');
  const grants = (await db.query(`SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE') a, has_function_privilege('anon', p.oid, 'EXECUTE') n FROM pg_proc p WHERE p.proname = 'bw_band_free_slots'`)).rows;
  ok(grants.length === 1 && grants[0].a === true && grants[0].n === false, `261: one function, its grants as 248 left them (${JSON.stringify(grants)})`);
}

// ── Taking it back ──────────────────────────────────────────────────────────
r = await as(SAM, `DELETE FROM member_busy_days WHERE user_id = $1`, [MARTA]);
ok(r.n === 0, "Sam cannot remove Marta's day");
r = await as(MARTA, `DELETE FROM member_busy_days WHERE user_id = $1 AND day = '2099-03-12'`, [MARTA]);
ok(r.n === 1 && (await freeOn(ADA, '2099-03-12')) === '3/3', 'Marta frees the 12th again');
r = await as(MARTA, `UPDATE member_busy_days SET day = '2099-04-01' WHERE user_id = $1`, [SAM]);
ok(!!r.error || r.n === 0, 'no updates');

console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
