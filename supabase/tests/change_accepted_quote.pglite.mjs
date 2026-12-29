// Migration 352: an accepted quote that changes, and its money. On the whole real schema. Checks:
//   1. an admin asks the client about a change: the quote, its gig, its money and the yes stay as they are; the page has
//      the new version beside them; nobody else can ask; a change the page doesn't say to the cent is refused;
//   2. the client says yes: same quote, same gig, the new price, hours and place on both, the deposit paid still paid,
//      the new version accepted, the admins told in their language; a second tap does nothing more;
//   3. the client says no, or the band takes it back: nothing was changed, and what goes out is the accepted version;
//   4. a yes given by phone, on the quote and on the change: who recorded it is said, on new records only;
//   5. the quote moved meanwhile, an old version, a wrong token, a cancelled gig: nothing is written;
//   6. a copy accepted for the same client and day takes the first one's place: one gig, its money kept; the band isn't
//      told the night is off; who plays, the subs, the tasks and the expenses of the copy's gig go on; a fee paid or a
//      chat there, money on both or only there, another client or day are refused, each with its reason;
//   7. another gig that day is in the notice of the yes;
//   8. a deposit with a zero too many is refused, a tip isn't; a quote with money recorded isn't deleted;
//   9. "Write to the band" from the contract's page;
//  10. money typed as "Other payments" (it lives only on the balance sent) outlives a change of price and a replace, the new
//      balance is to be asked again, and the PDF that asked for the yes isn't the paper of what was accepted;
//      the day to pay it by goes with the gig, when the client says yes to another day and when the band moves it;
//  11. twice, the check, the rights, the undo.
// Failing first: with /dev/null as 352 the first lines fail. With the 352 of e829b85bf no quote at all could be deleted by
// the app ("permission denied": its trigger read the gig's money as who deletes), and section 8 fails. With the
// one of b81bf6fe3 who had said yes to the copy's hours is asked about them again, and two messages of one instant count as one.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node change_accepted_quote.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/352_change_accepted_quote.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e, e?.where ?? ''); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => ok(JSON.stringify(is) === JSON.stringify(want), JSON.stringify(is) === JSON.stringify(want) ? msg : `${msg}: ${JSON.stringify(is)}, not ${JSON.stringify(want)}`);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '351' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon`);
// The tables of before the migrations, as production has them. Nothing on events: apps can't read a gig's money (081, 338),
// and a grant here once hid that no quote could be deleted.
await db.exec(`GRANT SELECT, UPDATE, DELETE ON quotes TO authenticated; GRANT SELECT ON quote_musicians TO authenticated`);
await db.exec(`ALTER TABLE quotes ADD COLUMN IF NOT EXISTS deposit_amount numeric, ADD COLUMN IF NOT EXISTS accepted_at timestamptz, ADD COLUMN IF NOT EXISTS responded_at timestamptz,
  ADD COLUMN IF NOT EXISTS response_type varchar(20), ADD COLUMN IF NOT EXISTS rejection_reason text`);
await db.exec(`ALTER TYPE quote_status ADD VALUE IF NOT EXISTS ''`);
await db.exec(`CREATE FUNCTION public.lower(quote_status) RETURNS text LANGUAGE sql IMMUTABLE AS $l$ SELECT pg_catalog.lower($1::text) $l$`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const quiet = async (sql) => { await db.exec(`SET session_replication_role = replica; ${sql}; SET session_replication_role = origin`); };
const as = async (role, uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = '${JSON.stringify(uid ? { sub: uid, role } : { role })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message, code: e.code, hint: e.hint, detail: e.detail }];
  }
};
const [ANNA, MARCO, MEMBER, BAND] = [id(1), id(2), id(3), id(11)];
for (const [u, name, lang] of [[ANNA, 'Anna Reed', 'en'], [MARCO, 'Marco Neri', 'it'], [MEMBER, 'Sam Hill', 'en']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${u}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, name, `${u}@example.com`]);
  await q(`UPDATE profiles SET preferred_language = $2 WHERE id = $1`, [u, lang]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANNA]);
await quiet(`DELETE FROM band_members WHERE band_id = '${BAND}'; INSERT INTO band_members (band_id, user_id, role) VALUES ('${BAND}', '${ANNA}', 'admin'), ('${BAND}', '${MARCO}', 'admin'), ('${BAND}', '${MEMBER}', 'member')`);

const before = await schemaOf(db);
const [d0, d1] = [(await one(`SELECT (current_date + 40)::text AS d`)).d, (await one(`SELECT (current_date + 41)::text AS d`)).d];
let next = 100;
const page = (over = {}) => ({ title: 'Carter wedding', ref: 'Q-7', date: d0, start: '19:00', end: '23:00', total: 3500, totalLabel: '$3,500.00', currency: 'USD', deposit: { required: true, amount: 1050 }, ...over });
/** A quote the client accepted on the page, its gig, $1,050 of deposit in. */
const accepted = async ({ client = 'Emma Carter', email = 'emma@example.com', link = true, paid = true, day = d0, title = 'Carter wedding' } = {}) => {
  const [Q, G] = [id(next++), id(next++)];
  const token = Q.replace(/-/g, '').padEnd(64, 'a');
  await quiet(`
    INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, created_by, fee, currency, deposit_amount, deposit_paid, payment_status, venue_name)
    VALUES ('${G}', '${BAND}', '${title}', 'wedding', 'confirmed', '${day}', '19:00', '23:00', '${ANNA}', 3500, 'USD', 1050, ${paid}, '${paid ? 'partial' : 'pending'}', 'Boathouse');
    INSERT INTO quotes (id, band_id, client_name, client_email, event_name, status, event_date, event_time_start, event_time_end, total, subtotal, base_fee, net_amount, deposit_required, deposit_percentage, deposit_amount, vat_exempt, currency, converted_to_event_id, created_by, quote_number, venue_name)
    VALUES ('${Q}', '${BAND}', '${client}', '${email}', '${title}', 'accepted', '${day}', '19:00', '23:00', 3500, 3500, 3500, 3500, true, 30, 1050, true, 'USD', '${G}', '${ANNA}', 'Q-${next}', 'Boathouse');
    UPDATE events SET quote_id = '${Q}' WHERE id = '${G}'`);
  if (link) {
    await quiet(`INSERT INTO quote_links (quote_id, band_id, token, status, version, sent_at, responded_at, snapshot, accepted_snapshot, accepted_version, accepted_name, deposit_received_amount, deposit_received_currency)
      VALUES ('${Q}', '${BAND}', '${token}', 'accepted', 1, now(), now(), '${JSON.stringify(page({ date: day }))}', '${JSON.stringify(page({ date: day }))}', 1, 'Emma Carter', ${paid ? "1050, 'USD'" : 'NULL, NULL'});
      INSERT INTO quote_activity (quote_id, band_id, kind, body, version, link_id) SELECT '${Q}', '${BAND}', 'accepted', 'Emma Carter', 1, id FROM quote_links WHERE quote_id = '${Q}'`);
  }
  return { Q, G, token, day };
};
const ask = async (x, patch, snap, { uid = ANNA, lineup = null, current = null, said = false, readAt = null } = {}) =>
  (await as('authenticated', uid, `SELECT bw_quote_change_ask($1, $2, $3, $4, 'en', $5, $6, $7) AS v`, [x.Q, JSON.stringify(patch), lineup && JSON.stringify(lineup), JSON.stringify(snap), current && JSON.stringify(current), said, readAt]))[0];
const answer = async (token, action, version, { name = 'Emma Carter', reason = null } = {}) =>
  (await as('anon', null, `SELECT bw_quote_change_respond($1, $2, $3, $4, $5) AS v`, [token, action, name, version, reason]))[0];
const settle = async (x, action, version, uid = ANNA) => (await as('authenticated', uid, `SELECT bw_quote_change_settle($1, $2, $3) AS v`, [x.Q, action, version]))[0];
const view = async (token) => (await as('anon', null, `SELECT bw_quote_link_view($1) AS v`, [token]))[0].v;
const quoteOf = (Q) => one(`SELECT status::text, total::float, base_fee::float, deposit_amount::float, event_time_end::text AS "end", converted_to_event_id AS gig FROM quotes WHERE id = $1`, [Q]);
const gigOf = (G) => one(`SELECT fee::float, event_date::text AS day, start_time::text AS start, end_time::text AS "end", venue_name AS venue, deposit_amount::float AS deposit, deposit_paid AS paid, payment_status::text AS state, status::text FROM events WHERE id = $1`, [G]);
const HOUR = { base_fee: 4000, event_time_end: '23:59:00' };
const NEWPAGE = page({ end: '23:59', total: 4000, totalLabel: '$4,000.00', deposit: { required: true, amount: 1200 } });

await db.exec(readFileSync(MIG, 'utf8'));

