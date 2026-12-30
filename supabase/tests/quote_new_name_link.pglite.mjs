// Local check of migration 367 (another client name on a sent quote makes a
// new link) with PGlite, on 183 as live. The setup is quote_page_fixes'.
//   cd <dir with @electric-sql/pglite@0.5.15> && node quote_new_name_link.pglite.mjs <repo>
// With /dev/null as the migration the new-name checks fail (as live).
import { PGlite } from '@electric-sql/pglite';
import { pageinspect } from '@electric-sql/pglite/contrib/pageinspect';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/367_quote_new_name_new_link.sql`;
const mig = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
const db = new PGlite({ extensions: { pageinspect } });
const q = (sql, p) => db.query(sql, p);
// For what the migration under test adds: no rows (a FAIL, not a crash) when it is missing.
const qq = (sql, p) => db.query(sql, p).catch((e) => ({ rows: [], error: e.message }));
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint
  LANGUAGE sql AS $$ SELECT 1::bigint $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language varchar, notification_preferences jsonb);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, client_name text, client_email varchar(255), client_phone varchar(50),
  status varchar(50) DEFAULT 'draft', sent_at timestamptz, viewed_at timestamptz, responded_at timestamptz, accepted_at timestamptz,
  response_type varchar(20), rejection_reason text, converted_to_event_id uuid, currency varchar(3) DEFAULT 'EUR', updated_at timestamptz DEFAULT now(),
  client_company text, billing_address text, vat_number text, fiscal_code text, client_notes text,
  base_fee numeric DEFAULT 0, custom_items jsonb DEFAULT '[]', total numeric DEFAULT 0, deposit_amount numeric DEFAULT 0,
  -- the money columns of 002 the totals trigger (round 5) reads and writes
  travel_fee numeric DEFAULT 0, sound_fee numeric DEFAULT 0, presentation jsonb, subtotal numeric DEFAULT 0,
  discount_type varchar(20) DEFAULT 'none', discount_value numeric DEFAULT 0, discount_amount numeric DEFAULT 0,
  net_amount numeric DEFAULT 0, vat_rate numeric DEFAULT 0, vat_amount numeric DEFAULT 0, vat_exempt boolean DEFAULT false,
  reverse_charge boolean DEFAULT false, deposit_required boolean DEFAULT true, deposit_percentage integer);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, quote_id uuid, status varchar, payment_status varchar,
  deposit_paid boolean DEFAULT false, deposit_amount numeric, currency varchar(3), created_at timestamptz DEFAULT now());
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar, body text, data jsonb, created_at timestamptz DEFAULT now());
GRANT SELECT, UPDATE ON public.quotes TO authenticated;
-- As live (002): every update stamps updated_at (the app's read time for edit_base_at).
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN NEW.updated_at = now(); RETURN NEW; END $f$;
CREATE TRIGGER update_quotes_updated_at BEFORE UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
-- 161's plan guard (plans off): never blocks.
CREATE FUNCTION public.bw_plan_guard(p_band_id uuid, p_key text, p_add integer DEFAULT 1) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
-- What 161's bw_plan_count reads besides the quote links.
CREATE TABLE public.contracts (band_id uuid, type text, sent_at timestamptz);
CREATE TABLE public.band_deputies (band_id uuid);
CREATE TABLE public.task_templates (band_id uuid, is_default boolean);
CREATE TABLE public.inventory (band_id uuid, owner_id uuid);
CREATE FUNCTION public.bw_plan_storage_bytes(p_band_id uuid) RETURNS bigint LANGUAGE sql AS $f$ SELECT 0::bigint $f$;
-- 161's month start (for bw_plan_count).
CREATE FUNCTION public.bw_plan_month_start() RETURNS timestamptz LANGUAGE sql STABLE AS $f$ SELECT date_trunc('month', now()) $f$;
-- 163's mark (plans off): never shown.
CREATE FUNCTION public.bw_band_shows_mark(p_band_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT false $f$;
`);

