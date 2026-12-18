// Local check of migration 245 (point 8: the client chooses an option, and
// that is the acceptance) without Docker: PGlite with stand-ins for
// Supabase's auth / vault / net and the public tables the quote link uses.
// Loads the quote link as it is live (099, 105, 120, 168, 183, 185, 187),
// runs 245 twice, then checks:
//   1. a summary with choosable options needs one of them to accept
//      (BWQ02, nothing written); an unknown option is refused the same way;
//   2. the chosen option is the acceptance: a final version (version + 1,
//      in quote_link_versions) with the option's rows, totals and deposit,
//      without the other options, "chosenOption" on it; the page shows it;
//   3. the quote takes the option as its main content (subtotal = the
//      option's all-in fee, its discount, tax and deposit, by 183's totals
//      trigger), presentation.acceptedOptionId, no more options offered;
//   4. the admins are told "<client> chose <option> · <total> — accepted",
//      the client's final email is dispatched once (quote_final, the link);
//   5. a summary without choosable options (older builds) is accepted as
//      before with five arguments, and a decline needs no option;
//   6. one function: the five-argument version is gone, the six-argument one
//      is granted to anon and authenticated;
//   7. 245 refuses to run before 187.
//
//   mkdir -p /tmp/pgO && cd /tmp/pgO && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/quote_option_choice.pglite.mjs . && node quote_option_choice.pglite.mjs <repo>
//
// With /dev/null as a third argument 245 is not loaded and its checks fail.
//
// Then 261 (Codex audit 12-17, 02 #2 #3 #7), its two functions on top:
//   8. an option below the quote's extras can't be accepted (BWQ02, nothing
//      written); an option whose stored numbers differ from the page's
//      ('src') answers "stale" and writes nothing, the same numbers accept,
//      a page without 'src' is accepted as before; an option gone from the
//      quote is refused; the date on hold is confirmed at the accepted
//      quote's total and currency, and only then.
// With /dev/null as a fourth argument (after the 245 file) 261 is not loaded
// and section 8 fails.
//
// Then 264 (Codex delta 12-17 B1, B2), its two respond functions on top:
//   9. an option with no price (0, or no grossFee) can't be accepted (BWQ02,
//      nothing written); an option priced with tax while the quote is now
//      VAT exempt, or with a deposit while the quote has none, answers
//      "stale" and writes nothing; an option priced as the quote is now is
//      accepted, and the quote records the total the page showed.
// Rev 2 (Codex's second pass): a page published before 261 (no 'src') with
// other numbers than the stored option answers "stale" and keeps nothing;
// 8.875% tax keeps its three decimals (quotes.vat_rate numeric(6,3)) and the
// band records the client's total and deposit to the cent; Event Detail's
// "Confirm as Gig" (bw_event_confirm_as_gig) confirms an accepted quote's date
// at its accepted total and currency, a not-accepted one as before, never a
// cancelled one, for signed-in users only.
// With /dev/null as a fifth argument 264 is not loaded and section 9 fails.
//
// Then 266 (final audit 12-18 #1), its respond on top:
//  10. a page showing another date, start or end time than the quote (moved
//      while its new version was not out) answers "stale" and keeps nothing,
//      an option chosen or one offer; the page as the quote is accepted.
// With /dev/null as a sixth argument 266 is not loaded and section 10 fails.
import { PGlite } from '@electric-sql/pglite';
import { pageinspect } from '@electric-sql/pglite/contrib/pageinspect';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const UNDER = process.argv[3] ?? `${REPO}/supabase/migrations/245_quote_client_option_choice.sql`;
const F261 = process.argv[4] ?? `${REPO}/supabase/migrations/261_audit_1217_logic.sql`;
const F264 = process.argv[5] ?? `${REPO}/supabase/migrations/264_quotes_privacy_audit_1217.sql`;
const F266 = process.argv[6] ?? `${REPO}/supabase/migrations/266_quote_page_date_1218.sql`;
const mig = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
/** Every definition of one function in 261 (its file redefines functions of four areas; here the quote ones). */
const from261 = (name, file = F261) => {
  const src = readFileSync(file, 'utf8');
  const out = [];
  for (let i = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`); i >= 0; i = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`, i + 1)) {
    out.push(src.slice(i, src.indexOf('\n$$;', i) + 4));
  }
  return out.join('\n');
};
/** The part of a migration between two of its lines ('' when the file has none). */
const part = (file, from, to) => {
  const src = readFileSync(file, 'utf8');
  const i = src.indexOf(from);
  return i < 0 ? '' : src.slice(i, src.indexOf(to, i));
};
const SETUP = `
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
  response_type varchar(20), rejection_reason text, converted_to_event_id uuid, currency varchar(3) DEFAULT 'USD', updated_at timestamptz DEFAULT now(),
  base_fee numeric DEFAULT 0, custom_items jsonb DEFAULT '[]', total numeric DEFAULT 0, deposit_amount numeric DEFAULT 0,
  travel_fee numeric DEFAULT 0, sound_fee numeric DEFAULT 0, presentation jsonb, options jsonb, subtotal numeric DEFAULT 0,
  discount_type varchar(20) DEFAULT 'none', discount_value numeric DEFAULT 0, discount_amount numeric DEFAULT 0,
  net_amount numeric DEFAULT 0, vat_rate numeric(5,2) DEFAULT 0, vat_amount numeric DEFAULT 0, vat_exempt boolean DEFAULT false,
  reverse_charge boolean DEFAULT false, deposit_required boolean DEFAULT true, deposit_percentage integer,
  event_date date, event_time_start time, event_time_end time);
CREATE TABLE public.quote_musicians (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  user_id uuid, name varchar(255) NOT NULL, instrument varchar(100), fee numeric(10,2) DEFAULT 0, is_external boolean DEFAULT false,
  is_available boolean DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, quote_id uuid, status varchar, event_type text, payment_status varchar,
  deposit_paid boolean DEFAULT false, deposit_amount numeric, currency varchar(3), fee numeric, created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(), event_date date, date date, start_time time, "time" time, end_time time);
-- 002's update_updated_at on events (live).
CREATE FUNCTION public.test_events_touch() RETURNS trigger LANGUAGE plpgsql AS $t$ BEGIN NEW.updated_at := now(); RETURN NEW; END $t$;
CREATE TRIGGER update_events_updated_at BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.test_events_touch();
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text, fee numeric, paid_at timestamptz, role text, PRIMARY KEY (event_id, user_id));
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar, body text, data jsonb, created_at timestamptz DEFAULT now());
GRANT SELECT, UPDATE ON public.quotes TO authenticated;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND public.bw_is_band_admin(e.band_id)); $f$;
CREATE FUNCTION public.bw_plan_guard(p_band_id uuid, p_key text, p_add integer DEFAULT 1) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_band_shows_mark(p_band_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT false $f$;
-- 063's dispatcher, recorded instead of sent.
CREATE TABLE public.dispatched (type text, data jsonb, at timestamptz DEFAULT clock_timestamp());
CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER AS $f$
  INSERT INTO public.dispatched (type, data) VALUES (p_type, p_data) $f$;
REVOKE ALL ON FUNCTION public.bw_dispatch_email(text, jsonb) FROM PUBLIC, anon, authenticated;
`;

async function liveDb({ with187 = true } = {}) {
  const d = new PGlite({ extensions: { pageinspect } });
  await d.exec(SETUP);
  await d.exec(mig('099_quote_client_link.sql'));
  const m105 = mig('105_quote_link_outcome_rider_preview.sql');
  await d.exec(m105.slice(0, m105.indexOf('-- 3. The rider page')) + '\nCOMMIT;');
  await d.exec(mig('120_quote_decline_once.sql'));
  await d.exec(mig('168_quote_balance.sql'));
  await d.exec(mig('183_quote_page_fixes.sql'));
  const m071 = mig('071_member_permissions.sql');
  const a = m071.indexOf('CREATE OR REPLACE FUNCTION public.bw_mark_event_paid');
  await d.exec(m071.slice(a, m071.indexOf('$$;', m071.indexOf('$$', m071.indexOf('AS $$', a) + 5)) + 3));
  if (with187) {
    await d.exec(mig('185_quote_money_fixes.sql'));
    await d.exec(mig('187_quote_page_lock_balance_sent.sql'));
  }
  return d;
}

const db = await liveDb();
const q = (sql, p) => db.query(sql, p);
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
ok(true, 'live quote link loaded (099, 105, 120, 168, 183, 185, 187)');

const m = readFileSync(UNDER, 'utf8');
await db.exec(m);
await db.exec(m);
ok(true, 'migration under test runs twice');

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER] = [1, 2, 3].map(id);
await db.exec(`
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MEMBER}');
INSERT INTO profiles (id, preferred_language) VALUES ('${ADMIN}', 'en'), ('${MEMBER}', 'en');
INSERT INTO bands VALUES ('${BAND}', 'The Night Shift');
INSERT INTO band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true);
`);

const as = (who) => async (fn) => {
  await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${who}","role":"authenticated"}', true); SET LOCAL ROLE authenticated;`);
  try { const r = await fn(); await db.exec('COMMIT'); return r; } catch (e) { await db.exec('ROLLBACK'); throw e; }
};
const asAdmin = as(ADMIN);
async function asAnon(fn) {
  await db.exec(`BEGIN; SET LOCAL ROLE anon;`);
  try { const r = await fn(); await db.exec('COMMIT'); return r; } catch (e) { await db.exec('ROLLBACK'); throw e; }
}
const tryIt = (p) => p.then((r) => ({ r }), (e) => ({ e: e.message, code: e.code }));
const link = (quote) => q(`SELECT * FROM quote_links WHERE quote_id = $1`, [quote]).then((r) => r.rows[0]);
const quoteRow = (quote) => q(`SELECT * FROM quotes WHERE id = $1`, [quote]).then((r) => r.rows[0]);

