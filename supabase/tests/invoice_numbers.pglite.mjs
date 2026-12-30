// Local check of migration 211 (numbered invoice and receipt, plan F5)
// without Docker: PGlite with quotes and quote_links as 099 / 168 / 185 left
// them (admins read quote_links behind RLS, every write goes through
// SECURITY DEFINER functions).
// Failing first: with /dev/null as the migration the counter, the columns
// and the function are missing.
//
//   mkdir -p /tmp/pg211 && cd /tmp/pg211 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/invoice_numbers.pglite.mjs . && node invoice_numbers.pglite.mjs <repo>
//   node invoice_numbers.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/211_invoice_numbers.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, OTHER_BAND, OUTSIDER, Q1, Q2, Q3, Q_DRAFT, Q_OTHER, Q_NOLINK, FORMER] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
-- 004: each user's own time zone (the app keeps it in step with the device).
CREATE TABLE public.profiles (id uuid PRIMARY KEY, timezone varchar(50) DEFAULT 'Europe/Rome');
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, status text, client_name text);
-- 099 + 168 + 185: the columns this migration meets.
CREATE TABLE public.quote_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid NOT NULL UNIQUE, band_id uuid NOT NULL, token text,
  status text NOT NULL DEFAULT 'sent', snapshot jsonb, balance jsonb, balance_version int NOT NULL DEFAULT 0,
  balance_sent jsonb, balance_sent_at timestamptz, balance_paid_at timestamptz, updated_at timestamptz DEFAULT now());
