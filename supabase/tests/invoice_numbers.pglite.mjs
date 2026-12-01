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
const PUBLISH = 'SELECT public.bw_quote_balance_publish($1, $2::jsonb) AS pub';
const link = async (q) => (await db.query('SELECT invoice_year, invoice_seq, invoice_issued_on::text AS issued, balance, balance_version FROM public.quote_links WHERE quote_id = $1', [q]).catch(() => ({ rows: [{}] }))).rows[0] ?? {};
const counter = async (band, year) => (await db.query('SELECT last_number FROM public.band_invoice_counters WHERE band_id = $1 AND year = $2', [band, year]).catch(() => ({ rows: [] }))).rows[0]?.last_number ?? null;

// ── An admin gets the next number of the band's series for the year ──────
const first = await tryAs(ADMIN, ASSIGN, [Q1, '2026-12-01']);
ok(!first.error && first.rows[0]?.inv?.year === 2026 && first.rows[0]?.inv?.seq === 1 && first.rows[0]?.inv?.issued_on === '2026-12-01',
  `the first invoice of the band in 2026 is 2026-001, issued on the day given${first.error ? `: ${first.error}` : ''}`);
const again = await tryAs(ADMIN, ASSIGN, [Q1, '2026-12-02']);
ok(!again.error && again.rows[0]?.inv?.seq === 1 && again.rows[0]?.inv?.issued_on === '2026-12-01' && (await counter(BAND, 2026)) === 1,
  'asking again returns the same number and issue date, and the counter does not move');
const second = await tryAs(ADMIN, ASSIGN, [Q2, '2026-12-01']);
ok(!second.error && second.rows[0]?.inv?.seq === 2, 'the next quote of the band gets 2026-002');
const linkOnly = await tryAs(ADMIN, ASSIGN, [Q3, '2026-11-30']);
ok(!linkOnly.error && linkOnly.rows[0]?.inv?.seq === 3, 'a quote accepted by the band (its link not yet) gets a number too');
const today = await tryAs(OUTSIDER, ASSIGN, [Q_OTHER, null]);
ok(!today.error && today.rows[0]?.inv?.seq === 1 && /^\d{4}-\d\d-\d\d$/.test(today.rows[0]?.inv?.issued_on ?? ''),
  'another band has its own series (starts at 1); no date given: today');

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
const g = await db.query(`SELECT has_function_privilege('anon', 'public.bw_quote_invoice_assign(uuid, date)', 'EXECUTE') AS a,
  has_function_privilege('authenticated', 'public.bw_quote_invoice_assign(uuid, date)', 'EXECUTE') AS u,
  has_function_privilege('authenticated', 'public.bw_quote_balance_stamp_invoice()', 'EXECUTE') AS t,
  has_table_privilege('authenticated', 'public.band_invoice_counters', 'SELECT') AS c`).catch(() => ({ rows: [{ a: true, u: false, t: true, c: true }] }));
ok(g.rows[0].a === false && g.rows[0].u === true && g.rows[0].t === false && g.rows[0].c === false, 'grants: the function to authenticated only; the trigger function and the counter to nobody');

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
// A balance request from before the migration keeps working, untouched.
const l2 = await link(Q2);
ok(l2.balance?.amount === 900 && l2.balance?.invoice === undefined && l2.invoice_seq === 2, 'an existing balance request is not rewritten by the number given to it');
const l2pub = await tryAs(ADMIN, PUBLISH, [Q2, JSON.stringify({ v: 1, amount: 900, currency: 'USD', invoice: { payer: { name: 'Rachel Kim' } } })]);
ok(!l2pub.error && (await link(Q2)).balance?.invoice?.seq === 2, 'and carries its number from the next time it is published');
const cleared = await db.query(`UPDATE public.quote_links SET balance = NULL WHERE quote_id = '${Q2}' RETURNING balance`).catch((e) => ({ error: e.message }));
ok(!cleared.error && cleared.rows[0]?.balance === null, 'a balance set to null stays null');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
