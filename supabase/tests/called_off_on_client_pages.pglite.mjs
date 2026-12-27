// Migration 344: the client's quote page, the rider and the contract say that the gig was called off. On the whole
// real schema. Checks:
//   1. an accepted quote: `called_off` is null while the gig is on, says what had been paid once it is off (nothing,
//      the deposit, less than the deposit, no amount, all of it), and goes away when the gig is back on;
//   2. a quote not accepted, a deleted gig: as before;
//   3. the rider and the contract: true or false, with and without a gig;
//   4. every other key of the three answers is what it was, for anon too, and opening them writes what it wrote;
//   5. twice, the check, the rights, the undo, over a body without 342, without 338's columns, and the lines not found.
// Failing first: with /dev/null as 344 the lines of 1 and 3 fail.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node called_off_on_client_pages.pglite.mjs <repo> [migration]
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/344_called_off_on_client_pages.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => ok(JSON.stringify(is) === JSON.stringify(want), JSON.stringify(is) === JSON.stringify(want) ? msg : `${msg}: ${JSON.stringify(is)}, not ${JSON.stringify(want)}`);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '343' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const quietly = async (sql, args) => { await db.exec(`SET session_replication_role = replica`); try { return await q(sql, args); } finally { await db.exec(`SET session_replication_role = origin`); } };
const anon = async (sql, args) => {
  await db.exec(`BEGIN; SET LOCAL ROLE anon`);
  try { const r = await db.query(sql, args); await db.exec('COMMIT'); return r.rows[0].v; } catch (e) { await db.exec('ROLLBACK'); return { error: e.message }; }
};
const page = (token) => anon(`SELECT bw_quote_link_view($1) AS v`, [token]);
const rider = (token) => anon(`SELECT bw_rider_view($1) AS v`, [token]);
const contract = (token) => anon(`SELECT bw_contract_view($1) AS v`, [token]);
const [ADMIN, BAND] = [id(1), id(11)];
await q(`INSERT INTO auth.users (id, email) VALUES ($1, 'admin@example.com')`, [ADMIN]);
await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, 'Alex Rivera', 'admin@example.com') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [ADMIN]);
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ADMIN]);

let next = 100;
/** An accepted quote with its gig and its page. */
const booked = async ({ link = {}, gig = {}, status = 'accepted' } = {}) => {
  const [Q, G] = [id(next++), id(next++)];
  const token = Q.replace(/-/g, '').padEnd(64, 'a');
  const snap = JSON.stringify({ title: 'Carter wedding', date: '2030-06-12', total: 2400, currency: 'USD', deposit: { percent: 30, amount: 720 }, pay: { bank: null, stripeUrl: 'https://buy.stripe.com/test', reference: 'Q-1' } });
  await quietly(`INSERT INTO quotes (id, band_id, client_name, event_name, status, sent_at, total, subtotal, base_fee, net_amount, deposit_required, vat_exempt, currency, created_by, quote_number)
           VALUES ($1, $2, 'Emma Carter', 'Carter wedding', $4, now(), 2400, 2400, 2400, 2400, true, true, 'USD', $3, $5)`, [Q, BAND, ADMIN, status, `Q-${next}`]);
  await quietly(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, created_by, quote_id, fee) VALUES ($1, $2, 'Carter wedding', 'gig', 'confirmed', '2030-06-12', '2030-06-12', $3, $4, 2400)`, [G, BAND, ADMIN, Q]);
  const yes = status === 'accepted';
  await quietly(`INSERT INTO quote_links (quote_id, band_id, token, status, version, sent_at, snapshot, accepted_snapshot, accepted_version, accepted_name, responded_at) VALUES ($1, $2, $3, $4, 1, now(), $5::jsonb, $6::jsonb, $7, $8, $9)`,
    [Q, BAND, token, status, snap, yes ? snap : null, yes ? 1 : null, yes ? 'Emma Carter' : null, yes ? new Date().toISOString() : null]);
  const b = { Q, G, token };
  await set(b, { link, gig });
  return b;
};
const set = async ({ Q, G }, { link = {}, gig = {} }) => {
  for (const [table, key, at, v] of [['quote_links', 'quote_id', Q, link], ['events', 'id', G, gig]]) {
    for (const [col, x] of Object.entries(v)) await quietly(`UPDATE ${table} SET ${col} = $2 WHERE ${key} = $1`, [at, x]);
  }
};
const off = (b, status = 'cancelled') => set(b, { gig: { status } });
const DEPOSIT = { link: { deposit_received_amount: 720, deposit_received_currency: 'USD' }, gig: { deposit_paid: true, deposit_amount: 720, payment_status: 'partial' } };
const BALANCE = { v: 1, currency: 'USD', total: 2400, received: [{ label: 'Deposit received', amount: 720 }], amount: 1680, amountLabel: '$1,680.00', dueDate: null, reference: 'Q-1', bank: null, stripeUrl: null, cash: null, note: null };
const PAID_AT = '2030-01-05T15:00:00+00:00';

const shapes = async () => {
  const list = [];
  for (const b of samples) list.push(await page(b.token));
  for (const t of papers) list.push(await rider(t), await contract(t));
  return list;
};
const without = (v) => { if (!v || typeof v !== 'object') return v; const { called_off: _, ...rest } = v; return rest; };

// What is there before 344, on and off, to be compared after it.
const RIDER = 'b'.repeat(64);
const PAPER = 'c'.repeat(64);
const LOOSE = 'd'.repeat(64);
const [GIG] = [id(50)];
await quietly(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, created_by) VALUES ($1, $2, 'Pier party', 'gig', 'confirmed', '2030-07-01', '2030-07-01', $3)`, [GIG, BAND, ADMIN]);
await quietly(`INSERT INTO contracts (id, band_id, event_id, type, title, version, view_token, status, viewed_at) VALUES ($1, $2, $3, 'rider', 'Rider', 1, $4, 'viewed', now())`, [id(60), BAND, GIG, RIDER]);
await quietly(`INSERT INTO contracts (id, band_id, event_id, type, title, version, view_token, status, sent_at, content) VALUES ($1, $2, $3, 'contract', 'Contract', 1, $4, 'sent', now(), 'Terms')`, [id(61), BAND, GIG, PAPER]);
await quietly(`INSERT INTO contracts (id, band_id, type, title, version, view_token, status, sent_at, content) VALUES ($1, $2, 'contract', 'Loose contract', 1, $3, 'sent', now(), 'Terms')`, [id(62), BAND, LOOSE]);
const papers = [RIDER, PAPER, LOOSE];
await contract(PAPER);
await contract(LOOSE);
const samples = [await booked(), await booked(DEPOSIT), await booked({ link: { ...DEPOSIT.link, balance_sent: BALANCE, balance_sent_at: PAID_AT }, gig: DEPOSIT.gig }), await booked({ status: 'sent' }), await booked(DEPOSIT), await booked({ status: 'sent' })];
await off(samples[4]);
await off(samples[5]);
const before = await schemaOf(db);
const rightsOf = () => q(`SELECT p.proname, p.proacl::text AS acl, p.prosecdef, p.proconfig::text AS conf, p.provolatile FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_quote_link_view', 'bw_rider_view', 'bw_contract_view') ORDER BY 1`);
const rights = await rightsOf();
const was = await shapes();
await db.exec(readFileSync(MIG, 'utf8'));

