// Migration 342: a client who says yes to a quote whose gig got another date or time. On the whole real schema. Checks:
//   1. the page refuses as before (stale, nothing written) and the band's admins, and nobody else, get one notice,
//      each in their language, that opens the quote; its push is on its way;
//   2. tapping again, from two pages too, tells nothing more; another state of the gig does, once; the gig back in
//      line: accepted, with the usual notice; put right and moved the same way again: told again;
//   3. nothing at all for: a page that is only behind, a wrong token, an old version, no name, a decline, an expired quote;
//   4. no price, date or word of the client in it; the closed table; something broken in there never stops the page;
//   5. two admins save the same quote and its lineup: the second, from the version of before, is refused and nothing of
//      theirs is written; the current version is saved; a member, a visitor, no version: refused as 185's own save;
//   6. a series whose first night, still ahead, was taken out: the sub's email, its gate and the notice of a member who
//      left say the next one; with none left the emails say the last one it had, or the only one it was for, and the
//      notice, which is about gigs that need someone, doesn't name it;
//   7. as in production, a visitor can call the three invitation functions and a song's trigger one: no more; who is
//      signed in still can, and a saved song still says who changed it;
//   8. the same no with other reasons: one notice, whose words follow; a new version, or a question in between: told;
//      the other things a link can do don't tell more than once, or more than 20 an hour; a no recorded by hand and then
//      said by the client is told once; a quote whose status was changed by hand stays as it is;
//   9. a deposit an admin said was less counts as that, for the balance that goes and on the client's page;
//  10. twice, the check, the rights, the undo.
// Failing first: with /dev/null as 342 the first lines fail.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node client_wants_to_accept.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/342_client_wants_to_accept.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => ok(JSON.stringify(is) === JSON.stringify(want), JSON.stringify(is) === JSON.stringify(want) ? msg : `${msg}: ${JSON.stringify(is)}, not ${JSON.stringify(want)}`);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '341' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon`);
// Supabase's own default for a table in public: RLS decides.
await db.exec(`GRANT SELECT, UPDATE ON quotes TO authenticated; GRANT SELECT ON quote_musicians TO authenticated`);
// Live, quotes has these columns and its status is plain text.
await db.exec(`ALTER TABLE quotes ADD COLUMN IF NOT EXISTS deposit_amount numeric, ADD COLUMN IF NOT EXISTS accepted_at timestamptz, ADD COLUMN IF NOT EXISTS responded_at timestamptz,
  ADD COLUMN IF NOT EXISTS response_type varchar(20), ADD COLUMN IF NOT EXISTS rejection_reason text`);
await db.exec(`ALTER TYPE quote_status ADD VALUE IF NOT EXISTS ''`);
await db.exec(`CREATE FUNCTION public.lower(quote_status) RETURNS text LANGUAGE sql IMMUTABLE AS $l$ SELECT pg_catalog.lower($1::text) $l$`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (role, uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = '${JSON.stringify(uid ? { sub: uid, role } : { role })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message }];
  }
};
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'];
const ADMINS = LANGS.map((_, i) => id(1 + i));
const [MEMBER, AWAY, BAND] = [id(8), id(9), id(11)];
for (const [i, u] of [...ADMINS, MEMBER, AWAY].entries()) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `u${i}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, `Person ${i}`, `u${i}@example.com`]);
  await q(`UPDATE profiles SET preferred_language = $2 WHERE id = $1`, [u, LANGS[i] ?? 'en']);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ADMINS[0]]);
await db.exec(`SET session_replication_role = replica`);
await q(`DELETE FROM band_members WHERE band_id = $1`, [BAND]);
for (const u of ADMINS) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin')`, [BAND, u]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [BAND, MEMBER]);
await q(`INSERT INTO band_members (band_id, user_id, role, is_active) VALUES ($1, $2, 'admin', false)`, [BAND, AWAY]);
await db.exec(`SET session_replication_role = origin`);

// Production's state: Supabase's default grant to anon stayed on these.
const OPEN = ['bw_accept_invitation(uuid,uuid)', 'bw_decline_invitation(uuid)', 'bw_my_pending_invitations()', 'bw_trg_song_updated_by()'];
for (const f of OPEN) await db.exec(`GRANT EXECUTE ON FUNCTION public.${f} TO anon, authenticated`);
await db.exec(`GRANT SELECT, UPDATE ON songs TO authenticated`);

const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));