ALTER TABLE public.quote_links ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
-- 099: the band of a quote, for its admins only.
CREATE FUNCTION public.bw_quote_admin_band(p_quote_id uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
DECLARE v_band uuid;
BEGIN
  SELECT q.band_id INTO v_band FROM public.quotes q WHERE q.id = p_quote_id;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN v_band;
END; $f$;
REVOKE ALL ON FUNCTION public.bw_quote_admin_band(uuid) FROM PUBLIC, anon, authenticated;
CREATE POLICY quote_links_admin_select ON public.quote_links FOR SELECT TO authenticated USING (public.bw_is_band_admin(band_id));
REVOKE ALL ON public.quote_links FROM anon, authenticated;
GRANT SELECT ON public.quote_links TO authenticated;
-- 185, in short: the app's balance replaces the one on the link.
CREATE FUNCTION public.bw_quote_balance_publish(p_quote_id uuid, p_balance jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE v_band uuid := public.bw_quote_admin_band(p_quote_id); v_link public.quote_links; v_changed boolean;
BEGIN
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  v_changed := v_link.balance IS DISTINCT FROM p_balance;
  IF v_changed THEN
    UPDATE public.quote_links l SET balance = p_balance, balance_version = l.balance_version + 1 WHERE l.id = v_link.id RETURNING * INTO v_link;
  END IF;
  RETURN jsonb_build_object('balance_version', v_link.balance_version, 'changed', v_changed);
END; $f$;
GRANT EXECUTE ON FUNCTION public.bw_quote_balance_publish(uuid, jsonb) TO authenticated;

INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static'), ('${OTHER_BAND}', 'Other band');
INSERT INTO public.profiles VALUES ('${ADMIN}', 'America/New_York'), ('${OUTSIDER}', 'Pacific/Kiritimati'), ('${MARTA}', 'Pacific/Pago_Pago'), ('${FORMER}', 'Not/AZone');
INSERT INTO public.band_members VALUES
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${FORMER}', 'admin', false),
  ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true);
INSERT INTO public.quotes VALUES
  ('${Q1}', '${BAND}', 'accepted', 'Emma Parker'), ('${Q2}', '${BAND}', 'accepted', 'Rachel Kim'), ('${Q3}', '${BAND}', 'accepted', 'Tom Reed'),
  ('${Q_DRAFT}', '${BAND}', 'sent', 'Not yet'), ('${Q_OTHER}', '${OTHER_BAND}', 'accepted', 'Elsewhere'), ('${Q_NOLINK}', '${BAND}', 'accepted', 'No link');
INSERT INTO public.quote_links (quote_id, band_id, token, status, snapshot) VALUES
  ('${Q1}', '${BAND}', 't1', 'accepted', '{"v":1}'), ('${Q2}', '${BAND}', 't2', 'accepted', '{"v":1}'), ('${Q3}', '${BAND}', 't3', 'sent', '{"v":1}'),
  ('${Q_DRAFT}', '${BAND}', 't4', 'sent', '{"v":1}'), ('${Q_OTHER}', '${OTHER_BAND}', 't5', 'accepted', '{"v":1}');
-- A balance request from before this migration: no number.
UPDATE public.quote_links SET balance = '{"v":1,"amount":900,"currency":"USD"}', balance_version = 1, balance_sent = '{"v":1,"amount":900,"currency":"USD"}', balance_sent_at = now()
 WHERE quote_id = '${Q2}';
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
const ASSIGN = 'SELECT public.bw_quote_invoice_assign($1, $2) AS inv';
const ASSIGN_WITH = 'SELECT public.bw_quote_invoice_assign($1, $2, $3::jsonb) AS inv';
const PUBLISH = 'SELECT public.bw_quote_balance_publish($1, $2::jsonb) AS pub';
const link = async (q) => (await db.query('SELECT invoice_year, invoice_seq, invoice_issued_on::text AS issued, balance, balance_sent, balance_version FROM public.quote_links WHERE quote_id = $1', [q]).catch(() => ({ rows: [{}] }))).rows[0] ?? {};
const counter = async (band, year) => (await db.query('SELECT last_number FROM public.band_invoice_counters WHERE band_id = $1 AND year = $2', [band, year]).catch(() => ({ rows: [] }))).rows[0]?.last_number ?? null;

// ── An admin gets the next number of the band's series for the year ──────
const first = await tryAs(ADMIN, ASSIGN, [Q1, '2026-12-01']);
ok(!first.error && first.rows[0]?.inv?.year === 2026 && first.rows[0]?.inv?.seq === 1 && first.rows[0]?.inv?.issued_on === '2026-12-01',
  `the first invoice of the band in 2026 is 2026-001, issued on the day given${first.error ? `: ${first.error}` : ''}`);
const again = await tryAs(ADMIN, ASSIGN, [Q1, '2026-12-02']);
ok(!again.error && again.rows[0]?.inv?.seq === 1 && again.rows[0]?.inv?.issued_on === '2026-12-01' && (await counter(BAND, 2026)) === 1,
  'asking again returns the same number and issue date, and the counter does not move');
const rachel = { payer: { name: 'Rachel Kim' } };
const second = await tryAs(ADMIN, ASSIGN_WITH, [Q2, '2026-12-01', JSON.stringify(rachel)]);
ok(!second.error && second.rows[0]?.inv?.seq === 2, `the next quote of the band gets 2026-002${second.error ? `: ${second.error}` : ''}`);
// M2 / M3: a balance the client already has gets the number at once, where
// the client reads it (balance_sent), without a new balance version.
const q2 = await link(Q2);
ok(q2.balance_sent?.invoice?.seq === 2 && q2.balance_sent?.invoice?.year === 2026 && q2.balance_sent?.invoice?.issuedOn === '2026-12-01' && q2.balance_sent?.invoice?.payer?.name === 'Rachel Kim'
  && q2.balance_sent?.amount === 900, 'the balance the client already has shows the number at once, with who pays');
ok(q2.balance?.invoice?.seq === 2 && q2.balance?.invoice?.payer?.name === 'Rachel Kim' && q2.balance_version === 1, 'the published balance carries it too, and its version did not move');
const q2same = await tryAs(ADMIN, PUBLISH, [Q2, JSON.stringify({ v: 1, amount: 900, currency: 'USD', invoice: { year: 2026, seq: 2, issuedOn: '2026-12-01', ...rachel } })]);
ok(!q2same.error && q2same.rows[0]?.pub?.changed === false && (await link(Q2)).balance_version === 1, 'the app then publishing the same balance with its number is no new version (a reminder stays a reminder)');
const q2again = await tryAs(ADMIN, ASSIGN_WITH, [Q2, '2026-12-05', JSON.stringify({ payer: { name: 'Someone Else' } })]);
ok(!q2again.error && (await link(Q2)).balance_sent?.invoice?.payer?.name === 'Rachel Kim', 'asking again never rewrites a balance that has its number');
ok(/Invalid invoice/.test((await tryAs(ADMIN, ASSIGN_WITH, [Q3, '2026-12-02', '"INV-1"'])).error ?? '') && /Invalid invoice/.test((await tryAs(ADMIN, ASSIGN_WITH, [Q3, '2026-12-02', JSON.stringify({ x: 'y'.repeat(2100) })])).error ?? ''),
  'an invoice block that is not a small object is refused');
// M4: numbers follow the calendar inside the band's series.
const early = await tryAs(ADMIN, ASSIGN, [Q3, '2026-11-30']);
ok(/BW_INVOICE_DATE_ORDER/.test(early.error ?? '') && (await counter(BAND, 2026)) === 2 && (await link(Q3)).invoice_seq == null, 'an issue date before the last invoice of the series is refused, and uses no number');
const linkOnly = await tryAs(ADMIN, ASSIGN, [Q3, '2026-12-01']);
ok(!linkOnly.error && linkOnly.rows[0]?.inv?.seq === 3, 'a quote accepted by the band (its link not yet) gets a number too; the same day as the last one is fine');
const today = await tryAs(OUTSIDER, ASSIGN, [Q_OTHER, null]);
const kiritimati = (await db.query(`SELECT (now() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS d`)).rows[0].d;
ok(!today.error && today.rows[0]?.inv?.seq === 1 && today.rows[0]?.inv?.issued_on === kiritimati,
  `another band has its own series (starts at 1); no date given: today where that admin is${today.error ? `: ${today.error}` : ''}`);
// M1: "today" is the acting admin's day, not UTC's.
const todayOf = async (user) => {
  await db.exec(`SELECT set_config('request.jwt.claims', '${user ? `{"sub":"${user}"}` : ''}', false);`);
  try { return (await db.query('SELECT public.bw_money_today()::text AS d')).rows[0].d; } catch (e) { return `error: ${e.message}`; } finally { await db.exec(`SELECT set_config('request.jwt.claims', '', false);`); }
};
const zone = async (tz) => (await db.query(`SELECT (now() AT TIME ZONE '${tz}')::date::text AS d`)).rows[0].d;
ok((await todayOf(OUTSIDER)) === (await zone('Pacific/Kiritimati')) && (await todayOf(MARTA)) === (await zone('Pacific/Pago_Pago')) && (await todayOf(OUTSIDER)) !== (await todayOf(MARTA)),
  'today is the day where the caller is (their profile time zone): two zones a day apart give two dates');
ok((await todayOf(FORMER)) === (await zone('America/New_York')) && (await todayOf(null)) === (await zone('America/New_York')), 'an unknown zone, or no caller: New York');
// The same rule for any moment (212's overview): 23:30 in New York on Nov 30 is Nov 30 there, Dec 1 in UTC and in Kiritimati.
const dayOf = async (user, at, tz = '') => {
  await db.exec(`SELECT set_config('request.jwt.claims', '${user ? `{"sub":"${user}"}` : ''}', false), set_config('bw.user_tz', '${tz}', false);`);
  try { return (await db.query('SELECT public.bw_money_day($1::timestamptz)::text AS d', [at])).rows[0].d; } catch (e) { return `error: ${e.message}`; } finally { await db.exec(`SELECT set_config('request.jwt.claims', '', false), set_config('bw.user_tz', '', false);`); }
};
const LATE_NY = '2026-12-01T04:30:00Z';
ok((await dayOf(FORMER, LATE_NY)) === '2026-11-30' && (await dayOf(null, LATE_NY)) === '2026-11-30' && (await dayOf(OUTSIDER, LATE_NY, 'America/New_York')) === '2026-11-30',
  `a moment's day is where the caller is: 23:30 ET on Nov 30 is Nov 30 (New York fallback, or the device's zone), not UTC's Dec 1 (${await dayOf(null, LATE_NY)})`);
ok((await dayOf(OUTSIDER, LATE_NY)) === '2026-12-01' && (await dayOf(null, null)) === null, "the caller's profile zone otherwise (Kiritimati: Dec 1); no moment, no day");
ok((await dayOf(OUTSIDER, new Date().toISOString())) === (await todayOf(OUTSIDER)), 'today is the day of now, by the same rule');

// No date given never goes back before the last invoice of the series.
await db.exec(`INSERT INTO public.quotes VALUES ('${id(22)}', '${OTHER_BAND}', 'accepted', 'Later'), ('${id(23)}', '${OTHER_BAND}', 'accepted', 'After');
  INSERT INTO public.quote_links (quote_id, band_id, token, status, snapshot) VALUES ('${id(22)}', '${OTHER_BAND}', 't22', 'accepted', '{"v":1}'), ('${id(23)}', '${OTHER_BAND}', 't23', 'accepted', '{"v":1}');
  UPDATE public.quote_links SET invoice_issued_on = (now() AT TIME ZONE 'Pacific/Kiritimati')::date + 1, invoice_year = extract(year FROM (now() AT TIME ZONE 'Pacific/Kiritimati')::date + 1)::int WHERE quote_id = '${Q_OTHER}';`);
const notBack = await tryAs(OUTSIDER, ASSIGN, [id(22), null]);
const lastOther = (await link(Q_OTHER)).issued;
// (On December 31 the last invoice above is next year's: this year's series then just takes today.)
const expectBack = lastOther.slice(0, 4) === kiritimati.slice(0, 4) ? lastOther : kiritimati;
ok(!notBack.error && notBack.rows[0]?.inv?.seq === 2 && notBack.rows[0]?.inv?.issued_on === expectBack, `no date given: today, or the day of the last invoice when that is later${notBack.error ? `: ${notBack.error}` : ''}`);
// A new year starts a new series.
await db.exec(`INSERT INTO public.quotes VALUES ('${id(20)}', '${BAND}', 'accepted', 'Old one');
  INSERT INTO public.quote_links (quote_id, band_id, token, status, snapshot) VALUES ('${id(20)}', '${BAND}', 't20', 'accepted', '{"v":1}');`);
const lastYear = await tryAs(ADMIN, ASSIGN, [id(20), '2025-12-31']);
ok(!lastYear.error && lastYear.rows[0]?.inv?.year === 2025 && lastYear.rows[0]?.inv?.seq === 1 && (await counter(BAND, 2026)) === 3, 'each year has its own series');

// ── Refusals ─────────────────────────────────────────────────────────────
const before = await counter(BAND, 2026);
ok(/Not allowed/.test((await tryAs(MARTA, ASSIGN, [Q1, null])).error ?? ''), 'a member of the band is refused');
ok(/Not allowed/.test((await tryAs(OUTSIDER, ASSIGN, [Q1, null])).error ?? ''), "another band's admin is refused");
ok(/Not allowed/.test((await tryAs(FORMER, ASSIGN, [Q1, null])).error ?? ''), 'a former admin is refused');
ok(/not accepted/.test((await tryAs(ADMIN, ASSIGN, [Q_DRAFT, null])).error ?? ''), 'a quote that is not accepted gets no number');
ok(/Publish the quote first/.test((await tryAs(ADMIN, ASSIGN, [Q_NOLINK, null])).error ?? ''), 'a quote without a client link gets no number');
await db.exec(`INSERT INTO public.quotes VALUES ('${id(21)}', '${BAND}', 'accepted', 'Dates');
  INSERT INTO public.quote_links (quote_id, band_id, token, status, snapshot) VALUES ('${id(21)}', '${BAND}', 't21', 'accepted', '{"v":1}');`);
ok(/out of range/.test((await tryAs(ADMIN, ASSIGN, [id(21), '1999-12-31'])).error ?? ''), 'an issue date before 2000 is refused');
ok(/out of range/.test((await tryAs(ADMIN, ASSIGN, [id(21), '2999-01-01'])).error ?? ''), 'an issue date far in the future is refused');
ok((await counter(BAND, 2026)) === before && (await link(id(21))).invoice_seq == null, 'and the refused calls used no number');
await db.exec(`SELECT set_config('request.jwt.claims', '', false); SET ROLE anon;`);
const anonCall = await db.query(ASSIGN, [Q1, null]).catch((e) => ({ error: e.message }));
const anonCounter = await db.query('SELECT * FROM public.band_invoice_counters').catch((e) => ({ error: e.message }));
const anonLink = await db.query('SELECT invoice_seq FROM public.quote_links').catch((e) => ({ error: e.message }));
await db.exec('RESET ROLE;');
ok(!!anonCall.error && !!anonCounter.error && !!anonLink.error, 'anon cannot call the function, read the counter or read the number');

// ── Privacy: who reads what ──────────────────────────────────────────────
const memberCounter = await tryAs(MARTA, 'SELECT * FROM public.band_invoice_counters');
const adminCounter = await tryAs(ADMIN, 'SELECT * FROM public.band_invoice_counters');
ok(!!memberCounter.error && !!adminCounter.error, 'nobody reads the counter table directly (no grant), not even an admin');
const memberLinks = await tryAs(MARTA, 'SELECT invoice_seq FROM public.quote_links');
ok(!memberLinks.error && memberLinks.rows.length === 0, "a member reads no quote link, so no invoice number (RLS)");
const adminLinks = await tryAs(ADMIN, 'SELECT invoice_year, invoice_seq FROM public.quote_links WHERE invoice_seq IS NOT NULL ORDER BY invoice_year, invoice_seq');
ok(!adminLinks.error && adminLinks.rows.map((r) => `${r.invoice_year}-${r.invoice_seq}`).join() === '2025-1,2026-1,2026-2,2026-3', "an admin reads the numbers of their own band only");
const g = await db.query(`SELECT has_function_privilege('anon', 'public.bw_quote_invoice_assign(uuid, date, jsonb)', 'EXECUTE') AS a,
  has_function_privilege('authenticated', 'public.bw_quote_invoice_assign(uuid, date, jsonb)', 'EXECUTE') AS u,
  has_function_privilege('authenticated', 'public.bw_quote_balance_stamp_invoice()', 'EXECUTE') AS t,
  has_function_privilege('authenticated', 'public.bw_money_today()', 'EXECUTE') AS d,
  has_function_privilege('authenticated', 'public.bw_money_day(timestamptz)', 'EXECUTE') AS m,
  has_table_privilege('authenticated', 'public.band_invoice_counters', 'SELECT') AS c`).catch(() => ({ rows: [{ a: true, u: false, t: true, m: true, c: true }] }));
ok(g.rows[0].a === false && g.rows[0].u === true && g.rows[0].t === false && g.rows[0].d === false && g.rows[0].m === false && g.rows[0].c === false, 'grants: the function to authenticated only; the trigger function, the day helpers and the counter to nobody');
const old2 = await db.query(`SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'bw_quote_invoice_assign'`).catch(() => ({ rows: [{ n: 0 }] }));
ok(old2.rows[0].n === 1, 'one bw_quote_invoice_assign only (a call with or without the block resolves to it)');

// ── The number is unique in the band ─────────────────────────────────────
const dup = await db.query(`UPDATE public.quote_links SET invoice_year = 2026, invoice_seq = 1 WHERE quote_id = '${id(21)}'`).then(() => null, (e) => e.message);
ok(!!dup, 'two quotes of a band cannot hold the same number (unique index)');

// ── The balance the client sees carries the number given ─────────────────
const payer = { name: 'Emma Parker', email: 'emma.parker@example.com' };
const mine = { v: 1, amount: 1200, currency: 'USD', invoice: { year: 2026, seq: 1, issuedOn: '2026-12-01', payer } };
const pub = await tryAs(ADMIN, PUBLISH, [Q1, JSON.stringify(mine)]);
const l1 = await link(Q1);
ok(!pub.error && pub.rows[0]?.pub?.changed === true && l1.balance?.invoice?.seq === 1 && l1.balance?.invoice?.year === 2026 && l1.balance?.invoice?.issuedOn === '2026-12-01' && l1.balance?.invoice?.payer?.name === 'Emma Parker',
  `a balance published with its number keeps it, with the payer${pub.error ? `: ${pub.error}` : ''}`);
const same = await tryAs(ADMIN, PUBLISH, [Q1, JSON.stringify(mine)]);
ok(!same.error && same.rows[0]?.pub?.changed === false && (await link(Q1)).balance_version === l1.balance_version, 'the same balance again is not a new version (a reminder stays a reminder)');
const forged = await tryAs(ADMIN, PUBLISH, [Q1, JSON.stringify({ ...mine, invoice: { year: 2031, seq: 999, issuedOn: '2031-01-01', payer } })]);
const l1f = await link(Q1);
ok(!forged.error && l1f.balance?.invoice?.seq === 1 && l1f.balance?.invoice?.year === 2026 && l1f.balance?.invoice?.issuedOn === '2026-12-01', 'a number the app made up is replaced by the one given');
// An app installed before this release does not know the key (risk 6.1).
const old = await tryAs(ADMIN, PUBLISH, [Q1, JSON.stringify({ v: 1, amount: 1100, currency: 'USD' })]);
const l1o = await link(Q1);
ok(!old.error && l1o.balance?.amount === 1100 && l1o.balance?.invoice?.seq === 1 && l1o.balance?.invoice?.payer?.name === 'Emma Parker', 'an older app publishing the balance again keeps the number and the payer');
// No number given: none shown.
const none = await tryAs(ADMIN, PUBLISH, [id(21), JSON.stringify({ v: 1, amount: 500, currency: 'USD', invoice: { year: 2026, seq: 77, issuedOn: '2026-12-01', payer } })]);
const l21 = await link(id(21));
ok(!none.error && l21.balance?.amount === 500 && l21.balance?.invoice?.seq === undefined && l21.balance?.invoice?.year === undefined && l21.balance?.invoice?.payer?.name === 'Emma Parker',
  'without a number given the balance shows none, whatever the app sent');
// A balance request from before the migration keeps working: nothing but the invoice block was added.
const l2 = await link(Q2);
ok(l2.balance?.amount === 900 && l2.balance?.currency === 'USD' && l2.invoice_seq === 2, 'an existing balance request keeps its amount and the rest as they were');
const cleared = await db.query(`UPDATE public.quote_links SET balance = NULL WHERE quote_id = '${Q2}' RETURNING balance`).catch((e) => ({ error: e.message }));
ok(!cleared.error && cleared.rows[0]?.balance === null, 'a balance set to null stays null');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
