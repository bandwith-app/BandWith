// Migration 233 (external review 12-13, privacy P2, P7, P5, Q4, P8, Q3, P11, P12 + Q5):
// small guards on doors the app never uses.
//
// PGlite with the pieces as 073 / 075 / 084 / 099 / 178 / 182 / 210 left them, then the
// migration. Failing first: with /dev/null as the migration each door is open.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node privacy_small_guards.pglite.mjs <repo> [233-file]
//   node privacy_small_guards.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/233_privacy_small_guards.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, FORMER, GIG, OTHER_BAND, OTHER_ADMIN, OTHER_GIG, SOLO, SOLO_GIG, QUOTE, QUOTE_GIG, RIDER] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, status text, quote_id uuid);
CREATE TABLE public.event_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid, status text, notes text, paid_at timestamptz, UNIQUE (event_id, user_id));
CREATE TABLE public.payout_receipts (event_id uuid, user_id uuid, received_at timestamptz,
  FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE);
CREATE TABLE public.contracts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, event_id uuid, type text, version int DEFAULT 1,
  created_at timestamptz DEFAULT now());
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, client_name text);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, type text, title text, body text, data jsonb);
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_members, public.contracts, public.notifications TO authenticated;
CREATE POLICY notifications_own ON public.notifications FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.get_user_band_ids(p_user_id uuid) RETURNS SETOF uuid
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT band_id FROM band_members WHERE user_id = p_user_id; $f$;
CREATE FUNCTION public.is_user_band_admin(p_user_id uuid, p_band_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT public.bw_is_band_admin(p_band_id, p_user_id); $f$;
CREATE FUNCTION public.bw_shares_band(p_other uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT false; $f$;
CREATE FUNCTION public.bw_has_pending_invite(p_band_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT false; $f$;
-- As live on prod (12-13): PUBLIC (and anon on some) may execute them.
GRANT EXECUTE ON FUNCTION public.get_user_band_ids(uuid), public.is_user_band_admin(uuid, uuid), public.bw_has_pending_invite(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_is_band_member(uuid, uuid), public.bw_is_band_admin(uuid, uuid), public.bw_shares_band(uuid, uuid) TO authenticated;
CREATE FUNCTION public.bw_event_band_id(p_event_id uuid) RETURNS uuid
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT band_id FROM events WHERE id = p_event_id; $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, p_user_id)) OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;
-- A gig back at quote stage is the admins' only (178, simplified: tentative + quote).
CREATE FUNCTION public.bw_event_quote_hidden(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND e.band_id IS NOT NULL AND e.quote_id IS NOT NULL
    AND e.status = 'tentative' AND NOT public.bw_is_band_admin(e.band_id, p_user_id)); $f$;
CREATE FUNCTION public.bw_rider_answer_state(p_contract_id uuid) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('answer', jsonb_build_object('answer', 'changes', 'at', '2026-12-01', 'name', 'Venue Vic', 'note', 'no')); $f$;
CREATE FUNCTION public.bw_quote_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}') RETURNS text
 LANGUAGE sql IMMUTABLE AS $f$
  SELECT CASE p_key WHEN 'client' THEN 'Il cliente' WHEN 'quote' THEN 'Preventivo'
    WHEN 'viewed' THEN coalesce(p_vars ->> 'name', '') || ' ha aperto il preventivo' ELSE p_key END; $f$;

-- 073 / 178
CREATE POLICY event_members_delete ON public.event_members AS PERMISSIVE FOR DELETE TO authenticated
  USING (((user_id = auth.uid()) OR bw_can_manage_event(event_id)));
CREATE POLICY event_members_select ON public.event_members FOR SELECT TO authenticated USING (true);
CREATE POLICY event_members_update_manager ON public.event_members FOR UPDATE TO authenticated
  USING (public.bw_can_manage_event(event_id)) WITH CHECK (public.bw_can_manage_event(event_id));
CREATE POLICY event_members_update_own ON public.event_members FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND NOT public.bw_event_quote_hidden(event_id))
  WITH CHECK (user_id = auth.uid() AND NOT public.bw_event_quote_hidden(event_id));
-- 075
CREATE POLICY contracts_select ON public.contracts FOR SELECT TO authenticated USING (public.bw_is_band_admin(band_id));
CREATE POLICY contracts_insert ON public.contracts FOR INSERT TO authenticated WITH CHECK (public.bw_is_band_admin(band_id));
CREATE POLICY contracts_update ON public.contracts FOR UPDATE TO authenticated
  USING (public.bw_is_band_admin(band_id)) WITH CHECK (public.bw_is_band_admin(band_id));
