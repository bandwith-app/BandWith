// Migration 338: what the client had paid when a gig was marked paid. On the whole real schema. Checks:
//   1. a 1.1.0 phone's writes: marked paid, then the price changed (its own sheet, 282's function, the row): the
//      amount of before stays; a gig marked paid before 338 too; a change of anything else says nothing;
//   2. the writer says how much: at once, later, with a new price;
//   3. a lower price, no price, not paid any more, paid again;
//   4. another currency: the same number; price and currency together: nothing on record;
//   5. a quote's gig: "Balance paid" and its undo (185);
//   6. a copied gig and the nights of a residency start with nothing;
//   7. who reads it: admins, in the two answers; a member and a visitor nowhere; what older apps read is the same;
//   8. the part that came later, with its day, in the year it came;
//   9. how much was kept of a cancelled gig: with a deposit or paid, not answered, changed, put back on;
//  10. the musician's statement: a fee paid on a cancelled gig is there, one never paid is not;
//  11. twice, the check, the rights, the undo written in 338, 212's days untouched.
// Failing first: with /dev/null as 338 the first line fails.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node paid_amount.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/338_paid_amount.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '337' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT INSERT, UPDATE, DELETE ON events TO authenticated`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, LEO, VISITOR, BAND, QUOTE] = [1, 2, 3, 11, 21].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [] };
  }
};
for (const [u, n] of [[ANA, 'Ana'], [LEO, 'Leo'], [VISITOR, 'Vic']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
for (const [u, role] of [[ANA, 'admin'], [LEO, 'member']]) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [BAND, u, role]);

const same = (is, want, msg) => ok(is === want, is === want ? msg : `${msg}: ${is}, not ${want}`);
let next = 100;
/** A gig as an app makes one. */
const gig = async (more = {}) => {
  const g = id(next++);
  const f = { fee: 600, payment_status: 'pending', currency: 'USD', ...more };
  const r = await as(ANA, `INSERT INTO events (id, band_id, title, event_type, status, event_date, date, venue_name, created_by, fee, payment_status, currency)
    VALUES ($1, $2, 'Rooftop Session', 'gig', 'completed', '2026-03-14', '2026-03-14', 'Westlight', $3, $4, $5, $6)`, [g, BAND, ANA, f.fee, f.payment_status, f.currency]);
  if (r.error) throw new Error(r.error);
  return g;
};
const set = async (g, fields) => {
  const keys = Object.keys(fields);
  const r = await as(ANA, `UPDATE events SET ${keys.map((k, i) => `${k} = $${i + 2}`).join()} WHERE id = $1`, [g, ...Object.values(fields)]);
  if (r.error) throw new Error(r.error);
};
const column = async () => !!(await one(`SELECT 1 FROM information_schema.columns WHERE table_name = 'events' AND column_name = 'paid_amount'`));
const all = async (g) => { const e = await one(`SELECT concat_ws(' ', coalesce(paid_amount::float::text, '-'), coalesce(paid_later_amount::float::text, '-'), coalesce(paid_later_on::text, '-'), coalesce(kept_amount::float::text, '-')) AS v FROM events WHERE id = $1`, [g]); return e.v; };
const paid = async (g) => ((await column()) ? (await one(`SELECT paid_amount::float AS v FROM events WHERE id = $1`, [g])).v : undefined);

// Marked paid before 338: nothing on record.
const [old, oldSame, oldNoFee] = [await gig({ payment_status: 'paid' }), await gig({ payment_status: 'paid' }), await gig({ payment_status: 'paid', fee: null })];
const privateOf = async (uid, g) => (await as(uid, `SELECT private FROM bw_event_private(ARRAY[$1]::uuid[])`, [g])).rows[0]?.private;
const overviewOf = async (uid) => as(uid, `SELECT bw_money_overview($1, '2026-01-01', '2026-12-31') AS r`, [BAND]);
const [wasPrivate, wasGig] = [await privateOf(ANA, old), (await overviewOf(ANA)).rows[0].r.gigs.find((g) => g.id === old)];
const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');
for (let i = 0; i < 2; i++) await db.exec(mig); // twice: same result
const has = await column();
ok(has, 'the gig has its amount');
if (!has) { console.log('\n1 FAILED'); process.exit(1); }

// ── 1. A 1.1.0 phone ────────────────────────────────────────────────────────
ok((await paid(old)) === null, 'a gig marked paid before is not touched');
const a = await gig();
ok((await paid(a)) === null, 'not paid: nothing');
await set(a, { payment_status: 'partial', deposit_paid: true, deposit_amount: 200 });
ok((await paid(a)) === null, 'only the deposit: nothing');
await set(a, { payment_status: 'paid' });
ok((await paid(a)) === 600, `marked paid: its price then (${await paid(a)})`);
await set(a, { title: 'Rooftop Session, late', venue_name: 'The Standard' });
await set(a, { payment_status: 'paid', fee: 600 });
ok((await paid(a)) === 600, 'saved again with the same price: the same');
await set(a, { fee: 700 });
ok((await paid(a)) === 600, `raised by hand on the row: what was paid stays (${await paid(a)})`);
await set(a, { fee: 750 });
ok((await paid(a)) === 600, 'raised again: still that');
await set(old, { fee: 700 });
ok((await paid(old)) === 600, `paid before 338, raised after: the price of before (${await paid(old)})`);
const sheet = await gig({ payment_status: 'paid' });
const saved = await as(ANA, `SELECT bw_save_event_fees($1, gen_random_uuid(), '{"expected_fee": 600, "fee": 700}') AS r`, [sheet]);
ok(saved.rows[0]?.r === 1 && (await paid(sheet)) === 600, `the fee sheet of 1.1.0 (282): what was paid stays (${saved.error ?? await paid(sheet)})`);
await set(oldNoFee, { fee: 700 });
ok((await paid(oldNoFee)) === null, 'marked paid with no price, priced later: nothing on record, so paid in full as today');
await set(oldSame, { title: 'Same price' });
ok((await paid(oldSame)) === null, 'and a change of something else records nothing');

// ── 2. The writer says how much ─────────────────────────────────────────────
await set(a, { paid_amount: 750 });
ok((await paid(a)) === 750, '"it is all paid": the new price');
await set(a, { fee: 800, paid_amount: 780 });
ok((await paid(a)) === 780, 'with a new price in the same save: what it says');
const b = await gig();
await set(b, { payment_status: 'paid', paid_amount: 450 });
ok((await paid(b)) === 450, 'said while marking it paid');
await set(b, { paid_amount: null });
ok((await paid(b)) === null, 'taken back: the price again');
for (const [v, what] of [[-1, 'less than nothing'], ['NaN', 'not a number'], ['Infinity', 'without end']])
  ok(/events_paid_amount_check/.test((await as(ANA, `UPDATE events SET paid_amount = $2 WHERE id = $1`, [b, v])).error ?? ''), `${what} is refused`);
await set(b, { paid_amount: 100.005 });
ok((await paid(b)) === 100.01, 'in cents');

// ── 3. Lower, none, not paid any more ───────────────────────────────────────
const c = await gig({ payment_status: 'paid' });
ok((await paid(c)) === 600, 'made already paid: its price');
await set(c, { fee: 500 });
ok((await paid(c)) === 600, 'a lower price: what was paid stays what was paid');
await set(c, { fee: 0 });
ok((await paid(c)) === 600, 'its price taken off: the same');
await set(c, { status: 'cancelled' });
ok((await paid(c)) === 600, 'cancelled: the same');
await set(c, { fee: 500, payment_status: 'pending' });
ok((await paid(c)) === null, 'not paid any more: nothing');
await set(c, { payment_status: 'paid' });
ok((await paid(c)) === 500, 'paid again: the price of now');

// ── 4. Another currency ─────────────────────────────────────────────────────
await set(c, { currency: 'EUR' });
ok((await paid(c)) === 500, 'only the currency, put right: the same number');
await set(c, { currency: 'eur ', fee: 550 });
ok((await paid(c)) === 500, 'the same currency written otherwise is no change');
await set(c, { currency: 'USD', fee: 650 });
ok((await paid(c)) === null, 'currency and price together: nothing on record');
await set(c, { currency: 'EUR', fee: 700, paid_amount: 640 });
ok((await paid(c)) === 640, 'unless the writer says how much');

// ── 5. A gig made from a quote ──────────────────────────────────────────────
const d = await gig({ payment_status: 'partial' });
await db.exec(`SET session_replication_role = replica`);
await q(`INSERT INTO quotes (id, quote_number, band_id, client_name, status, subtotal, total, currency, converted_to_event_id, created_by) VALUES ($1, 'Q-338', $2, 'Dana Fields', 'accepted', 600, 600, 'USD', $3, $4)`, [QUOTE, BAND, d, ANA]);
await db.exec(`SET session_replication_role = origin`);
const balance = async (yes) => { const r = await as(ANA, `SELECT bw_quote_balance_mark_paid($1, $2) AS r`, [QUOTE, yes]); if (r.error) throw new Error(r.error); };
await balance(true);
ok((await paid(d)) === 600, `"Balance paid" on the quote (${await paid(d)})`);
await set(d, { fee: 700 });
await balance(true);
ok((await paid(d)) === 600, 'said twice, after a new price: nothing more was paid');
await balance(false);
ok((await paid(d)) === null, 'and undone: nothing');

// ── 6. Made again ───────────────────────────────────────────────────────────
ok((await paid(await gig({ fee: 700 }))) === null, 'a copy starts with nothing');
const makers = await q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~* 'insert into (public\\.)?events\\b' AND p.prosrc ~* 'paid_amount'`);
ok(makers.length === 0, `no function that makes gigs names it (${makers.map((m) => m.proname)})`);

// ── 7. Who reads it ─────────────────────────────────────────────────────────
await set(a, { fee: 700, paid_amount: 600 });
const now = await privateOf(ANA, a);
ok(now?.paid_amount === 600 && now?.fee === 700, 'an admin reads it with the gig');
const row = (await overviewOf(ANA)).rows[0].r.gigs.find((g) => g.id === a);
ok(row?.paid_amount === 600 && row?.fee === 700 && row?.payment_status === 'paid', 'and in Money');
ok((await overviewOf(ANA)).rows[0].r.gigs.find((g) => g.id === oldSame)?.paid_amount === null, 'nothing on record: null');
ok((await privateOf(LEO, a)) === undefined, 'a member reads nothing of it');
ok(/Only band admins/.test((await overviewOf(LEO)).error ?? ''), 'nor Money');
for (const col of ['paid_later_amount', 'paid_later_on', 'kept_amount'])
  for (const u of [LEO, ANA]) ok(/permission denied/.test((await as(u, `SELECT ${col} FROM events WHERE id = $1`, [a])).error ?? ''), `${u === LEO ? 'a member' : 'an admin'}: not ${col} from the gig`);
for (const [who, u] of [['a member', LEO], ['a visitor', VISITOR], ['an admin']].map(([w, u]) => [w, u ?? ANA]))
  ok(/permission denied/.test((await as(u, `SELECT paid_amount FROM events WHERE id = $1`, [a])).error ?? ''), `${who}: not from the gig itself`);
ok(/permission denied/.test((await as(LEO, `SELECT id FROM events WHERE paid_amount > 0`)).error ?? ''), 'nor by asking which gigs have one');
await as(LEO, `UPDATE events SET paid_amount = 1 WHERE id = $1`, [a]);
ok((await paid(a)) === 600, 'a member can\'t write it');
const theirs = await q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~ 'paid_amount' AND p.prosrc !~ 'deposit_paid_amount' ORDER BY 1`);
ok(theirs.map((t) => t.proname).join() === 'bw_338_lines,bw_event_private,bw_money_overview,bw_trg_event_paid_amount', `only these name it (${theirs.map((t) => t.proname)})`);
const sameKeys = (was, is) => Object.keys(was).every((k) => JSON.stringify(was[k]) === JSON.stringify(is[k])) && Object.keys(is).filter((k) => !(k in was)).sort().join() === 'kept_amount,paid_amount,paid_later_amount,paid_later_on' + (was === wasPrivate ? ',paid_on' : '');
await set(old, { fee: 600, paid_amount: null });
ok(sameKeys(wasPrivate, await privateOf(ANA, old)), 'what an older app reads of a gig is the same, four keys more');
ok(sameKeys(wasGig, (await overviewOf(ANA)).rows[0].r.gigs.find((g) => g.id === old)), 'and of Money');

