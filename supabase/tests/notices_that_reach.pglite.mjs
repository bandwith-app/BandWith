// Migration 351 (walk, journey I1, I7, I9) on the whole real schema: "Gig confirmed" reaches the lock screen, once,
// and every notice writes a day and a time the same way. net.calls keeps what would be pushed.
// Failing first: with /dev/null as 351 nothing confirmed is pushed, and the hours and days are the old ones.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node notices_that_reach.pglite.mjs <repo>
import { readFileSync } from 'node:fs';

const { PGlite } = await import('@electric-sql/pglite');
const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
const { uuid_ossp } = await import('@electric-sql/pglite/contrib/uuid_ossp');
const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/351_notices_that_reach.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ANA = id(1); // the admin who does everything
const SAM = id(2); // another admin, on the lineups
const EVE = id(3); // a member, English
const IVO = id(4); // a member, Italian
const SUB = id(5); // a sub with an account, English
const NOPUSH = id(6); // push turned off
const BAND = id(90);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '350' });
// Production's rights, no more: the columns 071 and 081 give, never the whole table; a notice is only marked read (264).
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT INSERT, UPDATE, DELETE ON events, event_members TO authenticated`);
const before = await schemaOf(db);
const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);

const q = async (s, args = []) => (await db.query(s, args)).rows;
const as = async (uid, s, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(s, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    throw new Error(`${e.message} in ${s}`);
  }
};
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
for (const [u, name, lang] of [[ANA, 'Ana', 'en'], [SAM, 'Sam', 'en'], [EVE, 'Eve', 'en'], [IVO, 'Ivo', 'it'], [SUB, 'Sue', 'en'], [NOPUSH, 'Ned', 'en']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${name.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4)
    ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, name, `${name.toLowerCase()}@example.com`, lang]);
}
await q(`UPDATE profiles SET notification_preferences = coalesce(notification_preferences, '{}'::jsonb) || '{"push": false}' WHERE id = $1`, [NOPUSH]);
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);
for (const [u, role] of [[ANA, 'admin'], [SAM, 'admin'], [EVE, 'member'], [IVO, 'member'], [NOPUSH, 'member']]) {
  await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [BAND, u, role]);
}
await q(`INSERT INTO band_deputies (id, band_id, name, user_id) VALUES ($1, $2, 'Sue', $3)`, [id(30), BAND, SUB]);

const NEXT = new Date().getUTCFullYear() + 1;
const DAY = `${NEXT}-01-02`; // a day still ahead
const dayEn = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

let n = 100;
const make = async (lineup, more = {}) => {
  const e = id(++n);
  const f = { band_id: BAND, title: 'Harbor Night', event_type: 'gig', status: 'tentative', created_by: ANA, venue_name: 'Blue Note', start_time: '21:00', end_time: '23:00', ...more };
  const day = f.event_date ?? DAY;
  delete f.event_date;
  const names = Object.keys(f);
  await q(`INSERT INTO events (id, event_date, date, ${names.join(', ')}) VALUES ($1, $2, $2, ${names.map((_, i) => `$${i + 3}`).join(', ')})`, [e, day, ...names.map((c) => f[c])]);
  for (const u of lineup) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed') ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed'`, [e, u]);
  return e;
};
const clear = () => db.exec(`DELETE FROM notifications; DELETE FROM net.calls`);
const pushes = async () => (await q(`SELECT body FROM net.calls`)).map((r) => r.body);
const pushed = async (u) => (await pushes()).filter((b) => b.user_id === u).map((b) => b.data.type).sort().join(',');
const notes = async (u, type) => q(`SELECT title, body, data FROM notifications WHERE user_id = $1 ${type ? `AND type = '${type}'` : ''} ORDER BY created_at`, [u]);

// ── I1: "Gig confirmed" is pushed ───────────────────────────────────────────
for (const status of ['tentative', 'pending']) {
  const e = await make([ANA, SAM, EVE, IVO, NOPUSH], { status });
  await clear();
  await as(ANA, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [e]);
  ok(await pushed(EVE) === 'event_confirmed' && await pushed(SAM) === 'event_confirmed' && await pushed(IVO) === 'event_confirmed', `${status} → confirmed: the lineup's phones ring (Eve: ${await pushed(EVE)})`);
  ok(await pushed(ANA) === '' && await pushed(NOPUSH) === '', 'not who confirmed it, nor who turned push off');
  const p = (await pushes()).find((b) => b.user_id === EVE);
  ok(p?.title === 'Gig confirmed' && p?.body?.startsWith(`Harbor Night · ${dayEn(DAY)} · 9 PM is on.`) && p?.data?.event_id === e, `the words and the gig it opens (${p?.body})`);
  ok((await pushes()).find((b) => b.user_id === IVO)?.title?.includes('confermat'), 'in Italian for Ivo');
}

