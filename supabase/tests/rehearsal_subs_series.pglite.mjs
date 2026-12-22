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
  .filter((f) => !skip.has(f) && !release.includes(f.slice(0, 3)) && f.slice(0, 3) !== '177')
  .concat(releaseFiles);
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
  await shift({ first: comingOf(first, rule)[0], rule });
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

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