// The wizard's options (quotes.options) and the page's choosable ones (snapshot.options).
const OPTIONS = [
  { id: 'opt-1', name: '4pc Lineup', label: '4pc Lineup', lineupLabel: '4 Musicians', musiciansCount: 4, grossFee: 3000, discountPercent: 0, vatRate: 10, depositPercentage: 30, totalWithVat: 3300 },
  { id: 'opt-2', name: '6pc Lineup', label: '6pc Lineup', lineupLabel: '6 Musicians', musiciansCount: 6, grossFee: 4200, discountPercent: 10, vatRate: 10, depositPercentage: 30, totalWithVat: 4158 },
];
const choice = (o) => {
  const sub = o.grossFee;
  const disc = Math.round(sub * o.discountPercent) / 100;
  const net = sub - disc;
  const vat = Math.round(net * o.vatRate) / 100;
  const total = net + vat;
  return {
    items: [{ label: 'MAIN BAND', detail: o.lineupLabel, amount: o.grossFee - 200 }, { label: 'TRAVEL & LOGISTICS', detail: null, amount: 200 }],
    subtotal: sub, discount: disc, discountNote: disc ? `Package Discount Applied (${o.discountPercent}%)` : null, net,
    vatLabel: 'Sales tax (10%)', vat, total, totalLabel: `$${total.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
    deposit: { percent: o.depositPercentage ?? 30, amount: Math.round(total * (o.depositPercentage ?? 30)) / 100 }, lineup: o.lineupLabel,
  };
};
const snapOf = (choosable = true) => JSON.stringify({
  v: 1, ref: 'Q-2026-0042', title: 'Rooftop wedding', currency: 'USD',
  items: [{ label: 'MAIN BAND', detail: '5 Musicians', amount: 3400 }, { label: 'TRAVEL & LOGISTICS', detail: null, amount: 200 }],
  subtotal: 3600, discount: 0, net: 3600, vatLabel: 'Sales tax (10%)', vat: 360, total: 3960, totalLabel: '$3,960.00',
  deposit: { percent: 30, amount: 1188 }, lineup: '5 Musicians', contentKey: 'k1',
  options: OPTIONS.map((o) => ({ label: o.label, detail: o.lineupLabel, total: o.totalWithVat, ...(choosable ? { id: o.id, choice: choice(o) } : {}) })),
});

// 246's trigger (quote accepted -> members) tells the link page's answers by
// the link already accepted when the quote's status changes: record what it
// would see, for both call shapes.
await db.exec(`
  CREATE TABLE link_seen (quote_id uuid, link_answered boolean);
  CREATE FUNCTION rec_link_seen() RETURNS trigger LANGUAGE plpgsql AS $f$
  BEGIN
    INSERT INTO link_seen SELECT NEW.id, EXISTS (SELECT 1 FROM quote_links ql
      WHERE ql.quote_id = NEW.id AND ql.status::text = 'accepted' AND ql.responded_at = now());
    RETURN NEW;
  END $f$;
  CREATE TRIGGER rec_link_seen AFTER UPDATE OF status ON quotes FOR EACH ROW
    WHEN (lower(coalesce(NEW.status::text, '')) = 'accepted' AND lower(coalesce(OLD.status::text, '')) <> 'accepted')
    EXECUTE FUNCTION rec_link_seen();`);
const seen = (quote) => q(`SELECT link_answered FROM link_seen WHERE quote_id = $1`, [quote]).then((r) => r.rows.map((x) => x.link_answered));

let n = 100;
async function sentQuote({ choosable = true } = {}) {
  const Q = id(n++);
  const E = id(n++);
  await db.exec(`INSERT INTO quotes (id, band_id, client_name, client_email, status, converted_to_event_id, base_fee, travel_fee, subtotal,
                   discount_type, vat_rate, net_amount, vat_amount, total, deposit_percentage, deposit_amount, options, presentation)
                 VALUES ('${Q}', '${BAND}', 'Emma Carter', 'emma.carter@example.com', 'draft', '${E}', 3400, 200, 3600,
                   'none', 10, 3600, 360, 3960, 30, 1188, '${JSON.stringify(OPTIONS)}', '{"includeProposalSummary": true, "productionTier": "standard"}')`);
  await db.exec(`INSERT INTO events (id, band_id, quote_id, status, payment_status) VALUES ('${E}', '${BAND}', '${Q}', 'confirmed', 'pending')`);
  await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [Q, snapOf(choosable)]));
  await asAdmin(() => q(`SELECT public.bw_quote_link_mark_sent($1, 'sent', 'email')`, [Q]));
  const l = await link(Q);
  return { Q, E, T: l.token, version: l.version };
}

// ---------------------------------------------------------------- 1. an option is needed
{
  const { Q, T, version } = await sentQuote();
  const none = await tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, $2) v`, [T, version])));
  ok(none.code === 'BWQ02', `1: accepting without choosing is refused with BWQ02 (${none.code || 'accepted'})`);
  const wrong = await tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, $2, 'opt-9') v`, [T, version])));
  ok(wrong.code === 'BWQ02', `1: an option that is not on the quote is refused the same way (${wrong.code || wrong.e || 'accepted'})`);
  const l = await link(Q);
  const r = await quoteRow(Q);
  ok(l.status === 'sent' && l.version === version && (r.status === 'draft' || r.status === 'sent'),
    `1: nothing written (${l.status}, v${l.version}, quote ${r.status})`);
}

// ---------------------------------------------------------------- 2-4. the choice is the acceptance
{
  const { Q, T, version } = await sentQuote();
  const before = (await q(`SELECT count(*)::int c FROM dispatched`)).rows[0].c;
  const res = await tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond(p_token => $1, p_action => 'accept', p_name => 'Emma Carter', p_reason => NULL, p_version => $2, p_option => 'opt-2') v`, [T, version])));
  const v = res.r?.rows[0]?.v;
  const sawB = await seen(Q);
  ok(sawB.length === 1 && sawB[0] === true, `2: six named arguments reach the new respond; the link is written before the quote (${JSON.stringify(sawB)})`);
  ok(!res.e && v?.status === 'accepted', `2: choosing option B accepts the quote (${res.e || v?.status})`);
  const l = await link(Q);
  ok(l.version === version + 1 && l.accepted_version === version + 1, `2: a new final version (v${version} -> v${l.version}, accepted v${l.accepted_version})`);
  const fin = l.accepted_snapshot;
  ok(fin && !('options' in fin) && fin.chosenOption?.id === 'opt-2' && fin.chosenOption?.label === '6pc Lineup' && fin.chosenOption?.of === 2,
    `2: the final summary has no other options and names the choice (${JSON.stringify(fin?.chosenOption)})`);
  ok(Number(fin?.total) === 4158 && Number(fin?.subtotal) === 4200 && Number(fin?.discount) === 420 && fin?.lineup === '6 Musicians'
     && Number(fin?.deposit?.amount) === 1247.4 && fin?.items?.[0]?.amount === 4000,
    `2: with option B's rows, totals, lineup and deposit (${fin?.total}, ${fin?.subtotal}, ${fin?.discount}, ${fin?.deposit?.amount})`);
  ok(fin?.ref === 'Q-2026-0042' && fin?.title === 'Rooftop wedding', '2: the rest of the summary stays (ref, title)');
  const hist = (await q(`SELECT version, snapshot FROM quote_link_versions WHERE quote_id = $1 ORDER BY version`, [Q])).rows;
  ok(hist.length === 2 && hist[1].version === version + 1 && hist[1].snapshot?.chosenOption?.id === 'opt-2',
    `2: the final version is in the history too (${hist.map((h) => h.version).join(',')})`);
  ok(v?.quote?.chosenOption?.id === 'opt-2' && Number(v?.quote?.total) === 4158 && v?.version === version + 1,
    `2: the page shows the final version (${v?.quote?.total}, v${v?.version})`);
  ok(l.accepted_pdf_url === null, '2: the multi-option PDF is not the accepted PDF');

  // 3. The quote takes option B.
  const r = await quoteRow(Q);
  ok(r.status === 'accepted' && Number(r.subtotal) === 4200 && r.discount_type === 'percentage' && Number(r.discount_value) === 10
     && Number(r.discount_amount) === 420 && Number(r.net_amount) === 3780 && Number(r.vat_amount) === 378 && Number(r.total) === 4158
     && Number(r.deposit_amount) === 1247.4,
    `3: the quote's totals are option B's (${r.status}, ${r.subtotal}, ${r.discount_amount}, ${r.vat_amount}, ${r.total}, ${r.deposit_amount})`);
  ok(Number(r.base_fee) === 4000 && Number(r.travel_fee) === 200, `3: the lineup fee moves by the difference, the extras stay (${r.base_fee}, ${r.travel_fee})`);
  ok(r.presentation?.acceptedOptionId === 'opt-2' && r.presentation?.includeProposalSummary === false && r.presentation?.productionTier === 'standard',
    `3: presentation remembers the choice and stops offering options (${JSON.stringify(r.presentation)})`);

  // 4. Admins told, final email dispatched once.
  const notes = (await q(`SELECT user_id, title, data FROM notifications WHERE data ->> 'quote_id' = $1 AND type = 'quote_accepted'`, [Q])).rows;
  ok(notes.length === 1 && notes[0].user_id === ADMIN && notes[0].title === 'Emma Carter chose 6pc Lineup · $4,158.00 — accepted'
     && notes[0].data?.option === '6pc Lineup' && notes[0].data?.source === 'quote_link'
     && notes[0].data?.total === '6pc Lineup · $4,158.00',
    `4: the admin (only) is told who chose what (${notes.map((x) => x.title).join(' | ')})`);
  const sent = (await q(`SELECT type, data FROM dispatched ORDER BY at`)).rows.slice(before);
  ok(sent.length === 1 && sent[0].type === 'quote_final' && sent[0].data?.linkId === l.id && sent[0].data?.version === version + 1,
    `4: the final quote email is dispatched once, for this link (${JSON.stringify(sent)})`);

  // A second tap: nothing new.
  const again = await tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, $2, 'opt-1') v`, [T, version])));
  const l2 = await link(Q);
  const sent2 = (await q(`SELECT count(*)::int c FROM dispatched`)).rows[0].c;
  ok(!again.e && l2.version === version + 1 && l2.accepted_snapshot?.chosenOption?.id === 'opt-2' && sent2 === before + 1,
    `4: a second tap (even on another option) changes nothing and sends nothing (${again.e || l2.accepted_snapshot?.chosenOption?.id}, ${sent2 - before})`);
}

// ---------------------------------------------------------------- 5. older summaries, decline
{
  const { Q, T, version } = await sentQuote({ choosable: false });
  const before = (await q(`SELECT count(*)::int c FROM dispatched`)).rows[0].c;
  const res = await tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond(p_token => $1, p_action => 'accept', p_name => 'Emma Carter', p_reason => NULL, p_version => $2) v`, [T, version])));
  const l = await link(Q);
  const r = await quoteRow(Q);
  ok(!res.e && l.status === 'accepted' && l.version === version && l.accepted_version === version && Number(r.total) === 3960,
    `5: a summary without choosable options is accepted as before, five arguments by name (${res.e || l.status}, v${l.version}, ${r.total})`);
  const notes = (await q(`SELECT title FROM notifications WHERE data ->> 'quote_id' = $1`, [Q])).rows;
  ok(notes.length === 1 && notes[0].title === 'Emma Carter accepted the quote', `5: the old notification (${notes.map((x) => x.title)})`);
  const saw = await seen(Q);
  ok(saw.length === 1 && saw[0] === true, `5: the old call shape still writes the link before the quote (${JSON.stringify(saw)})`);
  ok((await q(`SELECT count(*)::int c FROM dispatched`)).rows[0].c === before, '5: no final email for an old-style acceptance');
}
{
  const { Q, T, version } = await sentQuote();
  const res = await tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'decline', NULL, 'Too much for us', $2) v`, [T, version])));
  const l = await link(Q);
  ok(!res.e && l.status === 'declined' && l.version === version, `5: a decline needs no option (${res.e || l.status})`);
}

// ---------------------------------------------------------------- 6. two call shapes, both granted
{
  const fns = (await q(`SELECT p.oid::regprocedure::text AS sig,
                                has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
                                has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth
                           FROM pg_proc p WHERE p.proname = 'bw_quote_link_respond'`)).rows;
  const six = fns.find((f) => /integer, ?text\)$/.test(f.sig));
  const five = fns.find((f) => /integer\)$/.test(f.sig));
  ok(fns.length === 2 && six?.anon && six?.auth && five?.anon && five?.auth,
    `6: 187's five-argument respond is kept next to the six-argument one, both for anon and authenticated (${fns.map((f) => `${f.sig} ${f.anon}/${f.auth}`).join('; ')})`);
  const noDefault = (await q(`SELECT pronargdefaults AS d FROM pg_proc WHERE oid = 'public.bw_quote_link_respond(text,text,text,text,integer,text)'::regprocedure`)).rows[0].d;
  ok(noDefault === 0, `6: the six-argument one has no defaults, so a five-argument call is never ambiguous (${noDefault})`);
  // The shapes the page and older pages send: 2, 4 and 5 named arguments.
  const { T, version } = await sentQuote({ choosable: false });
  const shapes = [];
  for (const sql of [
    `SELECT public.bw_quote_link_respond(p_token => $1, p_action => 'decline') v`,
    `SELECT public.bw_quote_link_respond(p_token => $1, p_action => 'decline', p_name => NULL, p_reason => 'Other date') v`,
  ]) shapes.push(await tryIt(asAnon(() => q(sql, [T]))));
  shapes.push(await tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond(p_token => $1, p_action => 'accept', p_name => 'Emma Carter', p_reason => NULL, p_version => $2) v`, [T, version]))));
  ok(shapes.every((x) => !x.e), `6: two, four and five named arguments all resolve (${shapes.map((x) => x.e || 'ok').join(', ')})`);
  const helper = (await q(`SELECT has_function_privilege('anon', 'public.bw_quote_snapshot_choosable(jsonb)', 'EXECUTE') a`).catch(() => ({ rows: [{ a: null }] }))).rows[0].a;
  ok(helper === false, `6: the helper is not callable by anon (${helper})`);
}

// ---------------------------------------------------------------- 8. 261: the stored option, the gig's price
{
  await db.exec(from261('bw_quote_link_respond'));
  await db.exec(from261('bw_quote_confirm_gig'));
  const fns = (await q(`SELECT p.oid::regprocedure::text AS sig, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon
                          FROM pg_proc p WHERE p.proname = 'bw_quote_link_respond'`)).rows;
  ok(fns.length === 2 && fns.every((f) => f.anon), `8: still two respond functions, both for anon (${fns.map((f) => f.sig).join('; ')})`);

  // A quote on a date on hold: lineup 3400 + travel 200, the hold at the quote's 3,960.
  // deposit_percentage is integer here, as the repo's chain (004) has it; 264 §0 widens it (live: numeric(5,2) already).
  // vat / dep: the quote's own rates (the wizard prices every option at them, run-4 #2).
  const held = async ({ stored = OPTIONS, page = OPTIONS, src = false, currency = 'usd', sent = true, travel = 200, srcFrom = null, vat = 10, dep = 30 } = {}) => {
    const Q = id(n++);
    const E = id(n++);
    await db.exec(`INSERT INTO quotes (id, band_id, client_name, client_email, status, converted_to_event_id, base_fee, travel_fee, subtotal,
                     discount_type, vat_rate, net_amount, vat_amount, total, deposit_percentage, deposit_amount, options, presentation, currency)
                   VALUES ('${Q}', '${BAND}', 'Emma Carter', 'emma.carter@example.com', 'draft', '${E}', ${3600 - travel}, ${travel}, 3600,
                     'none', ${vat}, 3600, 360, 3960, ${dep}, 1188, '${JSON.stringify(stored)}', '{"includeProposalSummary": true}', '${currency}')`);
    await db.exec(`INSERT INTO events (id, band_id, quote_id, status, payment_status, fee, currency) VALUES ('${E}', '${BAND}', '${Q}', 'tentative', 'pending', 3960, 'EUR')`);
    const snap = JSON.parse(snapOf(true));
    snap.options = page.map((o) => ({ label: o.label, detail: o.lineupLabel, total: o.totalWithVat, id: o.id, choice: choice(o),
      ...(src ? { src: (({ grossFee, discountPercent, vatRate, depositPercentage }) => ({ grossFee, discountPercent, vatRate, depositPercentage }))(
        (srcFrom ?? page).find((x) => x.id === o.id) ?? o) } : {}) }));
    await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [Q, JSON.stringify(snap)]));
    if (sent) await asAdmin(() => q(`SELECT public.bw_quote_link_mark_sent($1, 'sent', 'email')`, [Q]));
    const l = await link(Q);
    return { Q, E, T: l.token, version: l.version, snap };
  };
  const accept = (T, version, opt) =>
    tryIt(asAnon(() => q(`SELECT public.bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, $2, $3) v`, [T, version, opt])));
  const event = (E) => q(`SELECT status, fee, currency FROM events WHERE id = $1`, [E]).then((r) => r.rows[0]);

  // 02 #7: an option below the extras (200 of travel).
  {
    const LOW = [OPTIONS[0], { ...OPTIONS[1], id: 'opt-low', grossFee: 150, discountPercent: 0, totalWithVat: 165 }];
    const { Q, T, version } = await held({ stored: LOW, page: LOW });
    const res = await accept(T, version, 'opt-low');
    const l = await link(Q);
    const r = await quoteRow(Q);
    ok(res.code === 'BWQ02', `8 (#7): an option below the quote's extras is refused with BWQ02 (${res.code || res.e || `accepted at ${r.total}, page 165`})`);
    ok(l.status === 'sent' && l.version === version && r.status !== 'accepted' && Number(r.base_fee) === 3400,
      `8 (#7): nothing written (${l.status}, v${l.version}, quote ${r.status}, lineup fee ${r.base_fee})`);
    const fine = await accept(T, version, 'opt-1');
    ok(!fine.e && (await link(Q)).status === 'accepted', `8 (#7): the other option of that quote is still accepted (${fine.e || 'ok'})`);
  }

  // 02 #3: the band saved option B at 4,600 while the page still shows 4,200.
  {
    const NOW = [OPTIONS[0], { ...OPTIONS[1], grossFee: 4600, totalWithVat: 4554 }];
    const { Q, T, version } = await held({ stored: NOW, page: OPTIONS, src: true });
    const res = await accept(T, version, 'opt-2');
    const l = await link(Q);
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true, `8 (#3): the page is behind the stored option: "stale" (${res.e || JSON.stringify(res.r?.rows[0]?.v?.stale)})`);
    ok(l.status === 'sent' && l.version === version && r.status !== 'accepted' && Number(r.total) === 3960,
      `8 (#3): nothing accepted at a price the client did not see (${l.status}, quote ${r.status}, ${r.total})`);
    for (const [key, value] of [['discountPercent', 5], ['vatRate', 0], ['depositPercentage', 50]]) {
      const other = await held({ stored: [OPTIONS[0], { ...OPTIONS[1], [key]: value }], page: OPTIONS, src: true });
      const x = await accept(other.T, other.version, 'opt-2');
      ok(!x.e && x.r?.rows[0]?.v?.stale === true, `8 (#3): a different ${key} is "stale" too (${x.e || x.r?.rows[0]?.v?.stale})`);
    }
  }
  {
    const { Q, T, version } = await held({ src: true });
    const res = await accept(T, version, 'opt-2');
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.status === 'accepted' && Number(r.total) === 4158,
      `8 (#3): the page's numbers are the stored ones: accepted at that price (${res.e || res.r?.rows[0]?.v?.status}, ${r.total})`);
  }
  {
    const { Q, T, version } = await held();
    const res = await accept(T, version, 'opt-2');
    ok(!res.e && (await link(Q)).status === 'accepted', `8 (#3): a page published before 261 (no "src") is accepted as before (${res.e || 'ok'})`);
  }
  {
    const { Q, T, version } = await held({ stored: [OPTIONS[0]], page: OPTIONS, src: true });
    const res = await accept(T, version, 'opt-2');
    ok(res.code === 'BWQ02' && (await link(Q)).status === 'sent', `8 (#3): an option gone from the quote is refused, nothing written (${res.code || res.e || 'accepted'})`);
  }

  // 02 #2: the date on hold is confirmed at the accepted quote's price.
  {
    const { Q, E, T, version } = await held({ src: true });
    const early = await tryIt(asAdmin(() => q(`SELECT public.bw_quote_confirm_gig($1) v`, [Q])));
    const e0 = await event(E);
    ok(!early.e && e0.status === 'confirmed' && Number(e0.fee) === 3960 && e0.currency === 'EUR',
      `8 (#2): a quote not accepted yet: confirmed as before, the fee untouched (${early.e || `${e0.status}, ${e0.fee} ${e0.currency}`})`);
    await db.exec(`UPDATE events SET status = 'tentative' WHERE id = '${E}'`);
    await accept(T, version, 'opt-2');
    const r = await quoteRow(Q);
    const res = await tryIt(asAdmin(() => q(`SELECT public.bw_quote_confirm_gig($1) v`, [Q])));
    const e1 = await event(E);
    ok(!res.e && res.r?.rows[0]?.v?.confirmed === true && e1.status === 'confirmed', `8 (#2): the gig is confirmed (${res.e || e1.status})`);
    ok(Number(r.total) === 4158 && Number(e1.fee) === 4158 && e1.currency === 'USD',
      `8 (#2): at the accepted option's total and the quote's currency (quote ${r.total}, gig ${e1.fee} ${e1.currency})`);
    await db.exec(`UPDATE events SET fee = 5000 WHERE id = '${E}'`);
    await asAdmin(() => q(`SELECT public.bw_quote_confirm_gig($1) v`, [Q]));
    ok(Number((await event(E)).fee) === 5000, '8 (#2): a gig already confirmed keeps the fee the band set since');
  }

  // ---------------------------------------------------------------- 9. 264: a price, and the quote's tax and deposit
  await db.exec(from261('bw_quote_link_respond', F264));
  {
    const fns = (await q(`SELECT p.oid::regprocedure::text AS sig, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon
                            FROM pg_proc p WHERE p.proname = 'bw_quote_link_respond'`)).rows;
    ok(fns.length === 2 && fns.every((f) => f.anon), `9: still two respond functions, both for anon (${fns.map((f) => f.sig).join('; ')})`);
  }
  // B1: option B cleared to 0 (the editor turned an empty price into 0), or with no price at all.
  for (const [what, zero] of [['at 0', { grossFee: 0, totalWithVat: 0 }], ['with no price', { grossFee: undefined, totalWithVat: 0 }]]) {
    const ZERO = [OPTIONS[0], { ...OPTIONS[1], id: 'opt-zero', discountPercent: 0, ...zero }];
    const { Q, T, version } = await held({ stored: ZERO, page: ZERO.map((o) => ({ ...o, grossFee: o.grossFee ?? 0 })), src: true });
    const res = await accept(T, version, 'opt-zero');
    const l = await link(Q);
    const r = await quoteRow(Q);
    ok(res.code === 'BWQ02', `9 (B1): an option ${what} is refused with BWQ02 (${res.code || res.e || `accepted, quote at ${r.total}`})`);
    ok(l.status === 'sent' && l.version === version && !l.accepted_snapshot && r.status !== 'accepted' && Number(r.total) === 3960,
      `9 (B1): nothing written (${l.status}, v${l.version}, quote ${r.status}, ${r.total})`);
    const fine = await accept(T, version, 'opt-1');
    ok(!fine.e && (await link(Q)).status === 'accepted', `9 (B1): the priced option of that quote is still accepted (${fine.e || 'ok'})`);
  }
  // B2: option B priced with 10% tax and a 30% deposit; the quote is now VAT exempt, or has no deposit.
  for (const [what, set] of [['VAT exempt', 'vat_exempt = true'], ['reverse charge', 'reverse_charge = true'], ['without a deposit', 'deposit_required = false']]) {
    const { Q, T, version } = await held({ src: true });
    await db.exec(`UPDATE quotes SET ${set} WHERE id = '${Q}'`);
    const before = await quoteRow(Q);
    const res = await accept(T, version, 'opt-2');
    const l = await link(Q);
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true, `9 (B2): an option priced before the quote went ${what}: "stale" (${res.e || `${res.r?.rows[0]?.v?.status}, quote ${r.total} vs page 4158`})`);
    ok(l.status === 'sent' && l.version === version && r.status !== 'accepted' && Number(r.total) === Number(before.total),
      `9 (B2): nothing written (${l.status}, v${l.version}, quote ${r.status}, ${r.total})`);
  }
  {
    // Priced as the quote is now (exempt: no tax on the option): accepted at the page's total.
    const EXEMPT = [OPTIONS[0], { ...OPTIONS[1], vatRate: 0, totalWithVat: 3780 }];
    const { Q, T, version } = await held({ stored: EXEMPT, page: EXEMPT, src: true });
    await db.exec(`UPDATE quotes SET vat_exempt = true WHERE id = '${Q}'`);
    const res = await accept(T, version, 'opt-2');
    const l = await link(Q);
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.status === 'accepted' && Number(l.accepted_snapshot?.total) === 3780 && Number(r.total) === 3780,
      `9 (B2): an option priced as the quote is now is accepted, the quote at the page's total (${res.e || res.r?.rows[0]?.v?.status}, page ${l.accepted_snapshot?.total}, quote ${r.total})`);
  }

  // ---------------------------------------------------------------- 9, rev 2 (Codex's second pass)
  const accepted = async (Q) => Number((await q(`SELECT count(*)::int AS n FROM quote_activity WHERE quote_id = $1 AND kind = 'accepted'`, [Q])).rows[0].n);
  // #1: a page published before 261 (no "src") with other numbers than the stored option.
  for (const [what, page, stored] of [
    ['shows 0 while the band saved 3,000',
      { ...OPTIONS[1], id: 'opt-x', grossFee: 0, discountPercent: 0, totalWithVat: 0 },
      { ...OPTIONS[1], id: 'opt-x', grossFee: 3000, discountPercent: 0, totalWithVat: 3300 }],
    ['shows 3,300 and a 30% deposit while the band saved 20% tax and a 50% deposit',
      { ...OPTIONS[1], id: 'opt-x', grossFee: 3000, discountPercent: 0, totalWithVat: 3300 },
      { ...OPTIONS[1], id: 'opt-x', grossFee: 3000, discountPercent: 0, vatRate: 20, depositPercentage: 50, totalWithVat: 3600 }],
  ]) {
    const { Q, T, version } = await held({ stored: [OPTIONS[0], stored], page: [OPTIONS[0], page] });
    const res = await accept(T, version, 'opt-x');
    const l = await link(Q);
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true,
      `9 rev 2 (#1): a page without "src" that ${what}: "stale" (${res.e || `${res.r?.rows[0]?.v?.status}: page ${l.accepted_snapshot?.total}, band ${r.total} / ${r.deposit_amount}`})`);
    ok(l.status === 'sent' && l.version === version && !l.accepted_snapshot && r.status !== 'accepted' && Number(r.total) === 3960 && (await accepted(Q)) === 0,
      `9 rev 2 (#1): nothing of the acceptance is kept (${l.status}, v${l.version}, quote ${r.status}, ${r.total})`);
  }
  {
    // Loop r3 #3: same numbers, no "src": the page can't show the rates it was
    // priced at (8.88% and 8.875% can give one tax): "stale", nothing kept.
    const { Q, T, version } = await held();
    const res = await accept(T, version, 'opt-2');
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true && r.status !== 'accepted' && (await accepted(Q)) === 0,
      `9 loop r3 (#3): a page without "src" is behind, even with the stored numbers (${res.e || res.r?.rows[0]?.v?.status || 'stale'})`);
  }

  // #2: 8.875% (New York City's sales tax, offered by the editor) on a 3,000 option with a 30% deposit.
  await db.exec(part(F264, '-- 0. Rev 2 #2', '-- end of 0.') || 'SELECT 1');
  {
    const scale = (await q(`SELECT numeric_scale AS s FROM information_schema.columns WHERE table_name = 'quotes' AND column_name = 'vat_rate'`)).rows[0].s;
    ok(scale === 3, `9 rev 2 (#2): quotes.vat_rate keeps three decimals (scale ${scale})`);
    const NYC = [OPTIONS[0], { ...OPTIONS[1], id: 'opt-nyc', grossFee: 3000, discountPercent: 0, vatRate: 8.875, totalWithVat: 3266.25 }];
    const { Q, T, version } = await held({ stored: NYC, page: NYC, src: true, vat: 8.875 });
    const res = await accept(T, version, 'opt-nyc');
    const l = await link(Q);
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.status === 'accepted' && Number(l.accepted_snapshot?.total) === 3266.25 && Number(r.total) === 3266.25
        && Number(l.accepted_snapshot?.deposit?.amount) === 979.88 && Number(r.deposit_amount) === 979.88,
      `9 rev 2 (#2): accepted at the client's 3,266.25 and 979.88 deposit (${res.e || res.r?.rows[0]?.v?.status || JSON.stringify(res.r?.rows[0]?.v?.stale)}: band ${r.total} / ${r.deposit_amount}, rate ${r.vat_rate})`);
  }

  // r3 #1: the same total and deposit, other terms: nothing is accepted.
  {
    // A page without "src": $3,000 + 10% tax on the page, $2,750 + 20% stored (both $3,300, $990 deposit).
    const page = [OPTIONS[0], { ...OPTIONS[1], id: 'opt-t', grossFee: 3000, discountPercent: 0, vatRate: 10, totalWithVat: 3300 }];
    const stored = [OPTIONS[0], { ...OPTIONS[1], id: 'opt-t', grossFee: 2750, discountPercent: 0, vatRate: 20, totalWithVat: 3300 }];
    const { Q, T, version } = await held({ stored, page });
    const res = await accept(T, version, 'opt-t');
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true && r.status !== 'accepted' && (await accepted(Q)) === 0,
      `9 r3 (#1): same total, other net and tax: "stale", nothing kept (${res.e || res.r?.rows[0]?.v?.status || 'stale'}: band net ${r.net_amount}, tax ${r.vat_amount})`);
  }
  {
    // A page in dollars for a quote now in euros, same figures (with "src").
    const { Q, T, version } = await held({ src: true, currency: 'eur' });
    const res = await accept(T, version, 'opt-2');
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true && r.status !== 'accepted' && (await accepted(Q)) === 0,
      `9 r3 (#1): a page in USD for a quote in EUR: "stale", nothing kept (${res.e || res.r?.rows[0]?.v?.status || 'stale'})`);
  }
  // r3 #2: a 12.5% deposit (the band's default) is accepted to the cent.
  {
    const col = (await q(`SELECT data_type, numeric_scale AS s FROM information_schema.columns WHERE table_name = 'quotes' AND column_name = 'deposit_percentage'`)).rows[0];
    ok(col.data_type === 'numeric' && col.s === 2, `9 r3 (#2): quotes.deposit_percentage keeps hundredths (${col.data_type}, scale ${col.s})`);
    const HALF = [OPTIONS[0], { ...OPTIONS[1], id: 'opt-h', grossFee: 3000, discountPercent: 0, vatRate: 10, depositPercentage: 12.5, totalWithVat: 3300 }];
    const { Q, T, version } = await held({ stored: HALF, page: HALF, src: true, dep: 12.5 });
    const res = await accept(T, version, 'opt-h');
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.status === 'accepted' && Number(r.deposit_percentage) === 12.5 && Number(r.deposit_amount) === 412.5,
      `9 r3 (#2): accepted with a 12.5% deposit of $412.50 (${res.e || res.r?.rows[0]?.v?.status || 'stale'}: ${r.deposit_percentage}% = ${r.deposit_amount})`);
  }

  // Run-4 #2: an older proposal shared as it was: its options priced with no deposit (and another tax) while the quote asks 30% (10%).
  for (const [what, change] of [['no deposit', { depositPercentage: 0 }], ['another tax rate', { vatRate: 8 }]]) {
    const old = OPTIONS.map((o) => (o.id === 'opt-2' ? { ...o, ...change, totalWithVat: undefined } : o));
    const { Q, T, version } = await held({ stored: old, page: old, src: true });
    const res = await accept(T, version, 'opt-2');
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true && r.status !== 'accepted' && Number(r.deposit_percentage) === 30 && Number(r.vat_rate) === 10,
      `9 run-4 (#2): an option at ${what} than the quote's own: "stale", the quote's rates kept (${res.e || res.r?.rows[0]?.v?.status || 'stale'}: ${r.deposit_percentage}%, tax ${r.vat_rate})`);
  }

  // Run-4 #1: a page listing options without choices (before 245) is one offer: its terms must still be the quote's.
  {
    // r8 #6: a page that carries its tax rate (10%, the quote's); `rate` null: one made before 245, without it.
    const plain = async (rate = 10) => {
      const h = await held({ src: true });
      const sn = JSON.parse(snapOf(false));
      if (rate != null) sn.vatRate = rate;
      await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      const l = await link(h.Q);
      return { ...h, T: l.token, version: l.version };
    };
    const a = await plain();
    await db.exec(`UPDATE quotes SET vat_exempt = true, deposit_required = false, vat_amount = 0, total = 3600, deposit_amount = 0 WHERE id = '${a.Q}'`);
    const res = await accept(a.T, a.version, null);
    const r = await quoteRow(a.Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true && r.status !== 'accepted' && (await link(a.Q)).status !== 'accepted',
      `9 run-4 (#1): options without choices, VAT exempt and no deposit saved since: "stale", nothing kept (${res.e || res.r?.rows[0]?.v?.status || 'stale'}, quote ${r.status})`);
    const b = await plain();
    const fine = await accept(b.T, b.version, null);
    ok(!fine.e && fine.r?.rows[0]?.v?.status === 'accepted' && (await quoteRow(b.Q)).status === 'accepted',
      `9 run-4 (#1): the same page matching its quote is accepted (${fine.e || fine.r?.rows[0]?.v?.status})`);
    // Codex r7 #1: the same total and deposit, another breakdown (fee up, VAT exempt): $3,600 + $360 tax on the page, $3,960 + $0 on the quote.
    const c = await plain();
    await db.exec(`UPDATE quotes SET base_fee = 3760, subtotal = 3960, net_amount = 3960, vat_exempt = true, vat_amount = 0, total = 3960 WHERE id = '${c.Q}'`);
    const cr = await accept(c.T, c.version, null);
    const cq = await quoteRow(c.Q);
    ok(!cr.e && cr.r?.rows[0]?.v?.stale === true && cq.status !== 'accepted' && (await link(c.Q)).status !== 'accepted',
      `9 r7 (#1): options without choices, same total, other net and tax: "stale", nothing kept (${cr.e || cr.r?.rows[0]?.v?.status || 'stale'}, quote ${cq.status} ${cq.net_amount}/${cq.vat_amount})`);
    // Codex r7 #2: the date was confirmed meanwhile in another currency (EUR 3,960, the quote in USD): refused (BWQ01), nothing kept.
    const d = await plain();
    await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${d.E}'`);
    const dr = await accept(d.T, d.version, null);
    const dq = await quoteRow(d.Q);
    ok(dr.code === 'BWQ01' && dq.status !== 'accepted' && (await link(d.Q)).status !== 'accepted',
      `9 r7 (#2): options without choices on a date booked at other terms: BWQ01, nothing kept (${dr.code || dr.e || dr.r?.rows[0]?.v?.status}, quote ${dq.status})`);
    // Codex r8 #6: the same amounts at another rate (the quote 8.875%, the page 8.88%), and a taxed page with no rate at all.
    const f = await plain(8.88);
    await db.exec(`UPDATE quotes SET vat_rate = 8.875 WHERE id = '${f.Q}'`);
    const fr = await accept(f.T, f.version, null);
    const g = await plain(null);
    const gr = await accept(g.T, g.version, null);
    ok(fr.r?.rows[0]?.v?.stale === true && gr.r?.rows[0]?.v?.stale === true && (await quoteRow(f.Q)).status !== 'accepted' && (await quoteRow(g.Q)).status !== 'accepted',
      `9 r8 (#6): options without choices at another tax rate, or taxed with no rate on the page: "stale", nothing kept (${fr.e || (fr.r?.rows[0]?.v?.stale ? 'stale' : fr.r?.rows[0]?.v?.status)}, ${gr.e || (gr.r?.rows[0]?.v?.stale ? 'stale' : gr.r?.rows[0]?.v?.status)})`);
  }

  // Codex r9 #2: one offer (no options) behind its quote (a revised $5,060 saved, the new version not out), and a booked date with no fee.
  {
    const one = async () => {
      const h = await held({ src: true });
      const sn = JSON.parse(snapOf(false));
      delete sn.options;
      sn.vatRate = 10; // as the app publishes it since r9 (r10 #3: a taxed page without it is behind)
      await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      const l = await link(h.Q);
      return { ...h, T: l.token, version: l.version };
    };
    const a = await one();
    await db.exec(`UPDATE quotes SET subtotal = 4600, net_amount = 4600, vat_amount = 460, total = 5060, deposit_amount = 1518 WHERE id = '${a.Q}';
                   UPDATE events SET status = 'confirmed' , currency = 'USD' WHERE id = '${a.E}'`);
    const ar = await accept(a.T, a.version, null);
    const b = await one();
    await db.exec(`UPDATE events SET status = 'confirmed', fee = NULL, currency = 'USD' WHERE id = '${b.E}'`);
    const br = await accept(b.T, b.version, null);
    ok(ar.r?.rows[0]?.v?.stale === true && (await quoteRow(a.Q)).status !== 'accepted' && br.code === 'BWQ01' && (await link(b.Q)).status !== 'accepted',
      `9 r9 (#2): one offer behind its quote: "stale"; a booked date with no fee: BWQ01; nothing kept (${ar.e || (ar.r?.rows[0]?.v?.stale ? 'stale' : ar.r?.rows[0]?.v?.status)}, ${br.code || br.e || br.r?.rows[0]?.v?.status})`);
  }
  // Codex r10 #2: a one-offer page with no numeric total (its breakdown and label say $3,960) can't be compared:
  // "stale" whether or not the quote was revised since; nothing kept.
  {
    const noTotal = async (revise) => {
      const h = await held({ src: true });
      const sn = JSON.parse(snapOf(false));
      delete sn.options;
      delete sn.total;
      await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      if (revise) await db.exec(`UPDATE quotes SET base_fee = 4400 WHERE id = '${h.Q}'`);
      const l = await link(h.Q);
      const r = await accept(l.token, l.version, null);
      return { r, kept: (await quoteRow(h.Q)).status === 'accepted' || (await link(h.Q)).status === 'accepted' };
    };
    const a = await noTotal(true);
    const b = await noTotal(false);
    ok(a.r.r?.rows[0]?.v?.stale === true && !a.kept && b.r.r?.rows[0]?.v?.stale === true && !b.kept,
      `9 r10 (#2): a page with no total: "stale", nothing kept (${a.r.e || (a.r.r?.rows[0]?.v?.stale ? 'stale' : a.r.r?.rows[0]?.v?.status)}, ${b.r.e || (b.r.r?.rows[0]?.v?.stale ? 'stale' : b.r.r?.rows[0]?.v?.status)})`);
  }

  // Codex r10 #3: a $30 one-offer page from an earlier build (no options, no vatRate, its label says 0.01%) while the
  // quote keeps 0.012%: both taxes $0.00, but the page can't show its rate: "stale" (sent again before a yes).
  {
    const h = await held({ src: true });
    await db.exec(`UPDATE quotes SET base_fee = 20, travel_fee = 10, vat_rate = 0.012 WHERE id = '${h.Q}'`);
    const sn = JSON.parse(snapOf(false));
    delete sn.options;
    Object.assign(sn, { items: [{ label: 'MAIN BAND', detail: '5 Musicians', amount: 30 }], subtotal: 30, net: 30, vat: 0, total: 30,
      totalLabel: '$30.00', vatLabel: 'Sales tax (0.01%)', deposit: { percent: 30, amount: 9 } });
    await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
    const l = await link(h.Q);
    const r = await accept(l.token, l.version, null);
    ok(r.r?.rows[0]?.v?.stale === true && (await quoteRow(h.Q)).status !== 'accepted',
      `9 r10 (#3): an older one-offer page with no rate, the quote taxed: "stale" (${r.e || (r.r?.rows[0]?.v?.stale ? 'stale' : r.r?.rows[0]?.v?.status)})`);
  }

  // Codex r9 #4: a $30 offer at 0.01% while the quote keeps 0.012%: both taxes $0.00 (183's trigger agrees), the rates differ.
  // The same page at the quote's own 0.012% is accepted (a missing key is not read as 0%).
  {
    const tiny = async (pageRate) => {
      const h = await held({ src: true });
      await db.exec(`UPDATE quotes SET base_fee = 20, travel_fee = 10, vat_rate = 0.012 WHERE id = '${h.Q}'`);
      const sn = JSON.parse(snapOf(false));
      Object.assign(sn, { items: [{ label: 'MAIN BAND', detail: '5 Musicians', amount: 30 }], subtotal: 30, net: 30, vat: 0, total: 30,
        totalLabel: '$30.00', deposit: { percent: 30, amount: 9 }, vatRate: pageRate });
      await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      const l = await link(h.Q);
      return { ...h, r: await accept(l.token, l.version, null), row: await quoteRow(h.Q) };
    };
    const off = await tiny(0.01);
    const same = await tiny(0.012);
    ok(Number(off.row.vat_amount) === 0 && Number(off.row.total) === 30 && off.r.r?.rows[0]?.v?.stale === true && off.row.status !== 'accepted'
       && same.r.r?.rows[0]?.v?.status === 'accepted',
      `9 r9 (#4): the rates differ though both taxes are $0.00: "stale"; the same rate: accepted (${off.row.vat_amount}/${off.row.total}, ${off.r.e || (off.r.r?.rows[0]?.v?.stale ? 'stale' : off.r.r?.rows[0]?.v?.status)}, ${same.r.e || (same.r.r?.rows[0]?.v?.stale ? 'stale' : same.r.r?.rows[0]?.v?.status)})`);
  }

  // Codex r8 #5: an accepted quote shared again as one offer (no options): its yes on a date booked in another currency is refused too.
  {
    const one = async (eventCurrency) => {
      const h = await held({ src: true });
      const sn = JSON.parse(snapOf(false));
      delete sn.options;
      sn.vatRate = 10; // as the app publishes it since r9 (r10 #3: a taxed page without it is behind)
      await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      await db.exec(`UPDATE events SET status = 'confirmed', currency = '${eventCurrency}' WHERE id = '${h.E}'`);
      const l = await link(h.Q);
      return { ...h, T: l.token, version: l.version };
    };
    const e = await one('EUR');
    const er = await accept(e.T, e.version, null);
    const usd = await one('USD');
    const ur = await accept(usd.T, usd.version, null);
    ok(er.code === 'BWQ01' && (await link(e.Q)).status !== 'accepted' && !ur.e && ur.r?.rows[0]?.v?.status === 'accepted',
      `9 r8 (#5): one offer on a date booked at EUR 3,960: BWQ01, nothing kept; booked at USD 3,960: accepted (${er.code || er.e || er.r?.rows[0]?.v?.status}, ${ur.e || ur.r?.rows[0]?.v?.status})`);
  }

  // r4 #5: a page without "src" whose deposit rate differs although the amounts round alike.
  {
    const TINY = (pct) => [OPTIONS[0], { ...OPTIONS[1], id: 'opt-s', grossFee: 30, discountPercent: 0, vatRate: 10, depositPercentage: pct, totalWithVat: 33 }];
    const { Q, T, version } = await held({ stored: TINY(30.01), page: TINY(30), travel: 0, src: true, srcFrom: TINY(30.01) });
    const res = await accept(T, version, 'opt-s');
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.stale === true && r.status !== 'accepted' && (await accepted(Q)) === 0,
      `9 r4 (#5): 30% on the page, 30.01% stored ($9.90 both): "stale", nothing kept (${res.e || res.r?.rows[0]?.v?.status || 'stale'}: ${r.deposit_percentage}%)`);
  }

  // #3, #8: Event Detail's "Confirm as Gig", one server step.
  await db.exec(part(F264, '-- 7. Rev 2 #3 #8', '-- end of 7.') || 'SELECT 1');
  const confirmAs = (E) => tryIt(asAdmin(() => q(`SELECT public.bw_event_confirm_as_gig($1) v`, [E])));
  {
    // The client accepted option B (4,158 in USD) after the admin opened the date (3,960 in EUR).
    const { E, T, version } = await held({ src: true });
    await accept(T, version, 'opt-2');
    const res = await confirmAs(E);
    const e = await q(`SELECT status, fee, currency, event_type FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!res.e && res.r?.rows[0]?.v?.confirmed === true && e.status === 'confirmed' && Number(e.fee) === 4158 && e.currency === 'USD' && e.event_type === 'gig',
      `9 rev 2 (#3): an accepted quote's date is confirmed at the accepted total and currency (${res.e || `${e.status}, ${e.fee} ${e.currency}, ${e.event_type}`})`);
  }
  {
    // Shown as a quote by an older status name: still the accepted price.
    const { E, T, version } = await held({ src: true });
    await accept(T, version, 'opt-2');
    await db.exec(`UPDATE events SET status = 'quoted', event_type = 'wedding' WHERE id = '${E}'`);
    const res = await confirmAs(E);
    const e = await q(`SELECT status, fee, event_type FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!res.e && e.status === 'confirmed' && Number(e.fee) === 4158 && e.event_type === 'wedding',
      `9 rev 2 (#3): from "quoted" too, the type kept (${res.e || `${e.status}, ${e.fee}, ${e.event_type}`})`);
  }
  {
    // r3 #3: the client can still choose a price on their page: no confirm at
    // the date's fee (their choice would set another one afterwards).
    const { Q, E, T, version } = await held({ src: true });
    const res = await confirmAs(E);
    const e1 = await q(`SELECT status, fee FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(res.code === 'BWQ10' && e1.status === 'tentative' && (await quoteRow(Q)).status !== 'accepted',
      `9 r3 (#3): an open offer with options is not confirmed over (${res.code || res.e || `${e1.status}, ${e1.fee}`})`);
    // The client chooses; then the date confirms at their price.
    await accept(T, version, 'opt-2');
    const after = await confirmAs(E);
    const e2 = await q(`SELECT status, fee, currency FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!after.e && e2.status === 'confirmed' && Number(e2.fee) === 4158 && e2.currency === 'USD',
      `9 r3 (#3): after the client's choice the date confirms at it (${after.e || `${e2.status}, ${e2.fee} ${e2.currency}`})`);
  }
  {
    // Not accepted, the link turned off (agreed by phone): confirmed at the date's own fee, its quote marked accepted (as the app did).
    const { Q, E } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'`);
    const res = await confirmAs(E);
    const e = await q(`SELECT status, fee, currency FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!res.e && e.status === 'confirmed' && Number(e.fee) === 3960 && e.currency === 'EUR' && (await quoteRow(Q)).status === 'accepted',
      `9 rev 2 (#3): a date whose quote is not accepted (no offer open) is confirmed as before (${res.e || `${e.status}, ${e.fee} ${e.currency}`})`);
  }
  {
    // r4 #1: confirmed while the link was still a draft, sent afterwards: the
    // client's choice can't move a booked gig's price.
    const { Q, E, T, version } = await held({ src: true, sent: false });
    const res = await confirmAs(E);
    await asAdmin(() => q(`SELECT public.bw_quote_link_mark_sent($1, 'sent', 'email')`, [Q]));
    const pick = await accept(T, (await link(Q)).version, 'opt-2');
    const e = await event(E);
    const r = await quoteRow(Q);
    ok(!res.e && pick.code === 'BWQ01' && e.status === 'confirmed' && Number(e.fee) === 3960 && e.currency === 'EUR'
        && Number(r.total) === 3960 && (await link(Q)).status !== 'accepted',
      `9 r4 (#1): a booked gig is not repriced by a later choice (${pick.code || pick.e || 'accepted'}: gig ${e.fee} ${e.currency}, quote ${r.total} ${r.currency})`);
  }
  {
    // r4 #1: the link turned off, the date confirmed, a new link sent.
    const { Q, E, snap } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'`);
    await confirmAs(E);
    // A new link (183's rotate: a new address, turned on again), the offer published and sent on it.
    const rot = await tryIt(asAdmin(() => q(`SELECT public.bw_quote_link_rotate($1)`, [Q])));
    const pub = await tryIt(asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [Q, JSON.stringify(snap)])));
    await tryIt(asAdmin(() => q(`SELECT public.bw_quote_link_mark_sent($1, 'sent', 'email')`, [Q])));
    const l = await link(Q);
    ok(!rot.e && !pub.e && !l.revoked_at, `9 r4 (#1): a new link is live (${rot.e || pub.e || 'ok'})`);
    const pick = await accept(l.token, l.version, 'opt-2');
    const e = await event(E);
    ok(pick.code === 'BWQ01', `9 r4 (#1): nor through a new link (${pick.code || pick.e || 'accepted'}: gig ${e.fee} ${e.currency})`);
    ok(Number(e.fee) === 3960 && e.currency === 'EUR' && Number((await quoteRow(Q)).total) === 3960, `9 r4 (#1): gig and quote agree (${e.fee} ${e.currency})`);
  }
  // Each case leaves the other field matching the choice (4,158 USD), so only the missing one decides.
  for (const [what, set] of [['no fee', "fee = NULL, currency = 'USD'"], ['no currency', 'fee = 4158, currency = NULL']]) {
    // Loop r3 #4: a booked gig with ${what} can't show the choice matches it.
    const { Q, E, T } = await held({ src: true, sent: false });
    await db.exec(`UPDATE events SET ${set} WHERE id = '${E}'`);
    await confirmAs(E);
    await asAdmin(() => q(`SELECT public.bw_quote_link_mark_sent($1, 'sent', 'email')`, [Q]));
    const pick = await accept(T, (await link(Q)).version, 'opt-2');
    ok(pick.code === 'BWQ01' && Number((await quoteRow(Q)).total) === 3960,
      `9 loop r3 (#4): a booked gig with ${what}: the choice is refused (${pick.code || pick.e || 'accepted'})`);
  }
  {
    // Loop r3 #6: a date already confirmed (or played) by another device: nothing done, no Undo.
    const { Q, E } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'; UPDATE events SET status = 'completed' WHERE id = '${E}'`);
    const res = await confirmAs(E);
    const v = res.r?.rows[0]?.v;
    ok(!res.e && v?.confirmed === true && v?.changed === false && (await event(E)).status === 'completed',
      `9 loop r3 (#6): "changed": false when this call did nothing (${res.e || JSON.stringify(v)})`);
    const { E: E2, Q: Q2 } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q2}'`);
    const fresh = await confirmAs(E2);
    ok(fresh.r?.rows[0]?.v?.changed === true, `9 loop r3 (#6): "changed": true when it confirmed (${fresh.e || JSON.stringify(fresh.r?.rows[0]?.v)})`);
  }
  {
    // Loop r3 #7: an offer past its "valid until" can't be accepted: it doesn't hold the date.
    const { Q, E, T, version } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET snapshot = snapshot || '{"validUntil": "2026-01-02"}'::jsonb WHERE quote_id = '${Q}'`);
    const view = await accept(T, version, 'opt-2');
    const res = await confirmAs(E);
    const e = await event(E);
    ok(view.r?.rows[0]?.v?.expired === true && !res.e && e.status === 'confirmed',
      `9 loop r3 (#7): an expired offer doesn't stop "Confirm as Gig" (${res.code || res.e || e.status}; page expired ${view.r?.rows[0]?.v?.expired})`);
  }
  // Run-4 #4: Undo after "Confirm as Gig" is one server step, and never takes back the client's own yes.
  const undo = (E) => tryIt(asAdmin(() => q(`SELECT public.bw_event_unconfirm_gig($1) v`, [E])));
  {
    const { Q, E, T, version } = await held({ src: true });
    await accept(T, version, 'opt-2');
    await confirmAs(E);
    const res = await undo(E);
    const e = await q(`SELECT status FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    const r = await quoteRow(Q);
    ok(!res.e && res.r?.rows[0]?.v?.undone === true && e.status === 'tentative' && r.status === 'accepted' && r.response_type === 'accepted',
      `9 run-4 (#4): Undo puts the date back on hold, the client's acceptance stays (${res.e || `${e.status}, quote ${r.status}`})`);
    const again = await confirmAs(E);
    const e2 = await q(`SELECT status, fee, currency FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!again.e && e2.status === 'confirmed' && Number(e2.fee) === 4158 && e2.currency === 'USD',
      `9 run-4 (#4): confirmed again at the client's price (${again.e || `${e2.status}, ${e2.fee} ${e2.currency}`})`);
  }
  {
    // Marked accepted by the band (link turned off): Undo takes it back to Sent / Viewed.
    const { Q, E } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'`);
    await confirmAs(E);
    const res = await undo(E);
    const r = await quoteRow(Q);
    const e = await q(`SELECT status FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!res.e && e.status === 'tentative' && r.status === 'sent' && r.response_type === null,
      `9 run-4 (#4): the band's own "accepted" goes back to Sent (${res.e || `${e.status}, quote ${r.status}`})`);
    // A gig played or cancelled since is not touched.
    await confirmAs(E);
    await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${E}'`);
    const late = await undo(E);
    const r2 = await quoteRow(Q);
    ok(!late.e && late.r?.rows[0]?.v?.undone === false && r2.status === 'accepted',
      `9 run-4 (#4): a date no longer confirmed: nothing undone (${late.e || `${JSON.stringify(late.r?.rows[0]?.v)}, quote ${r2.status}`})`);
    const anon = await tryIt(asAnon(() => q(`SELECT public.bw_event_unconfirm_gig($1) v`, [E])));
    const g = (await q(`SELECT has_function_privilege('anon', 'public.bw_event_unconfirm_gig(uuid, jsonb)', 'EXECUTE') a,
                               has_function_privilege('authenticated', 'public.bw_event_unconfirm_gig(uuid, jsonb)', 'EXECUTE') u`)).rows[0];
    ok(!!anon.e && g.a === false && g.u === true, `9 run-4 (#4): Undo for signed-in admins only (${JSON.stringify(g)})`);
  }
  // Codex r7 #6 #7: the toast's Undo passes what its confirm returned: only that confirm, only what it changed.
  const confirmUndo = async (E) => (await confirmAs(E)).r?.rows[0]?.v?.undo;
  const undoWith = (E, u) => tryIt(asAdmin(() => q(`SELECT public.bw_event_unconfirm_gig($1, $2::jsonb) v`, [E, JSON.stringify(u)])));
  {
    // Accepted by phone (the band's own "accepted", no client link): the confirm didn't change it, nor does its Undo.
    const { Q, E } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'; UPDATE quotes SET status = 'accepted', accepted_at = now(), response_type = 'accepted' WHERE id = '${Q}'`);
    const u = await confirmUndo(E);
    const res = await undoWith(E, u);
    const r = await quoteRow(Q);
    const e = await q(`SELECT status FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!res.e && res.r?.rows[0]?.v?.undone === true && e.status === 'tentative' && r.status === 'accepted' && r.response_type === 'accepted',
      `9 r7 (#6): Undo keeps a quote accepted before the confirm (${res.e || `${e.status}, quote ${r.status}`})`);
  }
  {
    // Declined before (link off), then confirmed by the band: Undo gives it back "declined", as recorded.
    const { Q, E } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now(), status = 'declined' WHERE quote_id = '${Q}'; UPDATE quotes SET status = 'declined', response_type = 'declined', responded_at = '2026-12-01T15:00:00Z' WHERE id = '${Q}'`);
    const u = await confirmUndo(E);
    const mid = await quoteRow(Q);
    const res = await undoWith(E, u);
    const r = await quoteRow(Q);
    ok(mid.status === 'accepted' && !res.e && r.status === 'declined' && r.response_type === 'declined' && new Date(r.responded_at).toISOString() === '2026-12-01T15:00:00.000Z',
      `9 r7 (#6): Undo restores the status the confirm recorded (${res.e || `${mid.status} -> ${r.status}, ${r.response_type}`})`);
  }
  {
    // Confirmed, reverted, confirmed again (another admin): the first toast's Undo does nothing.
    const { Q, E } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'`);
    const first = await confirmUndo(E);
    await undo(E);
    await confirmAs(E);
    const late = await undoWith(E, first);
    const e = await q(`SELECT status FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!late.e && late.r?.rows[0]?.v?.undone === false && e.status === 'confirmed' && (await quoteRow(Q)).status === 'accepted',
      `9 r7 (#7): an older confirm's Undo leaves a newer confirm alone (${late.e || `${JSON.stringify(late.r?.rows[0]?.v)}, ${e.status}`})`);
  }
  {
    // Codex r8 #4: confirmed by A; B then takes the client's yes by phone on the quote (the date stays confirmed,
    // its updated_at unchanged). A's Undo does nothing: the phone acceptance stands.
    const { Q, E } = await held({ src: true });
    await db.exec(`UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'`);
    const u = await confirmUndo(E);
    await db.exec(`UPDATE quotes SET accepted_at = now(), responded_at = now(), response_type = 'phone' WHERE id = '${Q}'`);
    const res = await undoWith(E, u);
    const r = await quoteRow(Q);
    const e = await q(`SELECT status FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!res.e && res.r?.rows[0]?.v?.undone === false && e.status === 'confirmed' && r.status === 'accepted' && r.response_type === 'phone' && !!r.accepted_at,
      `9 r8 (#4): a phone acceptance after the confirm stands, Undo does nothing (${res.e || `${JSON.stringify(res.r?.rows[0]?.v)}, ${e.status}, quote ${r.status} ${r.response_type}`})`);
  }
  {
    // #8: a cancelled date stays cancelled, and says so.
    const { E } = await held({ src: true });
    await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${E}'`);
    const res = await confirmAs(E);
    const e = await q(`SELECT status, fee FROM events WHERE id = $1`, [E]).then((x) => x.rows[0]);
    ok(!res.e && res.r?.rows[0]?.v?.confirmed === false && e.status === 'cancelled' && Number(e.fee) === 3960,
      `9 rev 2 (#8): a cancelled date is not brought back (${res.e || `${JSON.stringify(res.r?.rows[0]?.v)}, ${e.status}`})`);
    const anon = await tryIt(asAnon(() => q(`SELECT public.bw_event_confirm_as_gig($1) v`, [E])));
    ok(!!anon.e, `9 rev 2 (#8): not for the client's page (${anon.e ? 'refused' : 'ran'})`);
    const grants = (await q(`SELECT has_function_privilege('anon', 'public.bw_event_confirm_as_gig(uuid)', 'EXECUTE') a,
                                    has_function_privilege('authenticated', 'public.bw_event_confirm_as_gig(uuid)', 'EXECUTE') u`)).rows[0];
    ok(grants.a === false && grants.u === true, `9 rev 2 (#8): signed-in users only (${JSON.stringify(grants)})`);
  }

  // ---------------------------------------------------------------- 10. 266: the page's date and times are the quote's
  await db.exec(from261('bw_quote_link_respond', F266) || 'SELECT 1');
  {
    // A quote for Friday 8-11:30 PM, its page published; then (move) the quote saved again
    // before its new page went out. choosable: option B chosen; otherwise one offer.
    const dated = async ({ choosable, move = null }) => {
      const h = await held({ src: true });
      await db.exec(`UPDATE quotes SET event_date = '2027-01-15', event_time_start = '20:00', event_time_end = '23:30' WHERE id = '${h.Q}'`);
      let sn = h.snap;
      if (!choosable) {
        sn = JSON.parse(snapOf(false));
        delete sn.options;
        sn.vatRate = 10;
      }
      Object.assign(sn, { date: '2027-01-15', start: '20:00', end: '23:30' });
      await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      if (move) await db.exec(`UPDATE quotes SET ${move} WHERE id = '${h.Q}'`);
      const l = await link(h.Q);
      const r = await accept(l.token, l.version, choosable ? 'opt-2' : null);
      const v = r.r?.rows[0]?.v;
      const kept = (await quoteRow(h.Q)).status === 'accepted' || (await link(h.Q)).status === 'accepted' || (await accepted(h.Q)) > 0;
      return { stale: v?.stale === true, ok: v?.status === 'accepted', kept, label: r.e || (v?.stale ? 'stale' : v?.status) };
    };
    const day = await dated({ choosable: true, move: `event_date = '2027-01-16'` });
    const start = await dated({ choosable: true, move: `event_time_start = '21:00'` });
    const end = await dated({ choosable: false, move: `event_time_end = NULL` });
    const oneDay = await dated({ choosable: false, move: `event_date = '2027-01-16'` });
    ok(day.stale && !day.kept && start.stale && !start.kept && end.stale && !end.kept && oneDay.stale && !oneDay.kept,
      `10 (#1): a page for Friday while the quote says Saturday (or 9 PM, or no end): "stale", nothing kept (${day.label}, ${start.label}, ${end.label}, ${oneDay.label})`);
    const same = await dated({ choosable: true });
    const sameOne = await dated({ choosable: false });
    ok(same.ok && sameOne.ok, `10 (#1): the page as the quote is accepted, an option or one offer (${same.label}, ${sameOne.label})`);
    const undated = await dated({ choosable: true, move: `event_date = NULL, event_time_start = NULL, event_time_end = NULL` });
    ok(undated.stale && !undated.kept, `10 (#1): a dated page for a quote without a date is behind too (${undated.label})`);

    // Re-audit #1: the quote's gig moved on its own in Event Detail (the quote keeps Friday).
    // The page for Friday is behind; published again with the gig's date and times
    // (as the app does), it is accepted: the answer never stays stuck.
    const gigCase = async ({ quote = `event_date = '2027-01-15', event_time_start = '20:00', event_time_end = '23:30'`,
      gig, page, republish = null, after = null, choosable = false }) => {
      const h = await held({ src: true });
      await db.exec(`UPDATE quotes SET ${quote} WHERE id = '${h.Q}'`);
      await db.exec(`UPDATE events SET ${gig} WHERE id = '${h.E}'`);
      let sn = h.snap;
      if (!choosable) {
        sn = JSON.parse(snapOf(false));
        delete sn.options;
        sn.vatRate = 10;
      }
      Object.assign(sn, page);
      await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      if (after) await db.exec(`UPDATE quotes SET ${after} WHERE id = '${h.Q}'`);
      if (republish) {
        Object.assign(sn, republish);
        await asAdmin(() => q(`SELECT * FROM public.bw_quote_link_publish($1, $2::jsonb, 'en', NULL)`, [h.Q, JSON.stringify(sn)]));
      }
      const l = await link(h.Q);
      const r = await accept(l.token, l.version, choosable ? 'opt-2' : null);
      const v = r.r?.rows[0]?.v;
      const kept = (await quoteRow(h.Q)).status === 'accepted' || (await link(h.Q)).status === 'accepted' || (await accepted(h.Q)) > 0;
      return { stale: v?.stale === true, ok: v?.status === 'accepted', kept, label: r.e || (v?.stale ? 'stale' : v?.status) };
    };
    const FRI = { date: '2027-01-15', start: '20:00', end: '23:30' };
    const SAT = { date: '2027-01-16', start: '21:00', end: '23:30' };
    const moved = await gigCase({ gig: `event_date = '2027-01-16', start_time = '21:00', end_time = '23:30'`, page: FRI });
    const movedOpt = await gigCase({ gig: `event_date = '2027-01-16', start_time = '20:00', end_time = '23:30'`, page: FRI, choosable: true });
    ok(moved.stale && !moved.kept && movedOpt.stale && !movedOpt.kept,
      `10 re-audit #1: the gig moved to Saturday, the page still Friday: "stale", nothing kept (${moved.label}, ${movedOpt.label})`);
    // Round 3: the gig's schedule never wins on its own. Published with the gig's date while the
    // quote still says Friday: stale (two dates, the band can't tell which one was accepted).
    const gigOnly = await gigCase({ gig: `event_date = '2027-01-16', start_time = '21:00', end_time = '23:30'`, page: FRI, republish: SAT });
    ok(gigOnly.stale && !gigOnly.kept, `10 re-audit #1 r3: the gig's date on the page, the quote's still Friday: "stale" (${gigOnly.label})`);
    // The admin moved the quote to Saturday but its gig failed to follow (still Friday): neither page is accepted.
    const failedFri = await gigCase({ gig: `event_date = '2027-01-15', start_time = '20:00', end_time = '23:30'`, page: FRI,
      after: `event_date = '2027-01-16', event_time_start = '21:00'` });
    const failedSat = await gigCase({ gig: `event_date = '2027-01-15', start_time = '20:00', end_time = '23:30'`, page: FRI,
      after: `event_date = '2027-01-16', event_time_start = '21:00'`, republish: SAT });
    ok(failedFri.stale && !failedFri.kept && failedSat.stale && !failedSat.kept,
      `10 re-audit #1 r3: the quote moved, its gig not: Friday's page and Saturday's both "stale" (${failedFri.label}, ${failedSat.label})`);
    // Made to match (the quote saved on Saturday moves its gig), published again: accepted, never stuck.
    const caught = await gigCase({ gig: `event_date = '2027-01-16', start_time = '21:00', end_time = '23:30'`, page: FRI,
      after: `event_date = '2027-01-16', event_time_start = '21:00'`, republish: SAT });
    ok(caught.ok, `10 re-audit #1: quote and gig made to match, published again: accepted (${caught.label})`);
    const asQuote = await gigCase({ gig: `event_date = '2027-01-15', start_time = '20:00', end_time = '23:30'`, page: FRI });
    ok(asQuote.ok, `10 re-audit #1: the gig as the quote: accepted (${asQuote.label})`);
    // A quote with no start or end: its gig got 8 PM by default; the page never showed a time.
    const noTime = await gigCase({ quote: `event_date = '2027-01-15', event_time_start = NULL, event_time_end = NULL`,
      gig: `event_date = '2027-01-15', start_time = '20:00'`, page: { date: '2027-01-15', start: null, end: null } });
    ok(noTime.ok, `10 re-audit #1: a quote without times, its gig at 8 PM by default: accepted (${noTime.label})`);
  }
}

// ---------------------------------------------------------------- 7. needs 187
{
  const bare = await liveDb({ with187: false });
  const r = await bare.exec(m).then(() => null, (e) => e.message);
  ok(!!r && /245 needs 187/.test(r), `7: 245 without 187 first: refused (${r})`);
}

console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