// The quote link as live: 099, 105 (publish + outcome; its rider part is not needed), 120, 168.
await db.exec(mig('099_quote_client_link.sql'));
const m105 = mig('105_quote_link_outcome_rider_preview.sql');
await db.exec(m105.slice(0, m105.indexOf('-- 3. The rider page')) + '\nCOMMIT;');
await db.exec(mig('120_quote_decline_once.sql'));
await db.exec(mig('168_quote_balance.sql'));
ok(true, 'live quote link loaded (099, 105, 120, 168)');

// 183 as live, then the migration under test, twice: safe to run more than once.
await db.exec(mig('183_quote_page_fixes.sql'));
const m = readFileSync(MIG, 'utf8');
if (m.trim()) {
  await db.exec(m);
  await db.exec(m);
}
ok(true, '183 loaded, migration under test runs twice');

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN] = [1, 2].map(id);
await db.exec(`
INSERT INTO auth.users VALUES ('${ADMIN}');
INSERT INTO profiles (id, preferred_language) VALUES ('${ADMIN}', 'en');
INSERT INTO bands VALUES ('${BAND}', 'The Night Shift');
INSERT INTO band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true);
`);

// As the band admin, committed (the app's calls are their own transactions).
async function asAdmin(fn) {
  await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', true); SET LOCAL ROLE authenticated;`);
  try {
    const r = await fn();
    await db.exec('COMMIT');
    return r;
  } catch (e) {
    await db.exec('ROLLBACK');
    throw e;
  }
}
// As the client's page (anon, by token).
async function asAnon(fn) {
  await db.exec(`BEGIN; SET LOCAL ROLE anon;`);
  try {
    const r = await fn();
    await db.exec('COMMIT');
    return r;
  } catch (e) {
    await db.exec('ROLLBACK');
    throw e;
  }
}
const snap = (total) => JSON.stringify({ v: 1, ref: 'Q-2026-0042', title: 'Rooftop wedding', total, totalLabel: `$${total}`, items: [] });
const view = (t) => asAnon(() => q(`SELECT public.bw_quote_link_view($1) v`, [t]).then((r) => r.rows[0].v));
const link = (quote) => q(`SELECT * FROM quote_links WHERE quote_id = $1`, [quote]).then((r) => r.rows[0]);
const tokenOf = async (quote) => (await link(quote)).token;

let n = 100;
/** A quote with its link published and sent to the client (as Share → WhatsApp / email). */
async function sentQuote({ email = 'emma.carter@example.com', phone = null, name = 'Emma Carter', send = true } = {}) {
  const Q = id(n++);
  await db.exec(`INSERT INTO quotes (id, band_id, client_name, client_email, client_phone, status) VALUES ('${Q}', '${BAND}', '${name}', ${email ? `'${email}'` : 'NULL'}, ${phone ? `'${phone}'` : 'NULL'}, 'draft')`);
  await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [Q, snap(4200)]));
  if (send) await asAdmin(() => q(`SELECT public.bw_quote_link_mark_sent($1, 'sent', 'email')`, [Q]));
  return Q;
}
const editClient = (Q, set) => asAdmin(() => q(`UPDATE quotes SET ${set} WHERE id = $1`, [Q]));

const sameLink = async (Q, T) => (await tokenOf(Q)) === T;
const statusOf = async (Q) => (await q(`SELECT status, sent_at, viewed_at FROM quotes WHERE id = $1`, [Q])).rows[0];