// ── 1. an accepted quote ────────────────────────────────────────────────────
const calledOff = async (b) => { const v = await page(b.token); return v?.error ?? v?.called_off; };
{
  const b = await booked();
  same((await page(b.token)).called_off, MIG === '/dev/null' ? undefined : null, 'the gig is on: nothing said');
  await off(b);
  same(await calledOff(b), { paid: null, deposit: null, paid_at: null }, 'called off, nothing paid');
  await off(b, 'canceled');
  same(await calledOff(b), { paid: null, deposit: null, paid_at: null }, 'with the other spelling too');
  await off(b, 'confirmed');
  same((await page(b.token)).called_off ?? null, null, 'the gig back on: it goes away');
}
{
  const b = await booked(DEPOSIT);
  await off(b);
  const v = await page(b.token);
  same([v.called_off, v.deposit_paid, v.quote.pay ?? null], [{ paid: null, deposit: 720, paid_at: null }, true, null], 'the deposit received stays said, and how to pay is not there');
}
{
  // Put off as the app does (gigStatus.ts, keepSaid): $300 had come in of the $720, and the band keeps $100 of it.
  const b = await booked(DEPOSIT);
  await set(b, { gig: { kept_amount: 300 } });
  same((await page(b.token)).deposit_paid_amount, 300, 'an admin said that $300 of the deposit came in: the page says $300 (342)');
  await off(b);
  await set(b, { gig: { kept_amount: 100, internal_notes: 'Ask Sam about the van\nCame in of the deposit: 300, kept said' } });
  const v = await page(b.token);
  same(v.called_off?.deposit, 300, 'called off: it goes on saying $300, not the deposit asked, nor what the band kept');
  ok(!JSON.stringify(v).includes('100'), 'what the band kept is nowhere');
  await set(b, { gig: { kept_amount: 500 } });
  same((await calledOff(b))?.deposit, 720, 'a line older than the answer doesn’t count (as in the app)');
  ok(readFileSync(`${REPO}/src/lib/paidAmount.ts`, 'utf8').includes(`const CAME_IN = 'Came in of the deposit: ';`), 'the line is the one the app writes');
}
{
  const b = await booked({ gig: { deposit_paid: true, deposit_amount: 720 } });
  await off(b);
  same([(await calledOff(b))?.deposit, (await page(b.token)).deposit_paid], [null, true], 'a deposit with no amount recorded: no amount');
}
{
  const b = await booked({ link: { ...DEPOSIT.link, balance_sent: BALANCE, balance_sent_at: PAID_AT, balance_paid_at: PAID_AT }, gig: { ...DEPOSIT.gig, payment_status: 'paid', paid_amount: 2400 } });
  same((await page(b.token)).balance_paid, true, 'paid in full, the gig on');
  await off(b);
  const v = await page(b.token);
  same([v.called_off, v.balance], [{ paid: 2400, deposit: 720, paid_at: PAID_AT }, null], 'called off: the whole sum and its day are still there, the balance is not');
  await set(b, { gig: { paid_amount: 2400, paid_later_amount: 2100 } });
  same((await calledOff(b))?.deposit, 300, 'paid, with a part that came later: the deposit is what came before it (342’s sum)');
}
{
  const b = await booked({ link: { ...DEPOSIT.link, balance_sent: BALANCE, balance_sent_at: PAID_AT }, gig: DEPOSIT.gig });
  await off(b);
  same(await calledOff(b), { paid: null, deposit: 720, paid_at: null }, 'a balance sent and not paid: only the deposit');
}