// ── 8. The part that came later ─────────────────────────────────────────────
// Ana's own day: her profile's zone is not New York's, so the two differ every evening.
const today = (await one(`SELECT (now() AT TIME ZONE timezone)::date::text AS d FROM profiles WHERE id = $1`, [ANA])).d;
const f = await gig({ payment_status: 'paid' });
await q(`UPDATE events SET paid_on = '2025-12-20' WHERE id = $1`, [f]);
await set(f, { fee: 700 });
await set(f, { paid_amount: 700, paid_later_amount: 100 });
ok((await all(f)) === `700 100 ${today} -`, `the other $100, today (${await all(f)})`);
ok((await one(`SELECT paid_on::text AS d FROM events WHERE id = $1`, [f])).d === '2025-12-20', 'the first $600 stay on their day');
await set(f, { paid_later_on: '2026-01-09' });
same(await all(f), '700 100 2026-01-09 -', 'its day can be put right');
const inYear = async (from, to) => ((await as(ANA, `SELECT bw_money_overview($1, $2, $3) AS r`, [BAND, from, to])).rows[0].r.gigs).find((g) => g.id === f);
await q(`UPDATE events SET event_date = '2025-11-30', date = '2025-11-30', paid_on = '2025-12-20' WHERE id = $1`, [f]);
ok((await inYear('2026-01-01', '2026-12-31'))?.paid_later_on === '2026-01-09' && !(await inYear('2027-01-01', '2027-12-31')), 'Money of the year it came has it, the others don\'t');
await set(f, { fee: 800 });
same(await all(f), '700 100 2026-01-09 -', 'a phone of 1.1.0 raises the price again: nothing changes');
await set(f, { paid_amount: 800, paid_later_amount: 200 });
same(await all(f), `800 200 ${today} -`, 'a second later payment adds up, on its own day');
await set(f, { paid_amount: 150 });
same(await all(f), `150 150 ${today} -`, 'never more than what was paid');
await set(f, { paid_later_amount: null });
same(await all(f), '150 - - -', 'taken back: no day left behind');
await set(f, { paid_later_amount: 50, paid_later_on: '2026-02-01' });
await set(f, { currency: 'EUR', fee: 900 });
same(await all(f), '- - - -', 'price and currency together: nothing on record');
await set(f, { paid_amount: 900, paid_later_amount: 100 });
await set(f, { payment_status: 'pending' });
same(await all(f), '- - - -', 'not paid any more: nothing');
await set(f, { payment_status: 'pending', paid_later_amount: 10, paid_later_on: '2026-02-01' });
same(await all(f), '- - - -', 'nor on a gig that isn\'t paid');