// ---- another name, alone, on a sent quote
for (const [how, opts] of [['email on file', {}], ['Copy link, no contact', { email: null }], ['phone on file', { email: null, phone: '+1 917 555 0101' }]]) {
  const Q = await sentQuote(opts);
  const T1 = await tokenOf(Q);
  await editClient(Q, `client_name = 'Jordan Lee'`);
  const l = await link(Q);
  ok(l.token !== T1 && (await view(T1)) === null, `${how}: another name, a new link and the old one shows nothing`);
  ok(l.status === 'draft' && l.sent_at === null && l.snapshot === null && (await statusOf(Q)).status === 'draft',
    `${how}: the new link and the quote wait to be sent`);
  const rot = (await q(`SELECT count(*)::int AS n FROM quote_activity WHERE quote_id = $1 AND kind = 'link_rotated' AND body = 'recipient_changed'`, [Q])).rows[0].n;
  ok(rot === 1, `${how}: said in the history, which is what the app reads`);
  const acc = await asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, 1) v`, [T1]).then((r) => r.rows[0].v));
  ok(acc === null, `${how}: the old link accepts nothing`);
  // Put right again before the new one is sent: no third link.
  const T2 = l.token;
  await editClient(Q, `client_name = 'Jordan Leigh'`);
  ok(await sameLink(Q, T2), `${how}: not sent yet, a name put right keeps the new link`);
}
{
  const Q = await sentQuote();
  const T1 = await tokenOf(Q);
  await editClient(Q, `client_name = '  emma   CARTER '`);
  await editClient(Q, `client_name = 'EmmaCarter'`);
  await editClient(Q, `client_name = 'Emma\u00a0Carter'`);
  ok(await sameLink(Q, T1) && (await link(Q)).status === 'sent', 'spaces and letter case alone keep the link');
}
{
  const Q = await sentQuote({ send: false });
  const T1 = await tokenOf(Q);
  await editClient(Q, `client_name = 'Jordan Lee'`);
  ok(await sameLink(Q, T1), 'never sent: a new name keeps the link');
}
{
  const Q = await sentQuote({ email: null, name: 'Client' });
  const T1 = await tokenOf(Q);
  await editClient(Q, `client_name = 'Emma Carter'`);
  ok(await sameLink(Q, T1), 'no name before ("Client"): writing it keeps the link');
}
for (const status of ['viewed', 'declined']) {
  const Q = await sentQuote();
  const T1 = await tokenOf(Q);
  if (status === 'viewed') await asAnon(() => q(`SELECT public.bw_quote_link_seen($1)`, [T1]));
  else await asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'decline', 'Emma Carter', NULL, 1)`, [T1]));
  await editClient(Q, `client_name = 'Jordan Lee'`);
  const s = await statusOf(Q);
  ok(!(await sameLink(Q, T1)) && s.status === 'draft' && s.viewed_at === null, `${status}: another name, a new link, the quote back to draft (${s.status})`);
}
{
  // Accepted: nothing of the acceptance is lost, and the signer never reads the new name.
  const Q = await sentQuote();
  const T1 = await tokenOf(Q);
  await asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, 1)`, [T1]));
  await editClient(Q, `client_name = 'Jordan Lee'`);
  const l = await link(Q);
  const v = await view(T1);
  ok(l.token === T1 && l.status === 'accepted' && v.status === 'accepted' && v.client_name === 'Emma Carter',
    `accepted: the link and the acceptance stay, with the name accepted under (${v && v.client_name})`);
  const R = await sentQuote();
  const TR = await tokenOf(R);
  await asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, 1)`, [TR]));
  const refused = await editClient(R, `client_name = 'Jordan Lee', client_email = 'jordan@brooklynevents.example'`).then(() => null, (e) => e);
  ok(refused && refused.hint === 'BW_QUOTE_ACCEPTED' && await sameLink(R, TR), 'accepted: a new address is still refused');
}
{
  const Q = await sentQuote();
  const T1 = await tokenOf(Q);
  const base = (await q(`SELECT updated_at FROM quotes WHERE id = $1`, [Q])).rows[0].updated_at.toISOString();
  await editClient(Q, `client_name = 'Jordan Lee', edit_base_at = '${base}'`);
  const stale = await editClient(Q, `client_notes = 'Call Emma first', edit_base_at = '${base}'`).then(() => null, (e) => e);
  ok(!(await sameLink(Q, T1)) && stale && stale.code === '40001', 'a screen opened before the new name saves nothing on the new client');
}
{
  const checks = (await q(readFileSync(`${REPO}/supabase/checks/367_quote_new_name_new_link.sql`, 'utf8').replace(/^--.*$/gm, ''))).rows;
  ok(checks.length === 3 && checks.every((r) => r.ok === true), `its check file: every row ok (${JSON.stringify(checks.map((r) => r.ok))})`);
}

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
