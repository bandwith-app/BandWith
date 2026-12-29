// Migration 291, the audit of #743 (b45-AUDIT-by-b7.md): a sub on a repeating
// rehearsal (H1), a gig cancelled or deleted (M1), a sub who said no to the
// old date (M2). On the whole real schema, so every message is the one the
// sub gets: 001 to the last migration of the checkout, the release in the
// order of release-sources.txt, from integration-chain's stubs and bridge.
// Time passes by moving the series' dates back, never the clock.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node rehearsal_subs_series.pglite.mjs <repo>
//   node rehearsal_subs_series.pglite.mjs <repo> <old 291 file>   # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync, readdirSync } from 'node:fs';

const REPO = process.argv[2];
const OLD_291 = process.argv[3] ?? null;
const read = (p) => readFileSync(`${REPO}/${p}`, 'utf8');
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });

// ── The schema ──────────────────────────────────────────────────────────────
const STUBS = read('supabase/tests/integration-chain.pglite.mjs').match(/const STUBS = `\n([\s\S]*?)\n`;/)[1].replace(/\\\$/g, '$');
const bridgeText = read('supabase/tests/fixtures/replay-bridge.sql');
const order = (bridgeText.match(/^-- @order (.+)$/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
const skip = new Set([...bridgeText.matchAll(/^-- @skip (\S+)/gm)].map((m) => m[1]));
const subs = [...bridgeText.matchAll(/^-- @sub (\S+) (.+?) => (.+)$/gm)].map((m) => ({ file: m[1], from: m[2], to: m[3] }));
const before = new Map();
for (const m of bridgeText.matchAll(/^-- @before (\S+)\n([\s\S]*?)(?=^-- @|(?![\s\S]))/gm)) before.set(m[1], (before.get(m[1]) ?? '') + m[2]);
const release = read('supabase/checks/release-sources.txt').split('\n').filter((l) => /^\d{3}\s/.test(l)).map((l) => l.slice(0, 3));
const files = readdirSync(`${REPO}/supabase/migrations`).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
const releaseFiles = release.map((n) => files.find((f) => f.startsWith(`${n}_`))).filter(Boolean);
const sequence = [...order, ...files.filter((f) => !order.includes(f))]
  .filter((f) => !skip.has(f) && !release.includes(f.slice(0, 3)) && f.slice(0, 3) !== '177' && f <= releaseFiles.at(-1))
  .concat(releaseFiles)
  // Newer than the release: they patch its functions (323 reads 288's and 290's), so they come after it.
  .concat(files.filter((f) => !skip.has(f) && f > releaseFiles.at(-1)));
const db = new PGlite({ extensions: { pgcrypto, uuid_ossp } });
await db.exec(STUBS);
for (const f of sequence) {
  let text = f.startsWith('291_') && OLD_291 ? readFileSync(OLD_291, 'utf8') : read(`supabase/migrations/${f}`);
  text = text.replace(/^\s*CREATE EXTENSION[^;]*\b(pg_net|pg_cron|pg_graphql|pg_stat_statements|supabase_vault|pgjwt)\b[^;]*;/gim, '-- (stubbed)');
  for (const s of subs.filter((x) => x.file === f)) text = text.replace(s.from, s.to);
  try {
    if (before.has(f)) await db.exec(before.get(f));
    await db.exec(text);
  } catch (e) {
    console.log('ERROR applying', f, e.message);
    process.exit(2);
  }
}

// ── The band ────────────────────────────────────────────────────────────────
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, NINA, SUBU, OUT, SUE, MEL] = [1, 2, 3, 4, 5, 6, 7].map(id);
let seq = 100;
const nid = () => id(seq++);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const root = () => db.exec(`RESET ROLE; SET request.jwt.claims = ''`);
const as = async (uid) => db.exec(`RESET ROLE; SET request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
const tryRpc = async (sql, args = []) => { try { return { rows: await q(sql, args) }; } catch (e) { return { error: e }; } };
/** Rows set as if they had always been so: no trigger, no message. */
const quietly = async (sql, args = []) => { await db.exec(`SET session_replication_role = replica`); const r = await q(sql, args); await db.exec(`SET session_replication_role = origin`); return r; };
for (const [u, n] of [[ADMIN, 'Ada'], [NINA, 'Nina'], [SUBU, 'Sue Sub'], [OUT, 'Otto']]) {
  const mail = `${n.replace(' ', '').toLowerCase()}@example.com`;
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, mail]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, 'en') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = 'en'`, [u, n, mail]);
}
await q(`INSERT INTO bands (id, name, created_by, plan, time_zone) VALUES ($1, 'The Hudson Line', $2, 'bandleader', 'America/New_York')`, [BAND, ADMIN]);
await quietly(`DELETE FROM band_members`);
for (const [u, r] of [[ADMIN, 'admin'], [NINA, 'member']]) await quietly(`INSERT INTO band_members (band_id, user_id, role, is_active) VALUES ($1, $2, $3, true)`, [BAND, u, r]);
await q(`INSERT INTO band_deputies (id, band_id, name, email, user_id, instrument) VALUES ($1, $2, 'Sue Sub', 'suesub@example.com', $3, 'bass'), ($4, $2, 'Mel Mail', 'mel@example.com', NULL, 'drums')`, [SUE, BAND, SUBU, MEL]);
const today = (await one(`SELECT (now() AT TIME ZONE 'America/New_York')::date::text AS d`)).d;
const iso = (d) => d.toISOString().slice(0, 10);
const utc = (s) => new Date(`${s}T00:00:00Z`);
const day = (k, from = today) => { const d = utc(from); d.setUTCDate(d.getUTCDate() + k); return iso(d); };
/** `k` months after `s`: that day, else the month's last (182's rule). */
const month = (s, k) => { const d = utc(s); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k + 1, 0)).getUTCDate(); return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, Math.min(d.getUTCDate(), last)))); };
/** The series' dates still on from today, worked out here, not by the database. */
const comingOf = (first, rule) => {
  const out = [];
  for (let i = 0; i < 120; i++) {
    const d = rule.frequency === 'monthly' ? month(first, i * (rule.interval ?? 1)) : day(i * (rule.frequency === 'biweekly' ? 14 : 7 * (rule.interval ?? 1)), first);
    if (rule.until && d > rule.until) break;
    if (d >= today && !(rule.skip_dates ?? []).includes(d)) out.push(d);
  }
  return out;
};