// ── 9. How much was kept ────────────────────────────────────────────────────
const k = await gig();
await set(k, { kept_amount: 100 });
same(await all(k), '- - - -', 'no money in: nothing to keep');
await set(k, { payment_status: 'partial', deposit_paid: true, deposit_amount: 300 });
await set(k, { status: 'cancelled' });
same(await all(k), '- - - -', 'cancelled with a deposit: not answered');
await set(k, { kept_amount: 150 });
same(await all(k), '- - - 150', 'half of the deposit kept');
await set(k, { fee: 0 });
await set(k, { status: 'confirmed', title: 'Back on' });
same(await all(k), '- - - 150', 'its price taken off, the gig put back on: still that');
await set(k, { deposit_paid: true, deposit_amount: 300, payment_status: 'partial' });
same(await all(k), '- - - 150', 'the same deposit written again: still that');
await set(k, { deposit_amount: 400 });
same(await all(k), '- - - -', 'another deposit: to be answered again');
await set(k, { kept_amount: 0 });
same(await all(k), '- - - 0', 'nothing kept is an answer');
await set(k, { kept_amount: null });
same(await all(k), '- - - -', 'and can be taken back');
await set(k, { kept_amount: 200, fee: 800 });
await set(k, { payment_status: 'paid' });
same(await all(k), '800 - - -', 'paid in full after: its price, nothing on record of what was kept');
await set(k, { status: 'cancelled', kept_amount: 400 });
same(await all(k), '800 - - 400', 'paid, cancelled, half kept: both');
await set(k, { status: 'confirmed' });
await set(k, { paid_amount: 900 });
same(await all(k), '900 - - -', 'what was paid is another: to be answered again');
await set(k, { kept_amount: 400 });
await set(k, { payment_status: 'partial' });
same(await all(k), '- - - -', 'not paid in full any more: the same');
await set(k, { kept_amount: 100 });
await set(k, { deposit_paid: false, payment_status: 'pending' });
same(await all(k), '- - - -', 'no money in any more: nothing');
ok(/events_paid_amount_check/.test((await as(ANA, `UPDATE events SET deposit_paid = true, kept_amount = -5 WHERE id = $1`, [k])).error ?? ''), 'less than nothing is refused');

