// Local check of migration 345: Bandleader for good in every band the owners are admins of, today's and later ones.
// Tables: supabase/tests/fixtures/billing_base.sql; the plans' migrations are loaded from the repository first.
// Failing first: with /dev/null as the migration the checks of the rule fail.
//
//   node supabase/tests/pglite-runner/run.mjs . owner_bands.pglite.mjs
//   node owner_bands.pglite.mjs <repo> <345>
//   node owner_bands.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/345_owner_bands_bandleader.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const day = (d) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);
// MINE: the owner is admin, a rehearsal before the launch. ASMEMBER: only a member. TEST, SANDBOX: test bands.
// PAID: someone pays for it. LATER: made after. OTHER: nobody of the list.
const [MINE, ASMEMBER, TEST, SANDBOX, PAID, LATER, OTHER, PLANTED] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [OWNER, FRIEND] = [10, 11].map(id);

async function fresh() {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  await db.exec(`CREATE TABLE auth.users (id uuid PRIMARY KEY, created_at timestamptz);
    ALTER TABLE public.bands ADD COLUMN created_by uuid;
    CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = auth.uid() AND COALESCE(is_active, true)) $$;`);
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '227_plans_sandbox_enforced',
    '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events', '244_billing_one_payment_one_plan', '280_founding_price_in_free_months', '311_ios_review_window', '313_early_accounts_free_months']) {
    await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  }
  const row = (b, name) => `('${b}', '${name}', now() - interval '40 days', '${FRIEND}')`;
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
      ('billing_sandbox', '{"band_ids": ["${SANDBOX}"], "user_ids": []}'),
      ('founding_rules', '{"launch_date": "${day(-2)}", "window_months": 3, "free_months": "all", "exclude_band_ids": ["${TEST}"]}');
    INSERT INTO public.profiles VALUES ('${OWNER}'), ('${FRIEND}');
    INSERT INTO auth.users VALUES ('${OWNER}', now() - interval '60 days'), ('${FRIEND}', now() - interval '60 days');
    INSERT INTO public.bands (id, name, created_at, created_by) VALUES ${[[MINE, 'mine'], [ASMEMBER, 'as member'], [TEST, 'test'], [SANDBOX, 'sandbox'], [PAID, 'paid'], [OTHER, 'other']].map(([b, n]) => row(b, n)).join(', ')};
    INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${MINE}', '${OWNER}', 'admin'), ('${ASMEMBER}', '${OWNER}', 'member'), ('${ASMEMBER}', '${FRIEND}', 'admin'),
      ('${TEST}', '${OWNER}', 'admin'), ('${SANDBOX}', '${OWNER}', 'admin'), ('${PAID}', '${OWNER}', 'admin'), ('${OTHER}', '${FRIEND}', 'admin');
    INSERT INTO public.events (band_id, created_at) VALUES ('${MINE}', now() - interval '45 days');
    INSERT INTO public.band_plans (band_id, plan, source, status) VALUES ('${PAID}', 'pro', 'google', 'active')`);
  const h = { db, applied: true };
  try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { h.applied = false; console.log('migration error:', e.message); }
  h.q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
  h.plan = async (b) => (await h.q1(`SELECT public.bw_band_effective_plan('${b}', now()) AS p`)).p;
  h.row = (b) => h.q1(`SELECT plan, source, grant_reason, grant_until FROM public.band_plans WHERE band_id = '${b}'`);
  h.list = () => db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('owner_bands', '{"user_ids": ["${OWNER}"]}')`);
  h.grant = async (ids = [MINE, ASMEMBER, TEST, SANDBOX, PAID]) => { const r = await h.q1(`SELECT public.bw_owner_bands_grant('{${ids.join(',')}}') AS r`); return r.r ?? r; };
  h.founding = async () => { const r = await h.q1('SELECT public.bw_founding_grant() AS r'); return r.r ?? r; };
  // Whoever writes: the person's own hand, or another admin's.
  h.as = async (u, sql) => { await db.exec(`SET request.jwt.claims = '${u ? JSON.stringify({ sub: u }) : ''}'`); await db.exec(sql); await db.exec("SET request.jwt.claims = ''"); };
  h.join = (b, u, role, by = u) => h.as(by, `INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${b}', '${u}', '${role}')`);
  return h;
}

