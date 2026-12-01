// Local check of migration 212 (money overview, plan F6) without Docker:
// PGlite with events as 081 left them (read column by column, the client's
// payments not readable), event_members after 207, transactions after 204,
// the quote link after 185.
// Failing first: with /dev/null as the migration the columns, the trigger
// and the function are missing.
//
//   mkdir -p /tmp/pg212 && cd /tmp/pg212 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/money_overview.pglite.mjs . && node money_overview.pglite.mjs <repo>
//   node money_overview.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/212_money_overview.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, JONAH, OTHER_BAND, OUTSIDER, FORMER] = [1, 2, 3, 4, 5, 6, 7].map(id);
const [WEDDING, FEST, REHEARSAL, NEXT_YEAR, OLD, OTHER_GIG, CANCELLED] = [10, 11, 12, 13, 14, 15, 16].map(id);
const [Q_WEDDING, Q_NEXT] = [20, 21].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, timezone varchar(50) DEFAULT 'Europe/Rome');
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title varchar(255), event_type varchar(50), status varchar(20),
  event_date date, venue_name text, venue text, currency text, fee numeric(10,2), deposit_amount numeric(10,2), deposit_paid boolean DEFAULT false,
  payment_status varchar(20) DEFAULT 'pending', client_name text, quote_id uuid, created_at timestamptz DEFAULT now());
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.event_members (event_id uuid NOT NULL, user_id uuid NOT NULL, status text DEFAULT 'pending', fee numeric(10,2),
  paid_at timestamptz, paid_method text, paid_on date, UNIQUE (event_id, user_id));
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, status text, client_name text, converted_to_event_id uuid, created_at timestamptz DEFAULT now());
ALTER TABLE public.quotes ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid NOT NULL UNIQUE, band_id uuid NOT NULL,
  deposit_received_amount numeric, balance_sent jsonb, balance_sent_at timestamptz, balance_paid_at timestamptz);
ALTER TABLE public.quote_links ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.quote_activity (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid, band_id uuid, kind text, created_at timestamptz DEFAULT now());
ALTER TABLE public.quote_activity ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid NOT NULL, title varchar(255), amount numeric(12,2) NOT NULL,
  type varchar(20) NOT NULL, category varchar(50), event_id uuid, date date NOT NULL, distance numeric(8,1), distance_unit text, distance_rate numeric(6,3));
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid NOT NULL, event_id uuid NOT NULL, deputy_id uuid,
  deputy_name text NOT NULL, fee_offered numeric, status text NOT NULL DEFAULT 'pending');
ALTER TABLE public.deputy_requests ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
-- 081: the band reads the logistics of its events, column by column; admins write.
CREATE POLICY events_select ON public.events FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
CREATE POLICY events_update ON public.events FOR UPDATE TO authenticated USING (public.bw_is_band_admin(band_id)) WITH CHECK (public.bw_is_band_admin(band_id));
GRANT SELECT (id, band_id, title, event_type, status, event_date, venue_name, venue, currency, quote_id, created_by, created_at) ON public.events TO authenticated;
GRANT UPDATE ON public.events TO authenticated;

-- 211: the day of a moment where the acting admin is, and "today" by the same rule.
CREATE FUNCTION public.bw_money_day(p_at timestamptz) RETURNS date LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_tz text;
BEGIN
  IF p_at IS NULL THEN RETURN NULL; END IF;
  v_tz := nullif(btrim(current_setting('bw.user_tz', true)), '');
  IF v_tz IS NULL AND auth.uid() IS NOT NULL THEN SELECT nullif(btrim(p.timezone), '') INTO v_tz FROM public.profiles p WHERE p.id = auth.uid(); END IF;
  BEGIN RETURN (p_at AT TIME ZONE coalesce(v_tz, 'America/New_York'))::date;
  EXCEPTION WHEN others THEN RETURN (p_at AT TIME ZONE 'America/New_York')::date; END;
END; $f$;
REVOKE ALL ON FUNCTION public.bw_money_day(timestamptz) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.bw_money_today() RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT public.bw_money_day(now()) $f$;
REVOKE ALL ON FUNCTION public.bw_money_today() FROM PUBLIC, anon, authenticated;
-- 185, in short: the balance marked paid writes payment_status AND deposit_paid = true again.
CREATE FUNCTION public.bw_quote_balance_mark_paid(p_event_id uuid, p_paid boolean DEFAULT true) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  UPDATE public.events e
     SET deposit_paid = CASE WHEN p_paid THEN true ELSE e.deposit_paid END,
         payment_status = CASE WHEN p_paid THEN 'paid' WHEN e.deposit_paid THEN 'partial' ELSE 'pending' END
   WHERE e.id = p_event_id;