const day = async (n) => (await one(`SELECT (current_date + $1::int)::text AS d`, [n])).d;
const [SAT, SUN] = [await day(40), await day(41)];
let next = 100;
/** A quote sent, with its gig and the page the client has. */
const quote = async ({ client = 'Emma Carter', title = 'Carter wedding' } = {}) => {
  const [Q, G] = [id(next++), id(next++)];
  const token = Q.replace(/-/g, '').padEnd(64, 'a');
  await db.exec(`SET session_replication_role = replica`);
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, start_time, end_time, created_by, quote_id) VALUES ($1, $2, 'Wedding', 'gig', 'pending', $3, $3, '19:00', '23:00', $4, $5)`, [G, BAND, SAT, ADMINS[0], null]);
  await q(`INSERT INTO quotes (id, band_id, client_name, event_name, status, event_date, event_time_start, event_time_end, total, subtotal, base_fee, net_amount, deposit_required, vat_exempt, currency, converted_to_event_id, created_by, quote_number)
           VALUES ($1, $2, $3, $4, 'sent', $5, '19:00', '23:00', 2400, 2400, 2400, 2400, false, true, 'USD', $6, $7, $8)`, [Q, BAND, client, title, SAT, G, ADMINS[0], `Q-${next}`]);
  await q(`UPDATE events SET quote_id = $2 WHERE id = $1`, [G, Q]);
  await q(`INSERT INTO quote_links (quote_id, band_id, token, status, version, sent_at, snapshot) VALUES ($1, $2, $3, 'sent', 1, now(), $4)`,
    [Q, BAND, token, JSON.stringify({ title, date: SAT, start: '19:00', end: '23:00', total: 2400, totalLabel: '$2,400.00', currency: 'USD' })]);
  await db.exec(`SET session_replication_role = origin`);
  return { Q, G, token };
};
const accept = async (token, { name = 'Emma Carter', version = 1, action = 'accept', reason = null } = {}) =>
  (await as('anon', null, `SELECT bw_quote_link_respond($1, $2, $3, $4, $5, NULL) AS v`, [token, action, name, reason, version]))[0];
const moveGig = async (G, set) => { await db.exec(`SET session_replication_role = replica; UPDATE events SET ${set} WHERE id = '${G}'; SET session_replication_role = origin`); };
const told = (Q, kind = 'gig_apart') => q(`SELECT user_id, type, title, body, data FROM notifications WHERE data ->> 'quote_id' = $1 AND data ->> 'kind' = $2 ORDER BY user_id`, [Q, kind]);

// ── 1. told ────────────────────────────────────────────────────────────────
{
  const { Q, G, token } = await quote();
  await moveGig(G, `event_date = '${SUN}', date = '${SUN}'`);
  const r = await accept(token);
  same([r.v?.stale, (await one(`SELECT status FROM quotes WHERE id = $1`, [Q])).status], [true, 'sent'], 'the gig is on Sunday, the quote on Saturday: the page says it was updated and writes nothing, as before');
  const n = await told(Q);
  same(n.map((x) => x.user_id), ADMINS, 'the band’s admins are told: not the member, not the admin who left');
  same(n.map((x) => x.title), ['Emma Carter wants to accept', 'Emma Carter vuole accettare', 'Emma Carter quiere aceptar', 'Emma Carter veut accepter', 'Emma Carter möchte annehmen', 'Emma Carter quer aceitar'], 'each in their language');
  ok(n.every((x) => x.body.startsWith('Carter wedding') && !/[{}]/.test(x.body)) && new Set(n.map((x) => x.body)).size === 6, `and what to do (${n[0].body})`);
  same([n[0].type, n[0].data], ['quote_message', { kind: 'gig_apart', source: 'quote_link', quote_id: Q, eventTitle: 'Carter wedding' }], 'it carries the quote it opens, and the type every app knows');
  ok(n.every((x) => !/2,?400|\$|19:00|23:00/.test(JSON.stringify(x)) && !JSON.stringify(x).includes(SAT) && !JSON.stringify(x).includes(SUN)), 'no price, no date, no time');

  // ── 2. once per state ────────────────────────────────────────────────────
  for (let i = 0; i < 5; i++) await accept(token, { name: `Emma ${i}` });
  same((await told(Q)).length, 6, 'five more taps, with other names: nothing more');
  await moveGig(G, `event_date = '${SAT}', date = '${SAT}', start_time = '20:00'`);
  await accept(token);
  await accept(token);
  same((await told(Q)).length, 12, 'the gig moved again, to another time: told once more');
  await moveGig(G, `start_time = '19:00', end_time = NULL`);
  const yes = await accept(token);
  same([yes.error ?? yes.v?.status, yes.v?.stale ?? false, (await told(Q)).length, (await told(Q, 'accepted')).length], ['accepted', false, 12, 6], 'back in line: accepted, with the usual notice');
}
{
  // The band moves it, puts it right, and moves it the same way again: from the app, with every trigger on.
  const { Q, G, token } = await quote({ title: 'Pier party' });
  const move = async (sql) => { const r = (await as('postgres', ADMINS[0], sql))[0]; if (r?.error) ok(false, r.error); };
  const sunday = `UPDATE events SET event_date = '${SUN}', date = '${SUN}' WHERE id = '${G}'`;
  await move(sunday);
  await accept(token);
  same((await told(Q)).length, 6, 'the gig moved to Sunday: told');
  await move(`UPDATE events SET start_time = '20:00' WHERE id = '${G}'`);
  await move(`UPDATE events SET start_time = '19:00' WHERE id = '${G}'`);
  await accept(token);
  same((await told(Q)).length, 6, 'still on Sunday, its time changed and put back: they never agreed, nothing more');
  await move(`UPDATE events SET event_date = '${SAT}', date = '${SAT}' WHERE id = '${G}'`);
  await move(sunday);
  await accept(token);
  await accept(token);
  same((await told(Q)).length, 12, 'put right, then moved to Sunday again: told again, once');
  // Put right from the quote ("Use the gig's date"), then the quote goes back to Saturday.
  await move(`UPDATE quotes SET event_date = '${SUN}' WHERE id = '${Q}'`);
  await move(`UPDATE quotes SET event_date = '${SAT}' WHERE id = '${Q}'`);
  await move(sunday);
  await accept(token);
  same((await told(Q)).length, 18, 'put right on the quote’s side: the same');
}
// ── 3. nothing to tell ─────────────────────────────────────────────────────
{
  const { Q, G, token } = await quote();
  await db.exec(`SET session_replication_role = replica`);
  await q(`UPDATE quotes SET event_date = $2 WHERE id = $1`, [Q, SUN]);
  await moveGig(G, `event_date = '${SUN}', date = '${SUN}'`);
  same([(await accept(token)).v?.stale, (await told(Q)).length], [true, 0], 'the quote and its gig moved together, only the page is behind: refused, nobody is told');
  await moveGig(G, `event_date = '${SAT}', date = '${SAT}'`);
  await accept('b'.repeat(64));
  await accept(token, { version: 7 });
  await accept(token, { name: '' });
  same((await told(Q)).length, 0, 'a wrong link, an old version, no name: nothing');
  await db.exec(`SET session_replication_role = replica; UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${Q}'; SET session_replication_role = origin`);
  await accept(token);
  same((await told(Q)).length, 0, 'a link turned off: nothing');
  await db.exec(`SET session_replication_role = replica; UPDATE quote_links SET revoked_at = NULL, snapshot = snapshot || '{"validUntil": "2020-01-01"}' WHERE quote_id = '${Q}'; UPDATE quotes SET valid_until = '2020-01-01' WHERE id = '${Q}'; SET session_replication_role = origin`);
  const late = await accept(token);
  same([late.v?.expired, (await told(Q)).length], [true, 0], 'expired: nothing');
  const no = await accept(token, { action: 'decline' });
  same([no.error ?? (await told(Q)).length, (await told(Q, 'declined')).length], [0, 6], 'a no is a no');
}
// ── 4. no names, and something broken ──────────────────────────────────────
{
  const { Q, G, token } = await quote({ client: '  ', title: null });
  await moveGig(G, `start_time = '21:00'`);
  await accept(token, { name: 'Emma C' });
  const n = await told(Q);
  same([n[0]?.title, n[1]?.title, n[1]?.body.startsWith('Preventivo: ')], ['The client wants to accept', 'Il cliente vuole accettare', true], 'no client name, no event name: plain words, and not the name just typed');
  if (await one(`SELECT 1 AS y FROM pg_class WHERE oid = to_regclass('public.quote_apart_told')`)) {
    for (const u of [ADMINS[0], MEMBER]) ok(/permission denied/.test((await as('authenticated', u, `SELECT * FROM quote_apart_told`))[0]?.error ?? ''), 'what was told is closed to the app');
    ok(/permission denied/.test((await as('anon', null, `SELECT bw_quote_tell_apart($1)`, [Q]))[0]?.error ?? ''), 'the client can’t call it on its own');
    await db.exec(`ALTER TABLE quote_apart_told RENAME TO told_away`);
    const r = await accept(token);
    same([r.error, r.v?.stale], [undefined, true], 'broken in there: the page answers all the same');
    await db.exec(`ALTER TABLE told_away RENAME TO quote_apart_told`);
    await q(`DELETE FROM quotes WHERE id = $1`, [Q]);
    same((await one(`SELECT count(*)::int AS n FROM quote_apart_told WHERE quote_id = $1`, [Q])).n, 0, 'the quote deleted takes it along');
  }
}