// ── 2. as before ────────────────────────────────────────────────────────────
{
  const b = await booked({ status: 'sent' });
  await off(b);
  const v = await page(b.token);
  same([v.unavailable, v.called_off ?? null], [true, null], 'not accepted: "unavailable", as before');
  const d = await booked(DEPOSIT);
  await quietly(`DELETE FROM events WHERE id = $1`, [d.G]);
  same((await page(d.token)).called_off ?? null, null, 'a gig deleted isn’t called off');
}

// ── 3. the rider and the contract ───────────────────────────────────────────
if (MIG !== '/dev/null') same([(await rider(RIDER)).called_off, (await contract(PAPER)).called_off, (await contract(LOOSE)).called_off], [false, false, false], 'on, or with no gig: false');

// ── 4. everything else as it was ────────────────────────────────────────────
same((await shapes()).map(without), was.map(without), 'every other key of the three pages, as before');
await quietly(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [GIG]);
{
  const row = () => one(`SELECT jsonb_agg(to_jsonb(c) - 'updated_at' ORDER BY id) AS r FROM contracts c`);
  const at = await row();
  same([(await rider(RIDER)).called_off, (await contract(PAPER)).called_off, (await contract(LOOSE)).called_off], [true, true, false], 'their gig called off: true, and only theirs');
  same(await row(), at, 'opening them writes no more than it did (the rider touches updated_at, as before)');
}
await quietly(`UPDATE events SET status = 'confirmed' WHERE id = $1`, [GIG]);

// ── 5. twice, the check, the rights, the undo ───────────────────────────────
if (MIG !== '/dev/null') {
  const text = readFileSync(MIG, 'utf8');
  const now = await schemaOf(db);
  await db.exec(text);
  same(schemaDiff(now, await schemaOf(db)), [], 'run twice: the same');
  same(await rightsOf(), rights, 'the three functions: same owner’s rights, same callers');
  const checks = await q(readFileSync(`${REPO}/supabase/checks/344_called_off_on_client_pages.sql`, 'utf8'));
  ok(checks.length === 5 && checks.every((c) => c.ok === true), `its check: ${checks.filter((c) => c.ok !== true).map((c) => c.what).join('; ') || 'all true'}`);
  const undo = undoOf(MIG);
  await db.exec(undo);
  same(schemaDiff(before, await schemaOf(db)), [], 'undone: the schema as before');
  same(await shapes(), was, 'and the pages as before');
  await db.exec(undo);
  ok(true, 'undone twice');
  // 187 run again (342's line and this one are gone), then 344 before 342.
  const body = readFileSync(`${REPO}/supabase/migrations/187_quote_page_lock_balance_sent.sql`, 'utf8').match(/CREATE OR REPLACE FUNCTION public\.bw_quote_link_view\(p_token text\)[\s\S]*?\n\$\$;/)[0];
  await db.exec(body);
  await db.exec(text);
  const b = await booked(DEPOSIT);
  await off(b);
  same((await calledOff(b))?.deposit, 720, 'over 187’s own body, without 342’s line: it goes in');
  await db.exec(readFileSync(`${REPO}/supabase/migrations/342_client_wants_to_accept.sql`, 'utf8'));
  const both = await q(readFileSync(`${REPO}/supabase/checks/344_called_off_on_client_pages.sql`, 'utf8'));
  ok(both.every((c) => c.ok === true), '342 after it: both lines are there');
  // 338 taken off: its columns go, the page still opens.
  await db.exec(`BEGIN; ALTER TABLE events DISABLE TRIGGER USER; ALTER TABLE events DROP COLUMN kept_amount CASCADE, DROP COLUMN paid_amount CASCADE, DROP COLUMN paid_later_amount CASCADE`);
  await db.exec(body);
  await db.exec(text.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''));
  same((await one(`SELECT bw_quote_link_view($1) AS v`, [b.token])).v.called_off?.deposit, 720, 'without 338’s columns the page still opens');
  await db.exec(`ROLLBACK`);
  await db.exec(undo);
  await db.exec(body.replace("'deposit_paid_currency', CASE", "'deposit_paid_currency',  CASE"));
  const e = await db.exec(text).then(() => null, (x) => x.message);
  await db.exec(`ROLLBACK`).catch(() => {});
  ok(/344: public\.bw_quote_link_view\(text\) is not as/.test(e ?? ''), `a body it doesn't know: it stops (${e})`);
}
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
