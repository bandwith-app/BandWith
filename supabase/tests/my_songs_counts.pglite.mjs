// Migration 325: a personal place (My songs) is never counted, listed or written to as a band.
// The same small world on the whole real schema, twice: as it is, and with a place, songs and a
// setlist for everybody. Then, in both:
//   1. every scheduled job runs, one by one (night sweeps, nudges, plan grants, offers);
//   2. every function an app or a server can call with nothing, a person or a band runs, as each
//      person, as a stranger and as the server;
//   both worlds must answer the same and end with the same rows in every table.
//   3. every function that takes a band is called by the owner with their own place: it answers,
//      refuses or does nothing, but writes no row outside the songs' tables;
//      somebody else gets what they get for a band that doesn't exist;
//   4. every function that reads bands has run above, or is in WHY with the reason a personal
//      place can't reach it. A NEW function that reads bands FAILs here until it is answered.
// Failing first: without the guard and the three WHEN (the DROPs at the end of the usage line's
// BW_WITHOUT=guard) the sweeps write plans for the places: FAILs expected.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node my_songs_counts.pglite.mjs <repo>
//   BW_WITHOUT=guard node my_songs_counts.pglite.mjs <repo>   # FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';

const REPO = process.argv[2];
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ADA, LEO, MARTA, OTTO, NEW] = [1, 2, 3, 4, 5].map(id);
const [VELVET, OWLS, QUIET, NOBAND] = [11, 12, 13, 99].map(id);
const PEOPLE = [ADA, LEO, MARTA, OTTO, NEW];
const place = (i) => id(70 + i);

// ── The world ───────────────────────────────────────────────────────────────
const base = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO);
if (process.env.BW_WITHOUT === 'guard') {
  await base.exec(`DO $$ DECLARE t regclass; BEGIN FOR t IN SELECT tgrelid::regclass FROM pg_trigger WHERE tgname = 'aa_bw_personal_band' LOOP EXECUTE format('DROP TRIGGER aa_bw_personal_band ON %s', t); END LOOP; END $$;
    DROP TRIGGER on_band_created ON bands; CREATE TRIGGER on_band_created AFTER INSERT ON bands FOR EACH ROW EXECUTE FUNCTION handle_new_band();
    DROP TRIGGER bw_early_months_new_band ON bands; CREATE TRIGGER bw_early_months_new_band AFTER INSERT ON bands FOR EACH ROW EXECUTE FUNCTION bw_trg_early_months_new_band();`);
}
await base.exec(`
  UPDATE platform_switches SET enabled = true;
  INSERT INTO plan_settings (key, value) VALUES ('founding_rules', '{"launch_date": "2027-01-01", "window_months": 3, "free_months": "all", "exclude_band_ids": [], "partner_band_ids": []}')
    ON CONFLICT (key) DO UPDATE SET value = excluded.value;
  INSERT INTO auth.users (id, email, created_at) VALUES ${PEOPLE.map((u, i) => `('${u}', 'p${i}@example.com', now() - interval '60 days')`).join(', ')};
  INSERT INTO profiles (id, full_name, email, preferred_language, timezone) VALUES ${PEOPLE.map((u, i) => `('${u}', '${['Ada', 'Leo', 'Marta', 'Otto', 'Nia'][i]}', 'p${i}@example.com', 'en', 'America/New_York')`).join(', ')}
    ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = 'en', timezone = excluded.timezone;
  INSERT INTO bands (id, name, created_by, created_at) VALUES ('${VELVET}', 'Velvet Static', '${ADA}', now() - interval '50 days'), ('${OWLS}', 'Night Owls', '${LEO}', now() - interval '40 days'), ('${QUIET}', 'Quiet Street', '${OTTO}', now() - interval '30 days');
  DELETE FROM band_plans;
  INSERT INTO band_members (band_id, user_id, role, joined_at) VALUES ('${VELVET}', '${LEO}', 'admin', now() - interval '30 days'), ('${VELVET}', '${MARTA}', 'member', now() - interval '30 days'), ('${OWLS}', '${MARTA}', 'member', now() - interval '20 days');
  INSERT INTO band_plans (band_id, plan, source, status, trial_ends_at) VALUES ('${OWLS}', 'pro', 'trial', 'trialing', now() + interval '2 days');
  INSERT INTO events (id, band_id, title, status, event_type, created_by, event_date, start_time) VALUES ('${id(31)}', '${VELVET}', 'Rooftop gig', 'confirmed', 'gig', '${ADA}', current_date + 1, '20:00'), ('${id(32)}', '${OWLS}', 'Rehearsal', 'confirmed', 'rehearsal', '${LEO}', current_date + 3, '19:00');
  INSERT INTO event_members (event_id, user_id, status) VALUES ('${id(31)}', '${LEO}', 'confirmed'), ('${id(31)}', '${MARTA}', 'pending');
  INSERT INTO songs (id, band_id, title, status) VALUES ('${id(41)}', '${VELVET}', 'Harbor Lights', 'ready');
  INSERT INTO chats (id, type, name, band_id, created_by) VALUES ('${id(51)}', 'band', 'Velvet Static', '${VELVET}', '${ADA}');
  INSERT INTO messages (chat_id, sender_id, content) VALUES ('${id(51)}', '${ADA}', 'Load-in at 6');
  INSERT INTO tasks (title, band_id, created_by) VALUES ('Strings', '${VELVET}', '${ADA}');
`);
const withPlaces = await base.clone();
for (const [i, u] of PEOPLE.entries()) {
  await withPlaces.exec(`
    INSERT INTO bands (id, name, personal_owner, created_at) VALUES ('${place(i)}', 'My songs', '${u}', now() - interval '45 days');
    INSERT INTO songs (id, band_id, title, status, added_by) VALUES ('${id(80 + i)}', '${place(i)}', 'Kitchen Radio', 'ready', '${u}');
    INSERT INTO setlists (id, band_id, name, created_by) VALUES ('${id(90 + i)}', '${place(i)}', 'Solo set', '${u}');
    INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ('${id(90 + i)}', '${id(80 + i)}', 1);`);
}
const worlds = [base, withPlaces];