// More than what came in, or less than nothing: refused.
const refused = async (g, fields) => { const keys = Object.keys(fields); return (await as(ANA, `UPDATE events SET ${keys.map((x, i) => `${x} = $${i + 2}`).join()} WHERE id = $1`, [g, ...Object.values(fields)])).error ?? ''; };
const m = await gig({ payment_status: 'paid' });
ok(/more than what the client had paid/.test(await refused(m, { kept_amount: 5000 })), '$5,000 kept of $600: refused');
ok(/events_paid_amount_check/.test(await refused(m, { kept_amount: -1 })), 'less than nothing: refused on a paid gig too');
await set(m, { status: 'cancelled', payment_status: 'partial', deposit_paid: true, deposit_amount: 300 });
ok(/more than what the client had paid/.test(await refused(m, { kept_amount: 300.01 })), 'one cent more than the deposit: refused');
await set(m, { kept_amount: 300 });
same(await all(m), '- - - 300', 'the whole deposit: right');
await set(m, { deposit_amount: 100 });
same(await all(m), '- - - -', 'the deposit corrected by a phone of 1.1.0: never refused, to be answered again');
await set(m, { deposit_amount: null });
ok(/more than what the client had paid/.test(await refused(m, { kept_amount: 10 })), 'no amount on record: nothing to keep');

