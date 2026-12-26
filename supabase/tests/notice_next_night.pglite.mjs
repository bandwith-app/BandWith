// Migration 341: a notice of a repeating rehearsal says its next night. On the whole real schema, twice: one database
// without 341 and one with it. The same things are done in both, and every notice is read in both. Checks:
//   1. what doesn't repeat (a gig, a rehearsal, a series still to begin): every notice is the same, letter by letter;
//   2. a series: cancelled, deleted, back on, confirmed, new place, new time, "back as planned", new name and notes,
//      the stage manager, in six languages: its next night in the text and in the data; before, the first one;
//   3. Tuesday, 8 PM in New York (already Wednesday for the server): tonight's rehearsal is still the next;
//   4. nights taken out are not said; a series that ended says its last night, and has no new stage manager to tell;
//   5. one night only (taken out, moved): that night, as before;
//   6. subs: withdrawn, covered, "will cover for you", and the answer the admins read;
//   7. what an app writes (1.1.0 too): invited later, taken off, dropped out, a clash of dates;
//   8. a tap opens the same page: the data has the same keys, only event_date is another; the push says what the bell says;
//   9. 337: a new song is told once; 290: a gig off the archive, one put back; nothing else in the schema moved;
//  10. every way to ask for the day; twice, a line that isn't there, the check, the rights, the undo.
// Failing first: with /dev/null as 341 the first notice of a series says September (FAILs from 2 on).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node notice_next_night.pglite.mjs <repo>
import { readFileSync } from 'node:fs';

// The database reads the computer's clock here, so the suite sets it.
const real = Date.now.bind(Date);
let shift = 0;
Date.now = () => real() + shift;
const clock = (iso) => { shift = Date.parse(iso) - real(); };
clock('2026-12-30T01:00:00Z'); // Tuesday, December 29, 8 PM in New York

const { PGlite } = await import('@electric-sql/pglite');
const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
const { uuid_ossp } = await import('@electric-sql/pglite/contrib/uuid_ossp');
const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/341_notice_next_night.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => { const [a, b] = [JSON.stringify(is), JSON.stringify(want)]; ok(a === b, a === b ? msg : `${msg}: ${a}, not ${b}`); };

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'];
const ANA = id(1); // the admin who does everything
const SAM = id(2); // an admin who only reads the answers
const READERS = LANGS.map((_, i) => id(10 + i));
const SUBS = LANGS.map((_, i) => id(20 + i));
const BAND = id(90);

const build = async (mig) => {
  const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '340' });
  await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON events, notifications, event_members, songs TO authenticated`);
  if (mig) await db.exec(readFileSync(mig, 'utf8'));
  const q = async (sql, args = []) => (await db.query(sql, args)).rows;
  const as = async (uid, sql, args = []) => {
    await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
    try {
      const r = await db.query(sql, args);
      await db.exec('COMMIT');
      return r.rows;
    } catch (e) {
      await db.exec('ROLLBACK');
      throw new Error(`${e.message} in ${sql}`);
    }
  };
  const person = async (u, name, lang) => {
    await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${name.toLowerCase()}@example.com`]);
    await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4)
      ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, name, `${name.toLowerCase()}@example.com`, lang]);
  };
  // So a notice is pushed (net.calls keeps what would go out).
  await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
  await person(ANA, 'Ana', 'en');
  await person(SAM, 'Sam', 'en');
  for (const [i, l] of LANGS.entries()) { await person(READERS[i], `Reader${l}`, l); await person(SUBS[i], `Sub${l}`, l); }
  await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
  await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);
  for (const u of [ANA, SAM, ...READERS]) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [BAND, u, u === ANA || u === SAM ? 'admin' : 'member']);
  for (const [i, l] of LANGS.entries()) await q(`INSERT INTO band_deputies (id, band_id, name, user_id) VALUES ($1, $2, $3, $4)`, [id(30 + i), BAND, `Sub${l}`, SUBS[i]]);
  return { db, q, as };
};

