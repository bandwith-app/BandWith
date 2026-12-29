// "Run it again" (docs/release-checklist.md, step 1): an old migration run again alone writes back old bodies. The orders the
// page gives to put things right, tried on the whole real schema: after each, the database is the same as before, and the
// checks of 344 and 350 to 364 answer as before. And a sub's quiet line about a gig (359), with the real functions of both writers.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node run_again.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readdirSync, readFileSync } from 'node:fs';

const REPO = process.argv[2];
const dir = `${REPO}/supabase/migrations`;
const read = (d, n) => readFileSync(`${d}/${readdirSync(d).find((f) => f.startsWith(`${n}_`))}`, 'utf8');
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const undo = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
const { schemaDiff } = undo;
// The same list of words in a trigger's WHEN prints as text or as varchar, by the order the file ran in: the same rule.
const schemaOf = async (d) => new Map([...(await undo.schemaOf(d))].map(([k, v]) => [k, k.startsWith('trigger ') ? v.replace(/::character varying/g, '::text').replace(/\(ARRAY(\[[^\]]*\])\)::text\[\]/g, 'ARRAY$1') : v]));
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, {});
await db.exec('GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT INSERT, UPDATE, DELETE ON events, event_members, bands TO authenticated');
const whole = await schemaOf(db);

// The orders are read from the page: what is tried is what the owner reads.
const page = readFileSync(`${REPO}/docs/release-checklist.md`, 'utf8');
const orders = [...page.matchAll(/^ +- \*\*Run again: ([\d, ]+)\*\* → ([\d, ]+)$/gm)].map((m) => [m[1].match(/\d+/g), m[2].match(/\d+/g)]);
ok(orders.length >= 9, `the page gives ${orders.length} orders`);
const stale = async (d) => {
  const off = [];
  for (const n of ['344', ...readdirSync(`${REPO}/supabase/checks`).map((f) => f.match(/^(3[56]\d)_/)?.[1]).filter(Boolean)]) {
    const rows = (await d.exec(read(`${REPO}/supabase/checks`, n))).at(-1).rows;
    off.push(...rows.filter((r) => r.ok !== true).map((r) => `${n}: ${r.what}`));
  }
  return off;
};
// Not true here, and not about a body: what only the real database has (Supabase's own grants, a row added by hand).
const here = await stale(db);
ok(here.every((x) => /isn't deleted by the app|the row added by hand/.test(x)), `every check of a body is true to begin with (${here.join('; ')})`);
for (const [again, then] of orders) for (const first of again) {
  const d = await db.clone();
  try {
    await d.exec(read(dir, first));
    const broken = schemaDiff(whole, await schemaOf(d)).length;
    for (const n of then) await d.exec(read(dir, n)).catch((e) => { throw new Error(`${n}: ${e.message}`); });
    const diff = [...schemaDiff(whole, await schemaOf(d)), ...(await stale(d)).filter((x) => !here.includes(x))];
    ok(diff.length === 0 && broken > 0, `${first} again, then ${then.join(', ')}: as it was ${diff.join('; ')}`);
  } catch (e) { ok(false, `${first} again, then ${then.join(', ')}: stops at ${e.message}`); }
  await d.close();
}

// ── 359: one writer for a sub's quiet line ──────────────────────────────────
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, LEO, SUB, BAND, DEP, GIG, REQ] = [1, 2, 3, 90, 91, 92, 93].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
for (const [u, name] of [[ANA, 'Ana'], [LEO, 'Leo'], [SUB, 'Nina']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${name.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, 'en') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = 'en'`, [u, name, `${name.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin'), ($1, $3, 'member') ON CONFLICT DO NOTHING`, [BAND, ANA, LEO]);
await q(`INSERT INTO events (id, band_id, title, event_type, status, created_by, venue_name, event_date, date, start_time) VALUES ($1, $2, 'Rooftop Session', 'gig', 'confirmed', $3, 'Westlight', '2099-03-01', '2099-03-01', '20:00')`, [GIG, BAND, ANA]);
await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed') ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed'`, [GIG, LEO]);
await q(`INSERT INTO band_deputies (id, band_id, name, user_id) VALUES ($1, $2, 'Nina', $3)`, [DEP, BAND, SUB]);
await q(`INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, status) VALUES ($1, $2, $3, $4, 'Nina', 'available')`, [REQ, BAND, GIG, DEP]);
await q(`SELECT set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: ANA, role: 'authenticated' })]);
const change = (set) => db.exec(`UPDATE events SET ${set} WHERE id = '${GIG}'`);
const told = async (u) => (await q(`SELECT title, body, data FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'details'`, [u]));
await q('DELETE FROM notifications');
await change(`dress_code = 'All black'`);
let l = await told(SUB);
ok(l.length === 1 && l[0].body === 'Changed: dress code', `a sub reads of the dress code (${JSON.stringify(l.map((x) => x.body))})`);
await change(`notes = 'Side door, ring twice.'`);
l = await told(SUB);
ok(l.length === 1 && l[0].body === 'Changed: dress code, notes', `then new notes: one line, with both (${JSON.stringify(l.map((x) => x.body))})`);
await change(`title = 'Rooftop Session II'`);
l = await told(SUB);
ok(l.length === 1 && l[0].body === 'Changed: name, dress code, notes', `then a new name: still one (${JSON.stringify(l.map((x) => x.body))})`);
ok((await told(LEO)).length === 1 && (await told(LEO))[0].body === l[0].body, 'as the lineup reads');
await q('DELETE FROM notifications');
await change(`notes = 'Front door.'`);
l = await told(SUB);
ok(l.length === 1 && l[0].body === 'Front door.', `the notes alone: 280's words, once (${JSON.stringify(l)})`);

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