`);
// 210's bw_event_rider_answer and 099's quote text trigger, from their files.
const fnFrom = (file, name) => {
  const sql = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const end = sql.indexOf('$$;', sql.indexOf('AS $$', start)) + 3;
  if (start < 0 || end < 3) throw new Error(`${name} not found in ${file}`);
  return sql.slice(start, end);
};
await db.exec(`
ALTER TABLE public.events ADD COLUMN title text, ADD COLUMN event_type text, ADD COLUMN event_date date, ADD COLUMN date date,
  ADD COLUMN start_time time, ADD COLUMN time time, ADD COLUMN end_time time, ADD COLUMN load_in_time time, ADD COLUMN soundcheck_time time,
  ADD COLUMN venue_name text, ADD COLUMN venue text, ADD COLUMN venue_city text, ADD COLUMN venue_address text, ADD COLUMN address text,
  ADD COLUMN is_recurring boolean DEFAULT false, ADD COLUMN recurrence_rule jsonb, ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE public.band_members ADD COLUMN id uuid DEFAULT gen_random_uuid(), ADD COLUMN left_at timestamptz;
ALTER TABLE public.event_members ADD COLUMN role text;
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.calendar_feeds (user_id uuid, token text);
CREATE FUNCTION public.bw_event_deputy_hidden(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT false; $f$;
`);
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_member_calendar_feed'));
await db.exec(fnFrom('182_calendar_link_tokens.sql', 'bw_member_calendar_event'));
await db.exec(fnFrom('210_rider_venue_answer.sql', 'bw_event_rider_answer'));
// P11: the reply as 084 wrote it, over a view that answers from an older
// snapshot (what a reply waiting on the withdrawal's lock saw).
await db.exec(`
ALTER TABLE public.notifications ADD COLUMN band_id uuid;
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token text UNIQUE, band_id uuid, event_id uuid,
  deputy_name text, status text, reply_note text, answer_snapshot jsonb, responded_at timestamptz, updated_at timestamptz);
CREATE TABLE public.deputy_view_seen (token text, closed boolean);
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb LANGUAGE sql STABLE AS $f$
  SELECT jsonb_build_object('closed', v.closed, 'status', r.status, 'changes', '[]'::jsonb)
    FROM public.deputy_requests r JOIN public.deputy_view_seen v ON v.token = r.token WHERE r.token = p_token; $f$;
CREATE FUNCTION public.bw_deputy_event_snapshot(p_event_id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $f$ SELECT '{}'::jsonb; $f$;
`);
await db.exec(fnFrom('084_deputy_requests.sql', 'bw_deputy_request_reply'));
await db.exec(fnFrom('099_quote_client_link.sql', 'bw_trg_quote_notification_text'));
await db.exec(`
GRANT EXECUTE ON FUNCTION public.bw_event_rider_answer(uuid) TO authenticated;
CREATE TRIGGER bw_notifications_quote_text BEFORE INSERT ON public.notifications FOR EACH ROW
  WHEN (NEW.type IN ('quote_viewed', 'quote_accepted', 'quote_declined', 'quote_message') AND coalesce(NEW.data ->> 'source', '') = 'quote_link')
  EXECUTE FUNCTION public.bw_trg_quote_notification_text();

INSERT INTO profiles VALUES ('${ADMIN}', 'it'), ('${MARTA}', 'it'), ('${FORMER}', 'it'), ('${OTHER_ADMIN}', 'it'), ('${SOLO}', 'it');
INSERT INTO band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true),
  ('${OTHER_BAND}', '${OTHER_ADMIN}', 'admin', true);
INSERT INTO events VALUES ('${GIG}', '${BAND}', '${ADMIN}', 'confirmed', NULL), ('${OTHER_GIG}', '${OTHER_BAND}', '${OTHER_ADMIN}', 'confirmed', NULL),
  ('${SOLO_GIG}', NULL, '${SOLO}', 'confirmed', NULL), ('${QUOTE_GIG}', '${BAND}', '${ADMIN}', 'tentative', '${QUOTE}');
INSERT INTO quotes VALUES ('${QUOTE}', '${BAND}', 'Mr Secret Client');
-- Marta and Former were paid for the gig; Former then left the band (row kept).
INSERT INTO event_members (event_id, user_id, status, paid_at) VALUES ('${GIG}', '${MARTA}', 'confirmed', now()),
  ('${GIG}', '${FORMER}', 'declined', now()), ('${SOLO_GIG}', '${SOLO}', 'confirmed', NULL), ('${QUOTE_GIG}', '${MARTA}', 'confirmed', NULL);
