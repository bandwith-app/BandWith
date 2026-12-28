// Migration 350: who hasn't answered is reminded, and what each one said about a possible date isn't lost. On the whole
// real schema. Failing first: with /dev/null as 350 nobody can be reminded, who said "I can't" is told "Gig confirmed", and
// "only this date" on the same day says "new date". With the 350 of e829b85bf (before the review of Dec 28) the roads
// through a quote tell "Date confirmed" to who said "I can't", and the ones after it fail. With the 350 of a6d0a436d a gig
// that moves keeps its sub's yes for a day they never said yes to. With the 350 of b81bf6fe3 so does a gig that is a possible
// date again (or a draft), moved, then confirmed: the lineup's yes too.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node answers_reminded_and_kept.pglite.mjs <repo>
//   node answers_reminded_and_kept.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { readFileSync } from 'node:fs';

const real = Date.now.bind(Date);
let shift = 0;
Date.now = () => real() + shift;
const clock = (iso) => { shift = Date.parse(iso) - real(); };
clock('2026-12-28T17:00:00Z'); // Monday noon in New York

const { PGlite } = await import('@electric-sql/pglite');
const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
const { uuid_ossp } = await import('@electric-sql/pglite/contrib/uuid_ossp');
const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/350_answers_reminded_and_kept.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => { const [a, b] = [JSON.stringify(is), JSON.stringify(want)]; ok(a === b, a === b ? msg : `${msg}: ${a}, not ${b}`); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, SAM, LEO, MIA, JO, KIM, GONE, OUT, BAND] = [1, 2, 3, 4, 5, 6, 7, 8, 90].map(id);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '345' });
// Production's rights, no more: an app reads the columns 071 and 081 give, never the whole table, and writes the rows its rules let it.
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT INSERT, UPDATE, DELETE ON events, event_members TO authenticated`);
const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
const applied = await schemaOf(db);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message }];
  }
};
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
for (const [u, name, lang] of [[ANA, 'Ana', 'en'], [SAM, 'Sam', 'en'], [LEO, 'Leo', 'en'], [MIA, 'Mia', 'it'], [JO, 'Jo', 'de'], [KIM, 'Kim', 'en'], [GONE, 'Gone', 'en'], [OUT, 'Out', 'en']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${name}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, name, `${name}@example.com`, lang]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);
for (const u of [ANA, SAM, LEO, MIA, JO, KIM, GONE]) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [BAND, u, u === ANA || u === SAM ? 'admin' : 'member']);

const make = async (e, over = {}, lineup = {}) => {
  const f = { band_id: BAND, title: 'Harbor Night', event_type: 'gig', status: 'confirmed', created_by: ANA, venue_name: 'The Loft', event_date: '2027-01-09', date: '2027-01-09', start_time: '20:00', end_time: '23:00', ...over };
  const cols = Object.keys(f);
  await q(`INSERT INTO events (id, ${cols.join(', ')}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')})`, [e, ...cols.map((c) => f[c])]);
  for (const [u, s] of Object.entries(lineup)) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, $3) ON CONFLICT (event_id, user_id) DO UPDATE SET status = excluded.status`, [e, u, s]);
  await clear();
};
const clear = () => db.exec('DELETE FROM notifications; DELETE FROM net.calls');
const told = async () => (await q(`SELECT user_id, type, title, body, data FROM notifications ORDER BY user_id, type`)).map((n) => ({ ...n }));
const of = async (u) => (await told()).filter((n) => n.user_id === u);
const pushed = async () => (await q(`SELECT body FROM net.calls`)).map((r) => `${r.body.user_id} ${r.body.data.type}`).sort();
const remind = async (who, kind, e) => { const r = (await as(who, 'SELECT bw_remind_unanswered($1, $2) AS r', [kind, e]))[0]; return r.error ?? { sent: [...r.r.sent].sort(), waiting: [...r.r.waiting].sort() }; };
const waiting = async (who, kind, e) => { const r = await as(who, 'SELECT * FROM bw_lineup_waiting($1, $2) ORDER BY user_id', [kind, e]); return r[0]?.error ?? r.map((x) => [x.user_id, !!x.reminded_at, x.said_free, x.name]); };
const status = async (e) => Object.fromEntries((await q(`SELECT user_id, status FROM event_members WHERE event_id = $1`, [e])).map((r) => [r.user_id, r.status]));

// ── Remind: a gig ───────────────────────────────────────────────────────────
const GIG = id(100);
await make(GIG, {}, { [ANA]: 'pending', [LEO]: 'confirmed', [MIA]: 'pending', [JO]: 'invited', [KIM]: 'declined', [GONE]: 'pending' });
await q(`UPDATE band_members SET is_active = false WHERE user_id = $1`, [GONE]);
await clear();
same(await waiting(ANA, 'event', GIG), [[MIA, false, false, 'Mia'], [JO, false, false, 'Jo']], 'who hasn\'t answered: not who said yes or no, not who left the band, not the leader who asks');
same(await remind(ANA, 'event', GIG), { sent: [MIA, JO], waiting: [] }, 'Remind: only those two');
{
  const [mia] = await of(MIA);
  same([mia?.type, mia?.title, mia?.body], ['event_invite', 'Manca la tua risposta: Harbor Night', 'Ana deve sapere se ci sei: sab 9 gen · 20:00.'], 'in Italian, as the notice that already asks');
  ok(mia?.data.requires_rsvp === true && mia.data.event_id === GIG, 'a tap opens the question');
  const [jo] = await of(JO);
  same(jo?.title, 'Deine Antwort fehlt: Harbor Night', 'in German');
  same(await pushed(), [`${MIA} event_invite`, `${JO} event_invite`], 'pushed once each, nobody else');
}
same(await waiting(SAM, 'event', GIG), [[ANA, false, false, 'Ana'], [MIA, true, false, 'Mia'], [JO, true, false, 'Jo']], 'the other leader sees they were reminded (and that Ana hasn\'t answered)');
same(await remind(SAM, 'event', GIG), { sent: [ANA], waiting: [MIA, JO] }, 'and can\'t send it to them again');
clock('2026-12-29T16:59:00Z');
same(await remind(ANA, 'event', GIG), { sent: [], waiting: [MIA, JO] }, 'a minute before 24 hours: not yet');
clock('2026-12-29T17:01:00Z');
await q(`UPDATE event_members SET status = 'confirmed' WHERE event_id = $1 AND user_id = $2`, [GIG, JO]);
same(await remind(ANA, 'event', GIG), { sent: [MIA], waiting: [] }, 'after 24 hours: again, but only who still hasn\'t answered');
ok(/Only band admins/.test(await remind(LEO, 'event', GIG)) && /Only band admins/.test(await waiting(LEO, 'event', GIG)), 'a member can\'t');
ok(/Only band admins/.test(await remind(OUT, 'event', GIG)) && /Only band admins/.test(await remind(ANA, 'event', id(999))), 'nor somebody outside the band, nor for what isn\'t there');
for (const [n, over, what] of [[101, { status: 'cancelled' }, 'canceled'], [102, { status: 'draft' }, 'a draft'], [103, { event_date: '2026-12-20', date: '2026-12-20' }, 'over']]) {
  await make(id(n), over, { [MIA]: 'pending' });
  same(await remind(ANA, 'event', id(n)), { sent: [], waiting: [] }, `${what}: nobody`);
}

// ── Remind: a repeating rehearsal, a poll, a possible gig ───────────────────
const REH = id(110);
await make(REH, { title: 'Tuesdays', event_type: 'rehearsal', event_date: '2026-09-01', date: '2026-09-01', is_recurring: true, recurrence_rule: JSON.stringify({ freq: 'weekly', interval: 1 }) }, { [LEO]: 'pending' });
same((await remind(ANA, 'event', REH)).sent, [LEO], 'a repeating rehearsal: reminded');
same((await of(LEO))[0]?.body, 'Ana needs to know if you’re in: Tue, Dec 29 · 8 PM.', 'of its next night');

const POLL = id(120);
await clear();
await q(`INSERT INTO rehearsal_polls (id, band_id, created_by, creator_role, title, status, invited_user_ids) VALUES ($1, $2, $3, 'admin', 'Extra rehearsal', 'polling', $4)`, [POLL, BAND, ANA, [ANA, LEO, MIA, JO]]);
await q(`INSERT INTO rehearsal_poll_options (id, poll_id, proposed_date, start_time) VALUES ($1, $2, '2027-01-20', '19:00')`, [id(121), POLL]);
await q(`INSERT INTO rehearsal_poll_votes (poll_id, option_id, user_id) VALUES ($1, $2, $3)`, [POLL, id(121), LEO]);
await q(`INSERT INTO rehearsal_poll_unavailable (poll_id, user_id) VALUES ($1, $2)`, [POLL, JO]);
await clear();
same(await remind(ANA, 'poll', POLL), { sent: [MIA], waiting: [] }, 'a poll: not who voted, not "none of these work", not who wasn\'t asked');
{
  const [n] = await of(MIA);
  same([n?.type, n?.title, n?.data.poll_id], ['rehearsal_poll', 'Manca il tuo voto: “Extra rehearsal”', POLL], 'the poll\'s own notice, which opens it');
}
same(await remind(ANA, 'poll', POLL), { sent: [], waiting: [MIA] }, 'a poll too: once in 24 hours');
await q(`UPDATE rehearsal_polls SET status = 'confirmed' WHERE id = $1`, [POLL]);
await db.exec('DELETE FROM answer_reminders');
same(await remind(ANA, 'poll', POLL), { sent: [], waiting: [] }, 'a poll locked in: nobody');

const hold = async (e, lineup) => {
  await make(e, { title: 'Secret client', status: 'tentative' }, lineup);
  await q(`INSERT INTO event_date_holds (event_id, band_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [e, BAND]);
  await clear();
};
const say = (u, e, a) => as(u, 'SELECT bw_answer_date_hold($1, $2)', [e, a]);
const POSS = id(130);
await hold(POSS, { [ANA]: 'confirmed', [LEO]: 'pending', [MIA]: 'pending', [JO]: 'pending', [KIM]: 'pending' });
await say(LEO, POSS, 'free');
await say(MIA, POSS, 'busy');
same((await remind(ANA, 'event', POSS)).sent, [JO, KIM], 'a possible gig: who said nothing about the date');
{
  const n = await told();
  ok(n.every((x) => x.type === 'date_hold') && !JSON.stringify(n).includes('Secret'), 'with the date\'s own card, never the client\'s name');
}