END; $f$;
GRANT EXECUTE ON FUNCTION public.bw_quote_balance_mark_paid(uuid, boolean) TO authenticated;

INSERT INTO public.profiles VALUES ('${ADMIN}', 'Leo M.', 'Pacific/Kiritimati'), ('${MARTA}', 'Marta C.', 'Pacific/Pago_Pago'), ('${JONAH}', 'Jonah R.', NULL), ('${OUTSIDER}', 'Someone Else', 'Not/AZone');
INSERT INTO public.band_members VALUES
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${JONAH}', 'member', true),
  ('${BAND}', '${FORMER}', 'admin', false), ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true);
INSERT INTO public.events (id, band_id, created_by, title, event_type, status, event_date, venue_name, currency, fee, deposit_amount, deposit_paid, payment_status, client_name, quote_id) VALUES
  ('${WEDDING}', '${BAND}', '${ADMIN}', 'Hudson Valley Wedding', 'wedding', 'confirmed', '2026-12-06', 'Glenwood Manor', 'USD', 3600, 960, true, 'partial', NULL, '${Q_WEDDING}'),
  ('${FEST}', '${BAND}', '${ADMIN}', 'Summer Fest Opening', 'festival', 'completed', '2026-07-04', 'Riverside Bandshell', 'USD', 1500, NULL, false, 'paid', 'City Parks', NULL),
  ('${REHEARSAL}', '${BAND}', '${ADMIN}', 'Weekly rehearsal', 'rehearsal', 'confirmed', '2026-11-30', 'Blackbox Studios', 'USD', NULL, NULL, false, 'pending', NULL, NULL),
  ('${NEXT_YEAR}', '${BAND}', '${ADMIN}', 'Spring Gala', 'corporate', 'confirmed', '2027-03-20', 'Liberty Hall', 'USD', 4700, 1410, false, 'pending', NULL, '${Q_NEXT}'),
  ('${OLD}', '${BAND}', '${ADMIN}', 'Last year club night', 'club', 'completed', '2025-10-10', 'Elsewhere', 'USD', 800, NULL, false, 'paid', NULL, NULL),
  ('${CANCELLED}', '${BAND}', '${ADMIN}', 'Cancelled party', 'private', 'cancelled', '2026-09-09', 'Nowhere', 'USD', 900, NULL, false, 'pending', NULL, NULL),
  ('${OTHER_GIG}', '${OTHER_BAND}', '${OUTSIDER}', 'Other band gig', 'gig', 'confirmed', '2026-10-10', 'Elsewhere', 'USD', 5000, NULL, false, 'paid', NULL, NULL);
INSERT INTO public.quotes (id, band_id, status, client_name, converted_to_event_id) VALUES
  ('${Q_WEDDING}', '${BAND}', 'accepted', 'Emma Parker', '${WEDDING}'), ('${Q_NEXT}', '${BAND}', 'accepted', 'Northwind Conferences', NULL);
INSERT INTO public.quote_links (quote_id, band_id, deposit_received_amount, balance_sent, balance_sent_at, balance_paid_at) VALUES
  ('${Q_WEDDING}', '${BAND}', 960, '{"v":1,"amount":2640,"dueDate":"2026-12-06","invoice":{"year":2026,"seq":14,"issuedOn":"2026-11-20"},"bank":[{"label":"IBAN","value":"secret"}]}', '2026-11-20T10:00:00Z', NULL),
  ('${Q_NEXT}', '${BAND}', NULL, NULL, NULL, NULL);
INSERT INTO public.quote_activity (quote_id, band_id, kind, created_at) VALUES
  ('${Q_WEDDING}', '${BAND}', 'deposit_received', '2026-10-01T05:00:00Z'), ('${Q_WEDDING}', '${BAND}', 'deposit_received', '2026-10-05T05:00:00Z');