// ── How they are compared ───────────────────────────────────────────────────
// Ids made on the way, times and tokens differ between two runs: blanked. The world's own ids stay.
const MINE = new Set([...PEOPLE.map((_, i) => place(i)), ...PEOPLE.map((_, i) => id(80 + i)), ...PEOPLE.map((_, i) => id(90 + i))]);
const plain = (x) => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? Number(v) : v))
  ?.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (m) => (m.startsWith('00000000-') ? m : '<id>'))
  .replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d[\d.]*(Z|[+-]\d\d(:?\d\d)?)?/g, '<time>').replace(/[0-9a-f]{32,}/g, '<token>').replace(/\b\d{10,}(\.\d+)?\b/g, '<n>');
const tableNames = (await base.query(`SELECT c.oid::regclass::text AS t FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace IN ('public'::regnamespace, 'net'::regnamespace) ORDER BY 1`)).rows.map((r) => r.t);
const SONG_TABLES = new Set((await base.query(`SELECT unnest(bw_personal_band_tables() || ARRAY['setlist_songs', 'song_score_players']) AS t`)).rows.map((r) => r.t));
/** Every row of every table, but the places' own songs and setlists. */
const rowsOf = async (db, { own = false } = {}) => {
  const out = {};
  for (const t of tableNames) {
    const rows = (await db.query(`SELECT to_jsonb(x) AS r FROM ${t} x`)).rows.map((r) => r.r);
    out[t] = rows.filter((r) => own || !((t === 'bands' && r.personal_owner) || (SONG_TABLES.has(t) && [r.band_id, r.id, r.song_id, r.setlist_id].some((v) => MINE.has(v))))).map(plain).sort();
  }
  return out;
};
const differ = (a, b) => Object.keys(a).filter((t) => a[t].join('\n') !== b[t].join('\n'));
const call = async (db, who, sql, { keep = false } = {}) => {
  await db.exec('BEGIN');
  try {
    // The server's own calls carry the service role; a person's run as their app's.
    await db.exec(who ? `SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: who, role: 'authenticated' })}'` : `SET LOCAL request.jwt.claims = '{"role": "service_role"}'`);
    const r = plain((await db.query(sql)).rows);
    await db.exec(keep ? 'COMMIT' : 'ROLLBACK');
    return r;
  } catch (e) {
    await db.exec('ROLLBACK');
    return `error: ${plain(e.message)}`;
  }
};

const ran = new Set();
{
  const [a, b] = [await rowsOf(base), await rowsOf(withPlaces)];
  ok(!differ(a, b).length, `making the places writes nowhere else (${differ(a, b).join(', ') || 'nothing'})`);
}