const EVENTS = {
  // name: [first night, rule, kind]
  gig: ['2027-01-09', null, 'gig'],
  one: ['2027-01-08', null, 'rehearsal'],
  begins: ['2027-01-12', { freq: 'weekly', interval: 1 }, 'rehearsal'],
  tuesdays: ['2026-09-01', { freq: 'weekly', interval: 1 }, 'rehearsal'],
  skipped: ['2026-09-01', { freq: 'weekly', interval: 1, skip_dates: ['2026-12-29', '2027-01-05'] }, 'rehearsal'],
  ended: ['2026-09-01', { freq: 'weekly', interval: 1, until: '2026-11-03', skip_dates: ['2026-11-03'] }, 'rehearsal'],
  monthly: ['2026-08-31', { freq: 'monthly', interval: 1 }, 'rehearsal'],
};
const PLAIN = ['gig', 'one', 'begins'];
const NIGHT = { gig: '2027-01-09', one: '2027-01-08', begins: '2027-01-12', tuesdays: '2026-12-29', skipped: '2027-01-12', ended: '2026-10-27', monthly: '2026-12-31' };

/** Everything done to every event, and every notice it wrote: { "tuesdays cancelled": { en: [...], ... } }. */
const story = async ({ db, q, as }) => {
  const out = {};
  let n = 100;
  const make = async (kind, more = {}) => {
    const [first, rule, type] = EVENTS[kind];
    const e = id(++n);
    const f = { band_id: BAND, title: type === 'gig' ? 'Harbor Night' : 'Room 4', event_type: type, status: 'confirmed', created_by: ANA, venue_name: 'Studio B', start_time: '20:00', end_time: '22:00', ...more };
    const cols = Object.keys(f);
    await q(`INSERT INTO events (id, event_date, date, is_recurring, recurrence_rule, ${cols.join(', ')}) VALUES ($1, $2, $2, $3, $4, ${cols.map((_, i) => `$${i + 5}`).join(', ')})`,
      [e, first, !!rule, rule ? JSON.stringify(rule) : null, ...cols.map((c) => f[c])]);
    for (const u of READERS) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed') ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed'`, [e, u]);
    return e;
  };
  const clear = () => db.exec(`DELETE FROM notifications; DELETE FROM net.calls`);
  const read = async (label, people) => {
    const rows = await q(`SELECT n.id, n.user_id, n.type, n.title, n.body, n.data FROM notifications n WHERE n.user_id = ANY ($1) ORDER BY n.user_id, n.created_at, n.title, n.body`, [people]);
    const pushes = new Map((await q(`SELECT body FROM net.calls`)).map((r) => [JSON.stringify([r.body.user_id, r.body.title, r.body.body]), true]));
    out[label] = LANGS.map((_, i) => rows.filter((r) => r.user_id === people[i]).map(({ id: _id, user_id, ...r }) => ({ ...r, data: Object.fromEntries(Object.entries(r.data).filter(([k]) => k !== 'burst_at').map(([k, v]) => [k, k === 'push_key' || k === 'replaces' ? 'another id each time' : v])), pushed: pushes.has(JSON.stringify([user_id, r.title, r.body])) })));
    await clear();
  };
  let minutes = 0;
  const later = () => { minutes += 3; clock(`2026-12-30T01:${String(minutes % 40).padStart(2, '0')}:00Z`); };

  for (const kind of Object.keys(EVENTS)) {
    const e = await make(kind);
    await clear();
    const change = async (label, set) => { later(); await as(ANA, `UPDATE events SET ${set} WHERE id = $1`, [e]); await read(`${kind} ${label}`, READERS); };
    await change('new place', `venue_name = 'Pier 9 Rooms'`);
    await change('new time', `start_time = '19:00', end_time = '21:00'`);
    // Moved, and put back where it was within two minutes.
    await q(`UPDATE event_members SET status = 'confirmed' WHERE event_id = $1`, [e]);
    later();
    await as(ANA, `UPDATE events SET start_time = '18:00' WHERE id = $1`, [e]);
    await as(ANA, `UPDATE events SET start_time = '19:00' WHERE id = $1`, [e]);
    await read(`${kind} put back`, READERS);
    await change('new name and notes', `title = 'Room 5', notes = 'Bring the small amp'`);
    await change('cancelled', `status = 'cancelled'`);
    await change('back on', `status = 'confirmed'`);
    for (const [i, u] of READERS.entries()) {
      later();
      await as(ANA, `UPDATE events SET stage_manager_user_id = $2 WHERE id = $1`, [e, u]);
      const rows = await q(`SELECT type, title, body, data FROM notifications WHERE user_id = $1`, [u]);
      (out[`${kind} stage manager`] ??= [])[i] = rows;
      await clear();
    }
    later();
    await as(ANA, `DELETE FROM events WHERE id = $1`, [e]);
    await read(`${kind} deleted`, READERS);
    if (kind !== 'gig') {
      const p = await make(kind, { status: 'pending' });
      await clear();
      later();
      await as(ANA, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [p]);
      await read(`${kind} confirmed`, READERS);
    }

    // Subs: asked (in the database as the app leaves it), then what happens to each.
    const s = await make(kind);
    const ask = async (i, status = 'pending', of = null) => {
      const r = id(++n);
      await q(`INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, status, token, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [r, BAND, s, id(30 + i), `Sub${LANGS[i]}`, of, of ? 'Bass' : `Spot ${n}`, status, String(n).padStart(64, 'a'), ANA]);
      return r;
    };
    for (const i of LANGS.keys()) await ask(i);
    await clear();
    later();
    await as(ANA, `UPDATE events SET title = 'Room 6' WHERE id = $1`, [s]);
    await clear();
    await q(`UPDATE deputy_requests SET status = 'maybe' WHERE event_id = $1`, [s]);
    await clear();
    later();
    await as(ANA, `UPDATE events SET notes = 'Two sets' WHERE id = $1`, [s]);
    await read(`${kind} sub, new notes`, SUBS);
    await q(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = $1`, [s]);
    await read(`${kind} sub withdrawn`, SUBS);
    // One of them says yes for a member: the others hear "covered", the member "will cover for you", the admins the answer.
    for (const i of LANGS.keys()) {
      await q(`UPDATE profiles SET preferred_language = $2 WHERE id = $1`, [SAM, LANGS[i]]);
      const other = (i + 1) % LANGS.length;
      const yes = await ask(other, 'pending', READERS[i]);
      await ask(i, 'pending', READERS[i]);
      await clear();
      const token = (await q(`SELECT token FROM deputy_requests WHERE id = $1`, [yes]))[0].token;
      await q(`SELECT bw_deputy_request_reply($1, 'available', 'I know the songs')`, [token]);
      const rows = await q(`SELECT user_id, type, title, body, data FROM notifications`);
      for (const [what, u] of [['covered', SUBS[i]], ['booked', READERS[i]], ['reply', SAM]]) (out[`${kind} sub ${what}`] ??= [])[i] = rows.filter((r) => r.user_id === u).map(({ user_id, ...r }) => r);
      await q(`DELETE FROM deputy_requests WHERE event_id = $1`, [s]);
      await clear();
    }

    // What an app writes, with the first night's date (as 1.1.0 does).
    const [first] = EVENTS[kind];
    const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const intl = (d, l) => new Date(`${d}T12:00:00`).toLocaleDateString({ en: 'en-US', it: 'it-IT', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR' }[l], { weekday: 'short', day: 'numeric', month: 'short' });
    const write = async (label, row, said = first) => {
      for (const [i, u] of READERS.entries()) {
        const r = row(LANGS[i], said);
        await as(ANA, `INSERT INTO notifications (user_id, type, title, body, band_id, data, read) VALUES ($1, $2, $3, $4, $5, $6, false)`, [u, r.type, r.title, r.body, BAND, JSON.stringify(r.data)]);
      }
      await read(`${kind} ${label}`, READERS);
    };
    const invite = (_l, d) => ({ type: 'event_invite', title: 'New Rehearsal', body: `Ana scheduled "Room 6" for ${day(d)} at 8 PM. Studio B. Confirm your availability.`, data: { event_id: s, event_title: 'Room 6', event_date: d, event_time: '20:00', event_type: EVENTS[kind][2], creator_name: 'Ana', venue: 'Studio B', requires_rsvp: true } });
    const off = { en: ['Ana took you off the rehearsal “', '” (', '). You no longer need to keep the date free.'], it: ['Ana ti ha tolto dalla prova “', '” (', '). Non devi più tenerti libero quel giorno.'], es: ['Ana te ha quitado del ensayo “', '” (', '). Ya no necesitas reservar esa fecha.'],
      fr: ['Ana t’a retiré de la répétition « ', ' » (', '). Tu n’as plus besoin de garder cette date libre.'], de: ['Ana hat dich aus der Probe „', '“ (', ') genommen. Du musst dir den Termin nicht mehr freihalten.'], pt: ['Ana tirou você do ensaio “', '” (', '). Você não precisa mais reservar essa data.'] };
    const out1 = (l, d) => ({ type: 'event_update', title: 'Lineup changed: Room 6 (new)', body: `${off[l][0]}Room 6 (new)${off[l][1]}${intl(d, l)}${off[l][2]}`, data: { kind: 'lineup_removed', event_id: s, event_title: 'Room 6 (new)', event_date: d, event_type: EVENTS[kind][2], removed_by: ANA } });
    await write('app: invited later', invite);
    await write('app: taken off', out1);
    await write('app: dropped out', (_l, d) => ({ type: 'member_dropped_out', title: 'Leo dropped out', body: `Leo dropped out of "Room 6" on ${day(d)}. Roster replacement needed.`, data: { event_id: s, event_title: 'Room 6', event_date: d, member_name: 'Leo', member_user_id: READERS[0] } }));
    await write('app: can’t make it', (_l, d) => ({ type: 'member_dropped_out', title: `Leo can't make Room 6 · ${day(d)}`, body: `Leo can't make "Room 6".`, data: { event_id: s, event_title: 'Room 6', event_date: d, member_name: 'Leo', member_user_id: READERS[0], response: 'declined' } }));
    await write('app: clash of dates', (_l, d) => ({ type: 'event_update', title: 'Schedule conflict', body: `Leo is booked elsewhere on ${day(d)} at 8 PM (Room 6).`, data: { event_id: s, conflict_user_id: READERS[0], kind: 'schedule_conflict' } }));
    // With the night it is about: left as it is.
    if (EVENTS[kind][1]) await write('app: about one night', invite, '2026-10-13');
  }

  // One night only.
  const t = await make('tuesdays');
  await clear();
  later();
  await as(ANA, `SELECT bw_skip_rehearsal_date($1, '2027-01-19', 'America/New_York')`, [t]);
  await read('one night taken out', READERS);
  later();
  await as(ANA, `SELECT bw_restore_rehearsal_date($1, '2027-01-19', 'America/New_York')`, [t]);
  await read('one night put back', READERS);
  later();
  const alone = id(++n);
  await as(ANA, `SELECT bw_move_rehearsal_date($1, '2027-01-19', '2027-01-21', '{}', $2, 'America/New_York')`, [t, alone]);
  await read('one night moved', READERS);

  // The archive (290), and a new song (337).
  const played = id(++n);
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, created_by) VALUES ($1, $2, 'Old gig', 'gig', 'confirmed', '2025-12-20', '2025-12-20', $3)`, [played, BAND, ANA]);
  for (const u of READERS) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed') ON CONFLICT DO NOTHING`, [played, u]);
  await clear();
  await as(ANA, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [t]);
  await clear();
  await as(ANA, `DELETE FROM events WHERE id = ANY ($1)`, [[t, played]]);
  await read('archive', READERS);
  for (const title of ['Blue Lamps', 'Ferry at Six']) await as(ANA, `INSERT INTO songs (id, band_id, title, added_by) VALUES ($1, $2, $3, $4)`, [id(++n), BAND, title, ANA]);
  await q(`UPDATE song_notice_queue SET queued_at = now() - interval '10 minutes'`).catch(() => {});
  const flush = (await q(`SELECT proname FROM pg_proc WHERE proname LIKE 'bw_song%flush%' OR proname LIKE 'bw_song_news%sweep%'`)).map((r) => r.proname);
  for (const f of flush) await q(`SELECT public.${f}()`).catch(() => {});
  await read('new songs', READERS);
  return out;
};

