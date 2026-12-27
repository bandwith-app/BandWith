// Migration 343: a phone behind the times writes "sent" (1.1.0's and 2.0's sendQuote, as it is) over a quote that
// moved on. On the whole real schema. Checks:
//   1. over a client's yes, over sent, opened, in question, declined, expired, archived: no error, the status and the
//      send date stay, the row comes back as it is;
//   2. what must still work: a draft marked sent, and its Undo; a quote with no status; the client link's "sent" and
//      "send failed"; a yes recorded by the band and undone; "Revert to quote"; an edit after sending, plain and with
//      the lineup; another status written by the app; a write by the server;
//   3. twice, the check, the rights, the undo.
// Failing first: with /dev/null as 343 the lines of 1 fail.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node quote_sent_over_answer.pglite.mjs <repo> [migration]
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/343_quote_sent_over_answer.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => ok(JSON.stringify(is) === JSON.stringify(want), JSON.stringify(is) === JSON.stringify(want) ? msg : `${msg}: ${JSON.stringify(is)}, not ${JSON.stringify(want)}`);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '342' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role`);
// Supabase's own default for a table in public: RLS decides.
await db.exec(`GRANT SELECT, INSERT, UPDATE ON quotes TO authenticated, service_role; GRANT SELECT ON quote_musicians TO authenticated`);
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
const [ADMIN, BAND] = [id(1), id(11)];
await q(`INSERT INTO auth.users (id, email) VALUES ($1, 'admin@example.com')`, [ADMIN]);
await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, 'Alex Rivera', 'admin@example.com') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [ADMIN]);
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ADMIN]);
await db.exec(`SET session_replication_role = replica`);
await q(`DELETE FROM band_members WHERE band_id = $1`, [BAND]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin')`, [BAND, ADMIN]);
await db.exec(`SET session_replication_role = origin`);

const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));

const SENT_AT = '2026-06-01T15:00:00.000Z';
let next = 100;
/** A quote as it is in the database, with its page. */
const quote = async (status, { sentAt = SENT_AT, link = null } = {}) => {
  const Q = id(next++);
  await db.exec(`SET session_replication_role = replica`);
  await q(`INSERT INTO quotes (id, band_id, client_name, event_name, status, sent_at, total, subtotal, base_fee, net_amount, deposit_required, vat_exempt, currency, created_by, quote_number)
           VALUES ($1, $2, 'Emma Carter', 'Carter wedding', $3, $4, 2400, 2400, 2400, 2400, false, true, 'USD', $5, $6)`, [Q, BAND, status, status === 'draft' || status === null ? null : sentAt, ADMIN, `Q-${next}`]);
  if (link) {
    await q(`INSERT INTO quote_links (quote_id, band_id, token, status, version, sent_at, snapshot) VALUES ($1, $2, $3, $4, 1, $5, '{"title": "Carter wedding", "total": 2400}')`,
      [Q, BAND, Q.replace(/-/g, '').padEnd(64, 'a'), link, link === 'draft' ? null : sentAt]);
  }
  await db.exec(`SET session_replication_role = origin`);
  return Q;
};
const row = (Q) => one(`SELECT status, to_char(sent_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS sent_at FROM quotes WHERE id = $1`, [Q]);
const state = async (Q) => { const r = await row(Q); return [r.status, r.sent_at]; };
// What supabase-js sends for 1.1.0's sendQuote: .update({status, sent_at}).eq('id').select().single()
const send = async (Q, at = new Date().toISOString(), role = 'authenticated') =>
  (await as(role, role === 'authenticated' ? ADMIN : null, `UPDATE public.quotes SET status = $2, sent_at = $3 WHERE id = $1 RETURNING *`, [Q, 'sent', at]))[0];
const rpc = async (sql, args) => (await as('authenticated', ADMIN, sql, args))[0];

// ── 1. a phone behind the times ─────────────────────────────────────────────
for (const status of ['accepted', 'sent', 'viewed', 'negotiating', 'declined', 'expired', 'archived']) {
  const Q = await quote(status);
  const r = await send(Q);
  same([r?.error, r?.status], [undefined, status], `over ${status}: no error, the row comes back as it is`);
  same(await state(Q), [status, SENT_AT], `over ${status}: the status and the send date stay`);
}
{
  const Q = await quote('accepted', { sentAt: null });
  await send(Q);
  same(await state(Q), ['accepted', null], 'accepted and never marked sent: no send date appears');
}
{
  // The client says yes on their page; then the phone that still shows a draft marks it sent.
  const Q = await quote('sent', { link: 'sent' });
  const yes = (await as('anon', null, `SELECT bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, 1, NULL) AS v`, [Q.replace(/-/g, '').padEnd(64, 'a')]))[0];
  same([yes.error, yes.v?.status], [undefined, 'accepted'], 'the client accepts on their page');
  await send(Q);
  same((await row(Q)).status, 'accepted', 'their yes is still there after the old phone’s "sent"');
}

