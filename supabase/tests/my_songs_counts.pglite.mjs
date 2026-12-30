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
//   5. what came with 330 works in a place: a key for one setlist, its owner's only.
// Failing first: BW_WITHOUT=guard takes away the guard and the early months' WHEN: the places then
// get plans of their own.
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
    DROP TRIGGER bw_early_months_new_band ON bands; CREATE TRIGGER bw_early_months_new_band AFTER INSERT ON bands FOR EACH ROW EXECUTE FUNCTION bw_trg_early_months_new_band();`);
}
await base.exec(`
  UPDATE platform_switches SET enabled = true;
  INSERT INTO plan_settings (key, value) VALUES ('founding_rules', '{"launch_date": "2027-01-01", "window_months": 3, "free_months": "all", "exclude_band_ids": [], "partner_band_ids": []}')
    ON CONFLICT (key) DO UPDATE SET value = excluded.value;
  INSERT INTO plan_settings (key, value) VALUES ('bandleader_band_cap', '5') ON CONFLICT (key) DO NOTHING;
  INSERT INTO auth.users (id, email, created_at, email_confirmed_at) VALUES ${PEOPLE.map((u, i) => `('${u}', 'p${i}@test.bandwith.fun', now() - interval '60 days', now())`).join(', ')};
  INSERT INTO profiles (id, full_name, email, preferred_language, timezone) VALUES ${PEOPLE.map((u, i) => `('${u}', '${['Ada', 'Leo', 'Marta', 'Otto', 'Nia'][i]}', 'p${i}@example.com', 'en', 'America/New_York')`).join(', ')}
    ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = 'en', timezone = excluded.timezone;
  INSERT INTO bands (id, name, created_by, created_at) VALUES ('${VELVET}', 'Velvet Static', '${ADA}', now() - interval '50 days'), ('${OWLS}', 'Night Owls', '${LEO}', now() - interval '40 days'), ('${QUIET}', 'Quiet Street', '${OTTO}', now() - interval '30 days');
  DELETE FROM band_plans;
  INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_email_dispatch_secret', 'x'), ('bw_push_dispatch_secret', 'y') ON CONFLICT (name) DO NOTHING;
  INSERT INTO band_members (band_id, user_id, role, joined_at) VALUES ('${VELVET}', '${LEO}', 'admin', now() - interval '30 days'), ('${VELVET}', '${MARTA}', 'member', now() - interval '30 days'), ('${OWLS}', '${MARTA}', 'member', now() - interval '20 days'), ('${OWLS}', '${ADA}', 'admin', now() - interval '20 days');
  UPDATE band_members SET joined_at = now() - interval '30 days' WHERE joined_at > now() - interval '1 day';
  INSERT INTO billing_accounts (id, payer_user_id, plan, status, provider, current_period_end) VALUES ('${id(61)}', '${ADA}', 'bandleader', 'active', 'paddle', now() + interval '20 days');
  INSERT INTO band_plans (band_id, plan, source, status, trial_ends_at) VALUES ('${OWLS}', 'pro', 'trial', 'trialing', now() + interval '2 days');
  INSERT INTO events (id, band_id, title, status, event_type, created_by, event_date, start_time) VALUES ('${id(31)}', '${VELVET}', 'Rooftop gig', 'confirmed', 'gig', '${ADA}', current_date + 1, '20:00'), ('${id(32)}', '${OWLS}', 'Rehearsal', 'confirmed', 'rehearsal', '${LEO}', current_date + 3, '19:00');
  INSERT INTO event_members (event_id, user_id, status) VALUES ('${id(31)}', '${LEO}', 'confirmed'), ('${id(31)}', '${MARTA}', 'pending');
  INSERT INTO songs (id, band_id, title, status) VALUES ('${id(41)}', '${VELVET}', 'Harbor Lights', 'ready');
  INSERT INTO chats (id, type, name, band_id, created_by) VALUES ('${id(51)}', 'band', 'Velvet Static', '${VELVET}', '${ADA}');
  INSERT INTO messages (chat_id, band_id, sender_id, content) VALUES ('${id(51)}', '${VELVET}', '${ADA}', 'Load-in at 6');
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
  ?.replace(/"id":\d+/g, '"id":"<n>"') // a serial: a clone's skips ahead
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (m) => (m.startsWith('00000000-') ? m : '<id>'))
  .replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d[\d.]*(Z|[+-]\d\d(:?\d\d)?)?/g, '<time>').replace(/[0-9a-f]{32,}/g, '<token>').replace(/(^|[^-\d])\d{10,}(\.\d+)?\b/g, '$1<n>');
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
const GRANTS = [['the early months (313)', 'SELECT public.bw_early_months_grant()'], ['the founding offer', 'SELECT public.bw_founding_grant()'], ['Bandleader for each payer', 'SELECT public.bw_bandleader_sync_all()'], ['and for one', `SELECT public.bw_bandleader_sync('${id(61)}')`]];
for (const [name, sql] of [...jobs.map((j) => [j.jobname, j.command]), ...GRANTS]) {
  for (const m of sql.matchAll(/(bw_\w+)\s*\(/g)) ran.add(m[1]);
  const said = [];
  for (const db of worlds) said.push(await call(db, null, sql, { keep: true }));
  const d = differ(await rowsOf(base), await rowsOf(withPlaces));
  ok(said[0] === said[1] && !d.length, `${name}: the same (${d.join(', ') || String(said[0]).slice(0, 90)})`);
}
const count = async (sql) => (await base.query(sql)).rows.length;
ok((await count(`SELECT 1 FROM bw_email_log WHERE kind LIKE 'band_nudge:%'`)) > 0, 'the quiet-band email did go out for a real band');
ok((await count(`SELECT 1 FROM band_plans WHERE grant_reason = 'early_account'`)) > 0, 'the early months did reach the real bands');
ok((await count(`SELECT 1 FROM band_plans WHERE billing_account_id = '${id(61)}'`)) > 0, 'Bandleader did cover the payer\'s bands');

// ── 2. Everything that can be called with nothing, a person or a band ───────
const fns = (await base.query(`
  SELECT p.proname::text AS n, p.proretset AS set, p.pronargs - p.pronargdefaults AS need, coalesce(p.proargnames[1:p.pronargs], '{}') AS names,
         ARRAY(SELECT format_type(t, NULL) FROM unnest(p.proargtypes) t)::text[] AS types, p.prosrc AS src, p.prorettype = 'trigger'::regtype AS trg,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') AS app
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' ORDER BY 1`)).rows;
const USER = /^(p_|check_)?(uid|user|user_id|other|payer|payer_user_id)$/;
const BAND = /^(p_|check_)?(band|band_id|band_ids)$/;
/** The call with these values, or null when it needs something else (a song, a token, a text). */
const sqlFor = (f, { user, band }) => {
  const args = [];
  for (let i = 0; i < f.need; i++) {
    const v = USER.test(f.names[i]) ? user : BAND.test(f.names[i]) ? band : null;
    if (!v || !/^uuid(\[\])?$/.test(f.types[i])) return null;
    args.push(f.types[i] === 'uuid' ? `'${v}'::uuid` : `'{${v}}'::uuid[]`);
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
// Meant to know the place: my bands for the rules, and what goes with my account.
const ANSWERS_WITH_IT = /^(bw_my_band_ids|bw_my_admin_band_ids|bw_account_deletion_begin):/;
ok(!bad.filter((x) => !ANSWERS_WITH_IT.test(x)).length, `${callable.length} functions, ${calls} calls: the same answers${bad.filter((x) => !ANSWERS_WITH_IT.test(x)).map((x) => `\n       ${x}`).join('')}`);
ok(new Set(bad.map((x) => x.match(ANSWERS_WITH_IT)?.[1]).filter(Boolean)).size === 3, 'the three that must know the place do: my bands, my admin bands, what an account takes with it');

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
  for (const plan of ['pro', 'bandleader']) {
    const r = await call(withPlaces, LEO, `SELECT bw_checkout_offer('${place(1)}', '${plan}') AS r`);
    ok(/"ok":false,.*"not_admin"/.test(r), `no ${plan} plan is offered for a place (${r})`);
  }
  ok(/not_admin/.test(await call(withPlaces, LEO, `SELECT bw_start_trial('${place(1)}')`)), 'nor a trial');
  ok(!/not_admin/.test(await call(withPlaces, LEO, `SELECT bw_checkout_offer('${VELVET}', 'pro') AS r`)), 'a real band is still offered one');
  ok(!wrote.length, `${takes.length} functions given the place write no row of a band (${wrote.join(', ') || 'none'})`);
  ok(!told.length, `and tell others nothing about it${told.map((x) => `\n       ${x}`).join('')}`);
}

// ── 4. Every function that reads bands is answered ──────────────────────────
const WHY = Object.fromEntries([
  [[
    'bw_guard_last_admin', 'bw_stage_manager_left', 'bw_stage_member_left', 'bw_stage_rotate_signer', 'bw_trg_band_admin_deletion_guard', 'bw_trg_band_member_changed', 'bw_trg_band_member_left_spots', 'bw_trg_member_left_notices', 'bw_trg_member_left_owed', 'bw_trg_member_role_notify',
  ], 'runs when a row of band_members changes, and a place has none'],
  [[
    'bw_deputy_calendar_feed', 'bw_deputy_claim', 'bw_deputy_covered_notify', 'bw_deputy_gig_calendar', 'bw_deputy_notify', 'bw_deputy_request_view', 'bw_sub_email_enqueue', 'bw_sub_email_unsent', 'bw_sub_email_withdrawn', 'bw_sub_rehearsal_notify', 'bw_trg_deputy_deleted_free_spots',
  ], 'starts from a sub or a request to one, which the guard refuses'],
  [[
    'bw_member_calendar_event', 'bw_member_calendar_feed', 'bw_public_gig', 'bw_stage_set_signer', 'bw_trg_deputy_gig_changed', 'bw_trg_event_band_currency', 'bw_trg_event_band_notice', 'bw_trg_gig_off_rehearsals', 'bw_trg_quote_link_event_removed',
  ], 'starts from a gig, which the guard refuses'],
  [[
    'bw_decide_join_request', 'bw_invitation_state', 'bw_preview_invitation', 'bw_request_join_with_invite', 'bw_trg_invite_declined_notify',
  ], 'starts from an invitation or a request to join, which the guard refuses'],
  [[
    'bw_band_link_accept', 'bw_band_link_ask', 'bw_band_link_decide', 'bw_band_link_look', 'bw_band_link_preview', 'bw_trg_band_link_members',
  ], 'starts from a band\u2019s link or a request made by it: the guard refuses a link to a place of one\u2019s own'],
  [[
    'bw_contract_view', 'bw_quote_link_view', 'bw_rider_view', 'bw_trg_transaction_income',
  ], 'starts from a contract, a quote or a payment, which the guard refuses'],
  [[
    'bw_trg_band_file_added',
  ], 'starts from a band file, which the guard refuses'],
  [['bw_billing_apply'], 'a payment names its band; none is offered for a place (bw_checkout_offer, checked in part 3), and the guard refuses its billing row'],
  [['bw_payout_note_amount'], 'writes an amount in the currency of the band it is given: counts nothing'],
  [['bw_trg_song_file_left'], 'meant for a place too: the file a song no longer uses is queued for cleaning'],
  [['bw_my_space', 'bw_place_upload_ok', 'bw_trg_personal_band'], '325 itself'],
  [['bw_bring_songs', 'bw_my_song_links', 'bw_propose_song'], '326 and 327 themselves, between a place and a band one plays in: their own suites'],
].flatMap(([names, why]) => names.map((n) => [n, why])));
const code = (s) => s.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
const readers = fns.filter((f) => /\b(from|join|update|into)\s+(only\s+)?(public\.)?bands\b/i.test(code(f.src))).map((f) => f.n);
const open = readers.filter((n) => !ran.has(n) && !WHY[n]);
ok(!open.length, `${readers.length} functions read bands, all answered${open.length ? `; not yet: ${open.join(', ')}` : ''}`);
const gone = Object.keys(WHY).filter((n) => !readers.includes(n));
ok(!gone.length, `no reason kept for a function that no longer reads bands (${gone.join(', ') || 'none'})`);

// ── 5. A key for one setlist (330), in a place ──────────────────────────────
{
  // Supabase's own grants on these (the stubs have none): who may is up to the rules.
  await withPlaces.exec('GRANT SELECT, UPDATE ON songs, setlists, setlist_songs TO authenticated');
  const row = `setlist_id = '${id(91)}' AND song_id = '${id(81)}'`;
  const set = (who, key) => call(withPlaces, who, `UPDATE setlist_songs SET key = '${key}' WHERE ${row} RETURNING key`, { keep: true });
  ok(/"key":"D"/.test(await set(LEO, 'D')), 'a key only for this setlist of mine');
  ok((await set(ADA, 'E')) === '[]' && (await call(withPlaces, ADA, `SELECT key FROM setlist_songs WHERE ${row}`)) === '[]', 'nobody else sets it or reads it');
  ok(/"key":"D"/.test(await call(withPlaces, LEO, `SELECT key FROM setlist_songs WHERE ${row}`)) && !/"key":"D"/.test(await call(withPlaces, LEO, `SELECT key FROM songs WHERE id = '${id(81)}'`)), 'kept there; the song keeps its own');
  // A band's setlist brought: the key of that setlist comes with it.
  await withPlaces.exec(`INSERT INTO setlists (id, band_id, name, created_by) VALUES ('${id(33)}', '${VELVET}', 'Rooftop set', '${ADA}'); INSERT INTO setlist_songs (setlist_id, song_id, position, key) VALUES ('${id(33)}', '${id(41)}', 1, 'F#m')`);
  const brought = await call(withPlaces, LEO, `SELECT bw_bring_songs('${VELVET}', NULL, '${id(33)}') AS r`, { keep: true });
  const came = (await withPlaces.query(`SELECT r.key FROM setlist_songs r JOIN setlists l ON l.id = r.setlist_id WHERE l.band_id = '${place(1)}' AND l.name = 'Rooftop set'`)).rows;
  ok(came.length === 1 && came[0].key === 'F#m', `a band's setlist brings its keys (${brought.slice(0, 120)})`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
