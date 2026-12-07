// Local check of migration 227 (paid plans): a band on the billing_sandbox
// list (224) reads the plans as enforced, so App Store review finds
// Bandleader and sees Pro after buying it on its review bands. Every other
// band follows the plans_enforced switch, as in 160.
// bw_band_entitlements (160) and bw_billing_sandbox (224) are taken from the
// repository first, over tables reduced to the columns they read.
// Failing first: with /dev/null as the migration the 160 answer stays.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_sandbox_enforced.pglite.mjs
//   node plans_sandbox_enforced.pglite.mjs <repo>
//   node plans_sandbox_enforced.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/227_plans_sandbox_enforced.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
// Bands: R1, R2 (the review account's two bands, both listed), O (Olga's band, not listed).
const [R1, R2, O] = [1, 2, 3].map(id);
const [REVIEW, OLGA, NOBODY] = [10, 11, 12].map(id);

const fn = (file, name) => {
  const src = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const m = src.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$function\\$;`));
  if (!m) throw new Error(`${name} not found in ${file}`);
  return m[0];
};

const SCHEMA = `
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.plan_limits (plan text NOT NULL, key text NOT NULL, value integer, PRIMARY KEY (plan, key));
CREATE TABLE public.plan_settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE public.billing_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payer_user_id uuid);
CREATE TABLE public.band_plans (band_id uuid PRIMARY KEY, billing_account_id uuid, plan text NOT NULL, source text NOT NULL,
  status text NOT NULL, trial_ends_at timestamptz, grant_until timestamptz);
CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = auth.uid() AND COALESCE(is_active, true)) $$;
CREATE FUNCTION public.bw_is_band_admin(p uuid, u uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = u AND role = 'admin' AND COALESCE(is_active, true)) $$;
CREATE FUNCTION public.bw_band_effective_plan(p uuid, t timestamptz) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT plan FROM public.band_plans WHERE band_id = p AND status = 'active'), 'free') $$;
CREATE FUNCTION public.bw_band_plan_usage(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(fn('224_plans_billing.sql', 'bw_billing_sandbox'));
await db.exec(fn('160_paid_plans.sql', 'bw_band_entitlements'));
await db.exec(`
GRANT EXECUTE ON FUNCTION public.bw_band_entitlements(uuid) TO authenticated;
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${R1}', '${REVIEW}', 'admin'), ('${R2}', '${REVIEW}', 'admin'), ('${O}', '${OLGA}', 'admin');
INSERT INTO public.platform_switches VALUES ('plans_enforced', false);
INSERT INTO public.plan_limits VALUES ('free', 'admins', 1), ('pro', 'admins', NULL);
INSERT INTO public.plan_settings VALUES
  ('launch_notice', '{"date": "soon"}'),
  ('billing_sandbox', '{"band_ids": ["${R1}", "${R2}"], "user_ids": ["${REVIEW}"]}');
INSERT INTO public.billing_accounts (id, payer_user_id) VALUES ('${id(50)}', '${REVIEW}');
INSERT INTO public.band_plans (band_id, billing_account_id, plan, source, status) VALUES ('${R1}', '${id(50)}', 'pro', 'apple', 'active');
`);

let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies');

const ent = async (uid, band) => {
  await db.exec(`SELECT set_config('request.jwt.claims', '${JSON.stringify({ sub: uid })}', false)`);
  try { return (await db.query(`SELECT public.bw_band_entitlements('${band}') AS e`)).rows[0].e; } catch (e) { return { error: e.message }; }
};

// 1. Plans off. A listed band reads them as on: its paid plan, no beta notice.
const r1 = await ent(REVIEW, R1);
ok(r1?.enforced === true, `a sandbox band reads the plans as enforced (got ${JSON.stringify(r1?.enforced)})`);
ok(r1?.plan === 'pro' && r1?.source === 'apple' && r1?.is_payer === true, 'and its paid plan, as before');
ok(r1?.notice === null, 'no "free during the beta" notice on a sandbox band');
ok(r1?.limits?.admins === null, "the paid plan's limits");
const r2 = await ent(REVIEW, R2);
ok(r2?.enforced === true && r2?.plan === 'free', 'the second sandbox band too, on Free');
ok(r2?.limits?.admins === 1, "with Free's limits");

// 2. Everyone else is unchanged while the switch is off.
const o1 = await ent(OLGA, O);
ok(o1?.enforced === false, `a band not on the list stays in the beta (got ${JSON.stringify(o1?.enforced)})`);
ok(o1?.notice?.date === 'soon', 'with the beta notice for its admin');

// 3. The switch on: every band is enforced, as before.
await db.exec(`UPDATE public.platform_switches SET enabled = true WHERE key = 'plans_enforced'`);
ok((await ent(OLGA, O))?.enforced === true, 'switch on: every band enforced');
await db.exec(`UPDATE public.platform_switches SET enabled = false WHERE key = 'plans_enforced'`);

// 4. A broken or missing list puts nobody in the sandbox.
await db.exec(`UPDATE public.plan_settings SET value = '{"band_ids": ["not-a-uuid"]}' WHERE key = 'billing_sandbox'`);
ok((await ent(REVIEW, R1))?.enforced === false, 'a malformed list: the switch alone decides');
await db.exec(`DELETE FROM public.plan_settings WHERE key = 'billing_sandbox'`);
ok((await ent(REVIEW, R1))?.enforced === false, 'no list: the switch alone decides');

// 5. Not a member: nothing, as before.
ok((await ent(NOBODY, R1)) === null, 'not a member: nothing');

// 6. Privileges unchanged.
const priv = (await db.query(`SELECT
  has_function_privilege('authenticated', 'public.bw_band_entitlements(uuid)', 'EXECUTE') AS auth,
  has_function_privilege('anon', 'public.bw_band_entitlements(uuid)', 'EXECUTE') AS anon`)).rows[0];
ok(priv.auth === true && priv.anon === false, 'signed-in people only');

console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
process.exit(fails ? 1 : 0);