// ── 5. a quote and its lineup, saved over the version that was open ─────────
{
  const { Q } = await quote({ title: 'Loft party' });
  const has = !!(await one(`SELECT to_regprocedure('public.bw_quote_save_current(uuid,timestamptz,jsonb,jsonb,jsonb)') AS f`)).f;
  const at = async () => (await one(`SELECT updated_at::text AS a FROM quotes WHERE id = $1`, [Q])).a;
  const row = (name, fee) => ({ user_id: null, name, instrument: 'Sax', fee, is_external: true, is_available: true });
  const save = async (who, read, fee, list, base) => {
    // Before 342: the app looks, then calls 185's.
    const sql = has ? `SELECT bw_quote_save_current($1, $2, $3, $4, $5) AS v` : `SELECT bw_quote_save_with_lineup($1, $2, $3, $4) AS v`;
    const args = [Q, ...(has ? [read] : []), JSON.stringify({ base_fee: fee }), JSON.stringify(list), base === undefined ? null : JSON.stringify(base)];
    await db.exec(`BEGIN; SET LOCAL ROLE ${who ? 'authenticated' : 'anon'}; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: who, role: who ? 'authenticated' : 'anon' })}'`);
    try {
      const r = await db.query(sql, args);
      await db.exec('COMMIT');
      return r.rows[0].v;
    } catch (e) {
      await db.exec('ROLLBACK');
      return { error: e.message, hint: e.hint, code: e.code };
    }
  };
  const now = async () => {
    const r = await one(`SELECT base_fee::float AS fee, (SELECT jsonb_agg(name ORDER BY name) FROM quote_musicians WHERE quote_id = $1) AS names FROM quotes WHERE id = $1`, [Q]);
    return [r.fee, r.names];
  };
  const opened = await at();
  // Both admins opened it. The second has looked ("still the one I opened"), and in that moment the first saves a new price.
  const [ana, ben] = ADMINS;
  const first = await save(ana, opened, 2600, [row('Tess', 200)], []);
  same([first.error, await now()], [undefined, [2600, ['Tess']]], 'the first admin’s price and lineup are saved');
  ok((await at()) !== opened, 'and the quote is another version');
  const second = await save(ben, opened, 1900, [row('Omar', 150)]);
  same([second.hint, await now()], ['BW_QUOTE_MOVED', [2600, ['Tess']]], 'the second, from the version of before: refused, and nothing of it is written over the first');
  if (has) {
    const again = await save(ben, await at(), 1900, [row('Tess', 200), row('Omar', 150)], [row('Tess', 200)]);
    same([again.quote?.base_fee === 1900, again.lineup?.musicians?.length, await now()], [true, 2, [1900, ['Omar', 'Tess']]], 'from the version of now: saved, and it answers as 185’s');
    const stale = await save(ben, await at(), 1700, [row('Omar', 150)], [row('Omar', 150)]);
    same([stale.hint, await now()], ['BW_LINEUP_CHANGED', [1900, ['Omar', 'Tess']]], '185’s own check of the lineup still holds, and its refusal takes the price back too');
    same((await save(ben, null, 1, []))?.hint, 'BW_QUOTE_MOVED', 'no version sent: refused');
    const v = await at();
    const plain = async (who) => {
      await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: who, role: 'authenticated' })}'`);
      const e = await db.query(`SELECT bw_quote_save_with_lineup($1, '{"base_fee": 1}', '[]', NULL)`, [Q]).then(() => null, (x) => [x.message, x.code]);
      await db.exec('ROLLBACK');
      return e;
    };
    for (const [who, what] of [[MEMBER, 'a member'], [AWAY, 'an admin who left']]) {
      const e = await save(who, v, 1, []);
      same([e.error, e.code], await plain(who), `${what}: 185’s own refusal (${e.error})`);
    }
    ok(/permission denied/.test((await save(null, v, 1, [])).error ?? ''), 'a visitor can’t call it');
    same(await now(), [1900, ['Omar', 'Tess']], 'and nothing changed');
  }
}

