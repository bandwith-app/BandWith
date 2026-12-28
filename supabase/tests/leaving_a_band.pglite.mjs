// Local check of migration 353 (walk H2, H10): somebody out of a band keeps their own pay readable, their
// notices of that band are closed, and the admins are told when money was still open. On the whole schema.
// Failing first: with /dev/null as the migration every check below "the migration applies" fails.
//
//   node supabase/tests/pglite-runner/run.mjs . leaving_a_band.pglite.mjs
//   node leaving_a_band.pglite.mjs <repo>
//   node leaving_a_band.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/353_leaving_a_band.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const day = (d) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);
const [ADMIN, ADMIN2, MARTA, SAM] = [1, 2, 3, 4].map(id);
const [BAND, OTHER] = [20, 21].map(id);
const [OWED, PAID, LATER] = [30, 31, 32].map(id);

const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { schemaOf, schemaDiff, undoOf } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '352' });

const sql = async (s) => (await db.query(s)).rows;
const as = async (u, s) => {
  await db.exec(`SELECT set_config('request.jwt.claim.sub', '${u}', false), set_config('request.jwt.claims', '{"sub":"${u}","role":"authenticated"}', false); SET ROLE authenticated`);
  try { return (await db.query(s)).rows; } catch (e) { return { error: e.message }; } finally { await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)`); }
};

for (const [u, name] of [[ADMIN, 'Alex'], [ADMIN2, 'Jonah'], [MARTA, 'Marta'], [SAM, 'Sam']]) {
  await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${u}', '${name}@example.com') ON CONFLICT DO NOTHING;
    INSERT INTO public.profiles (id, email, full_name) VALUES ('${u}', '${name}@example.com', '${name}')
    ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`);
}
await db.exec(`INSERT INTO public.bands (id, name, created_by) VALUES ('${BAND}', 'Velvet Static', '${ADMIN}'), ('${OTHER}', 'Night Owls', '${ADMIN}');
  UPDATE public.bands SET pricing_currency = 'USD';
  UPDATE public.profiles SET preferred_language = 'en';
  INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${BAND}', '${ADMIN2}', 'admin'),
    ('${BAND}', '${MARTA}', 'member'), ('${BAND}', '${SAM}', 'member'), ('${OTHER}', '${MARTA}', 'member') ON CONFLICT DO NOTHING;`);
for (const [e, title, d] of [[OWED, 'Club night', day(-20)], [PAID, 'Wedding', day(-40)], [LATER, 'Gala', day(20)]]) {
  await db.exec(`INSERT INTO public.events (id, band_id, title, event_type, status, event_date, date, venue_name, created_by)
    VALUES ('${e}', '${BAND}', '${title}', 'gig', 'confirmed', '${d}', '${d}', 'The Loft', '${ADMIN}')`);
  for (const u of [MARTA, SAM]) {
    await db.exec(`INSERT INTO public.event_members (event_id, user_id, status, fee) VALUES ('${e}', '${u}', 'confirmed', ${u === MARTA ? 250 : 0})
      ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed', fee = excluded.fee`);
  }
}
await db.exec(`UPDATE public.event_members SET paid_at = now() WHERE event_id = '${PAID}' AND user_id = '${MARTA}'`);
await db.exec(`DELETE FROM public.notifications`);
for (const [u, band, type] of [[MARTA, BAND, 'rehearsal_poll'], [MARTA, BAND, 'date_hold'], [MARTA, BAND, 'payment_received'], [MARTA, OTHER, 'rehearsal_poll'], [SAM, BAND, 'rehearsal_poll']]) {
  await db.exec(`INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read) VALUES ('${u}', '${band}', '${type}', 't', 'b', '{}', false)`);
}

// Production's table grant, which the stubs don't have: the app deletes its own row (071's rule).
await db.exec('GRANT DELETE ON public.band_members TO authenticated');
const before = await schemaOf(db);
let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies, twice');

