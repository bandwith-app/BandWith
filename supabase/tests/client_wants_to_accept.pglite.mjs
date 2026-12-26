// Migration 342: a client who says yes to a quote whose gig got another date or time. On the whole real schema. Checks:
//   1. the page refuses as before (stale, nothing written) and the band's admins, and nobody else, get one notice,
//      each in their language, that opens the quote; its push is on its way;
//   2. tapping again, from two pages too, tells nothing more; another state of the gig does, once; the gig back in
//      line: accepted, with the usual notice;
//   3. nothing at all for: a page that is only behind, a wrong token, an old version, no name, a decline, an expired quote;
//   4. no price, date or word of the client in it; the closed table; something broken in there never stops the page;
//   5. twice, the check, the rights, the undo.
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
const accept = async (token, { name = 'Emma Carter', version = 1, action = 'accept' } = {}) =>
  (await as('anon', null, `SELECT bw_quote_link_respond($1, $2, $3, NULL, $4, NULL) AS v`, [token, action, name, version]))[0];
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

// ── 5. twice, the check, the rights, the undo ──────────────────────────────
const mine = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
same(schemaDiff(mine, await schemaOf(db)), [], 'run twice: the same');
const check = async () => q(readFileSync(`${REPO}/supabase/checks/342_client_wants_to_accept.sql`, 'utf8'));
const rows = await check();
ok(rows.length === 4 && rows.every((r) => r.ok === true), `its check: every row true (${rows.filter((r) => !r.ok).map((r) => r.what)})`);
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo, run twice, leaves the database of before (${left.join('; ')})`);
await db.exec(readFileSync(MIG, 'utf8'));
same([(await check()).every((r) => r.ok === true), schemaDiff(mine, await schemaOf(db))], [true, []], 'undone and done again: as it was');
await db.exec(readFileSync(`${REPO}/supabase/migrations/266_quote_page_date_1218.sql`, 'utf8'));
same((await check()).every((r) => r.ok === true), false, '266 run again alone: the check says so');
await db.exec(readFileSync(MIG, 'utf8'));
same((await check()).every((r) => r.ok === true), true, 'and 342 after it puts it right');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