// ── 1. The scheduled jobs, one after the other ──────────────────────────────
const jobs = (await base.query(`SELECT jobname, command FROM cron.job ORDER BY jobname`)).rows;
const GRANTS = [['the early months (313)', 'SELECT public.bw_early_months_grant()'], ['the founding offer', 'SELECT public.bw_founding_grant()'], ['Bandleader for each payer', `SELECT public.bw_bandleader_sync_all()`]];
for (const [name, sql] of [...jobs.map((j) => [j.jobname, j.command]), ...GRANTS]) {
  for (const m of sql.matchAll(/(bw_\w+)\s*\(/g)) ran.add(m[1]);
  const said = [];
  for (const db of worlds) said.push(await call(db, null, sql, { keep: true }));
  const d = differ(await rowsOf(base), await rowsOf(withPlaces));
  ok(said[0] === said[1] && !d.length, `${name}: the same (${d.join(', ') || String(said[0]).slice(0, 90)})`);
}
ok((await base.query(`SELECT 1 FROM band_plans WHERE grant_reason = 'early_account'`)).rows.length > 0 , 'the early months did grant the real bands');

// ── 2. Everything that can be called with nothing, a person or a band ───────
const fns = (await base.query(`
  SELECT p.proname::text AS n, p.proretset AS set, p.pronargs - p.pronargdefaults AS need, coalesce(p.proargnames[1:p.pronargs], '{}') AS names,
         ARRAY(SELECT format_type(t, NULL) FROM unnest(p.proargtypes) t)::text[] AS types, p.prosrc AS src, p.prorettype = 'trigger'::regtype AS trg,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') AS app
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' ORDER BY 1`)).rows;
const USER = /^(p_|check_)?(uid|user|user_id|other|payer|payer_user_id)$/;
const BAND = /^(p_|check_)?(band|band_id)$/;
/** The call with these values, or null when it needs something else (a song, a token, a text). */
const sqlFor = (f, { user, band }) => {
  const args = [];
  for (let i = 0; i < f.need; i++) {
    const v = f.types[i] === 'uuid' && USER.test(f.names[i]) ? user : f.types[i] === 'uuid' && BAND.test(f.names[i]) ? band : null;
    if (!v) return null;
    args.push(`'${v}'::uuid`);
  }
  return `SELECT ${f.set ? '*' : 'x'} FROM public.${f.n}(${args.join(', ')}) x`;
};
const SKIP = new Set(['bw_my_space', 'bw_guard_personal_bands']);
const callable = fns.filter((f) => !f.trg && !SKIP.has(f.n) && sqlFor(f, { user: ADA, band: VELVET }));
const bad = [];
let calls = 0;
for (const f of callable) {
  ran.add(f.n);
  const tried = new Set();
  for (const user of PEOPLE) for (const band of f.names.slice(0, f.need).some((n) => BAND.test(n)) ? [VELVET, OWLS, QUIET] : [VELVET]) {
    const sql = sqlFor(f, { user, band });
    for (const who of f.app ? [user, null] : [null]) {
      if (tried.has(`${who} ${sql}`)) continue;
      tried.add(`${who} ${sql}`);
      calls++;
      const [a, b] = [await call(base, who, sql), await call(withPlaces, who, sql)];
      if (a !== b) bad.push(`${f.n}: ${String(a).slice(0, 120)} / ${String(b).slice(0, 120)}`);
    }
  }
}
// The three that answer with the ids of the person's places too: that is what they are for.
const ANSWERS_WITH_IT = /^(bw_my_band_ids|bw_my_admin_band_ids):/;
ok(!bad.filter((x) => !ANSWERS_WITH_IT.test(x)).length, `${callable.length} functions, ${calls} calls: the same answers${bad.filter((x) => !ANSWERS_WITH_IT.test(x)).map((x) => `\n       ${x}`).join('')}`);
ok(bad.some((x) => ANSWERS_WITH_IT.test(x)), 'and the two lists of my bands do know the place');

// ── 3. A function that takes a band, given the place ────────────────────────
{
  const takes = callable.filter((f) => f.names.slice(0, f.need).some((n) => BAND.test(n)));
  const before = await rowsOf(withPlaces, { own: true });
  const wrote = [], told = [];
  for (const f of takes) {
    const sql = sqlFor(f, { user: LEO, band: place(1) });
    if (f.app) await call(withPlaces, LEO, sql, { keep: true });
    await call(withPlaces, null, sql, { keep: true });
    const now = await rowsOf(withPlaces, { own: true });
    const d = differ(before, now).filter((t) => !SONG_TABLES.has(t));
    if (d.length) { wrote.push(`${f.n} (${d.join(', ')})`); Object.assign(before, now); }
    if (f.app) for (const other of [ADA, OTTO]) {
      const mine = await call(withPlaces, other, sqlFor(f, { user: other, band: place(1) }));
      const none = await call(withPlaces, other, sqlFor(f, { user: other, band: NOBAND }));
      if (mine.replaceAll(place(1), '#') !== none.replaceAll(NOBAND, '#')) told.push(`${f.n}: ${mine.slice(0, 100)} / ${none.slice(0, 100)}`);
    }
  }
  ok(!wrote.length, `${takes.length} functions given the place write no row of a band (${wrote.join(', ') || 'none'})`);
  ok(!told.length, `and tell others nothing about it${told.map((x) => `\n       ${x}`).join('')}`);
}

// ── 4. Every function that reads bands is answered ──────────────────────────
const NEVER = 'starts from a row a personal place can\'t have (the guard refuses it)';
const WHY = {};
const code = (s) => s.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
const readers = fns.filter((f) => /\b(from|join|update|into)\s+(only\s+)?(public\.)?bands\b/i.test(code(f.src))).map((f) => f.n);
const open = readers.filter((n) => !ran.has(n) && !WHY[n]);
ok(!open.length, `${readers.length} functions read bands, all answered${open.length ? `; not yet: ${open.join(', ')}` : ''}`);
const gone = Object.keys(WHY).filter((n) => !readers.includes(n));
ok(!gone.length, `no reason kept for a function that no longer reads bands (${gone.join(', ') || 'none'})`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