const old = await build(null);
const now = await build(MIG);
const [was, is] = [await story(old), await story(now)];

const WEEK = { en: 0, it: ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'], es: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], fr: ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'], de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], pt: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] };
const MONTH = { it: 'gen feb mar apr mag giu lug ago set ott nov dic', es: 'ene feb mar abr may jun jul ago sept oct nov dic', fr: 'janv févr mars avr mai juin juil août sept oct nov déc', de: 'Jan Feb Mär Apr Mai Jun Jul Aug Sep Okt Nov Dez', pt: 'jan fev mar abr mai jun jul ago set out nov dez' };
/** The day as each language's notices write it. */
const words = (d, l) => {
  const x = new Date(`${d}T12:00:00Z`);
  if (l === 'en') return x.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${WEEK[l][x.getUTCDay()]} ${x.getUTCDate()}${l === 'de' ? '.' : ''} ${MONTH[l].split(' ')[x.getUTCMonth()]}`;
};
const text = (r) => `${r.title} | ${r.body ?? ''}`;

// ── 1. what doesn't repeat, and a series still to begin ────────────────────
for (const kind of PLAIN) {
  const labels = Object.keys(is).filter((l) => l.startsWith(`${kind} `));
  const differ = labels.filter((l) => JSON.stringify(is[l]) !== JSON.stringify(was[l]));
  const count = labels.reduce((n, l) => n + is[l].flat().length, 0);
  ok(count > 80 && differ.length === 0, `${kind}: ${count} notices in ${labels.length} cases, each the same letter by letter${differ.length ? ` (not ${differ.join(', ')}: ${JSON.stringify(was[differ[0]].flat()[0])} / ${JSON.stringify(is[differ[0]].flat()[0])})` : ''}`);
}

// ── 2, 3, 4, 6, 7. a series that began in the past ─────────────────────────
// What each notice says the day in: its text, its data, or both.
const SAYS = { 'new place': 'both', 'new time': 'body', 'put back': 'body', 'new name and notes': 'data', cancelled: 'both', 'back on': 'both', deleted: 'both', confirmed: 'both', 'stage manager': 'body', 'sub, new notes': 'data', 'sub withdrawn': 'both', 'sub covered': 'both', 'sub booked': 'body', 'sub reply': 'body',
  'app: invited later': 'both', 'app: taken off': 'both', 'app: dropped out': 'both', 'app: can’t make it': 'data', 'app: clash of dates': 'body' };
for (const kind of ['tuesdays', 'skipped', 'ended', 'monthly']) {
  for (const [what, where] of Object.entries(SAYS)) {
    const label = `${kind} ${what}`;
    const bad = [];
    let firstBefore = 0;
    for (const [i, l] of LANGS.entries()) {
      const rows = is[label][i];
      const before = was[label][i];
      // Over: no stage manager to tell (as before), and a sub's link takes no answer any more.
      if (kind === 'ended' && ['stage manager', 'sub covered', 'sub booked', 'sub reply'].includes(what)) { if (rows.length || before.length) bad.push(`${l}: told ${JSON.stringify(rows)}`); continue; }
      // Nobody was told of a stage manager before; everything else is told as many times as before.
      if (rows.length === 0 || (what !== 'stage manager' && rows.length !== before.length)) { bad.push(`${l}: ${rows.length} notices, ${before.length} before`); continue; }
      const [first] = EVENTS[kind];
      for (const r of rows) {
        // 298 writes its own days ("Tue, Dec 29" and "mar 29 dic", "Di., 29. Dez."): the day and its month's first letters are enough.
        const day = Number(NIGHT[kind].slice(8));
        const month = l === 'en' ? words(NIGHT[kind], l).split(' ')[1] : words(NIGHT[kind], l).split(' ')[2].slice(0, 3);
        const flat = text(r);
        const said = flat.includes(words(NIGHT[kind], l)) || (new RegExp(`\\b${day}\\b`).test(flat) && flat.toLowerCase().includes(month.toLowerCase()));
        if (where !== 'data' && !said) bad.push(`${l}: ${flat}`);
        if (flat.includes(words(first, l))) bad.push(`${l}: the first night in ${flat}`);
        if (where !== 'body' && r.data.event_date !== NIGHT[kind]) bad.push(`${l}: data ${r.data.event_date}`);
        if (r.data.event_date && r.data.event_date !== NIGHT[kind]) bad.push(`${l}: data ${r.data.event_date}`);
      }
      if (before.some((r) => text(r).includes(words(first, l)) || r.data.event_date === first)) firstBefore++;
    }
    const nobody = LANGS.every((_, i) => is[label][i].length === 0);
    ok(bad.length === 0, nobody ? `${label}: nobody is told, as before` : `${label}: ${words(NIGHT[kind], 'en')}${where === 'data' ? ' (in the data)' : ''}${firstBefore ? `; before, ${words(EVENTS[kind][0], 'en')} in ${firstBefore} languages` : ''}${bad.length ? `: ${bad.slice(0, 3).join(' // ')}` : ''}`);
  }
}
same(is['tuesdays cancelled'].map((r) => r[0].body), ['Room 5 · Tue, Dec 29 · 7 PM has been cancelled.', ...is['tuesdays cancelled'].slice(1).map((r) => r[0].body)], 'in New York at 8 PM on Tuesday: "Tue, Dec 29", tonight');
console.log(LANGS.map((l, i) => `       ${l}  ${text(was['tuesdays cancelled'][i][0])}\n           ${text(is['tuesdays cancelled'][i][0])}`).join('\n'));
console.log(LANGS.map((l, i) => `       ${l}  ${text(was['ended deleted'][i][0])}\n           ${text(is['ended deleted'][i][0])}`).join('\n'));
console.log(LANGS.map((l, i) => `       ${l}  ${text(is['tuesdays stage manager'][i][0])}`).join('\n'));
console.log(LANGS.map((l, i) => `       ${l}  ${text(was['tuesdays app: taken off'][i][0])}\n           ${text(is['tuesdays app: taken off'][i][0])}`).join('\n'));

// ── 5. one night ───────────────────────────────────────────────────────────
const single = ['one night taken out', 'one night put back', 'one night moved'];
for (const l of single) ok(JSON.stringify(is[l]) === JSON.stringify(was[l]) && is[l].every((r) => r.length === 1), `${l}: one notice, the same as before (${text(is[l][0][0] ?? {})})`);
ok(single.slice(0, 2).every((l) => is[l].every((r, i) => text(r[0]).includes(words('2027-01-19', LANGS[i])) && r[0].data.occurrence_date === '2027-01-19')), 'taken out and put back say that night, in the six languages, and a tap opens it');
for (const kind of ['tuesdays', 'skipped', 'ended', 'monthly']) same(is[`${kind} app: about one night`], was[`${kind} app: about one night`], `${kind}: an app's notice about another night is left as it is`);

// ── 8. taps and pushes ─────────────────────────────────────────────────────
const keys = (rows) => rows.map((r) => r.map((x) => [x.type, Object.keys(x.data).sort(), { ...x.data, event_date: 0, day_next: 0, b8_body: 0, also_text: 0 }]));
const moved = Object.keys(is).filter((l) => !l.endsWith('stage manager') && JSON.stringify(keys(is[l])) !== JSON.stringify(keys(was[l])));
same(moved, [], `${Object.keys(is).length} cases: the same kind, the same keys, the same values but the day: a tap opens what it opened`);
ok(!Object.entries(is).some(([l, r]) => !single.includes(l) && r.flat().some((x) => 'occurrence_date' in x.data)), 'only one night\'s notice carries occurrence_date (what a tap reads, 1.1.0\'s too)');
const pushed = (o) => Object.fromEntries(Object.entries(o).map(([l, r]) => [l, r.map((x) => x.map((y) => !!y.pushed))]).filter(([l]) => !l.endsWith('stage manager')));
same(pushed(is), pushed(was), 'the same ones are pushed, with the words of the bell');
ok(is['tuesdays cancelled'].flat().every((r) => r.pushed), '"cancelled" reaches the phone with the next night in it');

// ── 9. 337 and 290 ─────────────────────────────────────────────────────────
ok(JSON.stringify(is['new songs']) === JSON.stringify(was['new songs']) && is['new songs'].every((r) => r.length === 1), '337: two new songs, one notice each, as before');
ok(is.archive.flat().length === 0 && was.archive.flat().length === 0, '290: a played gig and a cancelled series off the calendar: nobody is told');
const [a, b] = [await schemaOf(old.db), await schemaOf(now.db)];
const patched = ['bw_trg_event_changed()', 'bw_trg_server_notification_text()', 'bw_trg_app_notification_text()', 'bw_trg_stage_manager_notify()', 'bw_trg_event_b8_mark()', 'bw_trg_event_b8_put_back()', 'bw_trg_event_details_notice()', 'bw_trg_deputy_gig_changed()',
  'bw_trg_deputy_notification_text()', 'bw_deputy_request_reply(text,text,text)', 'bw_deputy_notify(uuid,text,text[])', 'bw_deputy_covered_notify(uuid)', 'bw_deputy_booked_notify(uuid)'];
const added = ['function bw_341_lines()', 'function bw_event_notice_day(date,boolean,jsonb,uuid)', 'function bw_trg_app_notice_next_night()', 'trigger notifications.bw_notifications_0_next_night'];
same(schemaDiff(a, b).sort(), [...patched.map((f) => `changed function ${f}`), ...added.map((k) => `left ${k}`)].sort(), 'only its thirteen functions changed, and four things are new (337\'s and 290\'s are untouched)');
const rights = `SELECT p.oid::regprocedure::text AS f, p.proacl::text AS acl, p.prosecdef, p.proconfig::text AS conf, p.provolatile, p.proowner FROM pg_proc p WHERE p.oid::regprocedure::text = ANY ($1) ORDER BY 1`;
same(await now.q(rights, [patched]), await old.q(rights, [patched]), 'the same rights, owner and search_path');
const linesOf = (def) => def.split('\n');
const changedLines = patched.reduce((n, f) => { const x = new Set(linesOf(a.get(`function ${f}`))); return n + linesOf(b.get(`function ${f}`)).filter((l) => !x.has(l)).length; }, 0);
ok(changedLines >= 15 && changedLines <= 18, `${changedLines} lines are new in the live functions, the rest is as it was`);

// ── 10. the day itself ─────────────────────────────────────────────────────
const { q } = now;
const day = async (first, rule, band = BAND, repeats = true) => (await q(`SELECT to_char(bw_event_notice_day($1, $2, $3, $4), 'YYYY-MM-DD') AS d`, [first, repeats, rule === null ? null : JSON.stringify(rule), band]))[0].d;
const W = { freq: 'weekly' };
clock('2026-12-30T01:00:00Z');
same([await day('2026-09-01', W), await day('2026-09-01', W, BAND, false), await day(null, W), await day('2026-09-01', null), await day('2026-09-01', { freq: 'daily' })],
  ['2026-12-29', '2026-09-01', null, '2026-09-01', '2026-09-01'], 'tonight; what doesn\'t repeat, has no date, no rule, or a rule nobody reads: its own date');
same([await day('2026-09-01', { frequency: 'biweekly' }), await day('2026-08-31', { freq: 'monthly' }), await day('2027-02-02', W), await day('2027-02-02', { ...W, skip_dates: ['2027-02-02'] })],
  ['2027-01-05', '2026-12-31', '2027-02-02', '2027-02-09'], 'every two weeks, the 31st, still to begin, still to begin with its first night taken out');
same([await day('2026-09-01', { ...W, until: '2026-12-22' }), await day('2026-08-31', { freq: 'monthly', until: '2026-11-30' }), await day('2026-09-01', { ...W, until: '2026-09-15', skip_dates: ['2026-09-01', '2026-09-08', '2026-09-15'] }), await day('2026-12-15', { ...W, until: '2027-01-05', skip_dates: ['2026-12-29', '2027-01-05'] })],
  ['2026-12-22', '2026-11-30', '2026-09-15', '2026-12-22'], 'ended: the last night; every night taken out: the last of them; only past ones left: the last of those');
clock('2026-12-30T04:59:00Z');
const late = await day('2026-09-01', W);
clock('2026-12-30T05:01:00Z');
same([late, await day('2026-09-01', W)], ['2026-12-29', '2027-01-05'], 'a minute before midnight in New York, tonight; a minute after, the next Tuesday');
await q(`UPDATE bands SET time_zone = 'Pacific/Auckland' WHERE id = $1`, [BAND]);
clock('2026-12-29T12:00:00Z');
same(await day('2026-09-01', W), '2027-01-05', 'a band in Auckland, where it is Wednesday already: the next Tuesday');
await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);