const clear = async () => { await root(); await db.exec(`DELETE FROM notifications; DELETE FROM sub_email_outbox; DELETE FROM sub_email_stops;`); };
const wipe = async () => { await clear(); await quietly(`DELETE FROM rehearsal_polls`); await quietly(`DELETE FROM deputy_requests`); await quietly(`DELETE FROM events`); };
const gig = async (k, title = 'Fest') => {
  const e = nid();
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, start_time, time, end_time, venue_name, created_by) VALUES ($1, $2, $3, 'gig', 'confirmed', $4, $4, '20:00', '20:00', '23:00', 'Westlight', $5)`, [e, BAND, title, day(k), ADMIN]);
  return e;
};
const ask = async (event, deputy, status = 'available', role = deputy === SUE ? 'Bass' : 'Drums') => one(
  `INSERT INTO deputy_requests (event_id, band_id, deputy_id, deputy_name, role, status, responded_at, answered_email)
   SELECT $1, $2, id, name, $5, $4::text, CASE WHEN $4::text IN ('available', 'maybe') THEN now() END, CASE WHEN $4::text IN ('available', 'maybe') THEN email END
     FROM band_deputies WHERE id = $3 RETURNING id, token`, [event, BAND, deputy, status, role]);
const rehearsal = async (first, forGig, rule = null) => {
  const e = nid();
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, start_time, time, end_time, venue_name, created_by, for_event_id, is_recurring, recurrence_rule) VALUES ($1, $2, 'Rehearsal', 'rehearsal', 'confirmed', $3, $3, '19:00', '19:00', '21:00', 'Blackbox Studios', $4, $5, $6, $7)`, [e, BAND, first, ADMIN, forGig, !!rule, rule]);
  return e;
};
const invite = async (event, deputies = [SUE, MEL]) => { await as(ADMIN); const x = (await one(`SELECT bw_rehearsal_invite_subs($1, $2::uuid[]) AS x`, [event, `{${deputies.join()}}`])).x; await root(); return Object.fromEntries(x.map((r) => [r.deputy_id, r])); };
const reply = async (token, a) => { await root(); return (await tryRpc(`SELECT bw_deputy_request_reply($1, $2, NULL) AS x`, [token, a])).rows?.[0]?.x; };
const view = async (token) => (await one(`SELECT bw_deputy_request_view($1) AS x`, [token])).x;
const mine = async () => { await as(SUBU); const x = (await one(`SELECT bw_my_deputy_gigs() AS x`)).x.gigs; await root(); return x; };
const reqRow = async (event, deputy) => one(`SELECT * FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2 ORDER BY created_at DESC LIMIT 1`, [event, deputy]);
const feed = async (reqId) => (await one(`SELECT bw_deputy_calendar_feed(calendar_token) AS x FROM deputy_requests WHERE id = $1`, [reqId])).x.gigs;
const toSue = async () => q(`SELECT type, title, body, data FROM notifications WHERE user_id = $1 ORDER BY created_at, title`, [SUBU]);
const mail = async (kind) => q(`SELECT kind, reason, payload FROM sub_email_outbox WHERE lower(email) = 'mel@example.com' AND kind = $1 AND replaced_at IS NULL ORDER BY created_at`, [kind]);
const count = (rows, re) => rows.filter((r) => re.test(`${r.title} ${r.body}`)).length;