// ── A possible gig confirmed ────────────────────────────────────────────────
await clear();
clock('2026-12-29T18:00:00Z');
await as(ANA, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [POSS]);
same(await status(POSS), { [ANA]: 'confirmed', [LEO]: 'pending', [MIA]: 'declined', [JO]: 'pending', [KIM]: 'pending' }, '"I can\'t" is their answer; "I\'m free" is still to confirm');
same(await of(MIA), [], 'who can\'t: neither "Gig confirmed" nor "the date is free again"');
{
  const leo = await of(LEO);
  same([leo.length, leo[0]?.type, leo[0]?.title, leo[0]?.body], [1, 'event_invite', 'The gig is on: Secret client', 'You said you’re free: Sat, Jan 9 · 8 PM. Are you in?'], 'who is free is asked to confirm, once');
  same((await of(KIM)).map((n) => n.type), ['event_confirmed'], 'who said nothing: as before');
}
same((await waiting(ANA, 'event', POSS)).map(([u, , f]) => [u, f]), [[LEO, true], [JO, false], [KIM, false]], 'the leader reads who had said they are free');
await as(LEO, `UPDATE event_members SET status = 'confirmed', responded_at = now() WHERE event_id = $1 AND user_id = $2`, [POSS, LEO]);
ok(!(await waiting(ANA, 'event', POSS)).some(([u]) => u === LEO), 'and no longer, once they confirm');
// Undo, then again.
await clear();
await as(ANA, `UPDATE events SET status = 'tentative' WHERE id = $1`, [POSS]);
same((await status(POSS))[MIA], 'pending', 'Undo: the no written by the confirmation goes back');
clock('2026-12-29T18:10:00Z');
await say(MIA, POSS, 'free');
await say(LEO, POSS, 'busy');
await clear();
await as(ANA, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [POSS]);
same([(await status(POSS))[MIA], (await status(POSS))[LEO]], ['pending', 'declined'], 'confirmed again: the last word of each about the date');
await as(ANA, `UPDATE events SET event_date = '2027-01-16', date = '2027-01-16' WHERE id = $1`, [POSS]);
ok((await waiting(ANA, 'event', POSS)).every(([, , f]) => !f), 'another day: "said they are free" was for the old one');
// An answer on the lineup after the one about the date stays.
const POSS2 = id(131);
await hold(POSS2, { [LEO]: 'pending' });
await say(LEO, POSS2, 'busy');
await q(`UPDATE event_members SET status = 'confirmed', responded_at = now() + interval '1 minute' WHERE event_id = $1 AND user_id = $2`, [POSS2, LEO]);
await as(ANA, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [POSS2]);
same((await status(POSS2))[LEO], 'confirmed', 'a later answer on the lineup stays');

