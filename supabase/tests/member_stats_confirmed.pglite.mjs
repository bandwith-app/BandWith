// Local check of migration 223 (the member page tile "Paid · year": only
// payouts that are closed count as paid; money sent and not confirmed is its
// own figure; owner 12-06: «Solo confermati») without Docker: PGlite with
// bw_member_stats as 178 left it and payout_receipts as 221 made it.
// Failing first: with /dev/null as the migration a payout the admin marked
// counts as paid at once and there is no "sent" figure.
//
//   mkdir -p /tmp/pg223 && cd /tmp/pg223 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/member_stats_confirmed.pglite.mjs . && node member_stats_confirmed.pglite.mjs <repo>
//   node member_stats_confirmed.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/223_member_stats_confirmed.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, JONAH, OTHER_BAND, OUTSIDER, G_CONFIRMED, G_SENT, G_DUE, G_CLOSED, G_LEGACY, G_NEXT, REHEARSAL, G_QUOTE, G_OTHER] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(id);
const TODAY = '2026-12-06';

// bw_member_stats exactly as 178 left it (the version 223 replaces).
const m178 = readFileSync(`${REPO}/supabase/migrations/178_date_on_hold.sql`, 'utf8');
const stats178 = /CREATE OR REPLACE FUNCTION public\.bw_member_stats\([\s\S]*?GRANT EXECUTE ON FUNCTION public\.bw_member_stats\(uuid, date, date, date\) TO authenticated;/.exec(m178)?.[0];
if (!stats178) { console.log('FAIL 178 no longer holds bw_member_stats'); process.exit(1); }

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, event_type text, status text, event_date date, quote_id uuid);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid NOT NULL,
  status text DEFAULT 'pending', fee numeric(10,2), paid_at timestamptz, UNIQUE (event_id, user_id));
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
-- As 221 made it: no grant, no policy, functions only.
CREATE TABLE public.payout_receipts (
  event_id uuid NOT NULL, user_id uuid NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), confirmed_by uuid, amount numeric(10,2),
  PRIMARY KEY (event_id, user_id), FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE);
ALTER TABLE public.payout_receipts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
-- 178: a quote the client has not accepted stays out of the members' numbers.
CREATE FUNCTION public.bw_event_quote_private(p_event_id uuid, p_status text, p_event_type text, p_quote_id uuid) RETURNS boolean
 LANGUAGE sql STABLE AS $f$ SELECT lower(coalesce(p_status, '')) = 'quote'; $f$;

INSERT INTO public.band_members VALUES
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${JONAH}', 'member', true),
  ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true), ('${OTHER_BAND}', '${MARTA}', 'member', true);
INSERT INTO public.events VALUES
  ('${G_CONFIRMED}', '${BAND}', 'Private Party', 'gig', 'completed', '2026-10-28', NULL),
  ('${G_SENT}', '${BAND}', 'Summer Fest Opening', 'gig', 'completed', '2026-11-10', NULL),
  ('${G_DUE}', '${BAND}', 'Rooftop Session', 'gig', 'confirmed', '2026-11-16', NULL),
  ('${G_CLOSED}', '${BAND}', 'Loft Party', 'gig', 'completed', '2026-09-12', NULL),
  ('${G_LEGACY}', '${BAND}', 'Spring Gala', 'gig', 'completed', '2026-04-12', NULL),
  ('${G_NEXT}', '${BAND}', 'Tech Summit Afterparty', 'gig', 'confirmed', '2026-12-13', NULL),
  ('${REHEARSAL}', '${BAND}', 'Rehearsal', 'rehearsal', 'confirmed', '2026-11-02', NULL),
  ('${G_QUOTE}', '${BAND}', 'Quote not accepted', 'gig', 'quote', '2026-11-20', NULL),
  ('${G_OTHER}', '${OTHER_BAND}', 'Other band gig', 'gig', 'completed', '2026-10-10', NULL);
INSERT INTO public.event_members (event_id, user_id, status, fee, paid_at) VALUES
  ('${G_CONFIRMED}', '${MARTA}', 'confirmed', 200, '2026-10-30T15:00:00Z'),
  ('${G_CONFIRMED}', '${JONAH}', 'confirmed', 200, '2026-10-30T15:00:00Z'),
  ('${G_SENT}', '${MARTA}', 'confirmed', 250, '2026-11-12T15:00:00Z'),
  ('${G_DUE}', '${MARTA}', 'confirmed', 300, NULL),
  ('${G_CLOSED}', '${MARTA}', 'confirmed', 220, '2026-09-14T15:00:00Z'),
  ('${G_LEGACY}', '${MARTA}', 'confirmed', 180, '2026-04-14T15:00:00Z'),
  ('${G_NEXT}', '${MARTA}', 'confirmed', 400, '2026-12-01T15:00:00Z'),
  ('${REHEARSAL}', '${MARTA}', 'confirmed', 40, '2026-11-03T15:00:00Z'),
  ('${G_QUOTE}', '${MARTA}', 'confirmed', 500, '2026-11-21T15:00:00Z'),
  ('${G_OTHER}', '${MARTA}', 'confirmed', 90, '2026-10-12T15:00:00Z');