// ── H1. A sub on a repeating rehearsal has every date ───────────────────────
// Each kind: the series begins in 3 days and ends after five dates.
const kinds = {
  weekly: { rule: { frequency: 'weekly', interval: 1 }, words: /every week until/ },
  biweekly: { rule: { frequency: 'biweekly', interval: 1 }, words: /every 2 weeks until/ },
  monthly: { rule: { frequency: 'monthly', interval: 1 }, words: /every month until/ },
};
for (const [name, k] of Object.entries(kinds)) {
  await wipe();
  const G = await gig(400);
  await ask(G, SUE);
  await ask(G, MEL);
  let first = day(3);
  const step = (i, from) => (name === 'monthly' ? month(from, i) : day(i * (name === 'biweekly' ? 14 : 7), from));
  let rule = { ...k.rule, until: step(4, first) };
  const R = await rehearsal(first, G, rule);
  await clear();
  const inv = await invite(R);
  const sue = inv[SUE];
  const push = (await toSue())[0];
  ok(k.words.test(push?.body ?? ''), `H1 ${name}: the push says it repeats until when (${push?.body})`);
  const m = (await mail('rehearsal'))[0];
  ok(m?.payload?.repeats?.freq === (name === 'monthly' ? 'monthly' : 'weekly') && m.payload.repeats.every === (name === 'biweekly' ? 2 : 1) && m.payload.repeats.until === rule.until && m.payload.day === first,
    `H1 ${name}: the email has the next date and how it repeats (${JSON.stringify([m?.payload?.day, m?.payload?.repeats])})`);
  await reply(sue.token, 'available');

  // Weeks pass: the series' dates move back.
  const shift = async (by) => {
    first = by.first;
    rule = by.rule;
    await quietly(`UPDATE events SET event_date = $2, date = $2, recurrence_rule = $3 WHERE id = $1`, [R, first, rule]);
  };
  const back = (weeks) => (name === 'monthly' ? { first: month(first, -1), rule: { ...rule, until: month(rule.until, -1) } } : { first: day(-7 * weeks, first), rule: { ...rule, until: day(-7 * weeks, rule.until) } });
  for (let pass = 1; pass <= 3; pass++) {
    await shift(back(name === 'weekly' ? 1 : 2));
    const next = comingOf(first, rule)[0];
    const v = await view(sue.token);
    ok(!!next && v.event_date === next && v.closed === false && v.event_cancelled === false,
      `H1 ${name}, pass ${pass}: the page has the next date ${next}, open (${JSON.stringify([v.event_date, v.closed, v.event_cancelled])})`);
    const l = (await mine()).find((x) => x.id === sue.request_id);
    ok(l?.event_date === next && l.closed === false, `H1 ${name}, pass ${pass}: the app's list too (${JSON.stringify([l?.event_date, l?.closed])})`);
  }
  // Asked after the series began: the link is open and the answer is saved.
  await clear();
  const late = (await invite(R, [MEL]))[MEL];
  await q(`UPDATE deputy_requests SET status = 'pending' WHERE id = $1`, [late.request_id]);
  await reply(late.token, 'available');
  ok((await reqRow(R, MEL)).status === 'available', `H1 ${name}: asked after it began, the yes is saved (${(await reqRow(R, MEL)).status})`);
  await reply(sue.token, 'unavailable');
  ok((await reqRow(R, SUE)).status === 'unavailable', `H1 ${name}: a no after the first date is saved (${(await reqRow(R, SUE)).status})`);
  await reply(sue.token, 'available');

  // The calendar: the whole series with its rule; the gig's own file too.
  const entry = (await feed(sue.request_id)).find((x) => x.id === sue.request_id);
  ok(entry?.event_date === first && entry?.recurrence?.frequency === rule.frequency && entry.recurrence.until === rule.until && entry.cancelled === false,
    `H1 ${name}: the calendar feed holds the series (${JSON.stringify([entry?.event_date, entry?.recurrence, entry?.cancelled])})`);
  const file = (await one(`SELECT bw_deputy_gig_calendar(gig_calendar_token) AS x FROM deputy_requests WHERE id = $1`, [sue.request_id])).x.gigs[0];
  ok(file?.recurrence?.until === rule.until, `H1 ${name}: and so does the "Add to calendar" file (${JSON.stringify(file?.recurrence)})`);

  // The first date skipped is not the rehearsal cancelled.
  // Months back and forth at a month's end (the 29th, then Feb 28) can leave a series with one date only: its end is set again.
  const on = comingOf(first, rule)[0];
  await shift({ first: on, rule: { ...rule, until: step(4, on) } });
  const all = comingOf(first, rule);
  await shift({ first, rule: { ...rule, skip_dates: [first] } });
  const s = await view(sue.token);
  ok(s.event_cancelled === false && s.closed === false && s.event_date === all[1],
    `H1 ${name}: first date skipped: on, the next one shown (${JSON.stringify([s.event_date, s.closed, s.event_cancelled])})`);
  ok((await feed(sue.request_id)).find((x) => x.id === sue.request_id)?.cancelled === false, `H1 ${name}: and the calendar is not cancelled`);
  // Every date taken off: cancelled.
  await shift({ first, rule: { ...rule, skip_dates: all.concat(first) } });
  const gone = await view(sue.token);
  ok(gone.event_cancelled === true && gone.closed === true, `H1 ${name}: no date left on: cancelled (${JSON.stringify([gone.closed, gone.event_cancelled])})`);

  // Over once the last date has gone by; in the list for 30 more days.
  const past = (n) => (name === 'monthly' ? { first: month(today, -4 - n), rule: { ...k.rule, until: month(today, -n) } } : { first: day(-28 * (name === 'biweekly' ? 2 : 1) - 30 * n - 10), rule: { ...k.rule, until: day(-30 * n - 10) } });
  await shift(past(0));
  const lastDay = comingOf(first, rule);
  if (name !== 'monthly') {
    const o = await view(sue.token);
    ok(lastDay.length === 0 && o.closed === true && o.event_cancelled === false, `H1 ${name}: every date gone by: over, not cancelled (${JSON.stringify([o.event_date, o.closed, o.event_cancelled])})`);
    ok((await mine()).some((x) => x.id === sue.request_id), `H1 ${name}: still in the list 10 days after its last date`);
    await shift(past(1));
    ok(!(await mine()).some((x) => x.id === sue.request_id), `H1 ${name}: gone from the list 40 days after it`);
  }
}
// No end: "every week" alone.
{
  await wipe();
  const G = await gig(100);
  await ask(G, SUE);
  const R = await rehearsal(day(-21), G, { frequency: 'weekly', interval: 1 });
  await clear();
  const sue = (await invite(R, [SUE]))[SUE];
  const push = (await toSue())[0];
  ok(/every week/.test(push?.body ?? '') && !/until/.test(push?.body ?? ''), `H1: no end: "every week" alone (${push?.body})`);
  const v = await view(sue.token);
  ok(v.event_date === day(0) && v.repeats?.until === null && v.closed === false, `H1: today's date is the next one (${JSON.stringify([v.event_date, v.repeats, v.closed])})`);
}

// ── One-date gigs and rehearsals read as before ─────────────────────────────
{
  await wipe();
  const made = [];
  for (const [k, title] of [[20, 'Fest'], [-1, 'Last night'], [-10, 'Old'], [-45, 'Older'], [-90, 'Oldest']]) {
    const G = await gig(k, title);
    made.push(await ask(G, SUE));
    made.push(await ask(await rehearsal(day(k), null), SUE));
  }
  const gone = await gig(12, 'Called off');
  made.push(await ask(gone, SUE));
  await quietly(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [gone]);
  const skipped = await rehearsal(day(9), null);
  await quietly(`UPDATE events SET recurrence_rule = $2 WHERE id = $1`, [skipped, { skip_dates: [day(9)] }]);
  made.push(await ask(skipped, SUE));
  const read4 = async () => {
    const out = {};
    for (const r of made) {
      out[r.id] = [await view(r.token), await feed(r.id), (await one(`SELECT bw_deputy_gig_calendar(gig_calendar_token) AS x FROM deputy_requests WHERE id = $1`, [r.id])).x];
    }
    out.list = await mine();
    return JSON.stringify(out);
  };
  const now = await read4();
  const fnFrom = (file, name) => {
    const sql = read(`supabase/migrations/${file}`);
    const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
    return sql.slice(start, sql.indexOf('$$;', sql.indexOf('AS $$', start)) + 3);
  };
  for (const [f, n] of [['182_calendar_link_tokens.sql', 'bw_deputy_request_view'], ['182_calendar_link_tokens.sql', 'bw_deputy_calendar_feed'], ['182_calendar_link_tokens.sql', 'bw_deputy_gig_calendar'], ['253_subs_first_yes_booked.sql', 'bw_my_deputy_gigs']]) {
    await db.exec(fnFrom(f, n));
  }
  const then = await read4();
  ok(now === then && now.length > 2000, `one-date gigs and rehearsals: page, list and calendars read exactly as before (${now.length} / ${then.length} characters)`);
  await db.exec(OLD_291 ? readFileSync(OLD_291, 'utf8') : read('supabase/migrations/291_rehearsal_subs.sql'));
  // 291 run again takes away 350's lines (a sub asked again for a new date is still reached): 350 again after it.
  await db.exec(read('supabase/migrations/350_answers_reminded_and_kept.sql'));
}