// ── 2. what must still work ─────────────────────────────────────────────────
{
  const Q = await quote('draft');
  const at = '2026-07-02T10:00:00.000Z';
  const r = await send(Q, at);
  same([r?.error, ...(await state(Q))], [undefined, 'sent', at], 'a draft marked sent');
  const undone = await rpc(`UPDATE quotes SET status = 'draft', sent_at = NULL WHERE id = $1 AND status = 'sent' AND sent_at = $2 RETURNING status`, [Q, at]);
  same([undone?.status, ...(await state(Q))], ['draft', 'draft', null], 'and its Undo');
  await send(Q, at);
  same((await row(Q)).status, 'sent', 'and sent again after it');
}
{
  const Q = await quote(null);
  await send(Q);
  same((await row(Q)).status, 'sent', 'a quote with no status counts as a draft');
}
{
  const Q = await quote('draft', { link: 'draft' });
  const r = await rpc(`SELECT bw_quote_link_mark_sent($1, 'sent', 'share', NULL, NULL) AS s`, [Q]);
  same([r.error, (await row(Q)).status], [undefined, 'sent'], 'the client link marks it sent');
}
{
  const R = await quote('sent', { link: 'sent' });
  const marked = await rpc(`SELECT bw_quote_mark_outcome($1, 'accepted') AS v`, [R]);
  same([marked.error, (await row(R)).status], [undefined, 'accepted'], 'the band records a yes');
  const undone = await rpc(`SELECT bw_quote_outcome_undo($1, $2) AS v`, [R, marked.v?.undo]);
  same([undone.error, ...(await state(R))], [undefined, 'sent', SENT_AT], 'recorded by mistake and undone: sent again');
}
{
  const Q = await quote('accepted');
  const E = id(next++);
  await db.exec(`SET session_replication_role = replica`);
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, created_by, quote_id) VALUES ($1, $2, 'Wedding', 'gig', 'confirmed', current_date + 40, current_date + 40, $3, $4)`, [E, BAND, ADMIN, Q]);
  await q(`UPDATE quotes SET converted_to_event_id = $2, accepted_at = now(), responded_at = now(), response_type = 'accepted' WHERE id = $1`, [Q, E]);
  await db.exec(`SET session_replication_role = origin`);
  const r = await rpc(`SELECT bw_event_revert_to_quote($1) AS v`, [E]);
  same([r.error, ...(await state(Q))], [undefined, 'sent', SENT_AT], '"Revert to quote" on a gig: the accepted quote is sent again');
}
{
  const Q = await quote('sent');
  const r = await rpc(`UPDATE quotes SET base_fee = 2600, client_notes = 'Ceremony at 5' WHERE id = $1 RETURNING status, base_fee`, [Q]);
  same([r.error, r.status, Number(r.base_fee)], [undefined, 'sent', 2600], 'an edit after sending');
  const l = await rpc(`SELECT bw_quote_save_with_lineup($1, '{"base_fee": 2700}', '[]', NULL) AS v`, [Q]);
  same([l.error, l.v?.quote?.status, Number(l.v?.quote?.base_fee)], [undefined, 'sent', 2700], 'and with its lineup (185, as the caller)');
}
{
  const Q = await quote('sent');
  for (const s of ['viewed', 'accepted', 'declined', 'draft']) {
    await rpc(`UPDATE quotes SET status = $2 WHERE id = $1`, [Q, s]);
    same((await row(Q)).status, s, `the app writes ${s}: as written`);
  }
  const R = await quote('accepted');
  await send(R, '2026-08-01T10:00:00.000Z', 'service_role');
  same(await state(R), ['sent', '2026-08-01T10:00:00.000Z'], 'a write by the server is not held back');
}

// ── 3. twice, the check, the rights, the undo ───────────────────────────────
if (MIG !== '/dev/null') {
  await db.exec(readFileSync(MIG, 'utf8'));
  ok(true, 'run twice');
  const checks = await q(readFileSync(`${REPO}/supabase/checks/343_quote_sent_over_answer.sql`, 'utf8'));
  ok(checks.length === 4 && checks.every((c) => c.ok === true), `its check: ${checks.filter((c) => c.ok !== true).map((c) => c.what).join('; ') || 'all true'}`);
  await db.exec(undoOf(MIG));
  same(schemaDiff(before, await schemaOf(db)), [], 'undone: the schema as before');
  const Q = await quote('accepted');
  await send(Q);
  same((await row(Q)).status, 'sent', 'and without it the old write goes in (what 343 is for)');
}
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