INSERT INTO public.event_members (event_id, user_id, status, fee, paid_at, paid_method, paid_on) VALUES
  ('${WEDDING}', '${ADMIN}', 'confirmed', 300, NULL, NULL, NULL), ('${WEDDING}', '${MARTA}', 'confirmed', 250, NULL, NULL, NULL), ('${WEDDING}', '${JONAH}', 'declined', 250, NULL, NULL, NULL),
  ('${FEST}', '${ADMIN}', 'confirmed', 300, '2026-07-06T10:00:00Z', 'zelle', '2026-07-06'), ('${FEST}', '${MARTA}', 'confirmed', 200, '2026-07-08T03:00:00Z', NULL, NULL),
  ('${OLD}', '${MARTA}', 'confirmed', 150, '2026-01-05T10:00:00Z', 'cash', '2026-01-05'),
  ('${REHEARSAL}', '${MARTA}', 'confirmed', 0, NULL, NULL, NULL), ('${OTHER_GIG}', '${OUTSIDER}', 'confirmed', 900, NULL, NULL, NULL);
INSERT INTO public.transactions (id, band_id, title, amount, type, category, event_id, date, distance, distance_unit, distance_rate) VALUES
  ('${id(30)}', '${BAND}', 'Mileage', 91.20, 'expense', 'TRAVEL', '${FEST}', '2026-07-04', 120, 'mi', 0.76),
  ('${id(31)}', '${BAND}', 'Rehearsal room', 320, 'expense', 'RENT', NULL, '2026-11-12', NULL, NULL, NULL),
  ('${id(32)}', '${BAND}', 'Old strings', 40, 'expense', 'GEAR', NULL, '2025-03-01', NULL, NULL, NULL),
  ('${id(33)}', '${BAND}', 'Summer Fest Opening', 1500, 'income', 'GIG', '${FEST}', '2026-07-05', NULL, NULL, NULL),
  ('${id(34)}', '${OTHER_BAND}', 'Their van', 500, 'expense', 'TRAVEL', '${OTHER_GIG}', '2026-10-10', NULL, NULL, NULL);
INSERT INTO public.deputy_requests (band_id, event_id, deputy_id, deputy_name, fee_offered, status) VALUES
  ('${BAND}', '${WEDDING}', '${id(40)}', 'Dana Ruiz', 220, 'available'), ('${BAND}', '${WEDDING}', '${id(41)}', 'Not Coming', 220, 'unavailable');