// A musician's "yes", written by the apps with the same type, stays in the bell.
let e = await make([ANA, SAM, EVE], { status: 'confirmed' });
await clear();
await as(EVE, `INSERT INTO notifications (user_id, type, title, body, band_id, data, read) VALUES ($1, 'event_confirmed', 'Gig Confirmed', 'Eve confirmed for "Harbor Night"', $2, $3, false)`,
  [ANA, BAND, JSON.stringify({ event_id: e, response: 'confirmed', member_name: 'Eve', member_user_id: EVE })]);
ok((await pushes()).length === 0, 'a musician’s yes: no push, as before');

// Asked about the gig in the same save: that push only.
e = await make([ANA, EVE, IVO]);
await clear();
await db.exec(`BEGIN; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: ANA })}'`);
await db.query(`UPDATE events SET status = 'confirmed' WHERE id = $1`, [e]);
await db.query(`INSERT INTO notifications (user_id, type, title, body, band_id, data, read) VALUES ($1, 'event_invite', 'New Gig', 'x', $2, $3, false)`, [EVE, BAND, JSON.stringify({ event_id: e })]);
await db.exec('COMMIT');
ok(await pushed(EVE) === 'event_invite' && await pushed(IVO) === 'event_confirmed', `invited in the same save: one push (Eve: ${await pushed(EVE)}; Ivo: ${await pushed(IVO)})`);

// The client's yes: an admin hears "accepted", not "Gig confirmed" on top.
e = await make([ANA, SAM, EVE], { quote_id: null });
const quote = id(++n);
await q(`INSERT INTO quotes (id, band_id, status, client_name, event_name, event_date, event_time_start, event_time_end, venue_name, subtotal, total, converted_to_event_id, created_by)
  VALUES ($1, $2, 'sent', 'Riverside Events', 'Harbor Night', $3, '21:00', '23:00', 'Blue Note', 900, 900, $4, $5)`, [quote, BAND, DAY, e, ANA]);
await q(`UPDATE events SET quote_id = $2, status = 'tentative' WHERE id = $1`, [e, quote]);
await clear();
await as(ANA, `SELECT bw_quote_mark_outcome($1, 'accepted', NULL)`, [quote]);
ok((await q(`SELECT status::text AS s FROM events WHERE id = $1`, [e]))[0].s === 'confirmed', 'the yes confirmed the gig');
ok((await notes(SAM, 'quote_accepted')).length === 1 && (await notes(SAM, 'event_confirmed')).length === 1, 'the other admin has both in the bell');
ok(await pushed(SAM) === 'quote_accepted', `and one push (${await pushed(SAM)})`);
ok(await pushed(EVE) === 'event_confirmed', `the musician: "Gig confirmed" (${await pushed(EVE)})`);