// A big lineup: the band's time zone is slow to read (every zone's name is looked at), so once in a save.
await now.db.exec(`CREATE TABLE zone_reads (n int); GRANT ALL ON zone_reads TO PUBLIC`);
const tz = (await q(`SELECT pg_get_functiondef('public.bw_sub_email_today(uuid)'::regprocedure) AS d`))[0].d;
await now.db.exec(tz.replace('STABLE', 'VOLATILE').replace('BEGIN', 'BEGIN\n  INSERT INTO zone_reads VALUES (1);'));
await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, is_recurring, recurrence_rule, created_by) VALUES ($1, $2, 'Room 4', 'rehearsal', 'confirmed', '2026-09-01', '2026-09-01', true, '{"freq": "weekly"}', $3)`, [id(9001), BAND, ANA]);
for (const u of READERS) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed') ON CONFLICT DO NOTHING`, [id(9001), u]);
await now.db.exec(`DELETE FROM zone_reads; DELETE FROM notifications`);
await now.as(ANA, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [id(9001)]);
same((await q(`SELECT (SELECT count(*)::int FROM zone_reads) AS reads, (SELECT count(*)::int FROM notifications) AS told`))[0], { reads: 1, told: 7 }, 'a cancelled series, seven people told: the band\'s today is read once');
await now.db.exec(`${tz}; DROP TABLE zone_reads`);

