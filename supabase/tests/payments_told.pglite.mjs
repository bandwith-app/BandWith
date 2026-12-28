// Local check of migration 347: who pays always knows where they stand, nobody pays twice, a payment that goes wrong is told.
// Tables: supabase/tests/fixtures/billing_base.sql; the plans' migrations are loaded from the repository first.
// Failing first: with /dev/null as the migration the checks of the new rules fail.
//
//   node supabase/tests/pglite-runner/run.mjs . payments_told.pglite.mjs
//   node payments_told.pglite.mjs <repo> <347>
//   node payments_told.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/347_payments_told.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const iso = (d) => new Date(Date.now() + d * 86400e3).toISOString();
const near = (v, d) => v != null && Math.abs(new Date(v).getTime() - (Date.now() + d * 86400e3)) < 3600e3;
const [A, B] = [1, 2].map(id);
const [PAT, SAM, KIM] = [10, 11, 12].map(id);
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

async function fresh() {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  await db.exec(`CREATE ROLE service_role; CREATE TABLE auth.users (id uuid PRIMARY KEY, created_at timestamptz);
    ALTER TABLE public.bands ADD COLUMN created_by uuid;
    ALTER TABLE public.profiles ADD COLUMN preferred_language text;
    CREATE TABLE public.notifications (id uuid DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text, body text, data jsonb);
    CREATE FUNCTION public.bw_band_time_zone(p uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'America/New_York' $$;
    CREATE TABLE public.sent (type text, data jsonb);
    CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.sent VALUES (p_type, p_data) $$;
    CREATE FUNCTION public.is_user_band_admin(p_user uuid, p_band uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.bw_is_band_admin(p_band, p_user) $$;
    CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = auth.uid() AND COALESCE(is_active, true)) $$;`);
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '227_plans_sandbox_enforced',
    '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events', '244_billing_one_payment_one_plan', '280_founding_price_in_free_months',
    '311_ios_review_window', '313_early_accounts_free_months', '315_store_restart_band']) {
    await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  }
  // 217's rule of what counts as a client event, without the rest of that migration.
  await db.exec(`ALTER TABLE public.events ADD COLUMN IF NOT EXISTS quote_id uuid;
    CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, event_id uuid);
    CREATE TABLE public.contracts (id uuid PRIMARY KEY, band_id uuid, event_id uuid, type text, sent_at timestamptz);
    CREATE TABLE public.quote_links (quote_id uuid, band_id uuid, sent_at timestamptz);
    CREATE TABLE public.quote_link_retired (quote_id uuid, band_id uuid, sent_at timestamptz);`);
  const rule = readFileSync(`${REPO}/supabase/migrations/217_plans_client_events_month.sql`, 'utf8');
  for (const fn of ['bw_client_engagement_of_quote', 'bw_client_sends', 'bw_client_engagement_sent']) {
    await db.exec(rule.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\([\\s\\S]*?\\n\\$function\\$;`))[0]);
  }
  // The texts of 164, without the rest of that migration.
  const text = readFileSync(`${REPO}/supabase/migrations/164_plan_grants.sql`, 'utf8').match(/CREATE OR REPLACE FUNCTION public\.bw_plan_ending_text[\s\S]*?\n\$\$;/)[0];
  await db.exec(text);
  // 325's line in the offer.
  await db.exec(`DO $$ BEGIN EXECUTE replace(pg_get_functiondef('public.bw_checkout_offer(uuid,text)'::regprocedure), 'public.bw_is_band_admin(p_band_id, v_uid)', 'public.is_user_band_admin(v_uid, p_band_id)'); END $$`);
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
      ('billing_products', '{"pro_m":{"plan":"pro","period":"month","paddle_price_id":"pri_pro"},"lead_m":{"plan":"bandleader","period":"month","paddle_price_id":"pri_lead"}}');
    INSERT INTO public.platform_switches VALUES ('plans_checkout', true), ('plans_enforced', true);
    INSERT INTO public.profiles VALUES ('${PAT}'), ('${SAM}'), ('${KIM}');
    INSERT INTO auth.users SELECT id, now() - interval '60 days' FROM public.profiles;
    INSERT INTO public.bands (id, name, created_at) VALUES ('${A}', 'Night Shift', now() - interval '90 days'), ('${B}', 'Side Project', now() - interval '80 days');
    INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${A}', '${PAT}', 'admin'), ('${A}', '${SAM}', 'admin'), ('${A}', '${KIM}', 'member'), ('${B}', '${PAT}', 'admin');`);
  const h = { db, applied: true, n: 0 };
  h.before = async (sql) => db.exec(sql);
  h.migrate = async () => { try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { h.applied = false; console.log('migration error:', e.message); await db.exec('ROLLBACK'); } return h; };
  h.q = async (sql) => { try { return (await db.query(sql)).rows; } catch (e) { return [{ error: e.message }]; } };
  h.q1 = async (sql) => (await h.q(sql))[0] ?? {};
  h.as = async (u, sql, ua = '') => {
    await db.exec(`SET request.jwt.claims = '${JSON.stringify({ sub: u })}'; SET request.headers = '${JSON.stringify({ 'user-agent': ua })}'`);
    const r = await h.q1(sql);
    await db.exec("SET request.jwt.claims = ''; SET request.headers = ''");
    return r;
  };
  h.ent = async (u, b = A) => (await h.as(u, `SELECT public.bw_band_entitlements('${b}') AS r`)).r ?? {};
  h.offer = async (u, plan = 'pro', b = A, ua = '') => (await h.as(u, `SELECT public.bw_checkout_offer('${b}', '${plan}') AS r`, ua)).r ?? {};
  h.mine = async (u) => { const r = await h.as(u, 'SELECT public.bw_my_subscriptions() AS r'); return r.r ?? [r]; };
  h.apply = async (e, provider = 'paddle', sandbox = false) => {
    const ev = { event_id: `e${++h.n}`, type: 'subscription.updated', occurred_at: iso(0), kind: 'subscription', subscription_id: 's1', customer_id: `c-${e.payer_user_id ?? PAT}`, payer_user_id: PAT, band_id: A,
      price_id: 'pri_pro', status: 'active', period_end: iso(30), cancel_at: null, ...e };
    if (provider !== 'paddle') ev.sku ??= 'pro_m';
    return (await h.q1(`SELECT public.bw_billing_apply('${provider}', '${JSON.stringify(ev)}'::jsonb, ${sandbox}) AS r`)).r;
  };
  h.sent = (b, p, u = PAT) => h.as(u, `SELECT public.bw_payment_sent('${b}', '${p}')`);
  h.alerts = () => h.q1('SELECT public.bw_billing_alerts() AS n');
  return h;
}
const start = async () => (await fresh()).migrate();

{
  const h = await start();
  ok(h.applied, 'the migration applies');
  if (h.applied) await h.db.exec(readFileSync(MIG, 'utf8'));
  ok((await h.ent(SAM)).plan === 'free' && (await h.ent(PAT)).billing == null, 'nobody pays: nothing about a payment');
  ok((await h.offer(PAT)).ok === true, 'and Pro can be bought');
  await h.apply({});
  const pat = await h.ent(PAT);
  ok(pat.billing?.state === 'active' && pat.billing.source === 'paddle' && near(pat.billing.renews_at, 30) && pat.billing.holds === true, 'the payer: active, bought on the web, the day it renews');
  ok((await h.ent(SAM)).billing == null && (await h.ent(SAM)).source === 'paddle' && (await h.ent(KIM)).source == null, 'the others: what they saw before');
  await h.db.exec(`UPDATE public.band_members SET role = 'member' WHERE user_id = '${PAT}' AND band_id = '${A}'`);
  const m = await h.ent(PAT);
  ok(m.source === 'paddle' && m.status === 'active' && m.is_payer === true && m.is_admin === false && m.billing?.state === 'active', 'no longer an admin: the payer still sees all of it');
  await h.db.exec(`DELETE FROM public.band_members WHERE user_id = '${PAT}' AND band_id = '${A}'`);
  const mine = await h.mine(PAT);
  ok(mine.length === 1 && mine[0].state === 'active' && mine[0].bands?.[0]?.name === 'Night Shift' && mine[0].bands[0].member === false, 'out of the band: still in their own list');
  ok((await h.mine(SAM)).length === 0, 'nobody else’s list');
}
{
  const h = await start();
  await h.apply({ cancel_at: iso(12), period_end: iso(12) });
  const b = (await h.ent(PAT)).billing;
  ok(b?.state === 'cancelled' && near(b.until, 12) && b.renews_at == null, 'cancelled: until which day');
}
{
  const h = await start();
  await h.apply({ occurred_at: iso(-40), period_end: iso(-3) });
  await h.apply({ occurred_at: iso(-3), status: 'past_due', period_end: iso(27) });
  const b = (await h.ent(PAT)).billing;
  ok(b?.state === 'card_refused' && near(b.until, 4), `a refused card: Pro to the last day of grace (got ${JSON.stringify(b)})`);
  ok((await h.ent(PAT)).plan === 'pro' && (await h.ent(SAM)).billing == null, 'the plan is still on, and only the payer knows of the card');
  ok((await h.offer(PAT)).reason === 'payment_failed', 'the payer: the card, not a new subscription');
  ok((await h.offer(PAT, 'bandleader')).reason === 'payment_failed', 'nor a Bandleader on top');
  ok((await h.offer(SAM)).reason === 'payment_failed_other', 'the other admin: told whose it is');
  await h.db.exec(`UPDATE public.band_plans SET past_due_since = now() - interval '9 days'`);
  const o = await h.ent(PAT);
  ok(o.plan === 'free' && o.billing?.state === 'unpaid' && near(o.billing.until, -2), 'after the grace: Free, and the payment is still the one to fix');
  ok((await h.offer(PAT)).reason === 'payment_failed', 'and still no second subscription');
  await h.db.exec(`UPDATE public.band_members SET role = 'member' WHERE user_id = '${PAT}' AND band_id = '${A}'`);
  ok((await h.offer(SAM)).ok === true, 'the payer doesn’t run the band any more: the other admin can pay');
  await h.db.exec(`UPDATE public.band_members SET role = 'admin' WHERE user_id = '${PAT}' AND band_id = '${A}'`);
  await h.apply({ status: 'active', occurred_at: iso(0.01) });
  ok((await h.ent(PAT)).plan === 'pro' && (await h.ent(PAT)).billing?.state === 'active', 'the card works again: the same subscription is back');
  await h.apply({ status: 'past_due', occurred_at: iso(0.02) });
  await h.apply({ status: 'canceled', occurred_at: iso(0.03), cancel_at: iso(0) });
  ok((await h.ent(PAT)).billing == null && (await h.offer(PAT)).ok === true, 'given up by the provider: free to buy again');
}
{
  // Our own backstop closed it while the card was refused.
  const h = await start();
  await h.apply({ occurred_at: iso(-40), period_end: iso(-10) });
  await h.apply({ occurred_at: iso(-10), status: 'past_due', period_end: iso(-10) });
  await h.q('SELECT public.bw_billing_reconcile()');
  ok((await h.q1('SELECT status FROM public.billing_accounts')).status === 'ended' && (await h.offer(PAT)).reason === 'payment_failed', 'ended by the backstop: the web may still charge the card');
  await h.db.exec(`UPDATE public.billing_events SET occurred_at = now() - interval '61 days'`);
  ok((await h.offer(PAT)).ok === true, 'after 60 days it is over');
}
{
  const h = await start();
  await h.apply({ type: 'INITIAL_PURCHASE' }, 'apple');
  await h.apply({ type: 'EXPIRATION', status: 'ended', end_reason: 'BILLING_ERROR', occurred_at: iso(0.01) }, 'apple');
  ok((await h.ent(PAT)).billing?.state === 'unpaid', 'the App Store gave up for now: the payment method is what to fix');
  const g = await start();
  await g.apply({ type: 'INITIAL_PURCHASE' }, 'apple');
  await g.apply({ type: 'EXPIRATION', status: 'ended', end_reason: 'UNSUBSCRIBE', occurred_at: iso(0.01) }, 'apple');
  ok((await g.ent(PAT)).billing == null && (await g.offer(PAT)).ok === true, 'one the payer ended is over');
  const p = await start();
  await p.apply({ type: 'INITIAL_PURCHASE' }, 'google');
  await p.apply({ type: 'EXPIRATION', status: 'paused', occurred_at: iso(0.01) }, 'google');
  ok((await p.offer(PAT)).reason === 'paused', 'paused at the store: it comes back, no second one');
}
{
  const h = await start();
  await h.sent(A, 'pro');
  ok((await h.offer(PAT)).reason === 'payment_arriving' && (await h.offer(SAM)).reason === 'payment_arriving', 'just paid: no buying again, for any admin of the band');
  ok((await h.offer(PAT, 'pro', B)).ok === true, 'another band is another matter');
  ok((await h.offer(PAT, 'bandleader')).reason === 'payment_arriving', 'a Bandleader waits too');
  ok(/42501|Only band admins/.test((await h.sent(A, 'pro', KIM)).error ?? ''), 'a member can’t say it');
  await h.alerts();
  ok((await h.q('SELECT * FROM public.sent')).length === 0, 'the first minutes: nothing to tell');
  await h.db.exec(`UPDATE public.payment_waits SET created_at = now() - interval '20 minutes'`);
  await h.sent(A, 'pro');
  ok((await h.q1(`SELECT created_at < now() - interval '19 minutes' AS old FROM public.payment_waits`)).old === true, 'said twice: the time of the first');
  await h.alerts();
  const al = await h.q1('SELECT items FROM public.billing_alerts');
  ok(al.items?.[0]?.what === 'not_arrived' && al.items[0].band_id === A && al.items[0].payer_id === PAT, 'not here after 15 minutes: told');
  await h.apply({});
  ok((await h.offer(PAT)).reason === 'already_paid' && (await h.ent(PAT)).billing?.state === 'active', 'it arrives: the plan is on');
  await h.alerts();
  ok((await h.q1('SELECT settled_at FROM public.payment_waits')).settled_at != null, 'and the wait is over');
  const g = await start();
  await g.sent(A, 'pro');
  await g.db.exec(`UPDATE public.payment_waits SET created_at = now() - interval '25 hours'`);
  ok((await g.offer(PAT)).ok === true, 'a day later it doesn’t hold any more');
}
{
  const h = await start();
  await h.apply({ type: 'INITIAL_PURCHASE' }, 'apple');
  ok((await h.offer(PAT, 'bandleader')).reason === 'pro_running', 'an App Store Pro and Bandleader on the web: it would be a second subscription');
  ok((await h.offer(PAT, 'bandleader', A, IOS)).reason == null, 'in the iPhone app the store upgrades it');
}
{
  const h = await fresh();
  await h.apply({ band_id: null }); // no_band: from before
  await h.migrate();
  const n0 = await h.alerts();
  ok(n0.n === 0 && (await h.q('SELECT * FROM public.sent')).length === 0, 'what was there before counts as told');
  await h.apply({ band_id: null, subscription_id: 's2' });
  await h.apply({ price_id: 'pri_unknown', subscription_id: 's3' });
  await h.apply({ band_id: null, subscription_id: 's4' }, 'apple', true);
  await h.apply({ subscription_id: 's5', occurred_at: iso(-1) });
  await h.apply({ subscription_id: 's5', occurred_at: iso(-2) }); // stale
  await h.alerts();
  const a = await h.q('SELECT * FROM public.billing_alerts');
  ok(a.length === 1 && a[0].items.length === 3 && a[0].items.map((i) => i.error).join() === 'no_band,unknown_price,no_band' && a[0].items[2].sandbox === true, `one email with the three problems, the stale one left out (got ${JSON.stringify(a.map((x) => x.items))})`);
  const s = await h.q('SELECT * FROM public.sent');
  ok(s.length === 1 && s[0].type === 'billing_alert' && s[0].data.alertId === a[0]?.id, 'it goes the way the emails go');
  await h.alerts();
  ok((await h.q('SELECT * FROM public.sent')).length === 1 && (await h.q('SELECT * FROM public.billing_alerts')).length === 1, 'the next run: nothing twice');
  await h.db.exec(`UPDATE public.billing_alerts SET email_tried_at = now() - interval '5 minutes'`);
  await h.alerts();
  ok((await h.q('SELECT * FROM public.sent')).length === 2, 'not gone out: tried again, the same one');
  await h.db.exec(`UPDATE public.billing_alerts SET emailed_at = now(), email_tried_at = now() - interval '1 hour'`);
  await h.alerts();
  ok((await h.q('SELECT * FROM public.sent')).length === 2, 'gone out: never again');
  await h.q('SELECT public.bw_billing_alerts_nightly()');
  const nn = await h.q1(`SELECT items FROM public.billing_alerts WHERE kind = 'nightly'`);
  ok(nn.items?.length === 2, 'the evening: what is still open, without the test purchase');
  await h.q('SELECT public.bw_billing_alerts_nightly()');
  ok((await h.q(`SELECT 1 FROM public.billing_alerts WHERE kind = 'nightly'`)).length === 1, 'one an evening');
  await h.q(`SELECT public.bw_billing_settle('paddle', event_id, 'done') FROM public.billing_events WHERE error IN ('no_band', 'unknown_price') AND NOT sandbox`);
  await h.db.exec(`DELETE FROM public.billing_alerts`);
  await h.q('SELECT public.bw_billing_alerts_nightly()');
  ok((await h.q('SELECT 1 FROM public.billing_alerts')).length === 0, 'dealt with: a quiet evening');
  for (let i = 0; i < 2; i++) await h.q(`SELECT public.bw_billing_trouble('paddle-webhook 401')`);
  await h.alerts();
  ok((await h.q('SELECT 1 FROM public.billing_alerts')).length === 0, 'two refused calls: the internet');
  await h.q(`SELECT public.bw_billing_trouble('paddle-webhook 401')`);
  await h.alerts(); await h.q(`SELECT public.bw_billing_trouble('paddle-webhook 401')`); await h.alerts();
  const t = await h.q('SELECT items FROM public.billing_alerts');
  ok(t.length === 1 && t[0].items[0].what === 'trouble' && t[0].items[0].n === 3, 'three: told, once that day');
  ok((await h.q(`SELECT 1 FROM cron.job WHERE jobname LIKE 'bw-billing-alerts%'`)).length === 2, 'the two jobs are there');
}
{
  const h = await start();
  const end = (await h.q1(`SELECT ((now() AT TIME ZONE 'America/New_York')::date + 7)::text AS d`)).d;
  const day = iso(-85).slice(0, 10);
  await h.db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('founding_rules', '{"launch_date": "${day}", "window_months": 3, "free_months": "all"}');
    INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until) VALUES
      ('${A}', 'pro', 'grant', 'active', 'founding', ('${end} 12:00'::timestamp AT TIME ZONE 'America/New_York')), ('${B}', 'pro', 'grant', 'active', 'early_account', ('${end} 12:00'::timestamp AT TIME ZONE 'America/New_York'));
    INSERT INTO public.plan_founders (band_id, reason, window_until) VALUES ('${A}', 'founding', ('${end} 12:00'::timestamp AT TIME ZONE 'America/New_York'))`);
  await h.q('SELECT public.bw_plan_ending_notices()');
  const n = await h.q('SELECT band_id, body FROM public.notifications ORDER BY band_id');
  const open = (await h.q1(`SELECT public.bw_founding_grant_open('founding', '${A}', now()) AS o`)).o;
  const a = n.find((x) => x.band_id === A)?.body ?? ''; const b = n.find((x) => x.band_id === B)?.body ?? '';
  ok(open === true && /founding price/.test(a), `a founding band is told what it can keep (got ${JSON.stringify([open, a])})`);
  ok(/offered by BandWith/.test(b) && !/founding/.test(b), 'another band: as before');
  ok(/[A-Z][a-z]{2} \d{1,2}, \d{4}/.test(b), `the date the American way (got ${b})`);
}
{
  // Would this send be a new client event of the month? By the rule that counts it (217).
  const h = await fresh();
  const [G, G2] = [50, 51].map(id); const [Q, Q2, Q3] = [60, 61, 62].map(id); const [C, C2, R] = [70, 71, 72].map(id);
  await h.migrate();
  await h.db.exec(`INSERT INTO public.events (id, band_id) VALUES ('${G}', '${A}'), ('${G2}', '${A}');
    INSERT INTO public.quotes VALUES ('${Q}', '${A}', '${G}'), ('${Q2}', '${A}', '${G}'), ('${Q3}', '${A}', NULL);
    INSERT INTO public.contracts (id, band_id, event_id, type) VALUES ('${C}', '${A}', '${G}', 'contract'), ('${C2}', '${A}', '${G2}', 'contract'), ('${R}', '${A}', '${G2}', 'rider')`);
  const counts = async (q, c, u = PAT, e = null) => (await h.as(u, `SELECT public.bw_send_counts(${[q, c, e].map((v) => (v ? `'${v}'` : 'NULL')).join()}) AS r`)).r;
  ok((await counts(Q)) === true && (await counts(Q3)) === true && (await counts(null, C)) === true, 'the first quote or contract of a gig would count');
  await h.db.exec(`INSERT INTO public.quote_links VALUES ('${Q}', '${A}', now() - interval '40 days')`);
  ok((await counts(Q)) === false && (await counts(Q2)) === false && (await counts(null, C)) === false, 'its gig reached the client before, last month too: no more');
  ok((await counts(null, C2)) === true && (await counts(null, R)) === null, 'another gig counts; a rider never does');
  ok((await counts(null, null, PAT, G)) === false && (await counts(null, null, PAT, G2)) === true, 'a quote not saved yet: by its gig');
  ok((await counts(Q3, null, KIM)) === null && (await counts(Q3, null, id(99))) === null, 'admins only');
}
if (MIG !== '/dev/null') {
  const h = await fresh();
  const FNS = ['bw_band_entitlements(uuid)', 'bw_checkout_offer(uuid,text)', 'bw_plan_ending_notices()', 'bw_plan_ending_text(text,text,text,date)'];
  const defs = async () => JSON.stringify(await h.q(`SELECT pg_get_functiondef(f::regprocedure) AS d FROM unnest(ARRAY[${FNS.map((f) => `'public.${f}'`).join(',')}]) f`));
  const was = await defs();
  await h.migrate();
  const undo = readFileSync(MIG, 'utf8').split('-- @undo\n')[1].split('-- @end')[0].replace(/^-- ?/gm, '');
  await h.db.exec(undo); await h.db.exec(undo);
  ok((await defs()) === was && (await h.q("SELECT 1 FROM pg_proc WHERE proname LIKE 'bw_billing_alert%' OR proname = 'bw_payment_sent'")).length === 0, 'the undo leaves the functions as they were, also twice');
  await h.migrate();
  ok(h.applied && (await h.ent(PAT)).plan === 'free', 'and it goes on again');
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
