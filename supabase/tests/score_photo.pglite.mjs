// Migration 322: photo to notes. Only an active member starts a job, only its
// owner sees it, the month's allowance is used once per page and given back
// when nothing came of it, readings go when the person is done or after 48
// hours, and nobody reaches the tables or functions except the service role.
// Off until the flag is turned on.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node score_photo.pglite.mjs <repo> [322-file]
//   node score_photo.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/322_score_photo.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, OTHER, ANNA, BEN, LEFT, OUT] = [1, 2, 3, 4, 5, 6].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA cron; CREATE TABLE cron.job (jobid serial, jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(p_name text, p_sched text, p_cmd text) RETURNS bigint LANGUAGE sql AS
  $f$ INSERT INTO cron.job (jobname, schedule, command) VALUES (p_name, p_sched, p_cmd) RETURNING jobid::bigint $f$;
CREATE FUNCTION cron.unschedule(p_name text) RETURNS boolean LANGUAGE sql AS $f$ DELETE FROM cron.job WHERE jobname = p_name RETURNING true $f$;
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.profiles (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, is_active boolean);
CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql AS $f$ SELECT false $f$;
INSERT INTO public.bands VALUES ('${BAND}'), ('${OTHER}');
INSERT INTO public.profiles VALUES ('${ANNA}'), ('${BEN}'), ('${LEFT}'), ('${OUT}');
INSERT INTO public.band_members VALUES ('${BAND}', '${ANNA}', true), ('${BAND}', '${BEN}', true), ('${BAND}', '${LEFT}', false), ('${OTHER}', '${OUT}', true);
`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/130_feature_flags.sql`, 'utf8'));
// As in production: new functions and tables come with grants unless the migration takes them away.
await db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;`);
await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8')); // twice: idempotent

const call = async (sql, args = []) => {
  try { return Object.values((await db.query(`SELECT ${sql} AS r`, args)).rows[0])[0]; } catch (e) { return { thrown: e.message }; }
};
const start = (user, band, pages = 1) => call('public.bw_score_photo_start($1, $2, $3)', [user, band, pages]);
const claim = (user, job, page = 1) => call('public.bw_score_photo_claim($1, $2, $3)', [user, job, page]);
const save = (t, a, b) => call('public.bw_score_photo_save($1, $2, $3)', [t, a && JSON.stringify(a), b && JSON.stringify(b)]);
const status = (user, job) => call('public.bw_score_photo_status($1, $2)', [user, job]);
const count = async (t) => { try { return Number((await db.query(`SELECT count(*) AS n FROM public.${t}`)).rows[0].n); } catch { return -1; } };

// Off.
ok((await start(ANNA, BAND)).error === 'off', 'as it ships: off for every band');
ok(Number((await db.query(`SELECT (SELECT count(*) FROM public.band_features) + (SELECT count(*) FROM public.platform_switches) AS n`)).rows[0].n) === 0, 'the migration puts no band on the list and turns nothing on');

// The list of allowed bands (130's band_features) and the one switch over it (platform_switches).
const list = (band, on) => on === null
  ? db.query(`DELETE FROM public.band_features WHERE band_id = $1 AND key = 'score_photo'`, [band])
  : db.query(`INSERT INTO public.band_features (band_id, key, enabled) VALUES ($1, 'score_photo', $2) ON CONFLICT (band_id, key) DO UPDATE SET enabled = excluded.enabled`, [band, on]);
const everybody = (on) => on === null
  ? db.query(`DELETE FROM public.platform_switches WHERE key = 'score_photo'`)
  : db.query(`INSERT INTO public.platform_switches (key, enabled) VALUES ('score_photo', $1) ON CONFLICT (key) DO UPDATE SET enabled = excluded.enabled`, [on]);
await db.query(`INSERT INTO public.band_members VALUES ($1, $2, true)`, [OTHER, ANNA]);
await list(BAND, true);
const listed = (await start(ANNA, BAND, 2)).job;
ok(!!listed, 'off for everybody, but the band is on the list: it works');
ok((await start(ANNA, OTHER)).error === 'off', 'a member of two bands: only for the one on the list');
ok((await start(OUT, OTHER)).error === 'off', 'and nobody else in a band that is not');
ok((await start(OUT, BAND)).error === 'member', 'the list opens nothing to people outside the band');
ok((await start(LEFT, OTHER)).error === 'member' && (await start(LEFT, BAND)).error === 'member', 'and people outside cannot tell which band is on it');
const mid = await claim(ANNA, listed, 1);
await list(BAND, null);
ok((await claim(ANNA, listed, 2)).error === 'off' && (await start(ANNA, BAND)).error === 'off', 'taken off the list half-way: no new page, no new part');
ok((await save(mid.try, { n: 1 }, { n: 2 })) === true && (await status(ANNA, listed)).pages?.[0]?.first?.n === 1, 'what was already read can still be fetched and checked');
ok((await call('public.bw_score_photo_close($1, $2)', [ANNA, listed])) === true, 'and let go of');
await list(BAND, true);
await db.query(`UPDATE public.score_photo_settings SET tries_total_month = (SELECT count(*) FROM public.score_photo_tries)`).catch(() => {});
ok((await start(ANNA, BAND)).error === 'allowance', "a band on the list counts in everybody's total too");
await db.query(`UPDATE public.score_photo_settings SET tries_total_month = 500`).catch(() => {});
await everybody(false);
ok((await start(ANNA, BAND)).error === 'off', 'the one switch turns it off for the list too');
await everybody(true);
ok(!!(await start(ANNA, BAND)).job && !!(await start(OUT, OTHER)).job, 'on for everybody');
await list(BAND, false);
ok((await start(ANNA, BAND)).error === 'off' && !!(await start(OUT, OTHER)).job, 'except a band that is held back');
await list(BAND, null);
await db.query(`DELETE FROM public.score_photo_jobs`).catch(() => {});
await db.query(`DELETE FROM public.score_photo_tries`).catch(() => {});
await db.query(`DELETE FROM public.band_members WHERE band_id = $1 AND user_id = $2`, [OTHER, ANNA]);

// Who.
ok((await start(OUT, BAND)).error === 'member', 'someone from another band cannot start');
ok((await start(LEFT, BAND)).error === 'member', 'someone who left cannot start');
const job = (await start(ANNA, BAND, 2)).job;
ok(!!job, 'a member starts a part of two pages');
ok((await claim(BEN, job)).error === 'gone', "another member cannot read Anna's pages");
ok((await status(BEN, job)).error === 'gone', "another member cannot see Anna's readings");
ok((await claim(ANNA, job, 3)).error === 'gone', 'a page the part does not have');

// One page.
const one = await claim(ANNA, job, 1);
ok(!!one.try && one.left === 19, 'the page is taken and counted');
ok((await claim(ANNA, job, 1)).error === 'busy', 'a page being read is not read twice');
ok((await save(one.try, { n: 1 }, { n: 2 })) === true, 'the readings are saved');
ok((await save(one.try, { n: 9 }, null)) === false, 'a late answer does not overwrite them');
const seen = await status(ANNA, job);
ok(seen.pages?.[0]?.state === 'done' && seen.pages[0].first.n === 1 && seen.pages[0].second.n === 2, 'the owner gets both readings');

// Nothing came of it.
const two = await claim(ANNA, job, 2);
await save(two.try, null, null);
ok((await status(ANNA, job)).pages?.[1]?.state === 'failed', 'a page that gave nothing says so');
ok((await status(ANNA, job)).left === 19, 'and is given back to the band');
const again = await claim(ANNA, job, 2);
await save(again.try, null, { n: 3 });
const half = (await status(ANNA, job)).pages?.[1];
ok(half?.first?.n === 3 && half.second === null, 'one reading only: it is the first, there is no second');
ok(!!(await claim(ANNA, job, 2)).try, 'a third try (another photo)');
await db.query(`UPDATE public.score_photo_pages SET state = 'done' WHERE page = 2`).catch(() => {});
ok((await claim(ANNA, job, 2)).error === 'tries', 'not a fourth');

// A reader that died.
const dead = (await start(BEN, BAND)).job;
const lost = await claim(BEN, dead);
await db.query(`UPDATE public.score_photo_pages SET started_at = now() - interval '8 minutes' WHERE job_id = $1`, [dead]).catch(() => {});
ok((await status(BEN, dead)).pages?.[0]?.state === 'failed', 'a page still "reading" after seven minutes counts as failed');
const left = (await status(BEN, dead)).left;
const retry = await claim(BEN, dead);
ok(!!retry.try && retry.left === left, 'and its page is given back when it is tried again');
ok((await save(lost.try, { n: 1 }, { n: 1 })) === false, 'the dead reader cannot write any more');

// A reader that died and nobody tries again: the page is given back all the same.
await save(retry.try, { n: 1 }, { n: 1 });
const before = (await status(ANNA, job)).left;
const gone = (await start(BEN, BAND)).job;
await claim(BEN, gone);
await db.query(`UPDATE public.score_photo_pages SET started_at = now() - interval '8 minutes' WHERE job_id = $1`, [gone]).catch(() => {});
await call('public.bw_score_photo_purge()');
ok((await status(ANNA, job)).left === before, 'a page nobody came back for is given back by the hourly job');
await claim(BEN, gone);
await db.query(`UPDATE public.score_photo_pages SET started_at = now() - interval '8 minutes' WHERE job_id = $1`, [gone]).catch(() => {});
await call('public.bw_score_photo_close($1, $2)', [BEN, gone]);
ok((await status(ANNA, job)).left === before, 'and also when the part is thrown away first');

// One person in many bands can't use up everybody's readings.
await db.query(`UPDATE public.score_photo_settings SET tries_user_month = 10`).catch(() => {});
await db.query(`INSERT INTO public.score_photo_tries (id, band_id, user_id) SELECT gen_random_uuid(), $1, $2 FROM generate_series(1, 10)`, [OTHER, ANNA]).catch(() => {});
const full = await start(ANNA, BAND);
ok(full.error === 'allowance' && full.why === 'person' && full.left === 0, 'tries in another band count for the same person, and the refusal says which limit it was');
ok(!!(await start(BEN, BAND)).job, 'not for the others');
await db.query(`UPDATE public.score_photo_settings SET tries_user_month = 60`).catch(() => {});
await db.query(`DELETE FROM public.score_photo_tries WHERE band_id = $1 AND user_id = $2`, [OTHER, ANNA]).catch(() => {});

// The limits.
await db.query(`UPDATE public.score_photo_settings SET pages_band_month = 5`).catch(() => {});
ok((await start(ANNA, BAND, 3)).why === 'band', 'more pages than the band has left: said before anything is sent');
const last = (await start(ANNA, BAND, 1)).job;
await db.query(`UPDATE public.score_photo_settings SET pages_band_month = (SELECT count(*) FROM public.score_photo_tries WHERE counts AND band_id = $1)`, [BAND]).catch(() => {});
ok((await claim(ANNA, last)).error === 'allowance', 'the last page is gone: refused at the moment of reading');
await db.query(`UPDATE public.score_photo_settings SET pages_band_month = 20, tries_total_month = (SELECT count(*) FROM public.score_photo_tries)`).catch(() => {});
ok((await start(OUT, OTHER)).why === 'everybody', "everybody's cap counts failed tries too, and stops other bands");
await db.query(`UPDATE public.score_photo_settings SET tries_total_month = 500`).catch(() => {});
await db.query(`UPDATE public.score_photo_tries SET at = now() - interval '40 days'`).catch(() => {});
ok((await call('public.bw_score_photo_left($1, $2)', [BAND, ANNA])) === 20, 'a new month starts full');
await call('public.bw_score_photo_purge()');
ok(Number((await db.query(`SELECT count(*) AS n FROM public.score_photo_tries WHERE user_id IS NOT NULL`)).rows[0].n) === 0, 'and who asked last month is forgotten');

// Failed tries are free for a band, but three times its pages at most.
await db.query(`INSERT INTO public.score_photo_tries (id, band_id, counts) SELECT gen_random_uuid(), $1, false FROM generate_series(1, 59)`, [BAND]).catch(() => {});
ok((await call('public.bw_score_photo_left($1, $2)', [BAND, ANNA])) === 1, 'after 59 failed tries one is left');
await db.query(`INSERT INTO public.score_photo_tries (id, band_id, counts) VALUES (gen_random_uuid(), $1, false)`, [BAND]).catch(() => {});
ok((await start(ANNA, BAND)).why === 'band_tries', 'and after 60 none, for this band');
ok(!!(await start(OUT, OTHER)).job, 'another band still can');
await db.query(`DELETE FROM public.score_photo_tries WHERE NOT counts AND at > now() - interval '1 day'`).catch(() => {});

// Off in the middle, and leaving the band.
await everybody(false);
ok((await claim(ANNA, last)).error === 'off', 'switched off: nothing more is read');
await everybody(true);
await db.query(`UPDATE public.band_members SET is_active = false WHERE user_id = $1`, [BEN]);
ok((await status(BEN, dead)).error === 'member' && (await claim(BEN, dead)).error === 'member', 'out of the band: no readings, no reading');
await everybody(false);
ok((await claim(BEN, dead)).error === 'member', 'and they cannot tell whether the band is on the list');
await everybody(true);

// Going away.
ok((await call('public.bw_score_photo_close($1, $2)', [BEN, job])) === false && (await count('score_photo_pages')) > 0, "nobody closes someone else's");
ok((await call('public.bw_score_photo_close($1, $2)', [ANNA, job])) === true && (await status(ANNA, job)).error === 'gone', 'done: the readings are gone at once');
await db.query(`UPDATE public.score_photo_jobs SET created_at = now() - interval '49 hours'`).catch(() => {});
ok((await status(ANNA, last)).error === 'gone', 'after 48 hours nobody can open it');
await call('public.bw_score_photo_purge()');
ok((await count('score_photo_jobs')) === 0 && (await count('score_photo_pages')) === 0, 'and the hourly job removes it');
ok(Number((await db.query(`SELECT count(*) AS n FROM cron.job WHERE jobname = 'bw-score-photo-purge'`)).rows[0].n) === 1, 'one hourly job, also after running the migration twice');
await start(ANNA, BAND);
await db.query(`DELETE FROM public.profiles WHERE id = $1`, [ANNA]);
ok((await count('score_photo_jobs')) === 0, 'an account that is deleted takes its readings along');

// Nobody from outside.
for (const role of ['anon', 'authenticated']) {
  for (const t of ['score_photo_settings', 'score_photo_jobs', 'score_photo_pages', 'score_photo_tries', 'band_features', 'platform_switches']) {
    let refused = false;
    await db.exec(`SET ROLE ${role}`);
    try { await db.query(`SELECT * FROM public.${t}`); } catch (e) { refused = /permission denied/.test(e.message); }
    await db.exec('RESET ROLE');
    ok(refused, `${role} cannot read ${t}`);
    if (t === 'band_features') {
      let kept = false;
      await db.exec(`SET ROLE ${role}`);
      try { await db.query(`INSERT INTO public.band_features (band_id, key, enabled) VALUES ('${OTHER}', 'score_photo', true)`); } catch (e) { kept = /permission denied/.test(e.message); }
      await db.exec('RESET ROLE');
      ok(kept, `${role} cannot put a band on the list`);
    }
  }
  const open = (await db.query(`SELECT p.proname FROM pg_proc p WHERE p.proname LIKE 'bw_score_photo%' AND has_function_privilege($1, p.oid, 'EXECUTE')`, [role])).rows;
  const all = (await db.query(`SELECT count(*) AS n FROM pg_proc WHERE proname LIKE 'bw_score_photo%'`)).rows[0].n;
  ok(open.length === 0 && Number(all) === 13, `${role} cannot call any of the thirteen functions`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