// ── twice, a missing line, the check, the undo ─────────────────────────────
const mig = readFileSync(MIG, 'utf8');
await now.db.exec(mig);
same(schemaDiff(b, await schemaOf(now.db)), [], 'run twice: nothing more');
for (const row of await q(readFileSync(`${REPO}/supabase/checks/341_notice_next_night.sql`, 'utf8').replace(/;\s*$/, ''))) ok(row.ok === true, `the check: ${row.what}`);
await now.db.exec(undoOf(MIG));
same(schemaDiff(a, await schemaOf(now.db)), [], 'the undo leaves the schema of before');
await now.db.exec(undoOf(MIG));
same(schemaDiff(a, await schemaOf(now.db)), [], 'run twice, the same');
await now.db.exec(`DO $$ BEGIN EXECUTE replace(pg_get_functiondef('public.bw_deputy_booked_notify(uuid)'::regprocedure), 'coalesce(e.event_date, e.date) INTO', 'coalesce(e.date, e.event_date) INTO'); END $$`);
const odd = await schemaOf(now.db);
const refused = await now.db.exec(mig).then(() => '', (e) => e.message);
await now.db.exec('ROLLBACK');
ok(/^341: public\.bw_deputy_booked_notify\(uuid\) is not as expected/.test(refused), 'a line that isn\'t there: it stops and says which function');
same(schemaDiff(odd, await schemaOf(now.db)), [], 'and nothing is written');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