`);

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'runs (twice)');

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message }; } };
const OVERVIEW = 'SELECT public.bw_money_overview($1, $2, $3) AS o';
const days = async (ev) => (await db.query('SELECT deposit_paid_on::text AS d, paid_on::text AS p FROM public.events WHERE id = $1', [ev]).catch(() => ({ rows: [{}] }))).rows[0] ?? {};
// M1: "today" is the day where the acting admin is (Kiritimati here), never UTC's.
const today = (await db.query(`SELECT (now() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS d`)).rows[0].d;
const newYork = (await db.query(`SELECT (now() AT TIME ZONE 'America/New_York')::date::text AS d`)).rows[0].d;

// ── An admin gets the year: gigs, payouts, deputies, expenses ────────────
const year = await tryAs(ADMIN, OVERVIEW, [BAND, '2026-01-01', '2026-12-31']);
const o = year.rows[0]?.o ?? { gigs: [], payouts: [], deputies: [], expenses: [] };
const gig = (g) => o.gigs.find((x) => x.id === g);
ok(!year.error && o.gigs.map((g) => g.title).join('|') === 'Last year club night|Summer Fest Opening|Cancelled party|Hudson Valley Wedding',
  `the year: its gigs by date, plus an older gig whose musician was paid this year; no rehearsal, no gig of next year, no other band${year.error ? `: ${year.error}` : ''}`);
const w = gig(WEDDING) ?? {};
ok(Number(w.fee) === 3600 && w.status === 'confirmed' && w.event_type === 'wedding' && w.venue === 'Glenwood Manor' && w.currency === 'USD' && w.deposit_paid === true
  && Number(w.deposit_amount) === 960 && Number(w.deposit_received_amount) === 960 && w.payment_status === 'partial' && w.quote_id === Q_WEDDING && w.client_name === 'Emma Parker',
  'a gig carries its fee, deposit, payment status and the client of its quote');
ok(w.deposit_paid_on === '2026-10-05' && w.paid_on === null, 'a deposit recorded before this migration is dated by the quote timeline (the last time it was recorded)');
ok(Number(w.balance?.amount) === 2640 && w.balance?.due_date === '2026-12-06' && w.balance?.invoice?.seq === 14 && w.balance?.paid_at === null && !JSON.stringify(w.balance).includes('secret'),
  'and the balance the client was sent: amount, due date, invoice number, never the bank details');
const f = gig(FEST) ?? {};
ok(f.payment_status === 'paid' && f.paid_on === null && f.client_name === 'City Parks' && f.balance === null, 'a gig paid before this migration, without a quote: no payment day (the app falls back to the gig date)');
ok(o.payouts.length === 6 && o.payouts.some((p) => p.event_id === WEDDING && p.user_id === JONAH && p.status === 'declined')
  && o.payouts.find((p) => p.event_id === FEST && p.user_id === ADMIN)?.paid_on === '2026-07-06' && o.payouts.find((p) => p.event_id === FEST && p.user_id === ADMIN)?.paid_method === 'zelle'
  && o.payouts.find((p) => p.event_id === FEST && p.user_id === MARTA)?.name === 'Marta C.' && Number(o.payouts.find((p) => p.event_id === OLD)?.fee) === 150,
  'the musicians of those gigs with name, answer, fee and how and when they were paid');
ok(o.deputies.length === 1 && o.deputies[0].name === 'Dana Ruiz' && Number(o.deputies[0].fee) === 220 && o.deputies[0].event_id === WEDDING, 'the deputies who said yes, with the fee offered');
ok(o.expenses.map((e) => e.title).join('|') === 'Mileage|Rehearsal room' && Number(o.expenses[0].amount) === 91.2 && Number(o.expenses[0].distance) === 120 && o.expenses[0].distance_unit === 'mi'
  && Number(o.expenses[0].distance_rate) === 0.76 && o.expenses[1].event_id === null,
  'the expenses of the period (gig and band), mileage with distance and rate; no income rows, no other year, no other band');
const next = await tryAs(ADMIN, OVERVIEW, [BAND, '2027-01-01', '2027-12-31']);
ok(!next.error && next.rows[0].o.gigs.length === 1 && next.rows[0].o.gigs[0].title === 'Spring Gala' && next.rows[0].o.gigs[0].client_name === 'Northwind Conferences' && next.rows[0].o.payouts.length === 0,
  'another year has its own rows; a gig linked by events.quote_id finds its client');

// ── Refusals ─────────────────────────────────────────────────────────────
for (const [who, name] of [[MARTA, 'a member of the band'], [OUTSIDER, "another band's admin"], [FORMER, 'a former admin']]) {
  const r = await tryAs(who, OVERVIEW, [BAND, '2026-01-01', '2026-12-31']);
  ok(/Only band admins/.test(r.error ?? '') && r.rows.length === 0, `${name} is refused`);
}
ok(/Invalid period/.test((await tryAs(ADMIN, OVERVIEW, [BAND, '2026-12-31', '2026-01-01'])).error ?? ''), 'a period that ends before it starts is refused');
ok(/Invalid period/.test((await tryAs(ADMIN, OVERVIEW, [BAND, '2020-01-01', '2026-12-31'])).error ?? ''), 'a period over three years is refused');
ok(/Invalid period/.test((await tryAs(ADMIN, OVERVIEW, [BAND, null, '2026-12-31'])).error ?? ''), 'a period without a start is refused');
await db.exec(`SELECT set_config('request.jwt.claims', '', false); SET ROLE anon;`);
const anonCall = await db.query(OVERVIEW, [BAND, '2026-01-01', '2026-12-31']).catch((e) => ({ error: e.message }));
await db.exec('RESET ROLE;');
ok(!!anonCall.error, 'anon cannot call the function');
const g = await db.query(`SELECT has_function_privilege('anon', 'public.bw_money_overview(uuid, date, date)', 'EXECUTE') AS a,
  has_function_privilege('authenticated', 'public.bw_money_overview(uuid, date, date)', 'EXECUTE') AS u,
  has_function_privilege('authenticated', 'public.bw_event_payment_days()', 'EXECUTE') AS t`).catch(() => ({ rows: [{ a: true, u: false, t: true }] }));
ok(g.rows[0].a === false && g.rows[0].u === true && g.rows[0].t === false, 'grants: the overview to authenticated only, the trigger function to nobody');

// ── The payment days are not readable as columns ─────────────────────────
for (const col of ['deposit_paid_on', 'paid_on']) {
  const c = await db.query(`SELECT has_column_privilege('anon', 'public.events', '${col}', 'SELECT') AS a, has_column_privilege('authenticated', 'public.events', '${col}', 'SELECT') AS u`).catch(() => ({ rows: [{ a: true, u: true }] }));
  ok(c.rows[0].a === false && c.rows[0].u === false, `no column grant on events.${col} (anon, authenticated)`);
}
ok(!!(await tryAs(MARTA, `SELECT paid_on FROM public.events WHERE id = '${WEDDING}'`)).error, 'a member cannot read events.paid_on');
ok(!!(await tryAs(ADMIN, `SELECT deposit_paid_on FROM public.events WHERE id = '${WEDDING}'`)).error, 'nor an admin, directly: only through the function');

// ── The trigger keeps the days, whoever flips the flags ──────────────────
ok((await days(WEDDING)).d == null && (await days(FEST)).p == null, 'existing rows were not rewritten by the migration');
// S1: a deposit received before this migration (deposit_paid already true, no
// day on record), then the balance marked paid through 185, which writes
// deposit_paid = true again. Only the payment is new: the deposit keeps its
// day (none here, so the overview still reads the quote timeline).
await as(ADMIN, 'SELECT public.bw_quote_balance_mark_paid($1, true)', [WEDDING]);
let d = await days(WEDDING);
ok(d.p === today && d.d == null, 'the balance marked paid (185) stamps the payment day and does not re-date a deposit that was already in');
const paidNow = (await tryAs(ADMIN, OVERVIEW, [BAND, '2026-01-01', '2026-12-31'])).rows[0]?.o.gigs.find((x) => x.id === WEDDING) ?? {};
ok(paidNow.paid_on === today && paidNow.deposit_paid_on === '2026-10-05', 'so the overview keeps the deposit in the month it came in (the quote timeline), and reads the new payment day');
await as(ADMIN, `UPDATE public.events SET title = 'Hudson Valley Wedding (updated)', deposit_paid = true, payment_status = 'paid' WHERE id = '${WEDDING}'`);
d = await days(WEDDING);
ok(d.p === today && d.d == null, 'saving a paid gig again (the flags written, unchanged) moves no day');
await db.exec(`UPDATE public.events SET paid_on = '2026-12-07' WHERE id = '${WEDDING}'`).catch(() => {});
await as(ADMIN, `UPDATE public.events SET payment_status = 'paid' WHERE id = '${WEDDING}'`);
ok((await days(WEDDING)).p === '2026-12-07', 'a day set by the writer is kept when the gig is saved again');
await as(ADMIN, 'SELECT public.bw_quote_balance_mark_paid($1, false)', [WEDDING]);
d = await days(WEDDING);
ok(d.p == null && d.d == null, 'reopening the payment clears its day; the deposit stays as it was');
// The transitions stamp: false → true, and a new row.
await as(ADMIN, `UPDATE public.events SET deposit_paid = false, payment_status = 'pending' WHERE id = '${WEDDING}'`);
await as(ADMIN, `UPDATE public.events SET deposit_paid = true, payment_status = 'partial' WHERE id = '${WEDDING}'`);
d = await days(WEDDING);
ok(d.d === today && d.p == null, 'recording a deposit (false to true) stamps today where the admin is');
await as(ADMIN, 'SELECT public.bw_quote_balance_mark_paid($1, true)', [WEDDING]);
await db.exec(`UPDATE public.events SET deposit_paid_on = '2026-11-02' WHERE id = '${WEDDING}'`).catch(() => {});
await as(ADMIN, 'SELECT public.bw_quote_balance_mark_paid($1, true)', [WEDDING]);
d = await days(WEDDING);
ok(d.d === '2026-11-02' && d.p === today, 'marking paid again keeps both days');
await as(ADMIN, `UPDATE public.events SET deposit_paid = false, payment_status = 'pending' WHERE id = '${WEDDING}'`);
d = await days(WEDDING);
ok(d.d == null && d.p == null, 'reopening the deposit clears its day');
await as(ADMIN, `UPDATE public.events SET deposit_paid = true, deposit_paid_on = '2026-10-30' WHERE id = '${WEDDING}'`);
ok((await days(WEDDING)).d === '2026-10-30', 'a day given with the flag is kept');
await db.exec(`UPDATE public.events SET paid_on = '2026-05-05', deposit_paid_on = '2026-05-05' WHERE id = '${CANCELLED}'`).catch(() => {});
d = await days(CANCELLED);
ok(d.p == null && d.d == null, 'a day cannot be set on a gig that is not paid');
await db.exec(`SELECT set_config('request.jwt.claims', '', false);`);
await db.exec(`INSERT INTO public.events (id, band_id, title, event_type, status, event_date, fee, deposit_paid, payment_status) VALUES ('${id(50)}', '${BAND}', 'New paid gig', 'club', 'confirmed', '2026-12-20', 500, true, 'paid')`);
d = await days(id(50));
ok(d.p === newYork && d.d === newYork, 'a gig created already paid is stamped too (no caller here: New York)');

// M1 in the period: a payout recorded without a day (paid_at only), and a
// balance marked paid before 212, both at 23:30 ET on Nov 30, are November's
// for an admin in New York, never UTC's December 1.
const [LATE, LATE_PAID, Q_LATE] = [60, 61, 62].map(id);
const LATE_NY = '2026-12-01T04:30:00Z';
await db.exec(`
INSERT INTO public.events (id, band_id, title, event_type, status, event_date, fee, payment_status) VALUES
  ('${LATE}', '${BAND}', 'Late payout gig', 'club', 'completed', '2026-08-15', 400, 'pending'),
  ('${LATE_PAID}', '${BAND}', 'Late balance gig', 'private', 'completed', '2026-08-16', 900, 'paid');
UPDATE public.events SET paid_on = NULL WHERE id = '${LATE_PAID}'; -- paid before 212: no day of its own
INSERT INTO public.quotes (id, band_id, status, client_name, converted_to_event_id) VALUES ('${Q_LATE}', '${BAND}', 'accepted', 'Late Client', '${LATE_PAID}');
INSERT INTO public.quote_links (quote_id, band_id, balance_paid_at) VALUES ('${Q_LATE}', '${BAND}', '${LATE_NY}');
INSERT INTO public.event_members (event_id, user_id, status, fee, paid_at) VALUES ('${LATE}', '${MARTA}', 'confirmed', 100, '${LATE_NY}');`);
const periodAs = async (tz, from, to) => {
  await db.exec(`SELECT set_config('bw.user_tz', '${tz}', false);`);
  try {
    const r = await tryAs(ADMIN, OVERVIEW, [BAND, from, to]);
    return { error: r.error, gigs: (r.rows[0]?.o?.gigs ?? []).filter((g) => g.id === LATE || g.id === LATE_PAID) };
  } finally { await db.exec(`SELECT set_config('bw.user_tz', '', false);`); }
};
const nyNov = await periodAs('America/New_York', '2026-11-01', '2026-11-30');
const nyDec = await periodAs('America/New_York', '2026-12-01', '2026-12-31');
ok(!nyNov.error && nyNov.gigs.length === 2 && nyDec.gigs.length === 0,
  `23:30 ET on Nov 30: the payout and the balance fall in November for an admin in New York, not in December (Nov ${nyNov.gigs.length}, Dec ${nyDec.gigs.length}${nyNov.error ? `: ${nyNov.error}` : ''})`);
ok(nyNov.gigs.find((g) => g.id === LATE_PAID)?.paid_on === '2026-11-30', 'the balance paid before 212 is dated Nov 30 there');
const kiNov = await periodAs('', '2026-11-01', '2026-11-30');
const kiDec = await periodAs('', '2026-12-01', '2026-12-31');
ok(kiNov.gigs.length === 0 && kiDec.gigs.length === 2 && kiDec.gigs.find((g) => g.id === LATE_PAID)?.paid_on === '2026-12-01',
  "with no device zone, the admin's profile zone decides (Kiritimati: December 1)");

// The migration refuses to run where events is readable table-wide (before 081).
await db.exec('GRANT SELECT ON public.events TO authenticated;');
const open = await db.exec(sql).then(() => null, (e) => e.message);
ok(!!open && /081/.test(open), 'refuses a database where events is readable table-wide');

// Without 211's day helper the trigger could not run: the migration stops instead.
await db.exec('ROLLBACK;').catch(() => {}); // the refused run above stopped inside its transaction
await db.exec('REVOKE SELECT ON public.events FROM authenticated; DROP FUNCTION public.bw_money_today() CASCADE;').catch(() => {});
const no211 = await db.exec(sql).then(() => null, (e) => e.message);
ok(!!no211 && /apply 211 first/.test(no211), `refuses a database without 211 (bw_money_today)${no211 ? '' : ': it ran'}${no211 && !/apply 211 first/.test(no211) ? `: ${no211}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