const money = async (u) => as(u, 'SELECT * FROM public.bw_my_former_band_money()');
ok(Array.isArray(await money(MARTA)) && (await money(MARTA)).length === 0, 'a member reads nothing there: their statement is 207’s');

// Marta leaves by her own hand.
const left = await as(MARTA, `DELETE FROM public.band_members WHERE band_id = '${BAND}' AND user_id = '${MARTA}' RETURNING id`);
ok(left.length === 1, `she can leave (${JSON.stringify(left)})`);
const mine = await money(MARTA);
ok(mine.length === 2 && mine.every((r) => r.band_name === 'Velvet Static' && r.currency === 'USD'), `her two played gigs stay readable (got ${JSON.stringify(mine)})`);
ok(mine.length === 2 && mine.map((r) => r.title).join() === 'Wedding,Club night' && Number(mine[1].fee) === 250 && !mine[1].paid_at, 'what was paid and what is owed');
const statement = async (by, of) => as(by, `SELECT * FROM public.bw_member_statement('${BAND}', '${of}', '${day(-400)}', '${day(400)}')`);
const own = await statement(MARTA, MARTA);
ok(own.length === 2 && own.map((r) => r.title).join() === 'Wedding,Club night', `her own statement answers, out of the band (got ${JSON.stringify(own)})`);
ok((await statement(MARTA, SAM)).length === 0, 'never somebody else’s');
ok((await money(SAM)).length === 0 && (await money(ADMIN)).length === 0, 'nobody else reads anything');
ok(!!(await as(ADMIN, `SET ROLE anon; SELECT * FROM public.bw_my_former_band_money()`)).error, 'not without signing in');

const inbox = await sql(`SELECT type::text AS type, band_id, read, data FROM public.notifications WHERE user_id = '${MARTA}'`);
const of = (type, band) => inbox.find((n) => n.type === type && n.band_id === band);
ok(of('rehearsal_poll', BAND)?.read === true && of('rehearsal_poll', BAND)?.data.band_left === 'Velvet Static' && of('date_hold', BAND)?.read === true, 'the band’s open questions are closed for her');
ok(of('payment_received', BAND)?.read === false && !of('payment_received', BAND)?.data.band_left, 'money is not closed');
ok(of('rehearsal_poll', OTHER)?.read === false, 'another band’s question stays');
ok((await sql(`SELECT read FROM public.notifications WHERE user_id = '${SAM}' AND type = 'rehearsal_poll'`))[0]?.read === false, 'a bandmate’s question stays');

const told = await sql(`SELECT user_id, title, body, data FROM public.notifications WHERE data ->> 'kind' = 'left_owed' ORDER BY user_id`);
ok(told.map((n) => n.user_id).join() === [ADMIN, ADMIN2].join() && told[0].title === 'Marta: money still owed' && told[0].body.includes('Velvet Static') && !/250/.test(told[0].title + told[0].body),
  `both admins are told, with no amount (got ${JSON.stringify(told)})`);

// Sam, owed nothing, is removed by an admin: nothing about money.
await db.exec(`DELETE FROM public.notifications`);
await as(ADMIN, `DELETE FROM public.band_members WHERE band_id = '${BAND}' AND user_id = '${SAM}'`);
ok((await sql(`SELECT 1 FROM public.notifications WHERE data ->> 'kind' = 'left_owed'`)).length === 0, 'nothing owed: no money notice');

// Back in the band: the statement again, not this list.
await db.exec(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${BAND}', '${MARTA}', 'member')`);
ok((await money(MARTA)).length === 0, 'back in the band: nothing here');

if (applied) {
  await db.exec(undoOf(MIG));
  const diff = schemaDiff(before, await schemaOf(db));
  ok(diff.length === 0, `undo leaves the schema as before (${diff.join('; ')})`);
}
console.log(fails ? `\n${fails} FAIL(s)` : '\nall ok');
process.exit(fails ? 1 : 0);
