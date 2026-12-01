// Local check of migration 204 (gig expenses with mileage, plan F2) without
// Docker: PGlite with transactions as 005 + 071 left it (admins only).
// Failing first: with /dev/null as the migration the distance columns are
// missing.
//
//   mkdir -p /tmp/pg204 && cd /tmp/pg204 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/gig_expenses_mileage.pglite.mjs . && node gig_expenses_mileage.pglite.mjs <repo>
//   node gig_expenses_mileage.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/204_gig_expenses_mileage.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, GIG] = [1, 2, 3, 4].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid NOT NULL, title varchar(255) NOT NULL,
  description text, amount decimal(12,2) NOT NULL, type varchar(20) NOT NULL CHECK (type IN ('income', 'expense')),
  category varchar(50), event_id uuid, quote_id uuid, date date NOT NULL DEFAULT CURRENT_DATE,
  created_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $f$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band_id AND user_id = auth.uid() AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE POLICY transactions_select_admin ON public.transactions FOR SELECT TO authenticated USING (public.bw_is_band_admin(band_id));
CREATE POLICY transactions_insert_admin ON public.transactions FOR INSERT TO authenticated WITH CHECK (public.bw_is_band_admin(band_id));
-- Column grants, as if transactions had moved to them: only the old columns.
GRANT SELECT (id, band_id, title, description, amount, type, category, event_id, quote_id, date, created_by, created_at, updated_at),
      INSERT (band_id, title, description, amount, type, category, event_id, quote_id, date, created_by)
  ON public.transactions TO authenticated;
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true);
`);

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'runs (twice)');

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const fails_ = async (user, q, params = []) => { try { await as(user, q, params); return null; } catch (e) { return e.message; } };

const ins = `INSERT INTO public.transactions (band_id, title, amount, type, category, event_id, distance, distance_unit, distance_rate)
             VALUES ($1, $2, $3, 'expense', $4, $5, $6, $7, $8) RETURNING id`;

// An admin adds 120 miles at 72.5¢ to the gig, and reads it back.
const mileage = await as(ADMIN, ins, [BAND, 'Mileage', 87, 'TRAVEL', GIG, 120, 'mi', 0.725]).catch((e) => ({ error: e.message }));
ok(!mileage.error, `an admin adds a mileage expense with distance, unit and rate${mileage.error ? `: ${mileage.error}` : ''}`);
const read = await as(ADMIN, 'SELECT distance::float AS d, distance_unit AS u, distance_rate::float AS r FROM public.transactions WHERE event_id = $1', [GIG]).catch((e) => ({ rows: [], error: e.message }));
ok(read.rows?.[0]?.d === 120 && read.rows?.[0]?.u === 'mi' && read.rows?.[0]?.r === 0.725, 'and reads the new columns (column grant)');

// A plain expense needs none of them.
const plain = await fails_(ADMIN, ins, [BAND, 'Van rental', 180, 'RENTAL', GIG, null, null, null]);
ok(!plain, `a plain expense leaves them empty${plain ? `: ${plain}` : ''}`);

// The shape: all three or none, a known unit, sane numbers.
for (const [d, u, r, why] of [
  [120, null, 0.725, 'a distance without a unit'],
  [120, 'yd', 0.725, 'an unknown unit'],
  [0, 'mi', 0.725, 'zero miles'],
  [120, 'mi', 25, 'a rate of $25 a mile'],
  [null, null, 0.725, 'a rate without a distance'],
]) ok(!!(await fails_(ADMIN, ins, [BAND, 'x', 1, 'TRAVEL', GIG, d, u, r])), `refuses ${why}`);

// A member still sees no ledger (071), new columns included.
const member = await as(MEMBER, 'SELECT count(*)::int AS n FROM public.transactions');
ok(member.rows[0].n === 0, 'a member reads no expenses');

// Nothing to anon.
const anon = await db.query(`SELECT has_column_privilege('anon', 'public.transactions', 'distance', 'SELECT') AS a`);
ok(anon.rows[0].a === false, 'anon has no grant on the new columns');

const idx = await db.query(`SELECT 1 FROM pg_indexes WHERE indexname = 'transactions_event_id_idx'`);
ok(idx.rows.length === 1, 'index on event_id');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