// ── Every road to "confirmed" ───────────────────────────────────────────────
// Mia said "I can't", Leo "I'm free", Kim nothing; Jo isn't on the lineup and said "I can't". One notice each, the true one.
let k = 200;
const possible = async (quote, over = {}) => {
  const [e, qid] = [id(++k), id(++k)];
  const token = qid.replace(/-/g, '').padEnd(64, 'a');
  await hold(e, { [LEO]: 'pending', [MIA]: 'pending', [KIM]: 'pending' });
  if (quote) {
    const page = JSON.stringify({ title: 'Secret client', ref: 'Q-7', date: '2027-01-09', start: '20:00', end: '23:00', total: 3500, totalLabel: '$3,500.00', currency: 'USD', deposit: { required: over.deposit !== false, amount: 1050 } });
    await db.exec(`SET session_replication_role = replica;
      INSERT INTO quotes (id, band_id, client_name, client_email, event_name, status, event_date, event_time_start, event_time_end, total, subtotal, base_fee, net_amount, deposit_required, deposit_percentage, deposit_amount, vat_exempt, currency, converted_to_event_id, created_by, quote_number, venue_name)
        VALUES ('${qid}', '${BAND}', 'Emma Carter', 'emma@example.com', 'Secret client', 'sent', '2027-01-09', '20:00', '23:00', 3500, 3500, 3500, 3500, ${over.deposit !== false}, 30, 1050, true, 'USD', '${e}', '${ANA}', 'Q-${k}', 'The Loft');
      UPDATE events SET quote_id = '${qid}', currency = 'USD', fee = 3500 WHERE id = '${e}';
      INSERT INTO quote_links (quote_id, band_id, token, status, version, sent_at, snapshot) VALUES ('${qid}', '${BAND}', '${token}', 'sent', 1, now(), '${page}');
      SET session_replication_role = origin`);
  }
  for (const [u, a] of [[MIA, 'busy'], [LEO, 'free'], [JO, 'busy']]) await say(u, e, a);
  await clear();
  return { e, qid, token };
};
const client = async (x) => {
  await db.exec(`BEGIN; SET LOCAL ROLE anon; SET LOCAL request.jwt.claims = '{"role":"anon"}'`);
  const r = await db.query(`SELECT bw_quote_link_respond($1, 'accept', 'Emma Carter', NULL, 1, NULL) AS v`, [x.token]);
  await db.exec('COMMIT');
  return r.rows[0].v;
};
const page = (x, s) => as(ANA, `UPDATE events SET status = $2 WHERE id = $1`, [x.e, s]);
const byPhone = (x) => as(ANA, `SELECT bw_quote_mark_outcome($1, 'accepted') AS r`, [x.qid]);
const roads = [
  ['the deposit', true, async (x) => { await client(x); await as(ANA, `SELECT bw_quote_deposit_received($1, 'cash', 1050, true)`, [x.qid]); }],
  ['the client\'s yes, no deposit asked, then the gig\'s page', true, async (x) => { await client(x); await page(x, 'confirmed'); }, { deposit: false }],
  ['a yes by phone', true, byPhone],
  ['the gig\'s page, its quote still out', true, (x) => page(x, 'confirmed')],
  ['the gig\'s page, and the client\'s yes after it', true, async (x) => { await page(x, 'confirmed'); await client(x); }],
  ['the gig\'s page, and a yes by phone after it', true, async (x) => { await page(x, 'confirmed'); await byPhone(x); }],
  ['the gig\'s page, no quote', false, (x) => page(x, 'confirmed')],
  ['by way of a draft, with a quote', true, async (x) => { await page(x, 'draft'); await clear(); await page(x, 'confirmed'); }],
  ['by way of a draft', false, async (x) => { await page(x, 'draft'); await clear(); await page(x, 'confirmed'); }],
];
for (const [name, quote, go, over] of roads) {
  const x = await possible(quote, over);
  await go(x);
  same((await q(`SELECT status::text AS s FROM events WHERE id = $1`, [x.e]))[0].s, 'confirmed', `${name}: confirmed`);
  const t = await told();
  const types = (u) => t.filter((n) => n.user_id === u).map((n) => n.type);
  same([types(MIA), types(LEO), types(JO)], [[], ['event_invite'], []], `${name}: who can't, nothing; who is free, asked once; who can't and isn't on the lineup, nothing`);
  ok(types(KIM).length <= 1 && !types(KIM).includes('date_hold_changed'), `${name}: who said nothing, never two (${types(KIM)})`);
  same((await pushed()).filter((p) => p.startsWith(MIA) || p.startsWith(LEO) || p.startsWith(JO)), [`${LEO} event_invite`], `${name}: one push, to who is asked`);
  same((await q(`SELECT user_id FROM quote_date_reminders WHERE quote_id = $1 AND user_id = ANY ($2)`, [x.qid, [MIA, LEO, JO]])).length, 0, `${name}: no "keep the date" card on their Home`);
  same([(await status(x.e))[MIA], (await status(x.e))[LEO]], ['declined', 'pending'], `${name}: the lineup says so`);
}
// The yes by phone taken back: the question it asked goes too.
{
  const x = await possible(true);
  const undo = (await byPhone(x))[0]?.r?.undo;
  const r = (await as(ANA, `SELECT bw_quote_outcome_undo($1, $2) AS r`, [x.qid, JSON.stringify(undo)]))[0];
  ok(r?.r?.undone === true, `a yes by phone taken back (${r?.error ?? r?.r?.reason ?? ''})`);
  same([await told(), (await status(x.e))[MIA]], [[], 'pending'], 'nobody keeps "The gig is on", and the no goes back to the date');
}
// Another day in the same save: what they said was for the old one.
{
  const x = await possible(false);
  await as(ANA, `UPDATE events SET status = 'confirmed', event_date = '2027-01-10', date = '2027-01-10' WHERE id = $1`, [x.e]);
  same([(await status(x.e))[MIA], (await waiting(ANA, 'event', x.e)).some(([, , f]) => f)], ['pending', false], 'confirmed on another day: nobody has said anything about that one');
}