// A quote's deposit, corrected on the gig after it was received: what the client's receipt says still counts.
const [qg, Q2] = [await gig(), id(22)];
await q(`INSERT INTO quotes (id, quote_number, band_id, client_name, status, subtotal, total, currency, converted_to_event_id, created_by) VALUES ($1, 'Q-339', $2, 'Dana Fields', 'accepted', 600, 600, 'USD', $3, $4)`, [Q2, BAND, qg, ANA]);
await q(`INSERT INTO quote_links (quote_id, band_id, snapshot, deposit_received_amount) VALUES ($1, $2, '{}', 300)`, [Q2, BAND]);
await set(qg, { payment_status: 'partial', deposit_paid: true, deposit_amount: 200, status: 'cancelled' });
await set(qg, { kept_amount: 300 });
same(await all(qg), '- - - 300', '$300 received, $200 on the gig: all of it kept is true');
ok(/more than what the client had paid/.test(await refused(qg, { kept_amount: 301 })), 'more than the $300: refused');

// A price typed wrong ($6,000 for $600), marked paid and put right, all on 1.1.0: nothing is made up, and the answer is kept.
const typo = await gig({ fee: 6000, payment_status: 'paid' });
await set(typo, { fee: 600 });
same(await all(typo), '6000 - - -', 'the price put right after "Paid": what was marked, not answered');
await set(typo, { paid_amount: 600 });
same(await all(typo), '600 - - -', '"$600": settled');
await set(typo, { fee: 6000 });
await set(typo, { fee: 500 });
await set(typo, { kept_amount: 600 });
same(await all(typo), '600 - - 600', '"$600 was paid", with a price of $500: answered');
await set(typo, { title: 'Late set', status: 'completed', fee: 450 });
same(await all(typo), '600 - - 600', 'another price: it was paid all the same');
await set(typo, { paid_amount: 550, kept_amount: 550 });
same(await all(typo), '550 - - 550', 'an amount in between, in one save');
await set(typo, { status: 'cancelled' });
same(await all(typo), '550 - - -', 'called off after: how much was kept is another question');