INSERT INTO payout_receipts VALUES ('${GIG}', '${MARTA}', now());
INSERT INTO contracts (id, band_id, event_id, type) VALUES ('${RIDER}', '${BAND}', '${QUOTE_GIG}', 'rider');
-- Q3: three upcoming gigs; Marta dropped out of one and was taken off another.
INSERT INTO bands VALUES ('${BAND}', 'The Band');
INSERT INTO calendar_feeds VALUES ('${MARTA}', repeat('a', 64));
INSERT INTO events (id, band_id, created_by, status, title, event_date, venue_address) VALUES
  ('${id(20)}', '${BAND}', '${ADMIN}', 'confirmed', 'Still on it', current_date + 3, '1 Main St'),
  ('${id(21)}', '${BAND}', '${ADMIN}', 'confirmed', 'Dropped out', current_date + 4, '2 Secret Ave'),
  ('${id(22)}', '${BAND}', '${ADMIN}', 'confirmed', 'Removed', current_date + 5, '3 Hidden Rd');
INSERT INTO event_members (event_id, user_id, status) VALUES ('${id(20)}', '${MARTA}', 'confirmed'),
  ('${id(21)}', '${MARTA}', 'dropped_out'), ('${id(22)}', '${MARTA}', 'Removed');
`);

const as = async (uid, sql, params) => {
  try {
    const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : JSON.stringify({ role: 'anon' });
    await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};

await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(`DELETE FROM band_members WHERE user_id = '${FORMER}'`);

// ── P2 ──────────────────────────────────────────────────────────────────────
let r = await as(MARTA, `DELETE FROM event_members WHERE event_id = $1 AND user_id = $2`, [GIG, MARTA]);
const receipt = (await db.query(`SELECT count(*)::int AS n FROM payout_receipts WHERE event_id = $1 AND user_id = $2`, [GIG, MARTA])).rows[0].n;
ok(r.n === 0 && receipt === 1, `P2: a member cannot delete their own paid row; the receipt stays (deleted ${r.n}, receipts ${receipt})`);
r = await as(SOLO, `DELETE FROM event_members WHERE event_id = $1 AND user_id = $2 RETURNING id`, [SOLO_GIG, SOLO]);
ok(r.n === 1, `the creator of a personal gig still deletes its row (${r.error ?? r.n})`);

// ── P7 ──────────────────────────────────────────────────────────────────────
r = await as(FORMER, `UPDATE event_members SET status = 'confirmed', notes = 'see you there' WHERE event_id = $1 AND user_id = $2 RETURNING id`, [GIG, FORMER]);
const former = (await db.query(`SELECT status FROM event_members WHERE event_id = $1 AND user_id = $2`, [GIG, FORMER])).rows[0];
ok(r.n === 0 && former.status === 'declined', `P7: a removed member cannot answer on their kept row (${former.status})`);
r = await as(MARTA, `UPDATE event_members SET status = 'maybe' WHERE event_id = $1 AND user_id = $2 RETURNING id`, [GIG, MARTA]);
ok(r.n === 1, `a member still answers (${r.error ?? r.n})`);

// ── P5 ──────────────────────────────────────────────────────────────────────
r = await as(ADMIN, `INSERT INTO contracts (band_id, event_id, type) VALUES ($1, $2, 'rider')`, [BAND, OTHER_GIG]);
ok(!!r.error, `P5: no rider of my band on another band's gig (${r.error ?? 'inserted'})`);
r = await as(ADMIN, `UPDATE contracts SET event_id = $1 WHERE id = $2 RETURNING id`, [OTHER_GIG, RIDER]);
ok(!!r.error || r.n === 0, `P5: nor moved onto one (${r.error ?? r.n})`);
r = await as(ADMIN, `INSERT INTO contracts (band_id, event_id, type) VALUES ($1, $2, 'rider'), ($1, NULL, 'contract')`, [BAND, GIG]);
ok(!r.error, `a rider on my band's gig, and a contract with no gig, still save (${r.error ?? 'ok'})`);

// ── Q4 ──────────────────────────────────────────────────────────────────────
r = await as(MARTA, `SELECT bw_event_rider_answer($1) AS a`, [QUOTE_GIG]);
ok(r.rows[0]?.a == null, `Q4: no venue answer for a member on a gig back at quote stage (${JSON.stringify(r.rows[0]?.a)})`);
r = await as(ADMIN, `SELECT bw_event_rider_answer($1) AS a`, [QUOTE_GIG]);
ok(r.rows[0]?.a?.answer === 'changes', 'the admin still reads it');