// ── Canceled, and put straight back to confirmed ────────────────────────────
for (const quote of [false, true]) {
  const what = quote ? 'canceled with its quote, back on' : 'canceled, back on';
  const x = await possible(quote);
  await page(x, 'cancelled');
  await clear();
  await page(x, 'confirmed');
  same((await status(x.e))[MIA], 'declined', `${what}: "I can't" still stands`);
  same((await of(MIA)).filter((n) => n.type === 'event_invite').length, 0, `${what}: who can't isn't asked`);
  same((await remind(ANA, 'event', x.e)).sent, [LEO, KIM], `${what}: Remind doesn't reach who can't`);
  // Off again and back: a gig by now, its answers are the lineup's.
  await as(MIA, `UPDATE event_members SET status = 'confirmed', responded_at = now() WHERE event_id = $1 AND user_id = $2`, [x.e, MIA]);
  await page(x, 'cancelled');
  await page(x, 'confirmed');
  same((await status(x.e))[MIA], 'confirmed', `${what}, off and on again: a yes given since stays`);
}
{
  const x = await possible(true);
  await page(x, 'confirmed');
  await page(x, 'cancelled');
  same((await status(x.e))[MIA], 'declined', 'a confirmed gig with a quote called off: the no stays a no');
  const y = await possible(true);
  await page(y, 'cancelled');
  await as(ANA, `UPDATE events SET event_date = '2027-01-10', date = '2027-01-10' WHERE id = $1`, [y.e]);
  await page(y, 'confirmed');
  same((await status(y.e))[MIA], 'pending', 'moved while it was off: the no was for the old day');
}