// The day of what came later is never empty.
const later = await gig({ payment_status: 'paid' });
await set(later, { fee: 700 });
await set(later, { paid_amount: 700, paid_later_amount: 100, paid_later_on: '2026-01-09' });
await set(later, { paid_later_on: null });
same(await all(later), `700 100 ${today} -`, 'the day taken off: today');

// A payment taken off by mistake: what was on record can be written back, with its days.
await q(`UPDATE events SET paid_on = '2025-12-20' WHERE id = $1`, [later]);
const onRecord = await privateOf(ANA, later);
await set(later, { payment_status: 'pending' });
await set(later, { payment_status: 'paid', paid_on: onRecord.paid_on, paid_amount: onRecord.paid_amount, paid_later_amount: onRecord.paid_later_amount, paid_later_on: onRecord.paid_later_on, kept_amount: null });
same(`${await all(later)} ${(await privateOf(ANA, later)).paid_on}`, `700 100 ${today} - 2025-12-20`, 'put back in one save, with its days');
await set(later, { payment_status: 'pending' });
await set(later, { payment_status: 'paid' });
same(await all(later), '700 - - -', 'paid again by any app: the price of now');

// Price and currency in one save, with the number already on record: it can't be told from a row written back whole.
await set(later, { fee: 900, currency: 'EUR', paid_amount: 700 });
same(await all(later), '- - - -', 'the same number: nothing on record');
await set(later, { paid_amount: 700 });
same(await all(later), '700 - - -', 'said in a save of its own: kept');
await set(later, { fee: null });
same(await all(later), '700 - - -', 'the price taken off: it was paid');

// ── 10. The musician's statement ────────────────────────────────────────────
const [offPaid, offOpen, on] = [await gig({ fee: 500 }), await gig({ fee: 500 }), await gig({ fee: 500 })];
await db.exec(`SET session_replication_role = replica`);
for (const [g, at] of [[offPaid, '2026-03-20T15:00:00Z'], [offOpen, null], [on, null]])
  await q(`INSERT INTO event_members (event_id, user_id, status, fee, paid_at) VALUES ($1, $2, 'confirmed', 150, $3)`, [g, LEO, at]);
await q(`UPDATE events SET status = 'cancelled' WHERE id IN ($1, $2)`, [offPaid, offOpen]);
await db.exec(`SET session_replication_role = origin`);
const statement = async (uid) => (await as(uid, `SELECT * FROM bw_member_statement($1, $2, '2026-01-01', '2026-12-31')`, [BAND, LEO])).rows;
for (const [who, uid] of [['an admin', ANA], ['the musician', LEO]]) {
  const rows = await statement(uid);
  ok(rows.length === 2 && rows.some((x) => x.event_id === offPaid && Number(x.fee) === 150) && rows.some((x) => x.event_id === on), `${who} reads the fee paid on a cancelled gig, not the one never paid (${rows.length})`);
  ok(Object.keys(rows[0]).join() === 'event_id,title,event_date,venue,fee,paid_at,paid_method,paid_on,paid_note', 'the same columns as before');
}
ok((await statement(VISITOR)).length === 0, 'and nobody else');

// ── 11. The migration ────────────────────────────────────────────────────────
const e = await gig({ payment_status: 'paid' });
await q(`UPDATE events SET paid_on = '2026-04-02' WHERE id = $1`, [e]);
await set(e, { fee: 700 });
ok((await one(`SELECT paid_on::text AS d FROM events WHERE id = $1`, [e])).d === '2026-04-02', 'the day it was paid stays (212)');
const check = await q(readFileSync(`${REPO}/supabase/checks/338_paid_amount.sql`, 'utf8'));
ok(check.length === 5 && check.every((r) => r.ok === true), `its check: every row true (${check.filter((r) => !r.ok).map((r) => r.what)})`);
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo, run twice, leaves the database of before (${left.join('; ')})`);
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