// ── 6. a first night taken out is no night ─────────────────────────────────
{
  const [FIRST, NEXT] = [await day(3), await day(10)];
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, 'leaver@example.com')`, [id(20)]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, 'Jo Kim', 'leaver@example.com') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [id(20)]);
  const says = async (rule, first = FIRST) => {
    const [E, D, R] = [id(next++), id(next++), id(next++)];
    await db.exec(`SET session_replication_role = replica`);
    await q(`DELETE FROM sub_email_outbox`);
    await q(`DELETE FROM notifications`);
    await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [BAND, id(20)]);
    await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, is_recurring, recurrence_rule, created_by) VALUES ($1, $2, 'Friday residency', 'gig', 'confirmed', $3, $3, true, $4, $5)`, [E, BAND, first, JSON.stringify(rule), ADMINS[0]]);
    await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'accepted')`, [E, id(20)]);
    await q(`INSERT INTO band_deputies (id, band_id, name, email) VALUES ($1, $2, 'Sam Ortiz', 'sam@example.com')`, [D, BAND]);
    await q(`INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, role, status, token, created_by, responded_at, answered_email) VALUES ($1, $2, $3, $4, 'Sam Ortiz', 'Drums', 'available', $5, $6, now(), 'sam@example.com')`, [R, BAND, E, D, R.replace(/-/g, '').padEnd(64, 'a'), ADMINS[0]]);
    await db.exec(`SET session_replication_role = origin`);
    await q(`SELECT bw_sub_email_withdrawn($1)`, [R]);
    const email = (await one(`SELECT payload -> 'gigs' -> 0 ->> 'date' AS d FROM sub_email_outbox WHERE request_id = $1 AND kind = 'withdrawn'`, [R]))?.d;
    await q(`SELECT bw_sub_email_gate($1, 'changed', NULL, NULL, NULL, '{}'::jsonb, NULL)`, [R]);
    const gate = (await one(`SELECT event_day::text AS d FROM sub_email_outbox WHERE request_id = $1 AND kind = 'changed'`, [R]))?.d;
    await q(`DELETE FROM band_members WHERE band_id = $1 AND user_id = $2`, [BAND, id(20)]);
    const notice = JSON.stringify(await q(`SELECT title, body, data FROM notifications WHERE user_id = $1 AND body LIKE '%Friday residency%'`, [ADMINS[0]]));
    const short = async (d) => (await one(`SELECT to_char($1::date, 'FMMon FMDD') AS d`, [d])).d + ')';
    const inNotice = notice === '[]' ? 'not named' : notice.includes(await short(NEXT)) ? NEXT : notice.includes(await short(FIRST)) ? FIRST : notice;
    await db.exec(`SET session_replication_role = replica; DELETE FROM events WHERE id = '${E}'; SET session_replication_role = origin`);
    return [email, gate, inNotice];
  };
  same(await says({ freq: 'weekly', count: 6 }), [FIRST, FIRST, FIRST], 'the first night is on: its date, in the email, its gate and the notice of who left');
  same(await says({ freq: 'weekly', count: 6, skip_dates: [FIRST] }), [NEXT, NEXT, NEXT], 'taken out while still ahead: the next night in all three');
  same(await says({ freq: 'weekly', until: FIRST, skip_dates: [FIRST] }), [FIRST, FIRST, 'not named'], 'its only night taken out: the sub reads the date they were given; no gig needs someone, so the notice of who left doesn’t name it');
  same(await says({ freq: 'weekly', until: FIRST, skip_dates: [FIRST] }, await day(-11)), [await day(-4), await day(-4), 'not named'], 'two nights played and the last one taken out: the last one it had, not its first, nor the one taken out');
  same(await says({ freq: 'weekly', until: FIRST }, await day(-11)), [FIRST, FIRST, FIRST], 'the same with that night on: that night');
}

// ── 7. the rights ───────────────────────────────────────────────────────────
{
  const can = async (role) => (await q(`SELECT has_function_privilege($1, 'public.' || f, 'EXECUTE') AS can FROM unnest($2::text[]) WITH ORDINALITY x(f, n) ORDER BY n`, [role, OPEN])).map((r) => r.can);
  same([await can('anon'), await can('authenticated')], [[false, false, false, false], [true, true, true, false]], 'a visitor calls none of the four; who is signed in keeps the three about invitations');
  const none = id(900);
  ok(/permission denied/.test((await as('anon', null, `SELECT bw_accept_invitation($1, NULL)`, [none]))[0].error), 'a visitor is refused');
  same([(await as('authenticated', MEMBER, `SELECT bw_accept_invitation($1, NULL)`, [none]))[0].error, (await as('authenticated', MEMBER, `SELECT * FROM bw_my_pending_invitations()`)).length], ['invite_not_found', 0], 'signed in: the same answers as before');
  ok((await as('anon', null, `SELECT bw_decline_invitation_by_token($1)`, [none]))[0].error !== undefined && !/permission denied/.test((await as('anon', null, `SELECT bw_decline_invitation_by_token($1)`, [none]))[0].error ?? ''), 'declining from the link with no account is still there');
  await db.exec(`SET session_replication_role = replica`);
  await q(`INSERT INTO songs (id, band_id, title) VALUES ($1, $2, 'Harbor Lights')`, [id(901), BAND]);
  await db.exec(`SET session_replication_role = origin`);
  await as('authenticated', ADMINS[1], `UPDATE songs SET title = 'Harbor Light' WHERE id = $1`, [id(901)]);
  same((await one(`SELECT updated_by FROM songs WHERE id = $1`, [id(901)])).updated_by, ADMINS[1], 'a song saved by an admin still says who changed it');
}

// ── 8. the same no, again and again ────────────────────────────────────────
{
  const { Q, token } = await quote({ title: 'Garden party' });
  const no = (reason, version = 1) => accept(token, { action: 'decline', name: null, reason, version });
  const kept = async () => {
    const l = await one(`SELECT l.decline_reason AS link, q.rejection_reason AS quote, q.status::text AS status, (SELECT jsonb_agg(a.body ORDER BY a.created_at) FROM quote_activity a WHERE a.quote_id = q.id AND a.kind = 'declined') AS line
                            FROM quote_links l JOIN quotes q ON q.id = l.quote_id WHERE q.id = $1`, [Q]);
    return [l.status, l.link, l.quote, l.line];
  };
  await no('Too far');
  const first = await told(Q, 'declined');
  same([first.length, first.map((n) => n.body)], [6, Array(6).fill('Garden party · "Too far"')], 'a no is told to the six admins');
  await q(`UPDATE notifications SET read = true WHERE user_id = $1`, [ADMINS[1]]);
  await q(`DELETE FROM notifications WHERE user_id = $1 AND data ->> 'quote_id' = $2`, [ADMINS[2], Q]);
  for (let i = 1; i <= 4; i++) await no(`Reason ${i}`);
  await no('We found another band');
  const n = await q(`SELECT user_id, title, body, read, data ->> 'reason' AS reason FROM notifications WHERE data ->> 'quote_id' = $1 AND type::text = 'quote_declined' ORDER BY user_id`, [Q]);
  same([n.length, [...new Set(n.map((x) => x.body))], [...new Set(n.map((x) => x.reason))]], [5, ['Garden party · "We found another band"'], ['We found another band']], 'five more reasons: no new notice; the ones still there say the last reason, the one deleted stays deleted');
  same([n.find((x) => x.user_id === ADMINS[1])?.read, n.find((x) => x.user_id === ADMINS[1])?.title], [true, first[1].title], 'one already read stays read, in its language');
  same(await kept(), ['declined', 'We found another band', 'We found another band', ['We found another band']], 'the reason is saved on the link and the quote, and the timeline has one line');
  await no(null);
  await no('  ');
  same([(await kept())[1], (await told(Q, 'declined')).length], ['We found another band', 5], 'tapped again with no reason: nothing changes');

  // A new version, declined with the very same words.
  await db.exec(`UPDATE quote_links SET version = 2, version_at = now() WHERE quote_id = '${Q}'`);
  same([(await no('We found another band')).v?.stale, (await told(Q, 'declined')).length], [true, 5], 'the page of the version before: nothing');
  await no('We found another band', 2);
  same([(await told(Q, 'declined')).length, (await kept())[3].length], [11, 2], 'a new version declined, also with the same words: told as the first time');
  await no('Too late', 2);
  const all = (await told(Q, 'declined')).map((x) => x.body);
  same([all.length, all.filter((b) => b.includes('Too late')).length, await kept()], [11, 6, ['declined', 'Too late', 'Too late', ['We found another band', 'Too late']]], 'another reason: only this version’s notice and line change');

  // A question opens it again, so the next no is news; 20 questions an hour at most.
  const ask = async (t) => (await as('anon', null, `SELECT bw_quote_link_message($1, $2) AS v`, [token, t]))[0];
  await ask('And on Sunday?');
  await no('No, thanks', 2);
  same((await told(Q, 'declined')).length, 17, 'a question, then a no: told');
  const refused = [];
  for (let i = 0; i < 24; i++) refused.push(!!(await ask(`Question ${i}`)).error);
  same([refused.filter((x) => !x).length, (await told(Q, 'message')).length], [19, 120], 'questions: each is told, twenty an hour and no more');
  for (let i = 0; i < 5; i++) await as('anon', null, `SELECT bw_quote_link_seen($1)`, [token]);
  same((await told(Q, 'viewed')).length, 6, 'opened five times: told once');

  // No name on the event, and a no an admin recorded by hand.
  const b = await quote({ title: null });
  await accept(b.token, { action: 'decline', name: null });
  await accept(b.token, { action: 'decline', name: null, reason: 'Too loud' });
  same((await told(b.Q, 'declined')).map((x) => x.body), ['Quote', 'Preventivo', 'Presupuesto', 'Devis', 'Angebot', 'Orçamento'].map((w) => `${w} · "Too loud"`), 'the reason given later, with no event name: in the six languages');
  const c = await quote({ title: 'Loft night' });
  await as('authenticated', ADMINS[0], `SELECT bw_quote_link_set_outcome($1, 'declined', 'Said on the phone')`, [c.Q]);
  await accept(c.token, { action: 'decline', name: null });
  same((await told(c.Q, 'declined')).length, 0, 'a no an admin had recorded, and the client taps no with no words: nothing to tell');
  await accept(c.token, { action: 'decline', name: null, reason: 'Budget' });
  const said = await told(c.Q, 'declined');
  same([said.length, said[0]?.title, said[0]?.body, said[0]?.type, said[0]?.data.reason], [6, 'Emma Carter declined the quote', 'Loft night · "Budget"', 'quote_declined', 'Budget'], 'the client’s own words on it: the admins are told, as of any no');
  await accept(c.token, { action: 'decline', name: null, reason: 'Budget cut' });
  same([(await told(c.Q, 'declined')).map((x) => x.body), (await q(`SELECT body FROM quote_activity WHERE quote_id = $1 AND kind = 'declined' ORDER BY created_at`, [c.Q])).map((r) => r.body)], [Array(6).fill('Loft night · "Budget cut"'), ['Said on the phone', 'Budget cut']], 'once: another reason corrects it, and the timeline has the admin’s line and the client’s');

  // Still talking: an admin put the quote back by hand, the page says declined.
  for (const status of ['negotiating', 'accepted', 'declined']) {
    const d = await quote({ title: 'Roof party' });
    await accept(d.token, { action: 'decline', name: null, reason: 'Too far' });
    await db.exec(`SET session_replication_role = replica; UPDATE quotes SET status = '${status}' WHERE id = '${d.Q}'; SET session_replication_role = origin`);
    await accept(d.token, { action: 'decline', name: null, reason: 'Too late' });
    same(await one(`SELECT q.status::text AS status, q.rejection_reason AS quote, l.decline_reason AS link FROM quotes q JOIN quote_links l ON l.quote_id = q.id WHERE q.id = $1`, [d.Q]),
      { status, quote: status === 'declined' ? 'Too late' : 'Too far', link: 'Too late' }, `a quote set to ${status} by hand, and another reason from the page: it stays ${status}`);
  }
  ok(/permission denied/.test((await as('anon', null, `SELECT bw_quote_no_again($1, 'x')`, [Q]))[0]?.error ?? ''), 'the client can’t call it on its own');
}

// ── 9. the deposit is what an admin said it was ────────────────────────────
{
  const { Q, G, token } = await quote({ title: 'Winter ball' });
  const snap = JSON.stringify({ title: 'Winter ball', date: SAT, start: '19:00', end: '23:00', total: 900, totalLabel: '$900.00', currency: 'USD', deposit: { percent: 30, amount: 800, dueDate: null } });
  await db.exec(`SET session_replication_role = replica`);
  await q(`UPDATE quotes SET status = 'accepted', total = 900, deposit_required = true, deposit_amount = 800 WHERE id = $1`, [Q]);
  await q(`UPDATE quote_links SET status = 'accepted', responded_at = now(), accepted_version = 1, accepted_snapshot = $2, snapshot = $2, deposit_received_amount = 800, deposit_received_currency = 'USD' WHERE quote_id = $1`, [Q, snap]);
  await q(`UPDATE events SET status = 'confirmed', fee = 900, currency = 'USD', deposit_paid = true, deposit_amount = 800, payment_status = 'partial' WHERE id = $1`, [G]);
  await db.exec(`SET session_replication_role = origin`);
  const page = async () => (await as('anon', null, `SELECT bw_quote_link_view($1) AS v`, [token]))[0].v.deposit_paid_amount;
  const send = async (deposit, total = 900, basis = null) => {
    const amount = Math.max(0, total - deposit);
    const l = await one(`SELECT version, accepted_version, status, token, coalesce(balance_version, 0) AS balance_version, balance_paid_at IS NOT NULL AS paid FROM quote_links WHERE quote_id = $1`, [Q]);
    const b = { v: 1, currency: 'USD', total, received: deposit ? [{ label: 'Deposit received', amount: deposit }] : [], other: 0, amount, amountLabel: `$${amount}`, dueDate: '2099-06-01', reference: 'Q-1 · Balance', bank: null, stripeUrl: null, cash: 'Cash on the day', note: null };
    const r = (await as('authenticated', ADMINS[0], `SELECT bw_quote_balance_publish_checked($1, $2::jsonb, $3::jsonb, $4::jsonb) AS v`, [Q, JSON.stringify(b), JSON.stringify({ ...l, ...(basis ? { basis } : {}) }), JSON.stringify({ kind: 'sent', channel: 'copy' })]))[0];
    return r.error ?? 'sent';
  };
  const gig = (set) => q(`UPDATE events SET ${set} WHERE id = $1`, [G]);
  same([await page(), await send(800)], [800, 'sent'], 'a deposit of $800 on $900: the page says it, the balance of $100 goes');
  await gig('fee = 500');
  await gig('kept_amount = 500');
  await gig('fee = 900');
  same((await one(`SELECT kept_amount::float AS kept, deposit_amount::float AS deposit FROM events WHERE id = $1`, [G])), { kept: 500, deposit: 800 }, 'the price put to $500, the client had paid $500, the price back to $900: the answer stays');
  same(await send(500), 'sent', 'the balance of $400 goes: $500 received, as the admin said');
  ok(/BW_QUOTE_CHANGED/.test(await send(800)), 'one worked out on the $800 is refused');
  ok(/BW_QUOTE_CHANGED/.test(await send(500, 850)), 'and so is another total');
  same([await page(), await send(500, 900, 'gig')], [500, 'sent'], 'the client’s page says $500 received; on the gig’s fee too');
  await gig('kept_amount = 0');
  same([await send(0), await page()], ['sent', 0], 'nothing had come in: all of it is asked');
  await gig('kept_amount = 500');
  await gig(`payment_status = 'paid'`);
  await gig('paid_amount = 900, kept_amount = 900');
  same([await page(), /marked paid meanwhile/.test(await send(500))], [800, true], 'marked paid, all of the $900 in: never more than the deposit recorded, and nothing more is asked');
  await gig('paid_later_amount = 400');
  same(await page(), 500, 'and with the $400 on record as what came after: the deposit was $500, as in Money');
  await gig('kept_amount = NULL');
  same(await page(), 500, 'the same with no answer left on the gig: the day after the rest came in, nothing is to be answered');
  await gig('paid_later_amount = NULL');
  same(await page(), 800, 'and with neither: the deposit as recorded');
  // The price $500, "the client paid $500", and then the gig is marked paid with no balance sent.
  await gig(`payment_status = 'partial', fee = 500`);
  await gig('kept_amount = 500');
  await gig(`payment_status = 'paid'`);
  await gig('paid_amount = 500, kept_amount = 500');
  same(await page(), 500, 'marked paid at $500: the page still says $500, as Money does');
  await gig(`payment_status = 'partial', fee = 900`);
  await gig('kept_amount = 500');
  await db.exec(`SET session_replication_role = replica; UPDATE events SET status = 'cancelled' WHERE id = '${G}'; SET session_replication_role = origin`);
  same(await page(), 800, 'called off, what was kept is another thing: the page says what had come in, as before');
}

// ── 10. twice, the check, the rights, the undo ──────────────────────────────
const mine = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
same(schemaDiff(mine, await schemaOf(db)), [], 'run twice: the same');
const check = async () => q(readFileSync(`${REPO}/supabase/checks/342_client_wants_to_accept.sql`, 'utf8'));
const rows = await check();
ok(rows.length === 9 && rows.every((r) => r.ok === true), `its check: every row true (${rows.filter((r) => !r.ok).map((r) => r.what)})`);
// 338's columns are read in here: its undo waits for this one's.
const undo338 = undoOf(`${REPO}/supabase/migrations/338_paid_amount.sql`);
const refused338 = await db.exec(undo338).then(() => 'done', (e) => e.message);
await db.exec('ROLLBACK');
ok(/take 342 off first/.test(refused338), `338 taken off with 342 still on: refused (${refused338})`);
same(schemaDiff(mine, await schemaOf(db)), [], 'and nothing of it is gone');
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
// The undo gives no rights back to a visitor.
same(await q(`SELECT 1 FROM unnest($1::text[]) f WHERE has_function_privilege('anon', 'public.' || f, 'EXECUTE')`, [OPEN]), [], 'the undo leaves the four closed');
for (const f of OPEN) await db.exec(`GRANT EXECUTE ON FUNCTION public.${f} TO anon, authenticated`);
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo, run twice, leaves the database of before (${left.join('; ')})`);
await db.exec(readFileSync(MIG, 'utf8'));
same([(await check()).every((r) => r.ok === true), schemaDiff(mine, await schemaOf(db))], [true, []], 'undone and done again: as it was');
await db.exec(readFileSync(`${REPO}/supabase/migrations/266_quote_page_date_1218.sql`, 'utf8'));
same((await check()).every((r) => r.ok === true), false, '266 run again alone: the check says so');
await db.exec(readFileSync(MIG, 'utf8'));
same((await check()).every((r) => r.ok === true), true, 'and 342 after it puts it right');
{
  const f264 = readFileSync(`${REPO}/supabase/migrations/264_quotes_privacy_audit_1217.sql`, 'utf8');
  await db.exec(f264.slice(f264.indexOf('-- 9. Codex r7 #3 #5'), f264.indexOf('-- end of 9.')));
  same((await check()).filter((r) => r.ok !== true).length, 1, '264’s balance written back alone: the check says so');
  await db.exec(readFileSync(MIG, 'utf8'));
  same((await check()).every((r) => r.ok === true), true, 'and 342 after it puts it right');
}
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