// ── Remind, on the night itself ─────────────────────────────────────────────
{
  clock('2026-12-30T02:00:00Z'); // Tuesday 9 PM in New York: the rehearsal, 8 to 11 PM, is on
  await db.exec('DELETE FROM answer_reminders');
  await clear();
  await remind(ANA, 'event', REH);
  same((await of(LEO))[0]?.body, 'Ana needs to know if you’re in: Tue, Dec 29 · 8 PM.', 'while it is on: tonight');
  clock('2026-12-30T04:30:00Z'); // 11:30 PM
  await db.exec('DELETE FROM answer_reminders');
  await clear();
  await remind(ANA, 'event', REH);
  same((await of(LEO))[0]?.body, 'Ana needs to know if you’re in: Tue, Jan 5 · 8 PM.', 'half an hour after it ended: next Tuesday');
  same((await of(LEO))[0]?.data.event_date, '2027-01-05', 'and the page it opens says so too');
  await q(`UPDATE events SET recurrence_rule = '{"freq":"weekly","interval":1,"until":"2026-12-29"}' WHERE id = $1`, [REH]);
  await db.exec('DELETE FROM answer_reminders');
  same(await remind(ANA, 'event', REH), { sent: [], waiting: [] }, 'the last one is over: nobody');
  await make(id(150), { event_date: '2026-12-29', date: '2026-12-29' }, { [MIA]: 'pending' });
  same(await remind(ANA, 'event', id(150)), { sent: [], waiting: [] }, 'a gig that ended half an hour ago: nobody');
  await make(id(151), { event_date: '2026-12-29', date: '2026-12-29', start_time: '22:00', end_time: '01:00' }, { [MIA]: 'pending' });
  same((await remind(ANA, 'event', id(151))).sent, [MIA], 'one that ends after midnight is still on');
}