{
  const h = await fresh();
  ok(h.applied, 'the migration applies');
  if (h.applied) await h.db.exec(readFileSync(MIG, 'utf8'));
  await h.db.exec(`INSERT INTO public.bands (id, name) VALUES ('${LATER}', 'later')`);
  await h.join(LATER, OWNER, 'admin');
  ok((await h.plan(LATER)) === 'free' && (await h.plan(MINE)) === 'free', 'no list: nothing is given');
  ok(/BW_OWNER_BANDS_MISSING/.test((await h.grant()).error ?? ''), 'no list: the grant says so');
}
for (const foundingFirst of [true, false]) {
  const h = await fresh();
  const when = foundingFirst ? 'after the founding grant' : 'before it';
  await h.list();
  if (foundingFirst) await h.founding();
  const g = await h.grant();
  if (!foundingFirst) await h.founding();
  await h.founding();
  const m = await h.row(MINE);
  ok(m.plan === 'bandleader' && m.source === 'grant' && m.grant_reason === 'partner' && m.grant_until === null, `${when}: their band has Bandleader with no end (got ${JSON.stringify([g, m])})`);
  ok((await h.q1(`SELECT reason FROM public.plan_founders WHERE band_id = '${MINE}'`)).reason === 'partner', `${when}: on the partners' list, nothing to buy`);
  ok((await h.plan(ASMEMBER)) === 'pro' && (await h.plan(OTHER)) === 'pro' && (await h.row(OTHER)).grant_reason === 'early_account', `${when}: where they only play, and the others' bands, the free months as for everyone`);
  ok((await h.plan(TEST)) === 'free' && (await h.row(SANDBOX)).plan !== 'bandleader', `${when}: not the test bands`);
  ok((await h.row(PAID)).source === 'google' && (await h.row(PAID)).plan === 'pro', `${when}: a plan being paid is not touched`);
  ok((await h.grant()).given?.length === 0, `${when}: run again, nothing changes`);
}
{
  const h = await fresh();
  await h.list();
  await h.founding();
  await h.grant();
  await h.db.exec(`INSERT INTO public.bands (id, name) VALUES ('${LATER}', 'later')`);
  await h.join(LATER, OWNER, 'admin');
  ok((await h.plan(LATER)) === 'bandleader' && (await h.row(LATER)).grant_until === null, 'a band made later: by itself');
  const promote = `UPDATE public.band_members SET role = 'admin', is_active = true WHERE band_id = '${ASMEMBER}' AND user_id = '${OWNER}'`;
  await h.as(FRIEND, promote);
  ok((await h.plan(ASMEMBER)) === 'pro', 'made admin by somebody else: nothing by itself');
  await h.as(OWNER, promote);
  ok((await h.plan(ASMEMBER)) === 'pro', 'the same row saved again by the owner: nothing changed, nothing given');
  await h.as(null, promote);
  ok((await h.grant([ASMEMBER])).given?.[0] === ASMEMBER && (await h.plan(ASMEMBER)) === 'bandleader', 'then by hand, with the band named');
  await h.db.exec(`UPDATE public.band_members SET role = 'member' WHERE band_id = '${ASMEMBER}' AND user_id = '${OWNER}'`);
  ok((await h.plan(ASMEMBER)) === 'bandleader', 'no longer an admin: the band keeps it');
  await h.join(OTHER, OWNER, 'member');
  ok((await h.plan(OTHER)) === 'pro', 'joining as a member gives nothing');
  // A stranger who knows the owner's id.
  await h.db.exec(`INSERT INTO public.bands (id, name) VALUES ('${PLANTED}', 'planted')`);
  await h.join(PLANTED, FRIEND, 'admin');
  await h.join(PLANTED, OWNER, 'admin', FRIEND);
  ok((await h.plan(PLANTED)) !== 'bandleader', 'a stranger writes the owner down as an admin: no Bandleader');
  await h.db.exec(`DELETE FROM public.band_members WHERE band_id = '${PLANTED}' AND user_id = '${OWNER}'`);
  await h.as(FRIEND, `INSERT INTO public.band_members (band_id, user_id, role, is_active) VALUES ('${PLANTED}', '${OWNER}', 'admin', false)`);
  await h.as(OWNER, `UPDATE public.band_members SET is_active = true WHERE band_id = '${PLANTED}' AND user_id = '${OWNER}'`);
  ok((await h.plan(PLANTED)) !== 'bandleader', 'nor when the owner accepts to be a member over an admin row left asleep there');
  ok(/BW_OWNER_BANDS_NONE/.test((await h.grant([])).error ?? '') && (await h.plan(PLANTED)) !== 'bandleader', 'the grant never looks for bands alone');
}
{
  const h = await fresh();
  await h.list();
  await h.db.exec(`INSERT INTO public.billing_accounts (id, payer_user_id, plan, status, provider, provider_subscription_id) VALUES ('${id(90)}', '${FRIEND}', 'pro', 'paused', 'google', 's1');
    UPDATE public.band_plans SET billing_account_id = '${id(90)}', status = 'paused' WHERE band_id = '${PAID}'`);
  await h.grant([PAID]);
  ok((await h.row(PAID)).source === 'google', 'a paused payment keeps its band: it can start again');
  await h.db.exec(`UPDATE public.billing_accounts SET status = 'ended'; UPDATE public.band_plans SET status = 'ended', plan = 'free' WHERE band_id = '${PAID}'`);
  ok((await h.grant([PAID])).given?.length === 1 && (await h.plan(PAID)) === 'bandleader', 'over for good: it gets the plan');
}
{
  const h = await fresh();
  await h.list();
  await h.db.exec(`UPDATE public.plan_settings SET value = value || '{"partner_band_ids": ["${MINE}"]}' WHERE key = 'founding_rules'`);
  ok(/BW_OWNER_BANDS_TWICE/.test((await h.grant()).error ?? ''), 'a band on both lists: refused before the two undo each other');
  await h.db.exec(`INSERT INTO public.bands (id, name) VALUES ('${PLANTED}', 'listed'); UPDATE public.plan_settings SET value = jsonb_set(value, '{partner_band_ids}', '["${PLANTED}"]') WHERE key = 'founding_rules'`);
  await h.join(PLANTED, OWNER, 'admin');
  ok((await h.row(PLANTED)).plan !== 'bandleader', 'a band on the partners\' list waits: the founding grant would undo it');
  await h.db.exec(`UPDATE public.plan_settings SET value = '{"user_ids": ["not an id"]}' WHERE key = 'owner_bands'`);
  await h.db.exec(`INSERT INTO public.bands (id, name) VALUES ('${LATER}', 'later')`);
  await h.join(LATER, OWNER, 'admin');
  ok((await h.q1(`SELECT count(*)::int AS n FROM public.band_members WHERE band_id = '${LATER}'`)).n === 1, 'a list written badly never stops a new member');
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