-- Marta: "Received" on the party; an admin closed the loft party after 30 days; the gala was paid before 221.
-- Nothing for Summer Fest (sent, waiting) nor for Jonah's party payout (sent, waiting).
INSERT INTO public.payout_receipts (event_id, user_id, received_at, confirmed_by, amount) VALUES
  ('${G_CONFIRMED}', '${MARTA}', '2026-10-31T10:00:00Z', '${MARTA}', 200),
  ('${G_CLOSED}', '${MARTA}', '2026-10-20T10:00:00Z', '${ADMIN}', 220),
  ('${G_LEGACY}', '${MARTA}', '2026-04-14T15:00:00Z', NULL, 180),
  ('${G_NEXT}', '${MARTA}', '2026-12-02T10:00:00Z', '${MARTA}', 400),
  ('${REHEARSAL}', '${MARTA}', '2026-11-04T10:00:00Z', '${MARTA}', 40),
  ('${G_QUOTE}', '${MARTA}', '2026-11-22T10:00:00Z', '${MARTA}', 500);
`);
await db.exec(stats178);

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const stats = async (user, band = BAND) =>
  (await as(user, `SELECT * FROM public.bw_member_stats($1, '2026-01-01', '2026-12-31', $2) ORDER BY user_id`, [band, TODAY])).rows;
const row = (rows, user) => rows.find((r) => r.user_id === user);
const counts = (r) => r && [r.is_active, r.gigs_played, r.gigs_upcoming, r.rehearsals, r.declined, r.pending, Number(r.earned)].join('|');

const before = await stats(ADMIN);
ok(Number(row(before, MARTA)?.paid) === 850, 'before 223: every payout the admin marked counts as paid (850)');

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);

const after = await stats(ADMIN);
const marta = row(after, MARTA);
const jonah = row(after, JONAH);

// --- Only closed payouts are paid ---------------------------------------
ok(marta && 'sent' in marta, 'the answer has a "sent" figure');
ok(Number(marta?.paid) === 600, `paid = confirmed by the member (200) + closed by an admin (220) + paid before 221 (180): 600, got ${marta?.paid}`);
ok(Number(marta?.sent) === 250, `sent = marked by the admin, no receipt yet: 250, got ${marta?.sent}`);
ok(Number(marta?.earned) === 1150, `earned is every gig played, as before: 1150, got ${marta?.earned}`);
ok(Number(marta?.earned) - Number(marta?.paid) - Number(marta?.sent) === 300, 'what is left is the gig nobody paid yet (300)');
ok(Number(jonah?.paid) === 0 && Number(jonah?.sent) === 200 && Number(jonah?.earned) === 200, `a payout that only the admin marked is sent, not paid (Jonah: paid ${jonah?.paid}, sent ${jonah?.sent})`);
ok(Number(row(after, ADMIN)?.paid) === 0 && Number(row(after, ADMIN)?.sent) === 0, 'a member with no payouts reads zero and zero');

// --- Nothing else moves ---------------------------------------------------
for (const [who, name] of [[MARTA, 'Marta'], [JONAH, 'Jonah'], [ADMIN, 'the admin']]) {
  ok(counts(row(after, who)) === counts(row(before, who)), `${name}: gigs, rehearsals, answers and earned are what 178 counted`);
}
ok(marta?.gigs_played === 5 && marta?.gigs_upcoming === 1 && marta?.rehearsals === 1, 'a gig coming up, a rehearsal and a quote not accepted stay out of the money, even when marked and confirmed');

// --- Who sees what --------------------------------------------------------
ok(after.length === 3, 'an admin gets every member of the band');
const own = await stats(MARTA);
ok(own.length === 1 && own[0].user_id === MARTA && Number(own[0].paid) === 600 && Number(own[0].sent) === 250, 'a member gets only their own row, same figures');
ok((await stats(OUTSIDER)).length === 0, 'somebody outside the band gets nothing');
const other = await stats(OUTSIDER, OTHER_BAND);
ok(Number(row(other, MARTA)?.sent) === 90 && Number(row(other, MARTA)?.paid) === 0, 'each band counts its own gigs only');
ok((await as(MARTA, `SELECT count(*)::int AS n FROM public.bw_member_stats($1, '2026-01-01', '2026-12-31', $2) WHERE user_id <> $3`, [BAND, TODAY, MARTA])).rows[0].n === 0, 'a member never reads another member\'s money');

// --- A receipt follows its payout ------------------------------------------
await db.exec(`DELETE FROM public.payout_receipts WHERE event_id = '${G_CONFIRMED}' AND user_id = '${MARTA}'`);
const reopened = row(await stats(ADMIN), MARTA);
ok(Number(reopened?.paid) === 400 && Number(reopened?.sent) === 450, 'a receipt taken back moves the money from paid to sent');
await db.exec(`INSERT INTO public.payout_receipts (event_id, user_id, confirmed_by, amount) VALUES ('${G_SENT}', '${MARTA}', '${MARTA}', 250)`);
const confirmed = row(await stats(ADMIN), MARTA);
ok(Number(confirmed?.paid) === 650 && Number(confirmed?.sent) === 200, '"Received" moves it from sent to paid');

// --- Grants ---------------------------------------------------------------
const can = async (role) => (await db.query(`SELECT has_function_privilege($1, 'public.bw_member_stats(uuid, date, date, date)', 'EXECUTE') AS ok`, [role])).rows[0].ok;
ok((await can('authenticated')) === true, 'signed-in people can call it');
ok((await can('anon')) === false, 'anon cannot');
ok((await db.query(`SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'bw_member_stats'`)).rows[0].n === 1, 'one bw_member_stats, not two');
ok((await db.query(`SELECT has_table_privilege('authenticated', 'public.payout_receipts', 'SELECT') AS ok`)).rows[0].ok === false, 'the receipts table itself stays closed');

// --- Twice ------------------------------------------------------------------
let second = null;
try { await db.exec(sql); } catch (e) { second = e.message; }
ok(second === null, `223 runs twice${second ? `: ${second}` : ''}`);
ok((await can('authenticated')) === true && (await can('anon')) === false, 'the grants are the same after a second run');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
