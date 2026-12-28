// Migration 348: what became of an invite, and a no taken back. On the whole real schema. Checks:
//   1. the link says what became of it: open, used, declined, expired, cancelled, never there; signed in or not;
//   2. "member" with the band to open only for who is in the band; a stranger with a used link reads only its name;
//      never an address;
//   3. declined by its link and taken back: open again, the preview answers, the admin's notice is gone, another
//      invite's stays; accepting it then works;
//   4. not taken back: a used one, an expired one, one cancelled, a wrong token, the fourth time;
//   5. the table still closed; twice, the check, the undo.
// Failing first: with /dev/null as 348 the first lines fail.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node invite_said_no.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/348_invite_said_no.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => ok(JSON.stringify(is) === JSON.stringify(want), JSON.stringify(is) === JSON.stringify(want) ? msg : `${msg}: ${JSON.stringify(is)}, not ${JSON.stringify(want)}`);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '345' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  const role = uid ? 'authenticated' : 'anon';
  const claims = uid ? { sub: uid, role, email: (await one(`SELECT email FROM auth.users WHERE id = $1`, [uid])).email } : { role };
  await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = '${JSON.stringify(claims)}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message }];
  }
};
const [ADMIN, NINA, STRANGER, BAND] = [id(1), id(2), id(3), id(11)];
for (const [u, n] of [[ADMIN, 'ada'], [NINA, 'nina'], [STRANGER, 'sam']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ADMIN]);
await db.exec(`SET session_replication_role = replica`);
await q(`DELETE FROM band_members WHERE band_id = $1`, [BAND]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin')`, [BAND, ADMIN]);
await db.exec(`SET session_replication_role = origin`);

const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));

const invite = async (email, more = {}) =>
  one(`INSERT INTO band_invitations (band_id, email, role, status, invited_by, expires_at) VALUES ($1, $2, 'member', $3, $4, now() + $5::interval) RETURNING id, token`,
    [BAND, email, more.status ?? 'pending', ADMIN, more.left ?? '5 days']);
const state = async (uid, token) => { const r = (await as(uid, `SELECT public.bw_invitation_state($1) AS s`, [token]))[0]; return r.s ?? r; };
const undecline = async (uid, token) => (await as(uid, `SELECT public.bw_undecline_invitation($1)`, [token]))[0].error ?? 'done';
const decline = async (token) => (await as(null, `SELECT public.bw_decline_invitation_by_token($1)`, [token]))[0].error ?? 'done';
const told = async (inv) => (await one(`SELECT count(*)::int AS n FROM notifications WHERE data ->> 'kind' = 'invite_declined' AND data ->> 'invitation_id' = $1`, [inv])).n;

const nina = await invite('nina@example.com');
const other = await invite('other@example.com');
const late = await invite('late@example.com', { left: '-1 day' });
const gone = await invite('gone@example.com', { status: 'expired', left: '-1 day' });

same((await state(null, nina.token)).state, 'pending', 'an open invite says it is open');
same(await state(null, id(99)), { state: 'gone' }, 'a token never given says nothing more');
same((await state(null, late.token)).state, 'expired', 'one past its day is expired, before the nightly job says so');
same((await state(null, gone.token)).state, 'expired', 'and after');

same(await decline(nina.token), 'done', 'declined from its link, signed out');
await decline(other.token);
same([await told(nina.id), await told(other.id)], [1, 1], 'the admin has a notice for each');
same(await state(null, nina.token), { state: 'declined', can_undo: true, band_name: 'Velvet Static' }, 'the link says it was declined and can be taken back');
same(await undecline(null, nina.token), 'done', 'taken back, signed out');
same((await as(null, `SELECT status FROM public.bw_preview_invitation($1)`, [nina.token]))[0]?.status, 'pending', 'the invite is open again');
same([await told(nina.id), await told(other.id)], [0, 1], 'its notice is gone, the other one stays');

for (let i = 0; i < 2; i++) { await decline(nina.token); await undecline(null, nina.token); }
await decline(nina.token);
same((await state(null, nina.token)).can_undo, false, 'after three times it says no more');
ok((await undecline(null, nina.token)).includes('invite_not_found'), 'and does no more');
await q(`UPDATE band_invitations SET status = 'pending' WHERE id = $1`, [nina.id]);

const joined = (await as(NINA, `SELECT public.bw_accept_invitation(p_token => $1)`, [nina.token]))[0];
ok(!joined.error, `accepted after all ${joined.error ?? ''}`);
same(await state(NINA, nina.token), { state: 'member', band_id: BAND, band_name: 'Velvet Static' }, 'the one who used it: the band to open');
same((await state(ADMIN, nina.token)).state, 'member', 'an admin of the band too');
same(await state(null, nina.token), { state: 'accepted', can_undo: false, band_name: 'Velvet Static' }, 'signed out: already used, no band to open, no address');
same((await state(STRANGER, nina.token)).state, 'accepted', 'somebody else, signed in: already used');
ok((await undecline(null, nina.token)).includes('invite_not_found'), 'a used one is not opened again');
await q(`UPDATE band_members SET is_active = false WHERE user_id = $1`, [NINA]);
same((await state(NINA, nina.token)).state, 'accepted', 'who has left the band is not in it');

await q(`UPDATE band_invitations SET expires_at = now() - interval '1 minute' WHERE id = $1`, [other.id]);
same((await state(null, other.token)).can_undo, false, 'past its day a no stays');
ok((await undecline(null, other.token)).includes('invite_not_found'), 'also when asked');
ok((await undecline(null, id(99))).includes('invite_not_found'), 'a wrong token does nothing');
await q(`DELETE FROM band_invitations WHERE id = $1`, [gone.id]);
same((await state(null, gone.token)).state, 'gone', 'one the band took away');

ok(!!(await as(ADMIN, `SELECT 1 FROM band_invitations`))[0].error, 'the table stays closed');
await db.exec(readFileSync(MIG, 'utf8'));
ok(true, 'twice, the same');
const rows = (await db.exec(readFileSync(`${REPO}/supabase/checks/348_invite_said_no.sql`, 'utf8'))).at(-1).rows;
ok(rows.length === 3 && rows.every((r) => r.ok === true), `the check is ok: ${JSON.stringify(rows)}`);
await db.exec(undoOf(MIG));
same(schemaDiff(before, await schemaOf(db)), [], 'the undo leaves nothing');

console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