// ── M1. A gig cancelled or deleted takes its rehearsals along ───────────────
const LINE = /Its rehearsals are off for you too\./;
const booked = async () => {
  await wipe();
  const G = await gig(30);
  const gs = await ask(G, SUE);
  await ask(G, MEL);
  const R = await rehearsal(day(10), G);
  const W = await rehearsal(day(-20), G, { frequency: 'weekly', interval: 1 });
  for (const e of [R, W]) {
    const inv = await invite(e);
    await reply(inv[SUE].token, 'available');
    await reply(inv[MEL].token, 'available');
  }
  const gone = await rehearsal(day(-5), G);
  const old = await ask(gone, SUE);
  await clear();
  return { G, R, W, gone, old, gs };
};
const statuses = async (events) => (await q(`SELECT e.id, r.deputy_name, r.status FROM deputy_requests r JOIN events e ON e.id = r.event_id WHERE e.id = ANY ($1::uuid[]) ORDER BY 1, 2`, [`{${events.join()}}`])).map((r) => r.status).join();
for (const how of ['cancel', 'delete']) {
  const { G, R, W, gone, gs } = await booked();
  const poll = nid();
  await quietly(`INSERT INTO rehearsal_polls (id, band_id, created_by, creator_role, title, status, for_event_id) VALUES ($1, $2, $3, 'admin', 'When can you play?', 'polling', $4)`, [poll, BAND, ADMIN, G]);
  const opt = nid();
  await quietly(`INSERT INTO rehearsal_poll_options (id, poll_id, proposed_date, start_time, end_time) VALUES ($1, $2, $3, '19:00', '21:00')`, [opt, poll, day(5)]);
  await as(ADMIN);
  if (how === 'cancel') await q(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [G]);
  else await q(`DELETE FROM events WHERE id = $1`, [G]);
  await root();
  ok((await statuses([R, W])) === 'cancelled,cancelled,cancelled,cancelled', `M1 ${how}: the requests for its coming rehearsals close (${await statuses([R, W])})`);
  ok((await statuses([gone])) === 'available', `M1 ${how}: not the one gone by (${await statuses([gone])})`);
  const sue = await toSue();
  ok(sue.length === 1 && LINE.test(sue[0].body), `M1 ${how}: one push for Sue, and it says the rehearsals are off too (${JSON.stringify(sue.map((n) => [n.title, n.body]))})`);
  const mels = await q(`SELECT kind, payload FROM sub_email_outbox WHERE lower(email) = 'mel@example.com' AND replaced_at IS NULL`);
  ok(mels.length === 1 && mels[0].kind === 'cancelled' && LINE.test(mels[0].payload.gigs[0].intro) && mels[0].payload.gigs[0].intro.split('rehearsals are off').length === 2 && mels[0].payload.gigs[0].rehearsals === true,
    `M1 ${how}: one email for Mel, saying it too (${JSON.stringify(mels.map((x) => [x.kind, x.payload.gigs?.[0]?.intro]))})`);
  if (how === 'cancel') {
    const tok = (await one(`SELECT token FROM deputy_requests WHERE id = $1`, [gs.id])).token;
    ok((await one(`SELECT bw_deputy_polls($1) AS x`, [tok])).x.length === 0, 'M1: a poll for the cancelled gig no longer opens from the link');
    ok(!!(await tryRpc(`SELECT bw_deputy_poll_answer($1, $2, $3::uuid[])`, [tok, poll, `{${opt}}`])).error, 'M1: nor takes an answer');
  }
}
{
  // Put the gig back: asked again, once; not the one closed for another reason.
  const { G, R, W } = await booked();
  // Mel is withdrawn from the weekly rehearsal by the admin before the cancel.
  await q(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = $1 AND deputy_id = $2`, [W, MEL]);
  await as(ADMIN);
  await q(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [G]);
  await clear();
  await as(ADMIN);
  // Back on with a new day, in the one UPDATE of "Put the gig back".
  await q(`UPDATE events SET status = 'confirmed', event_date = $2, date = $2 WHERE id = $1`, [G, day(31)]);
  await root();
  const st = async (e, d) => (await reqRow(e, d)).status;
  ok((await st(R, SUE)) === 'pending' && (await st(R, MEL)) === 'pending' && (await st(W, SUE)) === 'pending', `M1 back on: the requests the cancel closed are asked again (${[await st(R, SUE), await st(R, MEL), await st(W, SUE)]})`);
  ok((await st(W, MEL)) === 'cancelled', `M1 back on: not the one closed before for another reason (${await st(W, MEL)})`);
  const asked = (await toSue()).filter((n) => n.data?.kind === 'rehearsal');
  ok(asked.length === 2, `M1 back on: one push for each rehearsal (${asked.length})`);
  ok((await mail('rehearsal')).filter((r) => !r.reason).length === 1, `M1 back on: one email for Mel's rehearsal (${JSON.stringify((await mail('rehearsal')).map((r) => r.reason))})`);
  await clear();
  await q(`UPDATE events SET status = 'confirmed' WHERE id = $1`, [G]);
  ok((await toSue()).length === 0 && (await statuses([R])) === 'pending,pending', 'M1 back on: a second save asks nobody again');
}
{
  // No rehearsals: the gig's message is as it was.
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  await ask(G, MEL);
  await clear();
  await as(ADMIN);
  await q(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [G]);
  await root();
  const mels = await mail('cancelled');
  ok(count(await toSue(), /rehearsal/i) === 0 && mels.length === 1 && !/rehearsal/i.test(JSON.stringify(mels[0].payload.gigs)), 'M1: a gig with no rehearsal says nothing about them');
}

// ── M2. A sub who said no is asked again when the date or start changes ──────
for (const what of ['date', 'start']) {
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  await ask(G, MEL);
  const R = await rehearsal(day(10), G);
  let inv = await invite(R);
  await reply(inv[SUE].token, 'unavailable');
  await reply(inv[MEL].token, 'unavailable');
  await clear();
  const again = async () => { await as(ADMIN); const x = (await tryRpc(`SELECT bw_rehearsal_new_date_subs($1) AS x`, [R])).rows?.[0]?.x ?? []; await root(); return [...x].sort().join(); };
  inv = await invite(R);
  ok((await again()) === '' && inv[SUE].status === 'unavailable' && (await toSue()).length === 0, `M2 ${what}: same date: not offered, not asked (${inv[SUE].status})`);
  await as(ADMIN);
  if (what === 'date') await q(`UPDATE events SET event_date = $2, date = $2 WHERE id = $1`, [R, day(11)]);
  else await q(`UPDATE events SET start_time = '20:00', time = '20:00' WHERE id = $1`, [R]);
  await clear();
  ok((await again()) === [SUE, MEL].sort().join(), `M2 ${what}: changed: both are offered to ask again (${await again()})`);
  inv = await invite(R);
  ok(inv[SUE].status === 'pending' && inv[MEL].status === 'pending', `M2 ${what}: asked again (${inv[SUE].status}, ${inv[MEL].status})`);
  const push = await toSue();
  ok(push.length === 1 && /new date/i.test(push[0].title), `M2 ${what}: one push that says it is a new date (${JSON.stringify(push.map((n) => [n.title, n.body]))})`);
  const m = await mail('rehearsal');
  ok(m.filter((r) => !r.reason).length === 1 && m[0].payload.new_date === true, `M2 ${what}: one email that says so (${JSON.stringify(m.map((r) => [r.reason, r.payload.new_date]))})`);
  ok((await view(inv[SUE].token)).new_date === true, `M2 ${what}: and the page`);
  await invite(R);
  ok((await toSue()).length === 1 && (await again()) === '', `M2 ${what}: once`);
  await reply(inv[SUE].token, 'unavailable');
  ok((await again()) === '', `M2 ${what}: a no to the new date stands (${await again()})`);
  await as(NINA);
  ok(!!(await tryRpc(`SELECT bw_rehearsal_new_date_subs($1)`, [R])).error, `M2 ${what}: admins only`);
  await root();
}

// ── Lows ────────────────────────────────────────────────────────────────────
{
  await wipe();
  const G = await gig(30);
  await ask(G, SUE, 'available', null);
  const R = await rehearsal(day(10), G);
  const inv = await invite(R, [SUE]);
  ok((await reqRow(R, SUE)).role === null && !!inv[SUE], `low 2: the gig's part is kept as it is, empty too (${(await reqRow(R, SUE)).role})`);
  for (const [what, patch] of [['cancelled', `status = 'cancelled'`], ['a draft', `status = 'draft'`], ['past', `event_date = '${day(-3)}', date = '${day(-3)}'`]]) {
    await clear();
    const X = await rehearsal(day(10), G);
    await quietly(`UPDATE events SET ${patch} WHERE id = $1`, [X]);
    await as(ADMIN);
    const no = await tryRpc(`SELECT bw_rehearsal_invite_subs($1, $2::uuid[])`, [X, `{${SUE}}`]);
    await root();
    ok(!!no.error && (await toSue()).length === 0, `low 3: nobody is asked to a rehearsal that is ${what}`);
  }
  await as(ADMIN);
  const ghost = await tryRpc(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, created_by, for_event_id) VALUES ($1, $2, 'Rehearsal', 'rehearsal', 'confirmed', $3, $3, $4, $5) RETURNING for_event_id`, [nid(), BAND, day(5), ADMIN, nid()]);
  ok(!ghost.error && ghost.rows[0].for_event_id === null, `low 4: a rehearsal for a gig deleted meanwhile is saved without it (${ghost.error?.message})`);
}

// ── Review of the fixes (b45-AUDIT-FIXES-REVIEW.md) ─────────────────────────
/** "We couldn't email {name}" to the admin, about one sub. */
const told = async (deputy = MEL) => q(`SELECT title, body, data FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'sub_not_emailed' AND data ->> 'deputy_id' = $2`, [ADMIN, deputy]);
const setStatus = async (ids, status) => { await as(ADMIN); await q(`UPDATE events SET status = $2 WHERE id = ANY ($1::uuid[])`, [`{${ids.join()}}`, status]); await root(); };
/** Mel booked for the gig, a yes to each of `n` rehearsals, the gig cancelled: the outbox and notices emptied. */
const cancelledWith = async (n, melOnGig = 'available') => {
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  await ask(G, MEL, melOnGig);
  const R = [];
  for (let i = 0; i < n; i++) {
    R.push(await rehearsal(day(10 + i), G));
    await clear();
    const inv = await invite(R[i], [MEL]);
    await reply(inv[MEL].token, 'available');
  }
  await clear();
  await setStatus([G], 'cancelled');
  return { G, R };
};
const openFor = async (R, deputy) => (await Promise.all(R.map((r) => reqRow(r, deputy)))).filter((r) => r.status !== 'cancelled').length;
/** The Ask button: an admin can ask again and gets the link to send. */
const askable = async (event) => { const x = (await invite(event, [MEL]))[MEL]; return x?.status === 'pending' && x.channel !== undefined; };
{
  // M2 (B2): Mel never answered the gig itself, so the put back can't email them.
  const { G, R } = await cancelledWith(1, 'pending');
  await setStatus([G], 'confirmed');
  const row = await reqRow(R[0], MEL);
  const n = await told();
  ok(row.status === 'cancelled' && row.closed_with_gig === null, `review M2: not emailed on put back: the request stays closed, so Ask is there (${row.status})`);
  ok(n.length === 1 && /couldn’t email Mel Mail/.test(n[0].title) && /Fest/.test(n[0].body) && n[0].data.email_kind === 'rehearsal', `review M2: and the admin is told to write (${JSON.stringify(n.map((x) => [x.title, x.body]))})`);
  ok(await askable(R[0]), 'review M2: the admin can ask them again');
}
{
  // M2 (B1): four rehearsals, the hourly cap refuses some: one notice for the sub.
  const { G, R } = await cancelledWith(4);
  await quietly(`INSERT INTO sub_email_outbox (request_id, band_id, kind, email, address_key, stop_token) SELECT gen_random_uuid(), $1, 'changed', 'mel@example.com', public.bw_sub_email_address_key('mel@example.com'), gen_random_uuid() FROM generate_series(1, 2)`, [BAND]);
  await setStatus([G], 'confirmed');
  const sent = (await mail('rehearsal')).filter((r) => !r.reason).length;
  const open = await openFor(R, MEL);
  ok(sent < 4 && open === sent, `review M2 cap: only the ones emailed stay asked (${open} open, ${sent} emails)`);
  ok((await told()).length === 1, `review M2 cap: one notice for the sub (${(await told()).length})`);
}
{
  // M2 (P3b): no address: the gig's own notice already goes, no second one.
  const { G, R } = await cancelledWith(2);
  await quietly(`UPDATE band_deputies SET email = NULL WHERE id = $1`, [MEL]);
  await setStatus([G], 'confirmed');
  const n = await told();
  ok((await openFor(R, MEL)) === 0, `review M2 no address: the requests stay closed (${await openFor(R, MEL)})`);
  ok(n.length === 1, `review M2 no address: the admin hears once (${JSON.stringify(n.map((x) => [x.body, x.data.email_kind]))})`);
  await quietly(`UPDATE band_deputies SET email = 'mel@example.com' WHERE id = $1`, [MEL]);
}
{
  // Low 1: the sub on BandWith reads that it is back on, not a new rehearsal.
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  await ask(G, MEL);
  const R = await rehearsal(day(10), G);
  const inv = await invite(R);
  await reply(inv[SUE].token, 'available');
  await reply(inv[MEL].token, 'available');
  await setStatus([G], 'cancelled');
  await clear();
  await setStatus([G], 'confirmed');
  const push = (await toSue()).filter((n) => n.data?.kind === 'rehearsal');
  ok(push.length === 1 && push[0].title === 'Rehearsal back on' && /it is on again\.$/.test(push[0].body), `review low 1: the push says it is back on (${JSON.stringify(push.map((n) => [n.title, n.body]))})`);
  const m = (await mail('rehearsal')).filter((r) => !r.reason);
  ok(m.length === 1 && m[0].payload.back === true, `review low 1: and the email knows (${JSON.stringify(m.map((r) => r.payload.back))})`);
}
// Low 2: three nights off in one go, one back at once.
for (const withRehearsals of [1, 2]) {
  await wipe();
  const nights = [];
  for (let i = 0; i < 3; i++) {
    const G = await gig(30 + i, `Night ${i + 1}`);
    await ask(G, MEL);
    nights.push(G);
    if (i < withRehearsals) {
      await clear();
      await reply((await invite(await rehearsal(day(10 + i), G), [MEL]))[MEL].token, 'available');
    }
  }
  await clear();
  await setStatus(nights, 'cancelled');
  await setStatus([nights[0]], 'confirmed');
  const waiting = (await mail('cancelled')).filter((r) => !r.reason);
  const said = /rehearsals are off/i.test(waiting[0]?.payload?.many_intro ?? '');
  ok(waiting.length === 1 && said === (withRehearsals > 1), `review low 2: ${withRehearsals} night(s) with rehearsals, the first back: the email ${withRehearsals > 1 ? 'keeps' : 'drops'} the line (${waiting[0]?.payload?.many_intro})`);
}
{
  // Low 3: "coming" as 298 reads it: a show past midnight, a gig that repeats.
  for (const [what, patch] of [['running past midnight', `event_date = '${day(-1)}', date = '${day(-1)}', start_time = '23:59', time = '23:59', end_time = '23:58'`],
    ['repeating, after its first date', `event_date = '${day(-14)}', date = '${day(-14)}', is_recurring = true, recurrence_rule = '{"frequency":"weekly"}'`]]) {
    await wipe();
    const G = await gig(30);
    await ask(G, SUE);
    const R = await rehearsal(day(10), G);
    await invite(R, [SUE]);
    await quietly(`UPDATE events SET ${patch} WHERE id = $1`, [G]);
    await setStatus([G], 'cancelled');
    ok((await reqRow(R, SUE)).status === 'cancelled', `review low 3: a gig ${what}: its rehearsals close (${(await reqRow(R, SUE)).status})`);
  }
}
{
  // Low 4 and 5: the old date's answer leaves nothing behind.
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  const R = await rehearsal(day(10), G);
  const inv = (await invite(R, [SUE]))[SUE];
  await root();
  await tryRpc(`SELECT bw_deputy_request_reply($1, 'unavailable', 'Away on Friday')`, [inv.token]);
  await as(ADMIN);
  await q(`UPDATE events SET event_date = $2, date = $2 WHERE id = $1`, [R, day(11)]);
  await root();
  await invite(R, [SUE]);
  ok((await reqRow(R, SUE)).reply_note === null, `review low 5: the old "no" message is not carried to the new ask (${(await reqRow(R, SUE)).reply_note})`);
  await reply(inv.token, 'available');
  await setStatus([G], 'cancelled');
  await setStatus([G], 'confirmed');
  const v = await view(inv.token);
  ok((await reqRow(R, SUE)).new_date === false && v.status === 'pending' && v.new_date === undefined, `review low 4: put back is not a "new date" (${JSON.stringify([v.status, v.new_date])})`);
}
{
  // Low 6: several nights cancelled in one UPDATE: every night's requests are
  // held before the first email takes 292's queue.
  await wipe();
  const nights = [];
  for (let i = 0; i < 2; i++) {
    const G = await gig(30 + i, `Night ${i + 1}`);
    await ask(G, MEL);
    await clear();
    await reply((await invite(await rehearsal(day(10 + i), G), [MEL]))[MEL].token, 'available');
    nights.push(G);
  }
  await clear();
  await db.exec(`CREATE TABLE public.zz_probe (held int);
    CREATE FUNCTION public.zz_probe() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $f$ BEGIN
      INSERT INTO public.zz_probe SELECT count(*) FROM public.deputy_requests r JOIN public.events e ON e.id = r.event_id
        WHERE e.event_type = 'rehearsal' AND r.xmax::text = (pg_current_xact_id()::text::bigint % 4294967296)::text;
      RETURN NEW; END $f$;
    CREATE TRIGGER zz_probe BEFORE INSERT ON public.sub_email_outbox FOR EACH ROW EXECUTE FUNCTION public.zz_probe();`);
  await setStatus(nights, 'cancelled');
  const held = (await one(`SELECT held FROM zz_probe LIMIT 1`))?.held;
  ok(held === 2, `review low 6: both nights' rehearsal requests are held at the first email (${held})`);
  await db.exec(`DROP TRIGGER zz_probe ON public.sub_email_outbox; DROP FUNCTION public.zz_probe(); DROP TABLE public.zz_probe;`);
}

// ── b7's check: draft in between, Ask while the gig is off, an earlier day ──
{
  // A: cancelled, then draft, then confirmed: asked again then, once.
  const { G, R } = await cancelledWith(1);
  await setStatus([G], 'draft');
  ok((await reqRow(R[0], MEL)).status === 'cancelled' && (await reqRow(R[0], MEL)).closed_with_gig === G, `b7 A: still waiting while the gig is a draft (${(await reqRow(R[0], MEL)).status})`);
  await setStatus([G], 'confirmed');
  ok((await reqRow(R[0], MEL)).status === 'pending', `b7 A: draft to confirmed asks again (${(await reqRow(R[0], MEL)).status})`);
  ok((await mail('rehearsal')).filter((r) => !r.reason).length === 1, 'b7 A: one email');
  await clear();
  await setStatus([G], 'completed');
  ok((await mail('rehearsal')).length === 0, 'b7 A: once');
}
{
  // B: the gig is off: nobody is asked, and the rehearsal page offers nobody.
  const { G, R } = await cancelledWith(1);
  await as(ADMIN);
  const offered = (await one(`SELECT bw_gig_subs_for_rehearsal($1) AS x`, [G])).x;
  const no = await tryRpc(`SELECT bw_rehearsal_invite_subs($1, $2::uuid[])`, [R[0], `{${MEL}}`]);
  await root();
  ok(!!no.error && (await mail('rehearsal')).length === 0, `b7 B: Ask is refused while the gig is cancelled (${no.error?.message})`);
  ok(Array.isArray(offered) && offered.length === 0, `b7 B: and nobody is offered (${JSON.stringify(offered)})`);
}
{
  // b7's round 2, low 1: a cancelled gig marked completed is not back on.
  const { G, R } = await cancelledWith(1);
  await setStatus([G], 'completed');
  ok((await reqRow(R[0], MEL)).status === 'cancelled' && (await mail('rehearsal')).length === 0, `b7 round 2 low 1: cancelled then completed asks nobody (${(await reqRow(R[0], MEL)).status})`);
}
{
  // b7's round 2, low 2: a draft gig is not published yet: no Ask (as the form's gig list).
  const { G, R } = await cancelledWith(1);
  await setStatus([G], 'draft');
  await as(ADMIN);
  const offered = (await one(`SELECT bw_gig_subs_for_rehearsal($1) AS x`, [G])).x;
  const no = await tryRpc(`SELECT bw_rehearsal_invite_subs($1, $2::uuid[])`, [R[0], `{${MEL}}`]);
  await root();
  ok(!!no.error && offered.length === 0, `b7 round 2 low 2: Ask is refused while the gig is a draft (${no.error?.message}, ${offered.length} offered)`);
}
for (const st of ['quote', 'tentative']) {
  // Train 3 review, medium: a cancelled gig back as a private quote is not back
  // on for its subs (178). What the cancel closed waits for the confirm.
  const { G, R } = await cancelledWith(1);
  await reply((await one(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2`, [G, SUE])).token, 'available');
  await setStatus([G], 'confirmed');
  await reply((await invite(R[0], [SUE]))[SUE].token, 'available');
  await reply((await reqRow(R[0], MEL)).token, 'available');
  await clear();
  await setStatus([G], 'cancelled');
  await clear();
  await setStatus([G], st);
  ok((await one(`SELECT bw_event_deputy_hidden($1) AS h`, [G])).h === true, `t3 medium ${st}: the gig is hidden from its subs`);
  const rows = async () => (await Promise.all([SUE, MEL].map((d) => reqRow(R[0], d))));
  ok((await rows()).every((r) => r.status === 'cancelled' && r.closed_with_gig === G), `t3 medium ${st}: both still wait (${(await rows()).map((r) => [r.status, r.closed_with_gig === G]).join(' | ')})`);
  ok(count(await toSue(), /./) === 0 && (await mail('rehearsal')).length === 0, `t3 medium ${st}: nobody hears about a private quote (${JSON.stringify((await toSue()).map((n) => n.title))})`);
  // Round 4 low: no Ask either, it would name the quote.
  await as(ADMIN);
  const offered = (await one(`SELECT bw_gig_subs_for_rehearsal($1) AS x`, [G])).x;
  const no = await tryRpc(`SELECT bw_rehearsal_invite_subs($1, $2::uuid[])`, [R[0], `{${SUE},${MEL}}`]);
  await root();
  ok(no.error?.code === '22023' && offered.length === 0 && (await toSue()).length === 0, `round 4 low ${st}: Ask is refused while the gig is a quote (${no.error?.message}, ${offered.length} offered)`);
  if (!no.error) await quietly(`DELETE FROM deputy_requests WHERE event_id = $1 AND status = 'pending'`, [R[0]]);
  // Off again and back as a quote: still waiting.
  await setStatus([G], 'cancelled');
  await setStatus([G], st);
  await clear();
  await setStatus([G], 'confirmed');
  ok((await rows()).every((r) => r.status === 'pending' && r.closed_with_gig === null), `t3 medium ${st}: at the confirm both are asked again (${(await rows()).map((r) => r.status)})`);
  ok(count(await toSue(), /Rehearsal back on/) === 1 && (await mail('rehearsal')).filter((r) => !r.reason).length === 1, `t3 medium ${st}: each told once (${JSON.stringify((await toSue()).map((n) => n.title))})`);
}
for (const st of ['draft', 'cancelled', 'confirmed']) {
  // Train 3 review, low 4: a poll for a draft gig asks nobody, as at lock-in.
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  await ask(G, MEL);
  await quietly(`UPDATE events SET status = $2 WHERE id = $1`, [G, st]);
  await clear();
  await q(`INSERT INTO rehearsal_polls (id, band_id, created_by, creator_role, title, status, for_event_id) VALUES ($1, $2, $3, 'admin', 'When can you play?', 'polling', $4)`, [nid(), BAND, ADMIN, G]);
  const told = (await toSue()).filter((n) => n.data?.kind === 'poll').length + (await mail('rehearsal')).filter((r) => r.payload?.what === 'poll').length;
  ok(told === (st === 'confirmed' ? 2 : 0), `t3 low 4: a poll for a ${st} gig asks ${st === 'confirmed' ? 'both subs' : 'nobody'} (${told})`);
}
{
  // C: put back on a day before a rehearsal: nobody rehearses after the gig.
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  const early = await rehearsal(day(10), G);
  const late = await rehearsal(day(20), G);
  const series = await rehearsal(day(8), G, { frequency: 'weekly', interval: 1 });
  const after = await rehearsal(day(18), G, { frequency: 'weekly', interval: 1 });
  for (const R of [early, late, series, after]) {
    await clear();
    await reply((await invite(R, [SUE]))[SUE].token, 'available');
  }
  await setStatus([G], 'cancelled');
  await clear();
  await as(ADMIN);
  await q(`UPDATE events SET status = 'confirmed', event_date = $2, date = $2 WHERE id = $1`, [G, day(15)]);
  await root();
  const st = async (R) => (await reqRow(R, SUE)).status;
  const got = [await st(early), await st(late), await st(series), await st(after)];
  ok(got.join() === 'pending,cancelled,pending,cancelled', `b7 C: only what is on or before the gig's new day is asked again (${got})`);
}
{
  // Round 2, low 1: Undo brings back all of it, also a rehearsal that was after the gig already.
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  const before = await rehearsal(day(10), G);
  const after = await rehearsal(day(33), G);
  for (const R of [before, after]) await reply((await invite(R, [SUE]))[SUE].token, 'available');
  const st = async () => [(await reqRow(before, SUE)).status, (await reqRow(after, SUE)).status].join();
  await setStatus([G], 'cancelled');
  await clear();
  await setStatus([G], 'confirmed');
  ok((await st()) === 'pending,pending', `round 2 low 1: put back on its own day, the rehearsal after it is asked again too (${await st()})`);
  // Moved while off, in a save of its own, to a day before the first one.
  await setStatus([G], 'cancelled');
  await as(ADMIN);
  await q(`UPDATE events SET event_date = $2, date = $2 WHERE id = $1`, [G, day(5)]);
  await root();
  await setStatus([G], 'confirmed');
  ok((await st()) === 'cancelled,pending', `round 2 low 1: moved while off: what the move left after the gig stays closed (${await st()})`);
}
{
  // Round 2, low 2: two gigs back in one save, neither answered by Mel: a notice for each.
  await wipe();
  const gigs = [await gig(30), await gig(40)];
  for (const G of gigs) {
    await ask(G, MEL, 'pending');
    await reply((await invite(await rehearsal(day(10), G), [MEL]))[MEL].token, 'available');
  }
  await setStatus(gigs, 'cancelled');
  await clear();
  await setStatus(gigs, 'confirmed');
  const n = (await told()).map((r) => r.data.event_id);
  ok(n.length === 2 && gigs.every((G) => n.includes(G)), `round 2 low 2: one notice for each gig (${n.length})`);
}

// ── A sub on a series deletes their account ─────────────────────────────────
{
  await wipe();
  const G = await gig(30);
  await ask(G, SUE);
  const R = await rehearsal(day(3), G, { frequency: 'weekly', interval: 1 });
  const inv = (await invite(R, [SUE]))[SUE];
  await reply(inv.token, 'available');
  const del = async () => {
    for (const sql of [`SELECT bw_account_deletion_begin('${SUBU}')`, `SELECT bw_prepare_account_deletion('${SUBU}')`, `DELETE FROM auth.users WHERE id = '${SUBU}'`]) await q(sql);
  };
  const done = await del().then(() => null, (e) => e);
  ok(!done, `account deletion: a sub with a request on a series can be deleted (${done?.message})`);
  const row = await reqRow(R, SUE);
  const v = await view(inv.token);
  ok(row.status === 'available' && v.event_date === day(3) && !!v.repeats, `account deletion: the band keeps their answer, the link reads the series (${JSON.stringify([row.status, v.event_date, v.repeats?.freq])})`);
  ok((await one(`SELECT user_id FROM band_deputies WHERE id = $1`, [SUE])).user_id === null, 'account deletion: the sub is one without an account now');
  ok((await q(`SELECT 1 FROM notifications WHERE user_id = $1`, [SUBU])).length === 0, 'account deletion: nothing left addressed to them');
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