// ── I7: one way to write a day and a time ───────────────────────────────────
const at9 = new RegExp(`${dayEn(DAY)}.* at 9 PM`);
e = await make([ANA, EVE, IVO], { status: 'confirmed', start_time: '20:00', end_time: '22:00' });
await clear();
await as(ANA, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
let said = (await notes(EVE)).map((x) => x.body).join(' | ');
ok(!/\d:00 [AP]M|\b21:00/.test(said) && /9 PM/.test(said), `a new start, in English: "9 PM" (${said})`);
ok((await notes(IVO)).some((x) => /21:00/.test(x.body)), 'in Italian: 21:00');
e = await make([ANA, EVE], { status: 'confirmed' });
await q(`UPDATE event_members SET status = 'pending' WHERE event_id = $1 AND user_id = $2`, [e, EVE]);
await clear();
await as(ANA, `UPDATE events SET event_date = $2, date = $2 WHERE id = $1`, [e, `${NEXT}-01-09`]);
said = (await notes(EVE)).map((x) => x.body).join(' | ');
ok(/9 PM/.test(said) && !/9:00 PM/.test(said), `asked again for a new date: "9 PM" (${said})`);

// A sub of a rehearsal.
const reh = await make([ANA, EVE], { event_type: 'rehearsal', status: 'confirmed', title: 'Room 4' });
const req = id(++n);
await q(`INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, role, status, token, created_by) VALUES ($1, $2, $3, $4, 'Sue', 'Bass', 'available', $5, $6)`,
  [req, BAND, reh, id(30), 'b'.repeat(64), ANA]);
await clear();
await q(`SELECT bw_sub_rehearsal_notify($1, 'rehearsal')`, [req]);
said = (await notes(SUB)).map((x) => x.body).join(' | ');
ok(said.includes(`${dayEn(DAY)} · 9 PM`) && !said.includes('21:00'), `the sub of a rehearsal: "${dayEn(DAY)} · 9 PM" (${said})`);

// A residency's change: {time} and the list of nights.
const series = async (user, args) => {
  await clear();
  await q(`SELECT bw_series_notify($1, $2, 'event_update', 'time.title', 'time.body', $3, '{}', NULL)`, [user, BAND, JSON.stringify(args)]);
  return (await notes(user)).map((x) => `${x.title} | ${x.body}`).join(' ');
};
said = await series(EVE, { title: 'Blue Note', n: 3, time: '21:00' });
ok(/9 PM/.test(said) && !/21:00/.test(said), `a residency's new start (${said})`);
ok(/21:00/.test(await series(IVO, { title: 'Blue Note', n: 3, time: '21:00' })), 'in Italian: 21:00');
const clock = async (t, l) => (await q(`SELECT bw_notice_clock($1, $2) AS t`, [t, l]).catch(() => [{ t }]))[0].t;
ok(await clock('21:00–23:30 · Blue Note', 'en') === '9 PM–11:30 PM · Blue Note' && await clock('21:00:00', 'en') === '9 PM'
  && await clock('Studio 54', 'en') === 'Studio 54' && await clock('21:00 · Blue Note', 'it') === '21:00 · Blue Note', `a night's time in the list (${await clock('21:00–23:30 · Blue Note', 'en')})`);

// Every road, also the ones not walked above (two changes merged): no body writes "9:00 PM" for itself.
const left = await q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname <> 'bw_351_lines' AND p.prosrc LIKE '%''FMHH12:MI AM'') ELSE%'`);
ok(left.length === 0, `no "9:00 PM" left (${left.map((r) => r.proname).join(', ')})`);

// ── I9: a payout a musician says is missing ─────────────────────────────────
const lastYear = `${NEXT - 2}-12-22`;
e = await make([ANA, EVE], { status: 'confirmed', title: 'Uptown Fest', event_date: lastYear });
await q(`UPDATE event_members SET fee = 200 WHERE event_id = $1 AND user_id = $2`, [e, EVE]);
await clear();
await as(EVE, `SELECT bw_flag_payout($1)`, [e]);
said = (await notes(SAM)).map((x) => x.body).join(' | ');
ok(said.includes(`Uptown Fest · ${dayEn(lastYear)}.`), `"Uptown Fest · ${dayEn(lastYear)}" (${said})`);

// ── The gigs of a member who left ───────────────────────────────────────────
e = await make([IVO, ANA], { status: 'confirmed', title: 'Pier Show' });
await clear();
await as(ANA, `UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [BAND, IVO]).catch(async () => {
  await q(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [BAND, IVO]);
});
said = (await notes(SAM)).map((x) => x.body).join(' | ');
ok(said.includes(`(${dayEn(DAY)})`), `their gigs with the weekday (${said})`);

// ── A long message rings too ────────────────────────────────────────────────
{
  const long = `"${'à'.repeat(2000)}"`;
  await clear();
  await q(`INSERT INTO notifications (user_id, band_id, type, title, body, data) VALUES ($1, $2, 'quote_message', $3, $4, '{"kind":"contract_message"}')`, [EVE, BAND, 'E'.repeat(255), long]);
  const [p] = await pushes();
  ok(p && p.title.length <= 200 && p.body.length <= 300 && p.body.startsWith('"àà') && p.body.endsWith('…'), `a message of 2,000 letters: its first lines are pushed (${p?.title.length}, ${p?.body.length})`);
  ok((await notes(EVE, 'quote_message'))[0]?.body === long, 'and the notice keeps all of it');
  await clear();
  await q(`INSERT INTO notifications (user_id, band_id, type, title, body, data) VALUES ($1, $2, 'quote_message', 'Emma wrote', '"Signed!"', '{}')`, [EVE, BAND]);
  ok((await pushes())[0]?.body === '"Signed!"' && (await pushes())[0]?.title === 'Emma wrote', 'a short one as it is');
}