// ── 1, 2. asked, then yes ──────────────────────────────────────────────────
{
  const x = await accepted();
  const [q0, g0] = [await quoteOf(x.Q), await gigOf(x.G)];
  same((await ask(x, HOUR, NEWPAGE, { uid: MEMBER })).code, '42501', 'a member can’t ask');
  const wrong = await ask(x, HOUR, page({ end: '23:59', total: 3900, totalLabel: '$3,900.00' }));
  same([wrong.code, (await view(x.token)).change ?? null], ['BWQ09', null], 'a page that says $3,900 for a quote that would be $4,000: refused, nothing asked');
  same((await ask(x, { ...HOUR, status: 'draft' }, NEWPAGE)).code, '22023', 'a change can’t have the status');
  same((await ask(x, { ...HOUR, client_email: 'other@example.com' }, NEWPAGE)).code, '22023', 'or who it is for');
  const r = await ask(x, HOUR, NEWPAGE);
  same(r.v ?? r, { done: false, token: x.token, version: 2 }, 'asked: the same page, version 2');
  same([await quoteOf(x.Q), await gigOf(x.G)], [q0, g0], 'the quote, its gig and its money are as accepted');
  const v = await view(x.token);
  same([v.status, v.quote.total, v.version, v.change.status, v.change.version, v.change.quote.total, v.deposit_paid_amount ?? null], ['accepted', 3500, 1, 'asked', 2, 4000, 1050], 'the page: the $3,500 accepted, the $4,000 asked, the $1,050 received');
  ok(!/"patch"|"was"|base_fee/.test(JSON.stringify(v)), 'none of the quote’s columns on the page');
  same((await answer(x.token, 'accept', 2, { name: ' ' })).code, '22023', 'a yes needs a name');
  const yes = await answer(x.token, 'accept', 2);
  same([yes.error ?? yes.v.status, yes.v?.quote.total, yes.v?.version, yes.v?.change ?? null, yes.v?.deposit_paid_amount], ['accepted', 4000, 2, null, 1050], 'the client’s yes: version 2, $4,000, the $1,050 still there');
  same(await quoteOf(x.Q), { ...q0, total: 4000, base_fee: 4000, deposit_amount: 1200, end: '23:59:00' }, 'the same quote, changed');
  same(await gigOf(x.G), { ...g0, fee: 4000, end: '23:59:00' }, 'the same gig, at the new price and hour; what came in is what came in');
  same((await one(`SELECT count(*)::int AS n FROM events WHERE band_id = $1`, [BAND])).n, 1, 'one gig');
  const told = await q(`SELECT title, body FROM notifications WHERE data ->> 'quote_id' = $1 AND data ->> 'kind' = 'change_accepted' ORDER BY user_id`, [x.Q]);
  same(told.map((n) => n.title), ['Emma Carter accepted the change', 'Emma Carter ha accettato la modifica'], 'both admins told, each in their language');
  ok(told.every((n) => n.body.includes('$4,000.00')), 'with the new price');
  await answer(x.token, 'accept', 2);
  same((await q(`SELECT 1 FROM quote_activity WHERE quote_id = $1 AND kind = 'accepted'`, [x.Q])).length, 2, 'tapped twice: one more yes, not two');
  const again = await ask(x, { base_fee: 4100 }, page({ end: '23:59', total: 4100, totalLabel: '$4,100.00', deposit: { required: true, amount: 1230 } }));
  same(again.v?.version, 3, 'and it can be changed again');
}
// ── who plays, the place, the day ──────────────────────────────────────────
{
  const x = await accepted({ day: d1 });
  await q(`INSERT INTO quote_musicians (quote_id, name, instrument, fee) VALUES ($1, 'Rosa Diaz', 'Bass', 200)`, [x.Q]);
  same((await ask(x, { discount_reason: 'x' }, page({ date: d1 }))).code, 'BWQ34', 'nothing the client sees changes: nothing to ask');
  const snap = page({ date: d1, venue: 'Pier 60', lineup: ['Rosa Diaz', 'Leo Park'] });
  const r = await ask(x, { venue_name: 'Pier 60' }, snap, { lineup: [{ name: 'Rosa Diaz', instrument: 'Bass', fee: 250 }, { name: 'Leo Park', instrument: 'Sax', fee: 200 }] });
  ok(!!r.v, `a change of place and of who plays (${r.error ?? 'asked'})`);
  same((await q(`SELECT 1 FROM quote_musicians WHERE quote_id = $1`, [x.Q])).length, 1, 'asked: who plays is as accepted');
  await answer(x.token, 'accept', 2);
  same([(await q(`SELECT name, fee::float FROM quote_musicians WHERE quote_id = $1 ORDER BY name`, [x.Q])), (await gigOf(x.G)).venue], [[{ name: 'Leo Park', fee: 200 }, { name: 'Rosa Diaz', fee: 250 }], 'Pier 60'], 'yes: both in the quote, the gig at the new place');
}
// ── the name ───────────────────────────────────────────────────────────────
// With the 352 of b81bf6fe3 the gig kept the old name. 2.0.2 wrote the quote's on it.
{
  const title = async (x) => (await one(`SELECT title FROM events WHERE id = $1`, [x.G])).title;
  const named = { event_name: 'Carter & Bell wedding' };
  const snap = page({ title: 'Carter & Bell wedding' });
  for (const [how, go] of [
    ['already agreed', (x) => ask(x, named, snap, { said: true })],
    ['already agreed, no page', (x) => ask(x, named, snap, { said: true }), { link: false }],
    ['the client’s yes', async (x) => { await ask(x, named, snap); same(await title(x), 'Carter wedding', 'asked: the gig has the name accepted'); await answer(x.token, 'accept', 2); }],
  ].map(([a, b, c]) => [a, (o) => accepted({ ...c, ...o }).then(async (x) => { await b(x); return x; })])) {
    same(await title(await go({})), 'Carter & Bell wedding', `${how}: the gig takes the quote’s new name`);
  }
  for (const said of [true, false]) {
    const own = await accepted();
    await quiet(`UPDATE events SET title = 'Emma and Jon, rooftop' WHERE id = '${own.G}'`);
    await ask(own, { ...named, ...HOUR }, { ...NEWPAGE, title: named.event_name }, { said });
    if (!said) await answer(own.token, 'accept', 2);
    same([await title(own), (await gigOf(own.G)).fee], ['Emma and Jon, rooftop', 4000], 'a name the band gave the gig stays, the rest follows');
  }
  // A quote with no name: its gig is called after the client, as the app writes it.
  for (const [called, want] of [['Emma Carter', named.event_name], ['Gig per Emma Carter', named.event_name], ['Rooftop', 'Rooftop']]) {
    const x = await accepted();
    await quiet(`UPDATE quotes SET event_name = NULL WHERE id = '${x.Q}'; UPDATE events SET title = '${called}' WHERE id = '${x.G}'`);
    await ask(x, named, snap, { said: true });
    same(await title(x), want, `no name before, the gig “${called}”: ${want}`);
  }
}
// ── 3. no, or taken back ───────────────────────────────────────────────────
for (const how of ['client', 'phone', 'back']) {
  const x = await accepted({ day: d1 });
  const [q0, g0] = [await quoteOf(x.Q), await gigOf(x.G)];
  const p = { ...NEWPAGE, date: d1 };
  same((await ask(x, HOUR, p)).v?.version, 2, `${how}: asked`);
  if (how === 'client') await answer(x.token, 'decline', 2, { name: null, reason: 'Too much' });
  else same((await settle(x, how === 'phone' ? 'decline' : 'withdraw', 2)).v, { done: true, reason: null }, 'settled by the band');
  same([await quoteOf(x.Q), await gigOf(x.G)], [q0, g0], 'nothing was changed');
  const v = await view(x.token);
  same([v.status, v.quote.total, v.change?.status ?? null], ['accepted', 3500, how === 'client' ? 'declined' : null], 'the page says what they accepted');
  same((await one(`SELECT (snapshot ->> 'total')::float AS t FROM quote_links WHERE quote_id = $1`, [x.Q])).t, 3500, 'and so does what goes out from now on');
  same((await q(`SELECT 1 FROM notifications WHERE data ->> 'quote_id' = $1 AND data ->> 'kind' = 'change_declined'`, [x.Q])).length, { client: 2, phone: 1, back: 0 }[how], 'the client’s no: both admins; recorded by one: the other; taken back: nobody');
  same((await answer(x.token, 'accept', 2)).v?.quote.total, 3500, 'a yes to it afterwards changes nothing');
}
// ── 4. by phone ────────────────────────────────────────────────────────────
{
  const x = await accepted();
  same((await view(x.token)).accepted_by_band ?? null, null, 'the client’s own yes: nobody in the band recorded it');
  await ask(x, HOUR, NEWPAGE);
  same((await settle(x, 'accept', 1)).v?.done, false, 'an old version: not taken');
  same((await settle(x, 'accept', 2, MARCO)).v, { done: true, reason: null }, 'Marco: they said yes on the phone');
  const v = await view(x.token);
  same([v.quote.total, v.accepted_by_band, (await gigOf(x.G)).fee], [4000, 'Marco Neri', 4000], 'done, and the page says who recorded it');
  const told = async (Q) => (await q(`SELECT user_id, title, body FROM notifications WHERE data ->> 'quote_id' = $1 AND data ->> 'kind' = 'change_accepted'`, [Q])).map((n) => [n.user_id, n.title, /recorded by|registrato da/.exec(n.body) ? n.body.split(' · ').find((b) => /recorded by|registrato da/.test(b)) : n.body]);
  same(await told(x.Q), [[ANNA, 'Emma Carter accepted the change', 'recorded by Marco Neri']], 'Anna is told, and that Marco recorded it');
  const z = await accepted({ link: false });
  await ask(z, HOUR, NEWPAGE, { said: true });
  same(await told(z.Q), [[MARCO, 'Emma Carter ha accettato la modifica', 'registrato da Anna Reed']], 'with no page either');
  const y = await accepted({ link: false, day: d1 });
  await q(`INSERT INTO quote_activity (quote_id, band_id, kind, version, actor_id) VALUES ($1, $2, 'accepted', 1, $3)`, [y.Q, BAND, ANNA]);
  same((await ask(y, HOUR, { ...NEWPAGE, date: d1 })).code, '22023', 'accepted by phone, no page: the accepted page is needed');
  const r = await ask(y, HOUR, { ...NEWPAGE, date: d1 }, { current: page({ date: d1 }) });
  const w = await view(r.v?.token);
  same([w?.status, w?.quote.total, w?.change?.quote.total, w?.accepted_by_band], ['accepted', 3500, 4000, 'Anna Reed'], 'with it: the client reads both, and who recorded the first yes');
}
{
  const x = await accepted();
  same((await ask(x, HOUR, NEWPAGE, { said: true })).v?.done, true, 'they said yes on the phone, asked and answered at once');
  same([(await view(x.token)).quote.total, (await view(x.token)).accepted_by_band, (await gigOf(x.G)).fee, (await gigOf(x.G)).paid], [4000, 'Anna Reed', 4000, true], 'the page, the gig, and the money in');
  const y = await accepted({ link: false });
  same([(await ask(y, HOUR, NEWPAGE, { said: true })).v?.done, (await quoteOf(y.Q)).total, (await q(`SELECT 1 FROM quote_links WHERE quote_id = $1`, [y.Q])).length], [true, 4000, 0], 'all by phone: no page is made for it');
  same((await ask(y, { base_fee: 4100 }, NEWPAGE, { said: true, readAt: '2020-01-01' })).code, 'BWQ36', 'a screen that read an older quote: refused');
  await quiet(`UPDATE quotes SET presentation = '{"musicianCount": 4, "acceptedAs": {"at": null, "was": {}}}' WHERE id = '${x.Q}'`);
  await ask(x, { base_fee: 4100, presentation: { musicianCount: 5, acceptedAs: { at: null, was: {} } } }, page({ end: '23:59', total: 4100, totalLabel: '$4,100.00', deposit: { required: true, amount: 1230 } }), { said: true });
  same((await one(`SELECT presentation FROM quotes WHERE id = $1`, [x.Q])).presentation, { musicianCount: 5 }, 'the marks of the yes before go with it');
}
// ── 5. nothing written ─────────────────────────────────────────────────────
{
  const x = await accepted();
  await ask(x, HOUR, NEWPAGE);
  await quiet(`UPDATE quotes SET base_fee = 3600, total = 3600, subtotal = 3600, net_amount = 3600 WHERE id = '${x.Q}'`);
  const r = await answer(x.token, 'accept', 2);
  same([r.v?.stale, (await gigOf(x.G)).fee, (await quoteOf(x.Q)).total], [true, 3500, 3600], 'the quote moved meanwhile: the page says it was updated, nothing goes in');
  same((await answer(x.token, 'accept', 1)).v?.stale, true, 'an old version: the same');
  same((await answer('b'.repeat(64), 'accept', 2)).v, null, 'a wrong token: nothing');
  await quiet(`UPDATE events SET status = 'cancelled' WHERE id = '${x.G}'`);
  same([(await view(x.token)).change ?? null, (await ask(x, HOUR, NEWPAGE)).code], [null, 'BWQ32'], 'the gig called off: no change is asked any more');
  await quiet(`UPDATE events SET status = 'confirmed', payment_status = 'paid' WHERE id = '${x.G}'; UPDATE quotes SET base_fee = 3500, total = 3500, subtotal = 3500, net_amount = 3500 WHERE id = '${x.Q}'`);
  const late = await answer(x.token, 'accept', 2);
  same([late.v?.stale, (await gigOf(x.G)).fee, (await ask(x, HOUR, NEWPAGE)).code], [true, 3500, 'BWQ35'], 'paid in full at $3,500: no other price is asked, or taken');
  await quiet(`UPDATE quotes SET status = 'sent' WHERE id = '${x.Q}'`);
  same((await ask(x, HOUR, NEWPAGE)).code, 'BWQ31', 'a quote not accepted: it is edited, not asked');
  await quiet(`UPDATE quotes SET status = 'accepted' WHERE id = '${x.Q}'; UPDATE events SET status = 'confirmed' WHERE id = '${x.G}'; UPDATE quote_links SET revoked_at = now() WHERE quote_id = '${x.Q}'`);
  same((await ask(x, HOUR, NEWPAGE)).code, 'BWQ33', 'the page turned off: said');
}
// ── what came in is told before the client is asked ───────────────────────
{
  const x = await accepted();
  const low = page({ total: 1000, totalLabel: '$1,000.00', deposit: { required: true, amount: 300 } });
  const r = await ask(x, { base_fee: 1000 }, low);
  same([r.code, r.detail && JSON.parse(r.detail), (await view(x.token)).change ?? null], ['BWQ37', { total: 1000, received: 1050 }, null], '$1,000 with $1,050 in: refused, the client isn’t asked');
  same((await ask(x, { base_fee: 1000 }, low, { said: true })).code, 'BWQ37', 'nor recorded as said by phone');
  const y = await accepted({ paid: false });
  same((await ask(y, { base_fee: 1000 }, low)).v?.version, 2, 'nothing in: asked');
  await quiet(`UPDATE events SET deposit_paid = true, payment_status = 'partial' WHERE id = '${y.G}'; UPDATE quote_links SET deposit_received_amount = 1050, deposit_received_currency = 'USD' WHERE quote_id = '${y.Q}'`);
  same([(await answer(y.token, 'accept', 2)).v?.stale, (await gigOf(y.G)).fee], [true, 3500], 'the $1,050 in meanwhile: the yes doesn’t go in');
}
// ── the client's yes to a new day ──────────────────────────────────────────
{
  const x = await accepted();
  const d9 = (await one(`SELECT (current_date + 60)::text AS d`)).d;
  await quiet(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES ('${x.G}', '${MEMBER}', 'confirmed', now()), ('${x.G}', '${MARCO}', 'declined', now())`);
  await ask(x, { event_date: d9 }, page({ date: d9 }));
  await answer(x.token, 'accept', 2);
  const said = (await q(`SELECT body FROM notifications WHERE data ->> 'event_id' = $1 AND data ->> 'kind' LIKE 'date_changed%' ORDER BY user_id DESC`, [x.G])).map((n) => n.body.split(' “')[0]);
  same(said, ['The client moved', 'Il cliente ha spostato'], 'who said yes and who said no read that the client moved it, not a bandmate');
  await quiet(`UPDATE event_members SET status = 'pending', responded_at = NULL WHERE event_id = '${x.G}'; UPDATE notifications SET type = 'event_invite', data = data || '{"kind":"invite"}' WHERE data ->> 'event_id' = '${x.G}' AND user_id <> '${ANNA}'`);
  await ask(x, { event_time_start: '20:00:00' }, page({ date: d9, start: '20:00' }));
  await answer(x.token, 'accept', 3);
  same((await q(`SELECT body FROM notifications WHERE data ->> 'event_id' = $1 AND type = 'event_invite' ORDER BY user_id DESC`, [x.G])).map((n) => n.body.split(' “')[0]), ['The client moved', 'Il cliente ha spostato'], 'an invitation not answered yet: the same');
  await quiet(`UPDATE event_members SET status = 'confirmed', responded_at = now() WHERE event_id = '${x.G}'; DELETE FROM notifications`);
  await ask(x, { event_time_start: '21:00:00' }, page({ date: d9, start: '21:00' }), { said: true });
  same((await q(`SELECT body FROM notifications WHERE user_id = $1 AND type = 'event_invite'`, [MEMBER])).map((n) => n.body.split(' “')[0]), ['Anna Reed moved'], 'recorded by Anna: Anna moved it');
}
// ── F4: the copy that takes its place has its name, everywhere the client reads it ──
{
  const [first, copy] = [await accepted({ day: d1, title: 'Whitfield Anniversary' }), await accepted({ day: d1, paid: false, title: 'Whitfield Anniversary (copy)' })];
  await quiet(`UPDATE quote_links SET snapshot = snapshot || '{"title":"Whitfield Anniversary (copy)"}', accepted_snapshot = accepted_snapshot || '{"title":"Whitfield Anniversary (copy)"}', pdf_url = 'https://x.example/copy.pdf', pdf_version = 1, accepted_pdf_url = 'https://x.example/copy.pdf' WHERE quote_id = '${copy.Q}';
    INSERT INTO contracts (band_id, type, title, event_name, event_id, status, created_by) VALUES ('${BAND}', 'contract', 'Performance agreement · Whitfield Anniversary (copy)', 'Whitfield Anniversary (copy)', '${copy.G}', 'draft', '${ANNA}')`);
  const replace = async (a, b) => (await as('authenticated', ANNA, `SELECT bw_quote_replace($1, $2) AS v`, [a.Q, b.Q]))[0].v;
  const names = async (Q, G) => [(await one('SELECT event_name AS n FROM quotes WHERE id = $1', [Q])).n, (await one('SELECT title AS n FROM events WHERE id = $1', [G])).n];
  same((await replace(copy, first)).done, true, 'replaced');
  const v = await view(copy.token);
  same([...(await names(copy.Q, first.G)), v.quote.title, v.pdf_url, v.quote.total], ['Whitfield Anniversary', 'Whitfield Anniversary', 'Whitfield Anniversary', null, 3500], 'the quote, the gig and the client’s page: the first one’s title, no PDF that says (copy)');
  same(await one(`SELECT title, event_name FROM contracts WHERE event_id = $1`, [first.G]), { title: 'Performance agreement · Whitfield Anniversary', event_name: 'Whitfield Anniversary' }, 'the contract not signed yet too');
  const [f2, c2] = [await accepted({ day: d1, title: 'Nozze' }), await accepted({ day: d1, paid: false, title: 'Nozze, seconda versione' })];
  await replace(c2, f2);
  same(await names(c2.Q, f2.G), ['Nozze, seconda versione', 'Nozze, seconda versione'], 'a title the band wrote stays');
  same((await q(`SELECT bw_352_title(t) AS v FROM unnest(ARRAY['A (copia)', 'A (Kopie) (copie)', 'A (cópia)', 'A (live)', NULL]) WITH ORDINALITY u(t, n) ORDER BY n`)).map((r) => r.v), ['A', 'A', 'A', 'A (live)', null], 'in the six languages');
}
// ── F1: marked paid with no balance asked: the page asks for nothing ──
{
  const x = await accepted({ paid: false });
  same((await view(x.token)).gig_paid ?? null, null, 'nothing in: not said');
  await quiet(`UPDATE events SET payment_status = 'paid' WHERE id = '${x.G}'`);
  same([(await view(x.token)).gig_paid, (await view(x.token)).balance ?? null], ['full', null], 'paid at the price: all of it');
  await quiet(`UPDATE events SET kept_amount = 2000 WHERE id = '${x.G}'`);
  same((await view(x.token)).gig_paid, 'part', 'the band said $2,000: not all of it');
  await quiet(`UPDATE events SET status = 'cancelled' WHERE id = '${x.G}'`);
  same((await view(x.token)).gig_paid ?? null, null, 'called off: not said');
}
// ── 6. the copy takes the first one's place ────────────────────────────────
{
  const first = await accepted({ day: d1 });
  const copy = await accepted({ day: d1, paid: false });
  await quiet(`UPDATE quotes SET base_fee = 4000, total = 4000, subtotal = 4000, net_amount = 4000, deposit_amount = 1200, event_time_end = '23:59' WHERE id = '${copy.Q}'; UPDATE events SET fee = 4000 WHERE id = '${copy.G}'`);
  const replace = async (a, b, uid = ANNA) => (await as('authenticated', uid, `SELECT bw_quote_replace($1, $2) AS v`, [a.Q, b.Q]))[0];
  same((await replace(copy, first, MEMBER)).code, '42501', 'a member can’t replace a quote');
  const r = await replace(copy, first);
  same(r.v ?? r, { done: true, event_id: first.G }, 'replaced: the first one’s gig goes on');
  same([await gigOf(first.G), await gigOf(copy.G) ?? null], [{ fee: 4000, day: d1, start: '19:00:00', end: '23:59:00', venue: 'Boathouse', deposit: 1050, paid: true, state: 'partial', status: 'confirmed' }, null], 'one gig, the new price and hours, the $1,050 in');
  same([(await quoteOf(copy.Q)).gig, (await quoteOf(first.Q)).status, (await quoteOf(first.Q)).gig], [first.G, 'archived', null], 'on the new quote; the first is archived');
  const v = await view(copy.token);
  same([v.quote.total, v.deposit_paid, v.deposit_paid_amount, (await view(first.token))?.quote ?? null], [3500, true, 1050, null], 'the client’s page of the copy says the deposit is in; the first page is off');
  same((await replace(copy, first)).v, { done: false, reason: 'changed' }, 'asked twice: nothing more');
  const [a, b] = [await accepted({ day: d1 }), await accepted({ day: d1 })];
  same([(await replace(a, b)).v, !!(await gigOf(a.G)), !!(await gigOf(b.G))], [{ done: false, reason: 'money_on_both' }, true, true], 'money on both gigs: nothing is put together by itself');
  const why = async (x, y) => [(await replace(x, y)).v?.reason, (await quoteOf(y.Q)).status];
  const at = async (over) => accepted({ day: d1, ...over });
  same(await why(await at(), await at({ paid: false })), ['money_on_copy', 'accepted'], 'money only on the copy’s gig: its own reason');
  same([await why(await at({ paid: false }), await at({ day: d0 })), await why(await at({ paid: false }), await at({ email: 'other@example.com' }))], [['not_same', 'accepted'], ['not_same', 'accepted']], 'another day, or another client: refused');
  const noMail = [await at({ paid: false, email: '', client: ' emma  carter' }), await at()];
  same((await replace(...noMail)).v?.done, true, 'no email on one of them: the name says it');
  const euro = [await at({ paid: false }), await at()];
  await quiet(`UPDATE quotes SET currency = 'EUR' WHERE id = '${euro[0].Q}'`);
  same(await why(...euro), ['other_currency', 'accepted'], '$1,050 aren’t €1,050');
}
// ── what is on the copy's gig ──────────────────────────────────────────────
{
  await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
  const replace = async (a, b) => (await as('authenticated', ANNA, `SELECT bw_quote_replace($1, $2) AS v`, [a.Q, b.Q]))[0];
  const [first, copy] = [await accepted({ day: d1 }), await accepted({ day: d1, paid: false })];
  const sub = async (n, name) => quiet(`INSERT INTO band_deputies (id, band_id, name, email) VALUES ('${id(n)}', '${BAND}', '${name}', 'sub${n}@example.com')`);
  await sub(601, 'Rosa Diaz');
  await sub(602, 'Leo Park');
  await quiet(`
    INSERT INTO event_members (event_id, user_id, status, fee, responded_at) VALUES
      ('${first.G}', '${MARCO}', 'pending', 200, NULL), ('${copy.G}', '${MARCO}', 'declined', 250, now()), ('${copy.G}', '${MEMBER}', 'confirmed', 150, now());
    INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, status, responded_at, created_by, token) VALUES
      ('${id(611)}', '${BAND}', '${copy.G}', '${id(601)}', 'Rosa Diaz', 'available', now(), '${ANNA}', '${'1'.repeat(64)}'),
      ('${id(612)}', '${BAND}', '${first.G}', '${id(602)}', 'Leo Park', 'pending', NULL, '${ANNA}', '${'2'.repeat(64)}'),
      ('${id(613)}', '${BAND}', '${copy.G}', '${id(602)}', 'Leo Park', 'maybe', now(), '${ANNA}', '${'3'.repeat(64)}');
    INSERT INTO rehearsal_tasks (event_id, title, created_by) VALUES ('${copy.G}', 'Rent the van', '${ANNA}');
    INSERT INTO transactions (band_id, event_id, title, amount, type, created_by) VALUES ('${BAND}', '${copy.G}', 'Van', 90, 'expense', '${ANNA}');
    INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, created_by, for_event_id) VALUES ('${id(650)}', '${BAND}', 'Practice', 'rehearsal', 'confirmed', '${d0}', '10:00', '${ANNA}', '${copy.G}');
    INSERT INTO notifications (id, user_id, band_id, type, title, data, reference_id, reference_type) VALUES ('${id(651)}', '${MEMBER}', '${BAND}', 'event_invite', 'Can you play?', '{"event_id":"${copy.G}"}', '${copy.G}', 'event');
    DELETE FROM net.calls; DELETE FROM sub_email_outbox`);
  const news = async () => (await one(`SELECT (SELECT count(*) FROM notifications WHERE id <> '${id(651)}' AND created_at > now() - interval '1 minute' AND (band_id = $1 OR type LIKE 'deputy%') AND (title ~* 'cancel|annull' OR type LIKE 'deputy%'))::int AS notices, (SELECT count(*) FROM net.calls)::int AS pushes, (SELECT count(*) FROM sub_email_outbox)::int AS emails`, [BAND]));
  await quiet(`UPDATE event_members SET paid_at = now() WHERE event_id = '${copy.G}' AND user_id = '${MEMBER}'`);
  same([(await replace(copy, first)).v?.reason, (await quoteOf(first.Q)).status], ['fee_paid_on_copy', 'accepted'], 'a fee paid on the copy’s gig: refused, nothing is lost');
  await quiet(`UPDATE event_members SET paid_at = NULL WHERE event_id = '${copy.G}'; INSERT INTO chats (id, band_id, event_id, type, created_by) VALUES ('${id(660)}', '${BAND}', '${copy.G}', 'event', '${ANNA}'); INSERT INTO messages (chat_id, band_id, sender_id, content) VALUES ('${id(660)}', '${BAND}', '${ANNA}', 'Doors at 6')`);
  same((await replace(copy, first)).v?.reason, 'chat_on_copy', 'messages in its chat: refused');
  await quiet(`UPDATE messages SET deleted = true WHERE chat_id = '${id(660)}'`);
  const r = await replace(copy, first);
  same(r.v ?? r, { done: true, event_id: first.G }, 'the messages deleted, the fee taken back: replaced');
  same(await news(), { notices: 0, pushes: 0, emails: 0 }, 'the night is still on: no "Gig cancelled", no push, no email to anybody');
  same(await q(`SELECT user_id, status::text, fee::float FROM event_members WHERE event_id = $1 ORDER BY user_id`, [first.G]), [{ user_id: MARCO, status: 'declined', fee: 200 }, { user_id: MEMBER, status: 'confirmed', fee: 150 }], 'who plays: both gigs’ people, the last answer given');
  same(await q(`SELECT id, event_id, status FROM deputy_requests ORDER BY id`), [{ id: id(611), event_id: first.G, status: 'available' }, { id: id(612), event_id: first.G, status: 'cancelled' }, { id: id(613), event_id: first.G, status: 'maybe' }], 'the subs asked, one request each');
  same([...(await q(`SELECT event_id FROM rehearsal_tasks`)), ...(await q(`SELECT event_id FROM transactions`)), ...(await q(`SELECT for_event_id AS event_id FROM events WHERE id = $1`, [id(650)])), ...(await q(`SELECT data ->> 'event_id' AS event_id FROM notifications WHERE id = $1`, [id(651)]))].map((x) => x.event_id), Array(4).fill(first.G), 'the task, the expense, the rehearsal and the invitation too');
  same((await q(`SELECT 1 FROM events WHERE id = $1`, [copy.G])).length, 0, 'the copy’s gig is gone');
  await quiet(`DELETE FROM events WHERE id = '${id(650)}'`);

  const [one1, two] = [await accepted({ day: d1 }), await accepted({ day: d1, paid: false })];
  await as('authenticated', ANNA, `DELETE FROM events WHERE id = $1`, [one1.G]);
  await quiet(`DELETE FROM events WHERE id = '${one1.G}'; UPDATE quotes SET converted_to_event_id = NULL WHERE id = '${one1.Q}'`);
  const s = await replace(two, one1);
  const w = await view(two.token);
  same([s.v ?? s, (await gigOf(two.G)).paid, (await gigOf(two.G)).deposit, (await gigOf(two.G)).state, w.deposit_paid, w.deposit_paid_amount], [{ done: true, event_id: two.G }, true, 1050, 'partial', true, 1050], 'the first one’s gig deleted: its $1,050 are on the gig there is, and on the client’s page');
}
// ── the copy has other hours ───────────────────────────────────────────────
{
  const [YES, NOYES, OLD] = [id(4), id(5), id(6)];
  for (const [u, name] of [[YES, 'Ida Moss'], [NOYES, 'Ned Cole'], [OLD, 'Ola Finch']]) {
    await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${u}@example.com`]);
    await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, 'en') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, name, `${u}@example.com`]);
    await quiet(`INSERT INTO band_members (band_id, user_id, role) VALUES ('${BAND}', '${u}', 'member') ON CONFLICT DO NOTHING`);
  }
  // The second time the first one's gig is a possible date again, and the copy confirms it.
  for (const possible of [false, true]) {
  await quiet(`DELETE FROM deputy_requests; DELETE FROM band_deputies`);
  const [first, copy] = [await accepted({ day: d1 }), await accepted({ day: d1, paid: false })];
  if (possible) await as('authenticated', ANNA, `UPDATE events SET status = 'tentative' WHERE id = $1`, [first.G]);
  await quiet(`UPDATE quotes SET event_time_start = '17:00', event_time_end = '21:00' WHERE id = '${copy.Q}'; UPDATE events SET start_time = '17:00', end_time = '21:00' WHERE id = '${copy.G}';
    INSERT INTO band_deputies (id, band_id, name, email) VALUES ('${id(701)}', '${BAND}', 'Rosa Diaz', 'sub701@example.com'), ('${id(702)}', '${BAND}', 'Leo Park', 'sub702@example.com');
    INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES
      ('${first.G}', '${YES}', 'confirmed', now() - interval '3 days'), ('${copy.G}', '${YES}', 'confirmed', now() - interval '1 day'),
      ('${first.G}', '${NOYES}', 'declined', now() - interval '3 days'), ('${copy.G}', '${NOYES}', 'confirmed', now() - interval '1 day'),
      ('${first.G}', '${OLD}', 'confirmed', now() - interval '3 days');
    INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, status, responded_at, created_by, token, updated_at, answer_snapshot)
    SELECT x.id::uuid, '${BAND}', x.gig::uuid, x.dep::uuid, x.name, 'available', x.at, '${ANNA}', x.token, x.at, bw_deputy_event_snapshot(x.gig::uuid) FROM (VALUES
      ('${id(711)}', '${first.G}', '${id(701)}', 'Rosa Diaz', '${'4'.repeat(64)}', now() - interval '3 days'),
      ('${id(712)}', '${copy.G}', '${id(701)}', 'Rosa Diaz', '${'5'.repeat(64)}', now() - interval '1 day'),
      ('${id(713)}', '${first.G}', '${id(702)}', 'Leo Park', '${'6'.repeat(64)}', now() - interval '3 days')) x(id, gig, dep, name, token, at);
    DELETE FROM notifications; DELETE FROM net.calls; DELETE FROM sub_email_outbox`);
  const r = (await as('authenticated', ANNA, `SELECT bw_quote_replace($1, $2) AS v`, [copy.Q, first.Q]))[0];
  same([r.v ?? r, (await gigOf(first.G)).start], [{ done: true, event_id: first.G }, '17:00:00'], 'the copy at 5 PM takes the place of the first one, at 7 PM');
  same((await q(`SELECT user_id, status::text FROM event_members WHERE event_id = $1 ORDER BY user_id`, [first.G])).map((m) => m.status), ['confirmed', 'confirmed', 'pending'], 'who said yes to 5 PM plays, who said yes only to 7 PM is asked');
  const toldTo = async (u) => (await q(`SELECT type, title FROM notifications WHERE user_id = $1`, [u])).map((n) => n.type);
  same([await toldTo(YES), await toldTo(NOYES), await toldTo(OLD)], [[], [], ['event_invite']], 'and nobody asks again, nor tells, who had said yes to 5 PM');
  same(await q(`SELECT id, status FROM deputy_requests WHERE event_id = $1 AND status <> 'cancelled' ORDER BY id`, [first.G]), [{ id: id(712), status: 'available' }, { id: id(713), status: 'pending' }], 'the subs too');
  same((await q(`SELECT request_id FROM sub_email_outbox`)).map((m) => m.request_id), [id(713)], 'one email, to the one who has to answer');
  }
}
// ── 7. also that day ───────────────────────────────────────────────────────
{
  await quiet(`DELETE FROM events; DELETE FROM quote_links; DELETE FROM quotes; DELETE FROM notifications`);
  await quiet(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, created_by) VALUES ('${id(90)}', '${BAND}', 'Hudson Valley Wedding', 'wedding', 'confirmed', '${d0}', '20:30', '${ANNA}'), ('${id(91)}', '${BAND}', 'Practice', 'rehearsal', 'confirmed', '${d0}', '10:00', '${ANNA}')`);
  const x = await accepted({ paid: false });
  await quiet(`UPDATE quotes SET status = 'sent' WHERE id = '${x.Q}'; UPDATE events SET status = 'pending' WHERE id = '${x.G}'; UPDATE quote_links SET status = 'sent', accepted_snapshot = NULL, accepted_version = NULL WHERE quote_id = '${x.Q}'`);
  const r = (await as('anon', null, `SELECT bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, 1, NULL) AS v`, [x.token]))[0];
  const n = await q(`SELECT body FROM notifications WHERE data ->> 'quote_id' = $1 AND type = 'quote_accepted' ORDER BY user_id`, [x.Q]);
  same([r.error ?? r.v?.status, n.length], ['accepted', 2], 'accepted, both admins told');
  ok(n[0]?.body.endsWith('Also that day: Hudson Valley Wedding · 8:30 PM') && n[1]?.body.endsWith('Quel giorno hai anche: Hudson Valley Wedding · 20:30'), `with the night’s other gig (${n.map((y) => y.body).join(' | ')})`);
  ok(!/Hudson/.test(JSON.stringify(r.v)), 'the client isn’t told what else the band plays');
  const y = await accepted({ paid: false });
  await quiet(`UPDATE quotes SET status = 'sent' WHERE id = '${y.Q}'; UPDATE events SET status = 'pending' WHERE id = '${y.G}'; DELETE FROM quote_links WHERE quote_id = '${y.Q}'; DELETE FROM quote_activity WHERE quote_id = '${y.Q}'; DELETE FROM notifications`);
  const m = (await as('authenticated', ANNA, `SELECT bw_quote_mark_outcome($1, 'accepted') AS v`, [y.Q]))[0];
  const other = await q(`SELECT user_id, body FROM notifications WHERE data ->> 'quote_id' = $1 AND type = 'quote_accepted'`, [y.Q]);
  ok(!m.error && other.length === 1 && other[0].user_id === MARCO && /Quel giorno hai anche: /.test(other[0].body), `marked by Anna: Marco reads it too (${m.error ?? other.map((o) => o.body)})`);
}
// ── 8. sums that make no sense, and a quote with money ─────────────────────
{
  const x = await accepted({ paid: false });
  const got = async (amount) => (await as('authenticated', MARCO, `SELECT bw_quote_deposit_received($1, 'pending', $2, true) AS v`, [x.Q, amount]))[0];
  const big = await got(10500);
  same([big.hint, big.error, (await gigOf(x.G)).paid], ['BW_PAYMENT_TOO_HIGH', 'È molto più del totale del preventivo. Controlla l’importo.', false], '$10,500 on $3,500: refused, in their language');
  const tip = await got(3800);
  ok(!tip.error && (await gigOf(x.G)).paid, `$3,800, with a tip: recorded (${tip.error ?? 'ok'})`);
  const del = async () => (await as('authenticated', ANNA, `DELETE FROM quotes WHERE id = $1 RETURNING id`, [x.Q]))[0];
  const plain = await accepted({ paid: false });
  same([(await as('authenticated', ANNA, `DELETE FROM quotes WHERE id = $1 RETURNING id`, [plain.Q]))[0], (await as('authenticated', ANNA, `SELECT kept_amount FROM events LIMIT 1`))[0]?.code], [{ id: plain.Q }, '42501'], 'a quote with no money is deleted, by an app that can’t read a gig’s money');
  const no = await del();
  same([no?.hint, !!(await quoteOf(x.Q))], ['BW_QUOTE_HAS_MONEY', true], 'a quote with money recorded isn’t deleted');
  await quiet(`UPDATE events SET deposit_paid = false, payment_status = 'pending' WHERE id = '${x.G}'; UPDATE quote_links SET deposit_received_amount = NULL WHERE quote_id = '${x.Q}'`);
  same((await del())?.id, x.Q, 'the payment taken back: it can be');
  const y = await accepted();
  const band = await db.query(`DELETE FROM bands WHERE id = $1`, [id(999)]).then(() => 'ok', (e) => e.message);
  ok(band === 'ok' && !!(await quoteOf(y.Q)), 'the owner’s own deletes go through as before');
}
// ── 9. write to the band from the contract ─────────────────────────────────
{
  const x = await accepted({ paid: false });
  const contract = async (n, email, event) => {
    const token = String(n).repeat(64).slice(0, 64);
    await quiet(`INSERT INTO contracts (id, band_id, event_id, title, type, status, client_name, client_email, content, sent_at, created_by, view_token, view_token_email)
      VALUES ('${id(500 + n)}', '${BAND}', ${event ? `'${event}'` : 'NULL'}, 'Contract', 'contract', 'sent', 'Emma Carter', '${email}', 'Terms', now(), '${ANNA}', '${token}', '${email}')`);
    return token;
  };
  const write = async (t, body) => (await as('anon', null, `SELECT bw_contract_message($1, $2) AS v`, [t, body]))[0];
  const linked = await contract(1, 'emma@example.com', x.G);
  same((await write(linked, 'Here is the signed copy')).v, { sent: true }, 'the client writes from the contract');
  same((await q(`SELECT body FROM quote_activity WHERE quote_id = $1 AND kind = 'client_message'`, [x.Q])).map((r) => r.body), ['Here is the signed copy'], 'it is in the quote’s conversation');
  const alone = await contract(2, 'planner@example.com', x.G);
  same((await write(alone, 'Signed!')).v, { sent: true }, 'someone else’s contract for the same gig');
  same([(await q(`SELECT 1 FROM quote_activity WHERE kind = 'client_message'`)).length, (await q(`SELECT title FROM notifications WHERE data ->> 'kind' = 'contract_message' AND type = 'quote_message' ORDER BY user_id`)).map((r) => r.title)], [1, ['Emma Carter wrote about the contract', 'Emma Carter ha scritto sul contratto']], 'not in the client’s conversation: the admins are told');
  same([(await write('c'.repeat(64), 'x')).v, (await write(alone, '  ')).code], [null, '22023'], 'a wrong link, an empty message: nothing');
  await db.exec('DELETE FROM notifications; DELETE FROM net.calls');
  await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
  const long = 'à'.repeat(1999);
  same((await write(alone, long)).v, { sent: true }, 'a message of 2,000 letters');
  same([(await q(`SELECT DISTINCT body FROM notifications`)).map((r) => r.body), (await q(`SELECT max(length(body ->> 'body')) <= 2000 AS fits, count(*)::int AS n FROM net.calls`))[0]], [[`"${long}"`], { fits: true, n: 2 }], 'is kept whole in the notice, and both phones ring');
  const sent = [];
  for (let i = 0; i < 9; i++) sent.push((await write(alone, `n ${i}`)).v?.sent);
  same(sent, Array(9).fill(true), 'ten in an hour go');
  // Two sent in the same instant are two (this database's clock has milliseconds).
  await quiet(`UPDATE notifications SET created_at = now() WHERE data ->> 'kind' = 'contract_message'`);
  same([(await write(alone, 'one more')).code, (await q(`SELECT DISTINCT body FROM notifications WHERE data ->> 'kind' = 'contract_message'`)).length], ['54000', 10], 'the eleventh doesn’t, however close they came');
}
// ── 10. money typed as "Other payments", and the paper of a change ─────────
{
  // The balance asked on $3,500: $1,050 of deposit and $500 typed as another payment, $1,950 left.
  const balance = (over = {}) => ({ v: 1, currency: 'USD', total: 3500, received: [{ label: 'Deposit received', amount: 1050 }, { label: 'Already paid', amount: 500 }], other: 500, amount: 1950, amountLabel: '$1,950.00', dueDate: d0, reference: 'Q-7', bank: null, stripeUrl: null, cash: 'Cash', note: null, ...over });
  const asked = async (x, over = {}) => {
    await quiet(`UPDATE quote_links SET balance = '${JSON.stringify(balance(over))}', balance_sent = '${JSON.stringify(balance(over))}', balance_version = 1, balance_at = now(), balance_sent_at = now() WHERE quote_id = '${x.Q}'`);
    return x;
  };
  const linkOf = (Q) => one(`SELECT balance_sent AS sent, balance_sent_at AS at, balance_send_pending AS pending, accepted_pdf_url AS pdf, pdf_url, change ->> 'status' AS change FROM quote_links WHERE quote_id = $1`, [Q]);
  const other = async (Q) => (await one(`SELECT (balance_sent ->> 'other')::float AS n FROM quote_links WHERE quote_id = $1`, [Q]))?.n ?? null;
  const x = await asked(await accepted());
  same([(await view(x.token)).balance?.amount, (await view(x.token)).other_paid ?? null], [1950, null], 'the balance asked is on the page');
  await quiet(`UPDATE quote_links SET balance_send_pending = '{"version":1,"sent":{"total":3500,"amount":1950},"sent_at":"2026-01-01T00:00:00Z","kind":"balance_requested"}' WHERE quote_id = '${x.Q}'`);
  await ask(x, HOUR, NEWPAGE);
  await quiet(`UPDATE quote_links SET pdf_url = 'https://x.example/asking.pdf', pdf_version = version WHERE quote_id = '${x.Q}'`);
  same([(await view(x.token)).balance?.amount, await other(x.Q)], [1950, 500], 'asked: the balance is still the accepted one');
  const yes = (await answer(x.token, 'accept', 2)).v;
  const l = await linkOf(x.Q);
  same([l.sent?.other, l.sent?.total, l.sent?.amount, l.at, l.pending], [500, 4000, 2450, null, null], 'the yes: the $500 are still there, the new balance is $2,450, and nobody has asked for it yet');
  same([yes.balance ?? null, yes.other_paid ?? null, yes.deposit_paid_amount], [null, 500, 1050], 'the page asks for no balance, and says the $500 beside the deposit');
  same([yes.pdf_url ?? null, l.pdf, l.pdf_url], [null, null, null], 'the PDF that asked for the yes is no paper of what they accepted');
  same((await as('authenticated', ANNA, `SELECT bw_quote_balance_send_failed($1, 1) AS v`, [x.Q]))[0].v, false, 'an email that failed before the change doesn’t put the old balance back');
  const mine2 = (await as('authenticated', ANNA, `SELECT bw_money_overview($1, current_date, current_date + 90) AS v`, [BAND]))[0];
  same(mine2.v?.gigs.find((g) => g.id === x.G)?.balance?.other ?? mine2, 500, 'Money knows it too');
  // Dated: the day the balance that says it was asked, so the year it came in is one for everybody.
  await quiet(`INSERT INTO quote_activity (quote_id, band_id, kind, version, created_at) VALUES ('${x.Q}', '${BAND}', 'balance_requested', 1, '2024-03-05T15:00:00Z')`);
  const overview = async (from, to) => (await as('authenticated', ANNA, `SELECT bw_money_overview($1, $2, $3) AS v`, [BAND, from, to]))[0].v.gigs.map((g) => [g.id, g.balance?.other_on]);
  same(await overview('2024-03-01', '2024-03-31'), [[x.G, '2024-03-05']], 'the $500 are money of the day they were recorded: the gig is read with that month too');
  same(await overview('2024-04-01', '2024-04-30'), [], 'and with no other');
  // Twice: what was typed stays, whatever the number of changes.
  await ask(x, { base_fee: 4200 }, page({ end: '23:59', total: 4200, totalLabel: '$4,200.00', deposit: { required: true, amount: 1260 } }));
  await answer(x.token, 'accept', 3);
  same([(await linkOf(x.Q)).sent?.other, (await linkOf(x.Q)).sent?.amount], [500, 2650], 'changed twice: still there');
  // Under what came in: $1,050 + $500 are more than $1,400.
  const low = await ask(await asked(await accepted()), { base_fee: 1400 }, page({ total: 1400, totalLabel: '$1,400.00', deposit: { required: true, amount: 420 } }));
  same([low.code, JSON.parse(low.detail ?? '{}').received], ['BWQ37', 1550], 'less than the deposit and the $500 together: refused');
  // By phone, down, a day only, no.
  const phone = await asked(await accepted({ paid: false }), { received: [{ label: 'Already paid', amount: 500 }], amount: 3000 });
  await ask(phone, { base_fee: 3000 }, page({ total: 3000, totalLabel: '$3,000.00', deposit: { required: true, amount: 900 } }), { said: true });
  same([(await linkOf(phone.Q)).sent?.amount, (await linkOf(phone.Q)).at, (await view(phone.token)).other_paid], [2500, null, 500], 'already agreed, cheaper, no deposit in: $2,500 left');
  const day = await asked(await accepted());
  await ask(day, { event_date: d1 }, page({ date: d1 }));
  await answer(day.token, 'accept', 2);
  same([(await linkOf(day.Q)).sent?.amount, !!(await linkOf(day.Q)).at, (await view(day.token)).balance?.amount], [1950, true, 1950], 'another day at the same price: the balance asked goes on');
  const no = await asked(await accepted());
  await quiet(`UPDATE quote_links SET accepted_pdf_url = 'https://x.example/first.pdf' WHERE quote_id = '${no.Q}'`);
  await ask(no, HOUR, NEWPAGE);
  await answer(no.token, 'decline', 2);
  same([(await linkOf(no.Q)).sent?.amount, !!(await linkOf(no.Q)).at, (await linkOf(no.Q)).pdf], [1950, true, 'https://x.example/first.pdf'], 'a no: everything as it was');
  // A balance of before 185 says it only by its line, in the page's language.
  const old = await asked(await accepted(), { other: undefined, received: [{ label: 'Acconto ricevuto', amount: 1050 }, { label: 'Già pagato', amount: 500 }] });
  await ask(old, HOUR, NEWPAGE, { said: true });
  same([(await linkOf(old.Q)).sent?.amount, (await view(old.token)).other_paid], [2450, 500], 'a balance of an older app too');
  const oldNone = await asked(await accepted(), { other: undefined, received: [{ label: 'Acconto ricevuto', amount: 1050 }], amount: 2450 });
  await ask(oldNone, HOUR, NEWPAGE, { said: true });
  same([(await linkOf(oldNone.Q)).sent?.amount, (await view(oldNone.token)).other_paid ?? null], [2950, null], 'its deposit isn’t another payment');
  // The balance paid, the gig deleted: paid in full all the same.
  const paid = await asked(await accepted());
  await quiet(`UPDATE quote_links SET balance_paid_at = now() WHERE quote_id = '${paid.Q}'; UPDATE quotes SET converted_to_event_id = NULL WHERE id = '${paid.Q}'; DELETE FROM events WHERE id = '${paid.G}'`);
  same((await ask(paid, HOUR, NEWPAGE)).code, 'BWQ35', 'the balance paid, with no gig any more: its price can’t change');
  // Only the $500: a quote with money isn't deleted, and in a replace they go with it.
  const only = await asked(await accepted({ paid: false }), { received: [{ label: 'Already paid', amount: 500 }], amount: 3000 });
  same((await as('authenticated', ANNA, `DELETE FROM quotes WHERE id = $1 RETURNING id`, [only.Q]))[0]?.hint, 'BW_QUOTE_HAS_MONEY', 'a quote with $500 typed on it isn’t deleted');
  const replace = async (a, b) => (await as('authenticated', ANNA, `SELECT bw_quote_replace($1, $2) AS v`, [a.Q, b.Q]))[0].v;
  for (const [link, words] of [[true, 'with its page'], [false, 'marked by phone, with no page']]) {
    const day2 = (await one(`SELECT (current_date + ${link ? 50 : 51})::text AS d`)).d;
    const first = await asked(await accepted({ day: day2 }));
    const copy = await accepted({ day: day2, paid: false, link });
    await quiet(`UPDATE quotes SET base_fee = 4000, total = 4000, subtotal = 4000, net_amount = 4000, deposit_amount = 1200 WHERE id = '${copy.Q}'; UPDATE events SET fee = 4000 WHERE id = '${copy.G}'`);
    same([(await replace(copy, first)).done, await other(copy.Q), (await linkOf(copy.Q))?.sent?.amount, (await linkOf(copy.Q))?.at ?? null], [true, 500, 2450, null], `the copy takes the first one’s place, ${words}: the $500 go with it`);
  }
  // The same price: what the first one asked is still what is left to ask. Nothing is new, and nothing is asked again.
  for (const [n, link, words] of [[53, true, 'with its page'], [54, false, 'marked by phone, with no page']]) {
    const [d, on] = [(await one(`SELECT (current_date + ${n})::text AS d`)).d, `2024-0${n - 48}-06`];
    const first = await asked(await accepted({ day: d }));
    await quiet(`INSERT INTO quote_activity (quote_id, band_id, kind, version, created_at) VALUES ('${first.Q}', '${BAND}', 'balance_requested', 1, '${on}T15:00:00Z')`);
    const copy = await accepted({ day: d, paid: false, link });
    await quiet(`UPDATE quote_links SET balance_sent_at = '${on}T15:00:00Z' WHERE quote_id = '${first.Q}'`);
    same((await replace(copy, first)).done, true, `the copy at the same price, ${words}`);
    const l = await linkOf(copy.Q);
    same([l?.sent?.amount, l?.sent?.other, l?.at?.toISOString?.() ?? l?.at], [1950, 500, `${on}T15:00:00.000Z`], 'the balance the client was asked goes on as asked');
    if (link) same([(await view(copy.token)).balance?.amount, (await view(copy.token)).other_paid ?? null], [1950, null], 'and the copy’s page shows it');
    same((await overview(on, on)).map(([g]) => g), [first.G], 'the $500 keep their day');
  }
  {
    const d = (await one(`SELECT (current_date + 55)::text AS d`)).d;
    const first = await asked(await accepted({ day: d }));
    await quiet(`INSERT INTO quote_activity (quote_id, band_id, kind, version, created_at) VALUES ('${first.Q}', '${BAND}', 'balance_requested', 1, '2024-07-08T15:00:00Z')`);
    const copy = await accepted({ day: d, paid: false });
    await quiet(`UPDATE quotes SET base_fee = 4000, total = 4000, subtotal = 4000, net_amount = 4000, deposit_amount = 1200 WHERE id = '${copy.Q}'; UPDATE events SET fee = 4000 WHERE id = '${copy.G}'`);
    await replace(copy, first);
    same(await overview('2024-07-01', '2024-07-31'), [[first.G, '2024-07-08']], 'at another price too');
  }
  const day3 = (await one(`SELECT (current_date + 52)::text AS d`)).d;
  const [keep, copy] = [await accepted({ day: day3 }), await asked(await accepted({ day: day3, paid: false }), { received: [{ label: 'Already paid', amount: 500 }], amount: 3000 })];
  same((await replace(copy, keep)).reason, 'money_on_both', 'the $500 on the copy are money there');
}
// ── 10a. the day to pay the balance by, when the gig moves ─────────────────
// With the 352 of a8274c18a the client was asked for the balance by the old day of the gig.
{
  const day = async (n) => (await one(`SELECT (bw_money_today() + ${n})::text AS d`)).d;
  const D = Object.fromEntries(await Promise.all([-30, -1, 0, 10, 20, 60, 67, 74, 75, 80, 90, 97, 104].map(async (n) => [n, await day(n)])));
  const pay = (due) => ({ v: 1, currency: 'USD', total: 3500, received: [{ label: 'Deposit received', amount: 1050 }], other: 0, amount: 2450, amountLabel: '$2,450.00', dueDate: due, reference: 'Q-7', cash: 'Cash', pdfUrl: 'https://x.example/balance.pdf' });
  const owes = async (due, { link = `balance_paid_at = NULL`, gig = null } = {}) => {
    const x = await accepted({ day: D[60] });
    await quiet(`UPDATE quote_links SET balance = '${JSON.stringify(pay(due))}', balance_sent = '${JSON.stringify(pay(due))}', balance_version = 1, balance_at = now(), balance_sent_at = now(), ${link} WHERE quote_id = '${x.Q}'${gig ? `; UPDATE events SET ${gig} WHERE id = '${x.G}'` : ''}`);
    return x;
  };
  const due = async (x) => {
    const l = await one(`SELECT balance ->> 'dueDate' AS draft, balance_sent ->> 'dueDate' AS sent, balance_sent ->> 'pdfUrl' AS pdf, balance_sent_at IS NOT NULL AS asked FROM quote_links WHERE quote_id = $1`, [x.Q]);
    return l.draft === l.sent && l.asked ? [l.sent, l.pdf ? 'its PDF' : 'no PDF'] : l;
  };
  // [asked by, the gig goes to, asked by after, words]
  const CASES = [
    [60, 80, 80, 'the gig’s own day: its new one, later'],
    [60, 20, 20, 'or sooner'],
    [67, 80, 87, '7 days after the gig: 7 after its new day'],
    [74, 80, 94, '14 days after: the same'],
    [10, 80, 10, 'a day picked by hand stays'],
    [10, 20, 10, 'also when the gig comes sooner'],
    [20, 10, 10, 'unless it would now fall after the gig: the gig’s day'],
    [75, 80, 75, 'a day picked after the gig stays'],
  ];
  for (const [from, to, want, words] of CASES) {
    const [due0, to0, want0] = [await day(from), await day(to), await day(want)];
    const kept = from === want ? 'its PDF' : 'no PDF';
    const yes = await owes(due0);
    await ask(yes, { event_date: to0 }, page({ date: to0 }));
    same(await due(yes), [due0, 'its PDF'], `asked by day ${from}, the gig on 60 to ${to}: as it was while the client hasn’t answered`);
    const v = (await answer(yes.token, 'accept', 2)).v;
    same([await due(yes), v?.balance?.dueDate, v?.balance?.amount], [[want0, kept], want0, 2450], `the client’s yes, ${words}`);
    const said = await owes(due0);
    await ask(said, { event_date: to0 }, page({ date: to0 }), { said: true });
    same(await due(said), [want0, kept], 'already agreed: the same');
    const moved = await owes(due0);
    await q(`UPDATE events SET event_date = $2 WHERE id = $1`, [moved.G, to0]);
    same(await due(moved), [want0, kept], 'the gig moved from its own page: the same');
  }
  const past = await owes(D[60]);
  await quiet(`UPDATE events SET status = 'confirmed' WHERE id = '${past.G}'`);
  await q(`UPDATE events SET event_date = $2 WHERE id = $1`, [past.G, D[-1]]);
  same(await due(past), [D[0], 'no PDF'], 'a new day already past: due today, never before');
  const overdue = await owes(D[-1]);
  await q(`UPDATE events SET event_date = $2 WHERE id = $1`, [overdue.G, D[80]]);
  same(await due(overdue), [D[-1], 'its PDF'], 'a day picked by hand that has passed stays: the client is late');
  const no = await owes(D[60]);
  await ask(no, { event_date: D[80] }, page({ date: D[80] }));
  await answer(no.token, 'decline', 2);
  same(await due(no), [D[60], 'its PDF'], 'a no: the day it was');
  for (const [words, over] of [['the balance paid', { link: 'balance_paid_at = now()' }], ['the gig paid', { gig: `payment_status = 'paid', paid_amount = 3500` }]]) {
    const paid = await owes(D[60], over);
    await ask(paid, { event_date: D[80] }, page({ date: D[80] }), { said: true });
    same([await due(paid), (await gigOf(paid.G)).day], [[D[60], 'its PDF'], D[80]], `${words}: the gig moves, the balance is never touched`);
  }
  const up = await owes(D[60]);
  await ask(up, { ...HOUR, event_date: D[80] }, { ...NEWPAGE, date: D[80] }, { said: true });
  const l = await one(`SELECT balance_sent AS sent, balance_sent_at AS at FROM quote_links WHERE quote_id = $1`, [up.Q]);
  same([l.sent.dueDate, l.sent.amount, l.at], [D[80], 2950, null], 'the price too: the balance to ask again starts from the new day');
  const alone = await owes(D[60]);
  await quiet(`UPDATE quotes SET converted_to_event_id = NULL WHERE id = '${alone.Q}'; DELETE FROM events WHERE id = '${alone.G}'`);
  await ask(alone, { event_date: D[80] }, page({ date: D[80] }), { said: true });
  same(await due(alone), [D[80], 'no PDF'], 'no gig yet: the quote’s day');
  const mailing = await owes(D[20], { link: `balance_send_pending = '${JSON.stringify({ version: 1, kind: 'balance_requested', activity: [], sent: pay(D[60]), sent_at: '2026-01-01T00:00:00Z' })}'` });
  await q(`UPDATE events SET event_date = $2 WHERE id = $1`, [mailing.G, D[80]]);
  await q(`UPDATE events SET event_date = $2 WHERE id = $1`, [mailing.G, D[10]]);
  await as('authenticated', ANNA, `SELECT bw_quote_balance_send_failed($1, 1)`, [mailing.Q]);
  same((await one(`SELECT balance_sent ->> 'dueDate' AS d FROM quote_links WHERE quote_id = $1`, [mailing.Q])).d, D[10], 'the email on its way doesn’t leave: the balance that comes back has the new day too');
  for (const odd of ['soon', '2027-02-31', null]) {
    const x = await owes(odd);
    await q(`UPDATE events SET event_date = $2 WHERE id = $1`, [x.G, D[80]]);
    same([(await due(x))[0], (await gigOf(x.G)).day], [odd, D[80]], `a day written badly (${odd}): the gig moves all the same`);
  }

  // The gig moved on its own page, then the quote: both orders, one day on the page, in the email and on the row.
  const { paidAndLeft } = await import(`file://${REPO}/supabase/functions/_shared/quote-money.ts`);
  const move = (x, n) => q(`UPDATE events SET event_date = $2 WHERE id = $1`, [x.G, D[n]]);
  const asks = async (x, n, over = {}) => ask(x, { event_date: D[n], ...over }, page({ date: D[n], ...(over.event_time_end ? { end: over.event_time_end.slice(0, 5) } : {}) }));
  for (const [picked, own, quote, want, words] of [
    [60, 67, 67, 67, 'the gig is there already: its own day'],
    [67, 67, 67, 74, 'the gig is there already: 7 days after'],
    [60, 80, 67, 67, 'the gig somewhere else first'],
    [75, 80, 80, 75, 'a day picked after the gig'],
    [20, 10, 80, 20, 'a day picked by hand, pulled back by the first move'],
  ]) {
    const x = await owes(D[picked]);
    await move(x, own);
    const page0 = (await view(x.token)).balance.dueDate;
    await asks(x, quote);
    const v = await view(x.token);
    same([paidAndLeft(v).dueDate, paidAndLeft(v, { change: true }).dueDate], [page0, D[want]], `gig 60 to ${own} on its page, the quote then to ${quote}, asked by ${picked}: the page as it was, the email the day it would be (${words})`);
    await answer(x.token, 'accept', 2);
    same((await due(x))[0], D[want], 'and the yes gives that day');
  }
  // The balance sent after the gig had moved; the quote then says the day it is on.
  const later = await owes(D[60]);
  await move(later, 67);
  await quiet(`UPDATE quote_links SET balance = '${JSON.stringify(pay(D[67]))}', balance_sent = '${JSON.stringify(pay(D[67]))}' WHERE quote_id = '${later.Q}'`);
  await asks(later, 67);
  same(paidAndLeft(await view(later.token), { change: true }).dueDate, D[67], 'asked by the gig’s new day already: not moved a second time');
  await answer(later.token, 'accept', 2);
  same(await due(later), [D[67], 'its PDF'], 'nor by the yes');
  // Only the hours change: the gig stays where its own page put it.
  const hours = await owes(D[60]);
  await move(hours, 80);
  await ask(hours, { event_time_end: '23:30:00' }, page({ date: D[60], end: '23:30' }));
  same([paidAndLeft(await view(hours.token), { change: true }).dueDate, (await answer(hours.token, 'accept', 2)).v?.balance?.dueDate], [D[80], D[80]], 'a change with no day in it: the day it has');

  // Moved to a day already past, then put back: as it was, a day picked by hand too. Late stays late.
  for (const [picked, words] of [[60, 'the gig’s day'], [67, '7 days after'], [20, 'picked by hand']]) {
    const x = await owes(D[picked]);
    await move(x, -30);
    const held = (await due(x))[0];
    await move(x, 60);
    same([held, (await due(x))[0]], [D[0], D[picked]], `moved to a past day by mistake and put back (${words}): due today meanwhile, then its own day`);
  }
  const pulled = await owes(D[20]);
  await move(pulled, 10);
  await move(pulled, 60);
  same((await due(pulled))[0], D[20], 'picked by hand, the gig sooner and back: its own day');
  const over = await owes(D[-1]);
  await quiet(`UPDATE events SET event_date = '${D[-1]}' WHERE id = '${over.G}'`);
  await quiet(`UPDATE quote_links SET balance = '${JSON.stringify(pay(D[-1]))}', balance_sent = '${JSON.stringify(pay(D[-1]))}' WHERE quote_id = '${over.Q}'`);
  await move(over, -30);
  same((await due(over))[0], D[-30], 'a gig played and not paid, its date put right: still late, not due today');

  // The one kept for an email that fails is the only one: it goes with the gig too.
  const only = await owes(D[60], { link: `balance_send_pending = '${JSON.stringify({ version: 1, sent: pay(D[60]) })}'` });
  await quiet(`UPDATE quote_links SET balance = NULL, balance_sent = NULL WHERE quote_id = '${only.Q}'`);
  await move(only, 80);
  same((await one(`SELECT balance_send_pending #>> '{sent,dueDate}' AS d FROM quote_links WHERE quote_id = $1`, [only.Q])).d, D[80], 'only the balance kept for a failed email: its day moves');
  const still = await owes(D[20], { link: `balance_send_pending = '${JSON.stringify({ version: 1, sent: pay(D[60]) })}'` });
  await move(still, 80);
  same((await one(`SELECT balance_send_pending #>> '{sent,dueDate}' AS d FROM quote_links WHERE quote_id = $1`, [still.Q])).d, D[80], 'and when the other two stay');

  // Paid, moved, the payment undone: nothing changes while it is paid, then the day follows.
  for (const [picked, want] of [[60, 80], [67, 87], [10, 10]]) {
    const x = await owes(D[picked]);
    await as('authenticated', ANNA, `SELECT bw_quote_balance_mark_paid($1, true)`, [x.Q]);
    await move(x, 80);
    const paid = await due(x);
    await as('authenticated', ANNA, `SELECT bw_quote_balance_mark_paid($1, false)`, [x.Q]);
    same([paid, (await due(x))[0]], [[D[picked], 'its PDF'], await day(want)], `paid, moved, not paid after all (asked by ${picked}): the day it would have`);
  }
  const byGig = await owes(D[60], { gig: `payment_status = 'paid', paid_amount = 3500` });
  await move(byGig, 80);
  await q(`UPDATE events SET payment_status = 'partial' WHERE id = $1`, [byGig.G]);
  same((await due(byGig))[0], D[80], 'the same when it was marked on the gig');
  const again = await owes(D[60]);
  await as('authenticated', ANNA, `SELECT bw_quote_balance_mark_paid($1, true)`, [again.Q]);
  await as('authenticated', ANNA, `SELECT bw_quote_balance_mark_paid($1, false)`, [again.Q]);
  same(await due(again), [D[60], 'its PDF'], 'paid and undone, the gig where it was: nothing to do');

  // One lock order, quote, link, gig. The gig's trigger comes the other way: it never waits for the link.
  const src = async (fn) => (await one(`SELECT string_agg(prosrc, '') AS s FROM pg_proc WHERE proname = $1`, [fn])).s.replace(/--.*$/gm, '');
  const locks = async (fn) => [...(await src(fn)).matchAll(/FROM public\.(quotes|quote_links|events) \w+(?:(?!FROM public|LOOP)[^;])*?FOR (?:NO KEY )?UPDATE[^;]*/g)].map((m) => `${m[1]}${/SKIP LOCKED/.test(m[0]) ? ', skip' : ''}`);
  same([await locks('bw_trg_event_balance_day'), (await src('bw_quote_change_respond')).indexOf('bw_quote_lock_for_token') < (await src('bw_quote_change_respond')).indexOf('FROM public.quote_links'), await locks('bw_quote_change_respond')],
    [['quote_links, skip'], true, ['quote_links', 'events']], 'the client’s answer: quote, link, gig. The gig’s trigger takes the link only when it is free');
  const seq = async (fn) => (await locks(fn)).map((t) => ['quotes', 'quote_links', 'events'].indexOf(t));
  for (const fn of ['bw_quote_change_ask', 'bw_quote_change_settle', 'bw_quote_replace', 'bw_quote_balance_mark_paid']) {
    const s = await seq(fn);
    ok(s.length > 1 && s.every((n, i) => !i || n >= s[i - 1]), `${fn}: the same order (${s})`);
  }
  const busy = await owes(D[60]);
  const def = (await one(`SELECT pg_get_functiondef('bw_trg_event_balance_day'::regproc) AS d`)).d;
  await db.exec(def.replace('FOR UPDATE SKIP LOCKED', 'AND false'));
  const refused = await q(`UPDATE events SET event_date = $2 WHERE id = $1`, [busy.G, D[80]]).then(() => null, (e) => e.code);
  await db.exec(def);
  same([refused, (await gigOf(busy.G)).day, (await due(busy))[0]], ['55P03', D[60], D[60]], 'the link held all along by the client’s answer: the move is refused, to try again, and nothing is half done');
  await move(busy, 80);
  same((await due(busy))[0], D[80], 'tried again: moved');
}
// ── 10b. a yes given by phone before the page went out ─────────────────────
{
  const draftOf = async (over = {}) => {
    const y = await accepted({ day: over.day ?? d0, paid: false });
    await quiet(`UPDATE quote_links SET status = 'draft', sent_at = NULL, responded_at = NULL, accepted_snapshot = NULL, accepted_version = NULL, accepted_name = NULL, pdf_url = 'https://x.example/q.pdf', pdf_version = 1 WHERE quote_id = '${y.Q}';
      UPDATE quotes SET accepted_at = '2026-01-02T03:04:05Z' WHERE id = '${y.Q}'; DELETE FROM quote_activity WHERE quote_id = '${y.Q}'`);
    if (over.by !== null) await quiet(`INSERT INTO quote_activity (quote_id, band_id, kind, body, version, actor_id, created_at) VALUES ('${y.Q}', '${BAND}', 'accepted', 'Emma Carter', 1, '${ANNA}', '2026-01-02T03:04:05Z')`);
    return y;
  };
  const sent = async (y, channel = 'copy') => (await as('authenticated', ANNA, `SELECT bw_quote_link_mark_sent($1, 'sent', $2, $3, 1) AS v`, [y.Q, channel, y.token]))[0];
  const row = (y) => one(`SELECT status, sent_at IS NOT NULL AS sent, responded_at AS at, accepted_snapshot IS NOT NULL AS page, accepted_version AS version, accepted_pdf_url AS pdf FROM quote_links WHERE quote_id = $1`, [y.Q]);
  const y = await draftOf();
  same((await sent(y)).v, 'accepted', 'sent for the first time after a yes given by phone: the page is accepted, as the quote is');
  const v = await view(y.token);
  same([v.status, v.accepted_by_band, v.quote.total, v.accepted_at?.slice(0, 10)], ['accepted', 'Anna Reed', 3500, '2026-01-02'], 'it says who in the band recorded it, and when: nothing to accept');
  same([(await row(y)).version, (await row(y)).pdf], [1, 'https://x.example/q.pdf'], 'the version accepted is the one sent, with its PDF');
  same((await q(`SELECT kind FROM quote_activity WHERE quote_id = $1 ORDER BY created_at`, [y.Q])).map((a) => a.kind), ['accepted', 'sent'], 'one yes in the history, and the send');
  same(((await ask(y, HOUR, NEWPAGE)).v ?? {}).version, 2, 'and a change can be asked on it');
  const none = await draftOf({ by: null });
  await sent(none);
  same([(await view(none.token)).status, (await view(none.token)).accepted_by_band ?? null, (await view(none.token)).accepted_name ?? null], ['accepted', null, null], 'nobody on record: accepted, with no name made up');
  const failed = await draftOf();
  await sent(failed, 'email');
  same((await as('authenticated', ANNA, `SELECT bw_quote_link_send_failed($1, 1) AS v`, [failed.Q]))[0].v, true, 'the email didn’t go out: taken back');
  same(await row(failed), { status: 'draft', sent: false, at: null, page: false, version: null, pdf: null }, 'the page is a draft again');
  same((await quoteOf(failed.Q)).status, 'accepted', 'the quote stays accepted');
  await sent(failed, 'email');
  same((await view(failed.token)).status, 'accepted', 'and the next send puts it right again');
  // Sent before 352, still asking: the next send says it too. An open quote stays a question.
  const old = await draftOf();
  await quiet(`UPDATE quote_links SET status = 'viewed', sent_at = now() WHERE quote_id = '${old.Q}'`);
  await sent(old);
  same((await view(old.token)).status, 'accepted', 'a page that went out still asking: put right by the next send');
  const open = await draftOf();
  await quiet(`UPDATE quotes SET status = 'sent' WHERE id = '${open.Q}'`);
  same([(await sent(open)).v, (await view(open.token)).status], ['sent', 'sent'], 'a quote nobody answered: sent, as before');
}
// ── 11. twice, the check, the rights, the undo ─────────────────────────────
const mine = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
same(schemaDiff(mine, await schemaOf(db)), [], 'run twice: the same');
const rows = await q(readFileSync(`${REPO}/supabase/checks/352_change_accepted_quote.sql`, 'utf8'));
ok(rows.length > 0 && rows.every((r) => r.ok === true), `its check: every row true (${rows.filter((r) => !r.ok).map((r) => r.what)})`);
const seen = async () => (await q(readFileSync(`${REPO}/supabase/checks/352_change_accepted_quote.sql`, 'utf8'))).filter((r) => !r.ok).length;
await db.exec(`ALTER FUNCTION bw_trg_quote_money_kept() SECURITY INVOKER`);
same(await seen(), 1, 'the trigger reading the money as who deletes (no quote could be deleted): the check says so');
await db.exec(`ALTER FUNCTION bw_trg_quote_money_kept() SECURITY DEFINER; CREATE OR REPLACE TRIGGER bw_quote_money_kept BEFORE DELETE ON quotes FOR EACH ROW EXECUTE FUNCTION bw_trg_quote_money_kept()`);
same(await seen(), 1, 'or refusing the band’s own delete too: the same');
await db.exec(readFileSync(MIG, 'utf8'));
same(await seen(), 0, 'run again: put right');
await db.exec(`ALTER TABLE events DISABLE TRIGGER bw_event_balance_day`);
same(await seen(), 1, 'the balance’s day no longer following the gig: the check says so');
await db.exec(readFileSync(MIG, 'utf8'));
same(await seen(), 0, 'run again: put right');
await quiet(`INSERT INTO quote_activity (quote_id, band_id, kind, version) SELECT id, band_id, 'change_declined', 2 FROM quotes LIMIT 1`);
// Two pages with $500 paid besides the deposit: one with the balance to ask again, one with it asked.
const pages = await q(`SELECT l.quote_id AS id, l.token, l.balance_sent_at IS NOT NULL AS asked FROM quote_links l JOIN quotes q ON q.id = l.quote_id
  WHERE l.status = 'accepted' AND l.revoked_at IS NULL AND q.status = 'accepted' AND bw_quote_other_received(l.balance_sent) = 500 AND l.balance_paid_at IS NULL AND (l.balance_sent ->> 'amount')::numeric > 0`);
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
for (const asked of [false, true]) {
  const p = pages.find((x) => x.asked === asked);
  const b = (await view(p.token)).balance;
  const kept = await one(`SELECT (balance_sent ->> 'other')::float AS other, balance_sent_at IS NOT NULL AS asked FROM quote_links WHERE quote_id = $1`, [p.id]);
  // The page shows a balance only over zero (balanceOf in src/quote.ts, since 168).
  same([(b?.amount ?? 0) > 0, kept], [asked, { other: 500, asked }], asked ? 'after the undo, the balance the client was asked is still on the page' : 'and one nobody asked for isn’t, while the $500 stay on record');
}
const left = schemaDiff(before, await schemaOf(db)).filter((l) => !/quote_activity_kind_check/.test(JSON.stringify(l)));
ok(left.length === 0, `the undo, run twice, leaves the database of before (${left.join('; ')})`);
await db.exec(readFileSync(MIG, 'utf8'));
same(schemaDiff(mine, await schemaOf(db)), [], 'undone and done again: as it was');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