// ── P8 ──────────────────────────────────────────────────────────────────────
const quoteNote = (uid) => as(uid, `INSERT INTO notifications (user_id, type, data) VALUES ($1, 'quote_viewed', $2) RETURNING title`,
  [uid, JSON.stringify({ source: 'quote_link', kind: 'viewed', quote_id: QUOTE })]);
r = await quoteNote(MARTA);
ok(!r.error && !String(r.rows[0]?.title).includes('Secret'), `P8: a member's self-addressed notice gets no client name (${r.rows[0]?.title})`);
r = await quoteNote(OTHER_ADMIN);
ok(!r.error && !String(r.rows[0]?.title).includes('Secret'), `P8: nor anyone outside the band (${r.rows[0]?.title})`);
r = await quoteNote(ADMIN);
ok(String(r.rows[0]?.title).includes('Mr Secret Client'), `the band's admin still reads who opened it (${r.rows[0]?.title})`);

// ── Q3 ──────────────────────────────────────────────────────────────────────
const feed = (await db.query(`SELECT bw_member_calendar_feed(repeat('a', 64)) AS f`)).rows[0].f;
const titles = (feed?.events ?? []).map((e) => e.title);
ok(titles.includes('Still on it'), `Q3: the feed keeps a gig the member is on (${titles})`);
ok(!titles.includes('Dropped out') && !titles.includes('Removed'), `Q3: nor a gig they dropped out of or were removed from (${titles})`);
for (const [n, t] of [[21, 'dropped out'], [22, 'removed']]) {
  const one = (await db.query(`SELECT bw_member_calendar_event($1, $2) AS e`, [MARTA, id(n)])).rows[0].e;
  ok(one == null, `Q3: the one-gig calendar gives nothing for a gig they were ${t} from (${one?.venue_address ?? 'null'})`);
}
const kept = (await db.query(`SELECT bw_member_calendar_event($1, $2) AS e`, [MARTA, id(20)])).rows[0].e;
ok(kept?.venue_address === '1 Main St', 'the one-gig calendar still gives a gig they are on');

// ── P11 ─────────────────────────────────────────────────────────────────────
await db.exec(`INSERT INTO deputy_requests (token, band_id, event_id, deputy_name, status) VALUES (repeat('d', 64), '${BAND}', '${GIG}', 'Dana Deputy', 'cancelled');
  INSERT INTO deputy_view_seen VALUES (repeat('d', 64), false);`);
await db.query(`SELECT bw_deputy_request_reply(repeat('d', 64), 'available')`);
const dep = (await db.query(`SELECT status FROM deputy_requests WHERE token = repeat('d', 64)`)).rows[0];
ok(dep.status === 'cancelled', `P11: a reply never reopens a withdrawn request, whatever it read before the lock (${dep.status})`);
await db.exec(`UPDATE deputy_requests SET status = 'pending' WHERE token = repeat('d', 64)`);
await db.query(`SELECT bw_deputy_request_reply(repeat('d', 64), 'available')`);
const dep2 = (await db.query(`SELECT status FROM deputy_requests WHERE token = repeat('d', 64)`)).rows[0];
ok(dep2.status === 'available', `an open request still takes the answer (${dep2.status})`);

// ── P12 / Q5 ────────────────────────────────────────────────────────────────
for (const [name, call] of [
  ['get_user_band_ids', `SELECT * FROM get_user_band_ids('${MARTA}')`],
  ['is_user_band_admin', `SELECT is_user_band_admin('${ADMIN}', '${BAND}')`],
  ['bw_is_band_member', `SELECT bw_is_band_member('${BAND}', '${MARTA}')`],
  ['bw_is_band_admin', `SELECT bw_is_band_admin('${BAND}', '${ADMIN}')`],
  ['bw_shares_band', `SELECT bw_shares_band('${MARTA}', '${ADMIN}')`],
  ['bw_has_pending_invite', `SELECT bw_has_pending_invite('${BAND}')`],
]) {
  r = await as(null, call);
  ok(!!r.error, `P12/Q5: anon cannot call ${name} (${r.error ? 'refused' : JSON.stringify(r.rows)})`);
  r = await as(MARTA, call);
  ok(!r.error, `signed-in users still can (the policies call ${name})`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
