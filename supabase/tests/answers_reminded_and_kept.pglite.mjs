// Migration 350: who hasn't answered is reminded, and what each one said about a possible date isn't lost. On the whole
// real schema. Failing first: with /dev/null as 350 nobody can be reminded, who said "I can't" is told "Gig confirmed", and
// "only this date" on the same day says "new date".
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
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON events, event_members TO authenticated`);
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
  await db.exec(undoOf(MIG));
  same(schemaDiff(before, await schemaOf(db)), [], 'the undo leaves the schema of before');
}
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