// ── A gig moves to another day: its subs are asked again, as the lineup ─────
{
  clock('2026-12-30T17:00:00Z');
  const NO_ACCOUNT = id(171);
  await q(`INSERT INTO band_deputies (id, band_id, name, instrument, user_id, email) VALUES ($1, $2, 'Luca', 'Drums', $3, 'luca@example.com'), ($4, $2, 'Rosa', 'Bass', NULL, 'rosa@example.com')`, [id(170), BAND, OUT, NO_ACCOUNT]);
  await q(`UPDATE profiles SET preferred_language = 'it' WHERE id = $1`, [OUT]);
  let g = 400;
  const booked = async (over = {}) => {
    const e = id(++g);
    await make(e, over, { [KIM]: 'declined', [MIA]: 'declined', [LEO]: 'confirmed' });
    const out = { e };
    for (const [k2, d, u] of [['luca', id(170), KIM], ['rosa', NO_ACCOUNT, MIA]]) {
      const r = (await as(ANA, 'SELECT id, token FROM bw_deputy_request_open($1, $2, $3, $4, 180)', [e, d, u, 'Drums']))[0];
      const said = (await q(`SELECT bw_deputy_request_reply($1, 'available', 'My own amp') AS v`, [r.token]))[0].v;
      ok(said.status === 'available', `${k2} said yes`);
      out[k2] = r;
    }
    await db.exec(`UPDATE sub_email_outbox SET sent_at = now() WHERE sent_at IS NULL`).catch(() => {});
    await clear();
    return out;
  };
  const view = async (r) => (await q(`SELECT bw_deputy_request_view($1) AS v`, [r.token]))[0].v;
  const covers = async (e) => (await as(LEO, 'SELECT deputy_name FROM bw_event_booked_subs($1)', [e])).map((r) => r.deputy_name).sort();
  const move = (e, day, start = '20:00') => as(ANA, `UPDATE events SET event_date = $2, date = $2, start_time = $3 WHERE id = $1`, [e, day, start]);
  const mails = async (r) => (await q(`SELECT kind, payload FROM sub_email_outbox WHERE request_id = $1 AND sent_at IS NULL AND replaced_at IS NULL AND reason IS NULL`, [r.id]).catch(() => []));

  const x = await booked();
  same(await covers(x.e), ['Luca', 'Rosa'], 'booked: both play');
  await move(x.e, '2027-01-16');
  same([(await status(x.e))[LEO], (await view(x.luca)).status, (await view(x.rosa)).status], ['pending', 'pending', 'pending'], 'moved a week: the lineup is asked again, and so are the subs');
  same(await covers(x.e), [], 'nobody covers until they say yes again');
  same([(await view(x.luca)).new_date, (await view(x.luca)).reply_note, (await view(x.luca)).event_date], [true, null, '2027-01-16'], 'their page: a new date, no old note');
  {
    const n = await of(OUT);
    ok(n.length === 1 && n[0].data.deputy_request_id === x.luca.id && /sab 16 gen/.test(n[0].body), `Luca: one notice, with the new date (${JSON.stringify(n.map((y) => [y.title, y.body]))})`);
    same((await pushed()).filter((y) => y.startsWith(OUT)).length, 1, 'and one push');
    const m = await mails(x.rosa);
    ok(m.length === 1 && JSON.stringify(m[0].payload).includes('Jan 16'), `Rosa, no account: one email, with the new date (${m.length})`);
  }
  await move(x.e, '2027-01-17');
  same([(await of(OUT)).length, /dom 17 gen/.test((await of(OUT))[0]?.body)], [1, true], 'moved again a moment later: still one notice, with the last date');
  await q(`SELECT bw_deputy_request_reply($1, 'available', NULL)`, [x.luca.token]);
  same([await covers(x.e), (await view(x.luca)).new_date ?? null], [['Luca'], null], 'yes to the new date: plays again');

  const y = await booked();
  await move(y.e, '2027-01-16');
  await move(y.e, '2027-01-09');
  same([(await status(y.e))[LEO], (await view(y.luca)).status, (await view(y.luca)).reply_note, (await view(y.luca)).changes, await covers(y.e)], ['confirmed', 'available', 'My own amp', [], ['Luca', 'Rosa']], 'put back a moment later (Undo): their yes too');
  await move(y.e, '2027-01-16');
  await q(`UPDATE deputy_requests SET updated_at = now() - interval '1 day' WHERE event_id = $1`, [y.e]);
  await move(y.e, '2027-01-09');
  same((await view(y.luca)).status, 'pending', 'put back the day after: they answer');

  const z = await booked();
  await move(z.e, '2027-01-09', '18:00');
  same([(await view(z.luca)).status, (await view(z.luca)).new_date ?? null, (await view(z.luca)).new_time], ['pending', null, true], 'another start, same day: asked again as the lineup, and the page says the time');
  const w = await booked();
  await as(ANA, `UPDATE events SET venue_name = 'Pier 9', end_time = '23:30' WHERE id = $1`, [w.e]);
  same([(await view(w.luca)).status, (await status(w.e))[LEO]], ['available', 'confirmed'], 'another place or end: the yes stays, theirs and the lineup\'s');
  await as(ANA, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [w.e]);
  await move(w.e, '2027-01-23');
  same((await view(w.luca)).status, 'available', 'moved while it is off: nobody is asked yet');
  await clear();
  await as(ANA, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [w.e]);
  same([(await status(w.e))[LEO], (await view(w.luca)).status, (await view(w.luca)).new_date, (await of(OUT)).length], ['pending', 'pending', true, 1], 'back on, on that day: asked, once');

  // A gig that isn't one for a while (a possible date again, or a draft), moved meanwhile, then confirmed again, each in its
  // own save. With the 350 of b81bf6fe3 everybody's yes went on for a day they never saw, and nobody was told.
  const set = (e, sql) => as(ANA, `UPDATE events SET ${sql} WHERE id = $1`, [e]);
  const fresh = async () => { await clear(); await q('DELETE FROM sub_email_outbox'); }; // the emails of the last ones count for the day's limit
  const day = (d, start = '20:00') => `event_date = '${d}', date = '${d}', start_time = '${start}'`;
  const kinds = async (u) => (await of(u)).map((n) => `${n.type} ${n.data.kind ?? ''}`.trim());
  const all = async (o) => [(await status(o.e))[LEO], (await view(o.luca)).status, (await view(o.rosa)).status];
  for (const off of ['tentative', 'draft']) {
    const a = await booked();
    await set(a.e, `status = '${off}'`);
    await set(a.e, day('2027-01-16'));
    same([(await status(a.e))[LEO], ...(await q(`SELECT status FROM deputy_requests WHERE event_id = $1`, [a.e])).map((r) => r.status)], ['confirmed', 'available', 'available'], `${off}, and moved: nobody is asked yet`);
    await fresh();
    await set(a.e, `status = 'confirmed'`);
    same(await all(a), ['pending', 'pending', 'pending'], `${off}, moved, confirmed again: who had said yes to the other day is asked again`);
    same([await covers(a.e), await kinds(LEO), (await of(OUT)).length, (await mails(a.rosa)).length], [[], ['event_invite date_changed'], 1, 1], 'nobody covers until they answer; each one told once');
    ok(/Sat, Jan 16/.test((await of(LEO))[0]?.body) && (await of(LEO))[0]?.data.old_date === '2027-01-09' && /sab 16 gen/.test((await of(OUT))[0]?.body), `with the new day (${JSON.stringify([(await of(LEO))[0]?.body, (await of(OUT))[0]?.body])})`);
    same((await pushed()).filter((n) => n.startsWith(LEO) || n.startsWith(OUT)).length, 2, 'one push each');
    same((await kinds(KIM)), ['event_update date_changed_declined'], 'who had said no hears the new day, once');
    same((await view(a.luca)).new_date, true, 'the sub\'s page says the new date');

    const b = await booked();
    await set(b.e, `status = '${off}'`);
    await set(b.e, day('2027-01-16'));
    await set(b.e, day('2027-01-09'));
    await fresh();
    await set(b.e, `status = 'confirmed'`);
    same([await all(b), await covers(b.e), (await of(OUT)).length, (await mails(b.rosa)).length, (await kinds(LEO)).filter((k2) => k2.startsWith('event_invite'))], [['confirmed', 'available', 'available'], ['Luca', 'Rosa'], 0, 0, []], `${off}, moved and put back: every yes stays, nobody is asked`);

    const c = await booked();
    await set(c.e, `status = '${off}'`);
    await set(c.e, day('2027-01-09', '18:00'));
    await fresh();
    await set(c.e, `status = 'confirmed'`);
    same([await all(c), (await view(c.luca)).new_time, (await kinds(LEO)).length], [['pending', 'pending', 'pending'], true, 1], `${off}, and another start: asked again, once`);

    // Confirmed and moved in one save.
    const d = await booked();
    await set(d.e, `status = '${off}', ${day('2027-01-16')}`);
    await fresh();
    await set(d.e, `status = 'confirmed', ${day('2027-01-23')}`);
    same([await all(d), await kinds(LEO), (await of(LEO))[0]?.data.old_date, (await of(OUT)).length, await kinds(KIM)], [['pending', 'pending', 'pending'], ['event_invite date_changed'], '2027-01-09', 1, ['event_update date_changed_declined']], `${off} and moved, then moved and confirmed: asked once, from the day they had said yes to`);
    const f = await booked();
    await set(f.e, `status = '${off}', ${day('2027-01-16')}`);
    await fresh();
    await set(f.e, `status = 'confirmed', ${day('2027-01-09')}`);
    same([await all(f), (await of(OUT)).length, (await mails(f.rosa)).length, (await kinds(LEO)).filter((k2) => k2.startsWith('event_invite'))], [['confirmed', 'available', 'available'], 0, 0, []], `${off} and moved, then confirmed back on the first day in one save: every yes stays`);

    // Called off in between: 290 asks, once, from the day they had said yes to.
    const g2 = await booked();
    await set(g2.e, `status = '${off}'`);
    await set(g2.e, day('2027-01-16'));
    await set(g2.e, `status = 'cancelled'`);
    await fresh();
    await set(g2.e, `status = 'confirmed'`);
    same([await all(g2), (await kinds(LEO)).length, (await of(LEO))[0]?.data.old_date, (await of(OUT)).length], [['pending', 'pending', 'pending'], 1, '2027-01-09', 1], `${off}, moved, called off, back on: asked, once`);
  }
  // A sub's yes given since it moved is for the new day: confirmed, neither asked nor told again. With the 350 of 5930b870c
  // both were asked about the day they had just accepted, and nobody was booked.
  await q(`INSERT INTO band_deputies (id, band_id, name, instrument, user_id, email) VALUES ($1, $3, 'Nina', 'Keys', NULL, 'nina@example.com'), ($2, $3, 'Otto', 'Sax', NULL, 'otto@example.com')`, [id(172), id(173), BAND]);
  const ask = async (e, d, u, role) => (await as(ANA, 'SELECT id, token FROM bw_deputy_request_open($1, $2, $3, $4, 180)', [e, d, u, role]))[0];
  const yes = async (r) => (await q(`SELECT bw_deputy_request_reply($1, 'available', 'My own amp') AS v`, [r.token]))[0].v.status;
  const state = async (e) => Object.fromEntries((await q(`SELECT deputy_name, status FROM deputy_requests WHERE event_id = $1`, [e])).map((r) => [r.deputy_name, r.status]));
  // A day goes by: "a moment ago" (two minutes) isn't what keeps them.
  const later = async (e) => {
    await q(`WITH s AS (SELECT set_config('bw.deputy_reply', 'move', true) AS x) -- 292's guard
             UPDATE deputy_requests SET updated_at = updated_at - interval '1 day', responded_at = responded_at - interval '1 day', created_at = created_at - interval '1 day'
               FROM s WHERE event_id = $1 AND s.x = 'move'`, [e]);
    await q(`UPDATE event_answers_for SET moved_at = moved_at - interval '1 day' WHERE event_id = $1`, [e]);
  };
  const movedAsDraft = async () => {
    const o = await booked();
    await set(o.e, `status = 'draft'`);
    await set(o.e, day('2027-01-16'));
    same(await yes(o.luca), 'available', 'Luca, booked, opens the page and confirms the new day');
    o.nina = await ask(o.e, id(172), SAM, 'Keys');
    same(await yes(o.nina), 'available', 'Nina, asked since it moved, says yes to the new day');
    o.otto = await ask(o.e, id(173), JO, 'Sax');
    await later(o.e);
    await fresh();
    return o;
  };
  {
    const h = await movedAsDraft();
    await set(h.e, `status = 'confirmed'`);
    same(await state(h.e), { Luca: 'available', Rosa: 'pending', Nina: 'available', Otto: 'pending' }, 'confirmed: only who had said yes to the other day is asked again');
    same(await covers(h.e), ['Luca', 'Nina'], 'who said yes to this day plays');
    same([(await of(OUT)).length, (await mails(h.nina)).length, (await mails(h.otto)).length, (await mails(h.rosa)).length], [0, 0, 0, 1], 'and nobody hears of a move they know of: Otto was asked for this very day');

    const v = await movedAsDraft();
    await set(v.e, `status = 'confirmed', venue_name = 'Pier 9'`);
    same([await covers(v.e), (await of(OUT)).map((n) => n.data.changes), (await mails(v.nina)).length], [['Luca', 'Nina'], [['venue']], 1], 'another place in that save: they hear that, not the date');

    const t = await movedAsDraft();
    await set(t.e, `status = 'confirmed', ${day('2027-01-23')}`);
    same([await covers(t.e), (await of(OUT)).length, (await mails(t.nina)).length], [[], 1, 1], 'moved once more in that save: everybody is asked');

    const u = await movedAsDraft();
    await set(u.e, day('2027-01-23'));
    await set(u.e, `status = 'confirmed', ${day('2027-01-16')}`);
    same([await covers(u.e), (await of(OUT)).length], [['Luca', 'Nina'], 0], 'moved away and confirmed back on their day: their yes stays');

    const c = await movedAsDraft();
    await set(c.e, `status = 'cancelled'`);
    await fresh();
    await set(c.e, `status = 'confirmed'`);
    same(await covers(c.e), ['Luca', 'Nina'], 'called off in between, and back on: the same');

    const s = await booked();
    await later(s.e);
    await set(s.e, `status = 'draft'`);
    await fresh();
    await set(s.e, `status = 'confirmed', venue_name = 'Pier 9', end_time = '23:30'`);
    same([await covers(s.e), (await of(OUT)).map((n) => n.data.changes), (await mails(s.rosa)).length], [['Luca', 'Rosa'], [['time', 'venue']], 1], 'never moved, another place and end on confirming: told, as before');
  }
  {
    // What they said about the possible date counts: free is asked, busy is a no, and each hears one thing.
    const e = id(++g);
    await make(e, {}, { [LEO]: 'confirmed', [JO]: 'confirmed', [MIA]: 'confirmed', [SAM]: 'confirmed' });
    await set(e, `status = 'tentative'`);
    await set(e, day('2027-01-16'));
    for (const [u, a] of [[LEO, 'free'], [JO, 'busy']]) same((await as(u, `SELECT bw_answer_date_hold($1, $2) AS r`, [e, a]))[0].error ?? null, null, `about the possible date: ${a}`);
    // An admin sees a possible gig, and says yes to it: that one is for the new day.
    const yes = (await as(SAM, `SELECT bw_answer_own_invite(p_event => $1, p_status => 'confirmed', p_day => '2027-01-16', p_start => '20:00') AS r`, [e]))[0];
    ok(['unchanged', 'saved'].includes(yes.r?.result), `Sam, an admin, says yes to the new day (${JSON.stringify(yes)})`);
    await clear();
    await set(e, `status = 'confirmed'`);
    same(await (async (s) => [LEO, JO, MIA, SAM].map((u) => s[u]))(await status(e)), ['pending', 'declined', 'pending', 'confirmed'], 'confirmed on the new day: free and silent are asked, busy is out, a yes to that day stays');
    same([await kinds(LEO), await kinds(JO), await kinds(MIA), (await kinds(SAM)).filter((k2) => k2.startsWith('event_invite'))], [['event_invite said_free'], [], ['event_invite date_changed'], []], 'each one asked once, and who can\'t hears nothing');
  }

  // "Only this date" of a repeating rehearsal, on another day.
  const s2 = id(175);
  await make(s2, { title: 'Room 2', event_type: 'rehearsal', event_date: '2027-01-06', date: '2027-01-06', is_recurring: true, recurrence_rule: JSON.stringify({ freq: 'weekly', interval: 1 }) }, { [LEO]: 'confirmed' });
  await q(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, role, status, answer_snapshot) VALUES ($1, $2, $3, 'Luca', 'Drums', 'available', bw_deputy_event_snapshot($2))`, [BAND, s2, id(170)]);
  const one = async (from, to) => (await as(ANA, 'SELECT bw_move_rehearsal_date($1, $2, $3, $4) AS r', [s2, from, to, '{}']))[0];
  const m1 = await one('2027-01-13', '2027-01-14');
  const copy = async (day) => (await q(`SELECT r.status, r.new_date FROM deputy_requests r JOIN events e ON e.id = r.event_id WHERE e.parent_event_id = $1 AND coalesce(e.event_date, e.date) = $2`, [s2, day]))[0];
  same([m1.error ?? null, await copy('2027-01-14'), (await q(`SELECT status FROM deputy_requests WHERE event_id = $1`, [s2]))[0].status], [null, { status: 'pending', new_date: true }, 'available'], 'one night moved: asked for that one, booked for the others');
}

// ── "Only this date", the same day ──────────────────────────────────────────
const SERIES = id(140);
await make(SERIES, { title: 'Room 4', event_type: 'rehearsal', event_date: '2027-01-05', date: '2027-01-05', is_recurring: true, recurrence_rule: JSON.stringify({ freq: 'weekly', interval: 1 }) }, { [LEO]: 'pending' });
const only = async (from, day, fields = {}) => {
  await clear();
  const r = (await as(ANA, 'SELECT bw_move_rehearsal_date($1, $2, $3, $4) AS r', [SERIES, from, day, JSON.stringify(fields)]))[0];
  if (r.error) return r.error;
  return (await of(LEO)).filter((n) => n.type === 'event_update').map((n) => [n.data.changes, n.body]);
};
same(await only('2027-01-12', '2027-01-12', { venue_name: 'Pier 9 Rooms' }), [[['venue'], 'Room 4 · Tue, Jan 12 · 8 PM — new venue.']], 'another place, same day: "new venue", not "new date"');
same(await only('2027-01-19', '2027-01-19', { title: 'Room 5' }), [], 'only another name: nothing');
same(await only('2027-01-26', '2027-01-27'), [[['date'], 'Room 4 · Wed, Jan 27 · 8 PM — new date.']], 'another day: "new date", as before');

// ── The check, twice, the undo ──────────────────────────────────────────────
if (MIG !== '/dev/null') {
  for (const row of await q(readFileSync(`${REPO}/supabase/checks/350_answers_reminded_and_kept.sql`, 'utf8').replace(/;\s*$/, ''))) ok(row.ok === true, `the check: ${row.what}`);
  await db.exec(readFileSync(MIG, 'utf8'));
  same(schemaDiff(applied, await schemaOf(db)), [], 'run twice: nothing more');
  // 352's bw_quote_replace calls bw_answers_mark_set: 350 stays while 352 is in.
  const M352 = `${REPO}/supabase/migrations/352_change_accepted_quote.sql`;
  await db.exec(readFileSync(M352, 'utf8'));
  const refused = await db.exec(undoOf(MIG)).then(() => '', (err) => err.message);
  await db.exec('ROLLBACK');
  ok(/^undo 350: take 352 off first/.test(refused), `the undo with 352 on: it stops and says so (${refused || 'it went through'})`);
  await db.exec(undoOf(M352));
  // 352's undo puts this constraint back NOT VALID, on purpose.
  const left = async (from) => schemaDiff(from, await schemaOf(db)).filter((l) => !/quote_activity_kind_check/.test(JSON.stringify(l)));
  same(await left(applied), [], '352 off: 350 is all there');
  await db.exec(undoOf(MIG));
  same(await left(before), [], 'the undo leaves the schema of before');
}
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