// ── Second look: a sub who loses the spot, the words that reach each reader ─
{
  const speaks = (u, lang) => q(`UPDATE profiles SET preferred_language = $2 WHERE id = $1`, [u, lang]);
  await q(`INSERT INTO band_deputies (id, band_id, name, email) VALUES ($1, $2, 'Max', 'max@example.com')`, [id(31), BAND]);
  const ask = async (event, deputy, name, token, more = {}) => {
    const r = id(++n);
    await q(`INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, status, token, created_by) VALUES ($1, $2, $3, $4, $5, $6, 'Bass', 'pending', $7, $8)`,
      [r, BAND, event, deputy, name, more.replaces ?? EVE, token, more.by ?? ANA]);
    return r;
  };
  const answer = (token, what, note = null) => q(`SELECT bw_deputy_request_reply($1, $2, $3)`, [token, what, note]);
  const token = () => (++n).toString(16).padStart(64, 'c');

  // I1: another takes the spot: one notice, the true one.
  let g = await make([ANA, EVE], { status: 'confirmed' });
  const [mine, theirs] = [token(), token()];
  await ask(g, id(30), 'Sue', mine);
  await ask(g, id(31), 'Max', theirs);
  await clear();
  await answer(theirs, 'available');
  let heard = await notes(SUB);
  ok(heard.length === 1 && heard[0].title === 'Velvet Static found a sub', `the other took the spot: one notice (${heard.map((x) => x.title).join(' + ')})`);
  ok((await pushes()).filter((b) => b.user_id === SUB).length === 1, 'and one push');
  // Withdrawn by the band: still told.
  g = await make([ANA, EVE], { status: 'confirmed' });
  const lone = await ask(g, id(30), 'Sue', token());
  await clear();
  await as(ANA, `SELECT bw_deputy_request_cancel($1)`, [lone]).catch(() => q(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = $1`, [lone]));
  heard = await notes(SUB);
  ok(heard.length === 1 && /no longer needs you/.test(heard[0].title), `withdrawn by the band: still told (${heard.map((x) => x.title).join(' + ')})`);

  // I2: "said yes: booked" says booked.
  const BOOKED = { it: 'Max ha detto sì: prenotato', es: 'Max dijo que sí: contratado', fr: 'Max a dit oui : réservé', de: 'Max hat zugesagt: gebucht', pt: 'Max aceitou: fechado', en: 'Max said yes: booked' };
  for (const [lang, title] of Object.entries(BOOKED)) {
    await speaks(SAM, lang);
    g = await make([ANA, EVE], { status: 'confirmed' });
    const t = token();
    await ask(g, id(31), 'Max', t);
    await clear();
    await answer(t, 'available');
    ok((await notes(SAM, 'deputy_reply'))[0]?.title === title, `${lang}: ${(await notes(SAM, 'deputy_reply'))[0]?.title}`);
  }

  // I3: a member's note, in the reader's language (the app writes it in English).
  const NOTE = 'Leaving early';
  const written = async (kind, title, body, data) => {
    await clear();
    await as(EVE, `INSERT INTO notifications (user_id, type, title, body, band_id, data, read) VALUES ($1, $2, $3, $4, $5, $6, false)`,
      [SAM, kind, title, body, BAND, JSON.stringify(data)]);
    return { notice: (await notes(SAM))[0], push: (await pushes()).find((b) => b.user_id === SAM) };
  };
  g = await make([ANA, EVE], { status: 'confirmed' });
  const about = { kind: 'answer_note', event_id: g, event_title: 'Harbor Night', event_date: DAY, member_name: 'Eve', member_user_id: EVE, note: NOTE };
  const NOTES = { de: ['Notiz von Eve', 'Dabei', 'Kann nicht', 'Frei'], it: ['Nota di Eve', 'Viene', 'Non viene', 'Libero'], es: ['Nota de Eve', 'Va', 'No va', 'Libre'],
    fr: ['Eve a laissé un mot', 'Vient', 'Ne vient pas', 'Libre'], pt: ['Recado de Eve', 'Vai', 'Não vai', 'Livre'], en: ['Note from Eve', 'Going', "Can't make it", 'Free'] };
  for (const [lang, [head, going, not, free]] of Object.entries(NOTES)) {
    await speaks(SAM, lang);
    const day = (await q(`SELECT bw_series_date($1::date, $2) AS d`, [DAY, lang]))[0].d;
    for (const [en, word] of [['Going', going], ["Can't make it", not], ['Free', free]]) {
      const r = await written('event_update', `Note from Eve · ${dayEn(DAY)}`, `“${NOTE}”\n${en}: Harbor Night`, about);
      ok(r.notice?.title === `${head} · ${day}` && r.notice?.body === `“${NOTE}”\n${word}: Harbor Night` && r.push?.body === r.notice?.body && r.push?.title === r.notice?.title,
        `${lang} ${en}: ${r.notice?.title} | ${r.notice?.body?.replace('\n', ' / ')}`);
    }
    // A possible date has no name for the member: the day.
    const bare = await written('event_update', `Note from Eve · ${dayEn(DAY)}`, `“${NOTE}”\nFree: ${dayEn(DAY)}`, { ...about, event_title: undefined });
    ok(bare.notice?.body === `“${NOTE}”\n${free}: ${day}`, `${lang}, a possible date: ${bare.notice?.body?.replace('\n', ' / ')}`);
  }

  // I4: the push carries the member's note.
  for (const lang of ['it', 'es', 'fr', 'de', 'pt', 'en']) {
    await speaks(SAM, lang);
    const base = { event_id: g, event_title: 'Harbor Night', event_date: DAY, member_name: 'Eve', member_user_id: EVE, note: NOTE };
    for (const [what, type, title, body, response] of [
      ['a no', 'member_dropped_out', "Eve can't make Harbor Night", `"${NOTE}"`, 'declined'],
      ['a drop-out', 'member_dropped_out', 'Eve dropped out', `Eve dropped out of "Harbor Night". Roster replacement needed.\n“${NOTE}”`, 'dropout'],
      ['a yes', 'event_confirmed', 'Gig Confirmed', `Eve confirmed for "Harbor Night"\n“${NOTE}”`, 'confirmed'],
    ]) {
      const r = await written(type, title, body, { ...base, response });
      const times = (s) => (s ?? '').split(NOTE).length - 1;
      ok(times(r.notice?.body) === 1 && (type === 'event_confirmed' || times(r.push?.body) === 1), `${lang}, ${what} with a note: ${r.push?.body?.replace('\n', ' / ') ?? r.notice?.body?.replace('\n', ' / ')}`);
    }
  }
  await speaks(SAM, 'en');

  // I5: what a sub without an account is emailed follows who asked, as the gig emails do (298).
  await speaks(SAM, 'fr');
  g = await make([ANA, EVE], { status: 'confirmed' });
  const t = token();
  const gigReq = await ask(g, id(31), 'Max', t, { by: SAM });
  await answer(t, 'available');
  const reh = await make([ANA, EVE], { event_type: 'rehearsal', status: 'confirmed', title: 'Room 4', for_event_id: g, start_time: '19:00', end_time: '22:00' });
  await db.exec(`DELETE FROM sub_email_outbox`);
  const rehReq = await ask(reh, id(31), 'Max', token(), { by: SAM });
  await q(`SELECT bw_sub_rehearsal_notify($1, 'rehearsal')`, [rehReq]);
  const lang = async (kind) => (await q(`SELECT payload ->> 'lang' AS l FROM sub_email_outbox WHERE kind = $1 ORDER BY created_at DESC LIMIT 1`, [kind]))[0]?.l;
  ok(await lang('rehearsal') === 'fr', `a sub's rehearsal email, asked by a French speaker: ${await lang('rehearsal')}`);
  await db.exec(`DELETE FROM sub_email_outbox`);
  await q(`SELECT bw_sub_rehearsal_notify($1, 'poll', NULL, $2)`, [gigReq, JSON.stringify({ poll_id: id(77) })]);
  ok(await lang('rehearsal') === 'fr', `the poll: ${await lang('rehearsal')}`);
  await q(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = $1`, [gigReq]);
  ok(await lang('withdrawn') === 'fr', `withdrawn: ${await lang('withdrawn')}`);
  await speaks(SAM, 'en');
}

// ── Twice, its check, its undo ──────────────────────────────────────────────
if (MIG !== '/dev/null') {
  const once = await schemaOf(db);
  await db.exec(sql);
  ok(schemaDiff(once, await schemaOf(db)).length === 0, 'run twice: nothing more changes');
  const rows = await q(readFileSync(`${REPO}/supabase/checks/351_notices_that_reach.sql`, 'utf8').replace(/^--.*$/gm, ''));
  ok(rows.length > 0 && rows.every((r) => r.ok === true), `its check (${rows.filter((r) => r.ok !== true).map((r) => r.what).join('; ')})`);
  await db.exec(undoOf(MIG));
  const left = schemaDiff(before, await schemaOf(db));
  ok(left.length === 0, `the undo leaves the schema as it was (${left.join(', ')})`);
  await db.exec(undoOf(MIG));
  await db.exec(sql);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
