// Local check of migration 347: who pays always knows where they stand, nobody pays twice, a payment that goes wrong is told.
// Tables: supabase/tests/fixtures/billing_base.sql; the plans' migrations are loaded from the repository first.
// Failing first: with /dev/null as the migration the checks of the new rules fail.
//
//   node supabase/tests/pglite-runner/run.mjs . payments_told.pglite.mjs
//   node payments_told.pglite.mjs <repo> <347>
//   node payments_told.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const REPO = process.argv[2];
const { revenueCatEvent } = await import(pathToFileURL(`${REPO}/supabase/functions/_shared/billing.ts`).href);
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/347_payments_told.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const iso = (d) => new Date(Date.now() + d * 86400e3).toISOString();
const near = (v, d) => v != null && Math.abs(new Date(v).getTime() - (Date.now() + d * 86400e3)) < 3600e3;
const [A, B] = [1, 2].map(id);
const [PAT, SAM, KIM] = [10, 11, 12].map(id);
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';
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
    await db.exec(`SET request.jwt.claims = '${JSON.stringify({ sub: u })}'; SET request.headers = '${JSON.stringify({ 'user-agent': ua, ...(ua === ANDROID ? { origin: 'https://localhost' } : {}) })}'`);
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
  // A webhook as RevenueCat really sends it, through the function's own code.
  h.rc = async (e, store = 'APP_STORE') => {
    const ev = revenueCatEvent({ event: { id: `r${++h.n}`, event_timestamp_ms: Date.now() + h.n * 1000, app_user_id: PAT, original_app_user_id: PAT, original_transaction_id: `t-${store}`,
      product_id: 'pro_m', store, environment: 'PRODUCTION', expiration_at_ms: Date.now() + 30 * 86400e3, subscriber_attributes: { band_id: { value: A } }, ...e } });
    return (await h.q1(`SELECT public.bw_billing_apply('${store === 'APP_STORE' ? 'apple' : 'google'}', '${JSON.stringify(ev.event ?? ev)}'::jsonb, false) AS r`)).r;
  };
  h.errors = async () => (await h.q('SELECT error FROM public.billing_events WHERE error IS NOT NULL ORDER BY received_at, occurred_at')).map((e) => e.error);
  h.nightly = async () => { await h.db.exec(`DELETE FROM public.billing_alerts WHERE kind = 'nightly'`); await h.q('SELECT public.bw_billing_alerts_nightly()'); return (await h.q1(`SELECT items FROM public.billing_alerts WHERE kind = 'nightly'`)).items ?? []; };
  h.proved = (b, p, u = PAT) => h.q(`SELECT public.bw_payment_proved('${u}', '${b}', '${p}')`);
  // The clock: every date a day back.
  h.day = async (n = 1) => {
    await h.q(`UPDATE public.billing_accounts SET past_due_since = past_due_since - interval '${n} days', grace_until = grace_until - interval '${n} days', refunded_until = refunded_until - interval '${n} days'`);
    await h.db.exec(`UPDATE public.billing_accounts SET last_event_at = last_event_at - interval '${n} days', updated_at = updated_at - interval '${n} days',
        created_at = created_at - interval '${n} days', current_period_end = current_period_end - interval '${n} days', cancel_at = cancel_at - interval '${n} days';
      UPDATE public.band_plans SET past_due_since = past_due_since - interval '${n} days';
      UPDATE public.billing_events SET occurred_at = occurred_at - interval '${n} days', received_at = received_at - interval '${n} days';`);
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
  await p.rc({ type: 'INITIAL_PURCHASE' }, 'PLAY_STORE');
  await p.rc({ type: 'SUBSCRIPTION_PAUSED', auto_resume_at_ms: Date.now() + 60 * 86400e3 }, 'PLAY_STORE');
  ok((await p.ent(PAT)).plan === 'pro', 'a pause put on the calendar: Pro until the period ends');
  await p.rc({ type: 'EXPIRATION', expiration_reason: 'SUBSCRIPTION_PAUSED', expiration_at_ms: Date.now() }, 'PLAY_STORE');
  ok((await p.q1('SELECT status FROM public.billing_accounts')).status === 'ended' && (await p.ent(PAT)).billing?.state === 'paused' && (await p.offer(PAT)).reason === 'paused', 'paused at Google Play: it comes back, no second one');
  ok((await p.mine(PAT))[0]?.state === 'paused', 'and it is in the payer’s list');
  await p.day(90);
  ok((await p.offer(PAT)).reason === 'paused', 'a three month pause: still theirs');
  await p.day(6);
  ok((await p.offer(PAT)).ok === true, 'after 95 days it is over');
}
{
  const h = await start();
  await h.sent(A, 'pro');
  ok((await h.offer(PAT)).reason === 'payment_arriving' && (await h.offer(SAM)).ok === true, 'just paid: no buying again for who says it; a word alone stops nobody else');
  await h.proved(A, 'pro');
  ok((await h.offer(SAM)).reason === 'payment_arriving', 'Paddle confirms it: nor for the other admins');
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
  // H1: one failed payment, one first day, with the daily job running.
  for (const [name, period] of [['monthly', 30], ['yearly', 365]]) {
    const h = await start();
    await h.apply({ occurred_at: iso(-period), period_end: iso(0) });
    await h.apply({ status: 'past_due', period_end: iso(period) });
    let pro = 0; let days = 0; const until = new Set();
    const first = Date.parse((await h.ent(PAT)).billing?.until);
    for (let d = 1; d <= 29; d++) {
      await h.day();
      await h.q('SELECT public.bw_billing_reconcile()');
      if (d % 5 === 0) await h.apply({ type: 'subscription.past_due', status: 'past_due', occurred_at: iso(0), period_end: iso(period - d) });
      const e = await h.ent(PAT); days++;
      if (e.plan === 'pro') { pro++; until.add(Math.round((Date.parse(e.billing.until) + d * 86400e3 - first) / 3600e3)); }
    }
    ok(pro === 6 && days === 29 && [...until].join() === '0', `${name}: Pro for the week of grace and no more, the day never moves (${pro} days of ${days}, ${[...until]})`);
    ok((await h.offer(PAT)).reason === 'payment_failed' && (await h.offer(SAM)).reason === 'payment_failed_other', `${name}: still the one to put right`);
    await h.apply({ status: 'active', occurred_at: iso(0.01), period_end: iso(period) });
    await h.apply({ status: 'past_due', occurred_at: iso(0.02), period_end: iso(period) });
    ok((await h.ent(PAT)).plan === 'pro' && near((await h.ent(PAT)).billing.until, 7.02), `${name}: a later failure has its own week`);
  }
}
{
  // H2: Paddle gives the money back and keeps the subscription.
  const h = await start();
  await h.apply({});
  await h.apply({ type: 'adjustment.created', kind: 'refund', full: true, status: undefined, occurred_at: iso(0.01) });
  const b = (await h.ent(PAT)).billing;
  ok((await h.ent(PAT)).plan === 'free' && b?.state === 'refunded' && near(b.renews_at, 30), `refunded, still running at Paddle: known, with the day it charges again (${JSON.stringify(b)})`);
  ok((await h.offer(PAT)).reason === 'refund_running' && (await h.mine(PAT)).length === 1 && (await h.offer(SAM)).ok === true, 'no second one for the payer; the other admin can choose');
  ok((await h.errors()).join() === 'refunded_running', 'and it is told as one to cancel');
  await h.apply({ occurred_at: iso(0.02) });
  ok((await h.ent(PAT)).plan === 'free' && (await h.ent(PAT)).billing?.state === 'refunded', 'a word of Paddle on the same period doesn’t bring Pro back');
  await h.alerts();
  ok((await h.nightly()).map((i) => i.error).join() === 'refunded_running', 'the evening list has it');
  await h.q(`SELECT public.bw_billing_settle('paddle', event_id, 'seen') FROM public.billing_events WHERE error = 'refunded_running'`);
  ok((await h.nightly()).length === 1, 'put away or not, until it is over');
  await h.apply({ occurred_at: iso(0.03), cancel_at: iso(30) });
  ok((await h.nightly()).length === 0 && (await h.offer(PAT)).ok === true && (await h.ent(PAT)).billing == null, 'canceled at Paddle: over');
  const g = await start();
  await g.apply({});
  await g.apply({ type: 'adjustment.created', kind: 'refund', full: true, status: undefined, occurred_at: iso(0.01) });
  await g.day(30);
  await g.apply({ occurred_at: iso(0.01), period_end: iso(30) });
  ok((await g.ent(PAT)).plan === 'pro' && (await g.ent(PAT)).billing?.state === 'active', 'nobody canceled it and a new month was paid: they have what they pay');
  const c = await start();
  await c.apply({ cancel_at: iso(30) });
  await c.apply({ type: 'adjustment.created', kind: 'refund', full: true, status: undefined, occurred_at: iso(0.01) });
  ok((await c.offer(PAT)).ok === true && (await c.errors()).join() === 'refunded', 'refunded and canceled: free to buy again');
  // Refund and buy again at once: the old one's events don't end the new one's wait.
  const w = await start();
  await w.apply({ cancel_at: iso(30) });
  await w.apply({ type: 'adjustment.created', kind: 'refund', full: true, status: undefined, occurred_at: iso(0.001) });
  await w.sent(A, 'pro');
  await w.apply({ status: 'canceled', cancel_at: iso(0), occurred_at: iso(0.002) });
  ok((await w.offer(PAT)).reason === 'payment_arriving', 'bought again at once: the old one’s last word doesn’t end the wait');
}
{
  // M2: the store's own grace.
  const h = await start();
  await h.rc({ type: 'INITIAL_PURCHASE' });
  await h.rc({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: Date.now() + 16 * 86400e3, expiration_at_ms: Date.now() });
  await h.rc({ type: 'CANCELLATION', cancel_reason: 'BILLING_ERROR', expiration_at_ms: Date.now() });
  const b = (await h.ent(PAT)).billing;
  ok(b?.state === 'card_refused' && near(b.until, 16), `App Store grace: its own last day (${JSON.stringify(b)})`);
  for (let d = 0; d < 10; d++) { await h.day(); await h.q('SELECT public.bw_billing_reconcile()'); }
  ok((await h.ent(PAT)).plan === 'pro' && near((await h.ent(PAT)).billing.until, 6), 'and Pro stays on to that day');
  await h.day(7);
  ok((await h.ent(PAT)).plan === 'free' && (await h.ent(PAT)).billing?.state === 'unpaid', 'then off');
  const n = await start();
  await n.rc({ type: 'INITIAL_PURCHASE' });
  await n.rc({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: null });
  ok((await n.ent(PAT)).billing?.state === 'card_refused' && (await n.ent(PAT)).billing.until === null, 'no grace at the store: no day promised');
  await n.rc({ type: 'EXPIRATION', expiration_reason: 'BILLING_ERROR', expiration_at_ms: Date.now() });
  await n.rc({ type: 'CANCELLATION', cancel_reason: 'BILLING_ERROR', expiration_at_ms: Date.now() });
  ok((await n.ent(PAT)).billing?.state === 'unpaid' && (await n.offer(PAT)).reason === 'payment_failed', 'the notice of the refused card, late: still the card to fix');
  // M3: one subscription per store account.
  ok((await n.offer(PAT, 'pro', B, IOS)).reason === 'payment_failed', 'in the iPhone app, another band: the same store subscription would start again');
  ok((await n.offer(PAT, 'pro', B)).ok === true && (await n.offer(PAT, 'pro', B, ANDROID)).ok === true, 'on the web and on Google Play another band is free to buy');
  const g = await start();
  await g.rc({ type: 'INITIAL_PURCHASE' }, 'PLAY_STORE');
  await g.rc({ type: 'BILLING_ISSUE' }, 'PLAY_STORE');
  ok((await g.offer(PAT, 'pro', B, ANDROID)).reason === 'payment_failed' && (await g.offer(PAT, 'pro', B)).ok === true, 'the same in the Android app');
}
{
  // M1: two on one band.
  const h = await start();
  await h.apply({});
  await h.apply({ type: 'INITIAL_PURCHASE', subscription_id: 't9', occurred_at: iso(0.01) }, 'google');
  const mine = await h.mine(PAT); const b = (await h.ent(PAT)).billing;
  ok(mine.length === 2 && mine.every((s) => s.id && s.bands[0].id === A && s.test === false) && mine.some((s) => s.id === b.id && s.source === 'paddle'), 'paid twice: both in the list, told apart from the one on the page');
}
{
  // M4: a founding band in its free months.
  const h = await start();
  const end = iso(80);
  await h.db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('founding_rules', '{"launch_date": "${iso(-10).slice(0, 10)}", "window_months": 3, "free_months": "all"}');
    INSERT INTO public.plan_founders (band_id, reason, window_until) VALUES ('${A}', 'founding', '${end}');
    INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until) VALUES ('${A}', 'pro', 'grant', 'active', 'founding', '${end}')`);
  await h.apply({ occurred_at: iso(-1) });
  await h.apply({ status: 'past_due' });
  ok((await h.offer(PAT)).reason === 'payment_failed' && (await h.offer(SAM)).ok === true && (await h.offer(SAM)).offering === 'founder', `another admin's card is refused: the founding price is still there to choose (${JSON.stringify(await h.offer(SAM))})`);
  await h.apply({ subscription_id: 's2', payer_user_id: SAM, occurred_at: iso(0.01) });
  const p = await h.q1(`SELECT a.payer_user_id AS u FROM public.band_plans b JOIN public.billing_accounts a ON a.id = b.billing_account_id WHERE b.band_id = '${A}'`);
  ok(p.u === SAM && (await h.errors()).every((e) => !e.includes('band_paid_by_other')), 'and the payment that works has the band');
  ok((await h.offer(SAM)).reason === 'already_paid', 'one that works is not taken by anybody');
}
{
  // M6: one line per problem.
  const h = await start();
  const month = iso(30);
  await h.apply({});
  await h.apply({ subscription_id: 's2', payer_user_id: SAM, period_end: month });
  await h.alerts();
  for (let i = 1; i < 5; i++) { await h.apply({ subscription_id: 's2', payer_user_id: SAM, occurred_at: iso(i / 1000), period_end: month }); await h.alerts(); }
  ok((await h.q(`SELECT 1 FROM public.billing_alerts WHERE kind <> 'nightly'`)).length === 1 && (await h.nightly()).length === 1, 'five events of one problem: one email, one evening line');
  await h.q(`SELECT public.bw_billing_settle('paddle', (SELECT event_id FROM public.billing_events WHERE error IS NOT NULL ORDER BY occurred_at LIMIT 1), 'refunded and canceled')`);
  ok((await h.nightly()).length === 0, 'settled together');
  await h.apply({ subscription_id: 's2', payer_user_id: SAM, occurred_at: iso(0.1), period_end: month }); await h.alerts();
  ok((await h.q(`SELECT 1 FROM public.billing_alerts WHERE kind <> 'nightly'`)).length === 1 && (await h.nightly()).length === 0, 'said again of the same period: dealt with already');
  await h.apply({ subscription_id: 's2', payer_user_id: SAM, occurred_at: iso(0.2), period_end: iso(60) }); await h.alerts();
  ok((await h.q(`SELECT 1 FROM public.billing_alerts WHERE kind <> 'nightly'`)).length === 1 + 1, 'it charged another month: told again');
}
{
  // M7: test ones and real ones.
  const h = await start();
  await h.apply({ status: 'past_due' }, 'paddle', true);
  ok((await h.offer(PAT)).ok === true && (await h.offer(SAM)).ok === true, 'a test one that failed stops no real purchase');
  const g = await start();
  await g.db.exec(`UPDATE public.plan_settings SET value = '["${A}"]' WHERE key = 'billing_sandbox_bands'; INSERT INTO public.plan_settings (key, value) SELECT 'billing_sandbox_bands', '["${A}"]' WHERE NOT EXISTS (SELECT 1 FROM public.plan_settings WHERE key = 'billing_sandbox_bands')`);
  await g.apply({ subscription_id: 'test' }, 'paddle', true);
  await g.apply({ subscription_id: 'live', payer_user_id: SAM, occurred_at: iso(0.01) });
  const held = async () => (await g.q1(`SELECT a.sandbox, a.provider_subscription_id AS s FROM public.band_plans b JOIN public.billing_accounts a ON a.id = b.billing_account_id WHERE b.band_id = '${A}'`));
  ok((await held()).s === 'live', 'a real payment takes the band from a test one');
  await g.apply({ subscription_id: 'test', occurred_at: iso(0.02) }, 'paddle', true);
  await g.apply({ subscription_id: 'tlead', price_id: 'pri_lead', payer_user_id: PAT, band_id: null, occurred_at: iso(0.03) }, 'paddle', true);
  ok((await held()).s === 'live', 'and no test one takes it back');
}
{
  // A wait: whose word it is, and what ends it.
  const h = await start();
  for (const [b, p, u] of [[A, 'pro', PAT], [A, 'bandleader', PAT], [B, 'pro', PAT]]) await h.sent(b, p, u);
  ok((await h.offer(SAM)).ok === true, 'three words nobody confirmed stop no co-admin');
  await h.db.exec(`UPDATE public.payment_waits SET created_at = now() - interval '20 minutes'`);
  await h.alerts();
  ok((await h.q('SELECT items FROM public.billing_alerts'))[0]?.items.every((i) => i.proved === false), 'the email knows nobody confirmed them');
  await h.db.exec(`UPDATE public.payment_waits SET created_at = now() - interval '25 hours'`);
  ok((await h.nightly()).length === 0, 'and they leave by themselves');
  const g = await start();
  await g.proved(A, 'bandleader');
  ok((await g.offer(SAM)).reason === 'payment_arriving' && (await g.offer(SAM, 'pro')).ok === false, 'a co-admin’s Bandleader Paddle confirmed: no Pro on top');
  ok((await g.ent(PAT)).payment_settled_at == null, 'still waited for');
  await g.db.exec('UPDATE public.payment_waits SET settled_at = now()');
  ok((await g.ent(PAT)).payment_settled_at != null && (await g.offer(SAM)).ok === true && (await g.ent(SAM)).payment_settled_at == null, 'put right by hand: the payer’s own app is told');
  const no = await g.as(PAT, `SELECT has_function_privilege('authenticated', 'public.bw_payment_proved(uuid,uuid,text,text,text)', 'EXECUTE') AS x`);
  ok(no.x === false, 'no app can confirm a payment');
  // A flood, and the environment left on test.
  for (let i = 0; i < 130; i++) await g.q(`SELECT public.bw_billing_trouble('paddle-webhook 401')`);
  ok((await g.q1('SELECT n FROM public.billing_troubles')).n === 100, 'a flood stops writing');
  await g.db.exec('DELETE FROM public.billing_troubles; DELETE FROM public.billing_alerts');
  await g.q(`SELECT public.bw_billing_trouble('PADDLE_ENV is sandbox, the plans are on sale')`);
  await g.alerts();
  ok((await g.q('SELECT items FROM public.billing_alerts'))[0]?.items[0].what === 'trouble', 'PADDLE_ENV forgotten: told at the first one');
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
  ok(a.length === 1 && a[0].items.length === 3 && a[0].items.map((i) => `${i.error}${i.sandbox ? ' test' : ''}`).sort().join() === 'no_band,no_band test,unknown_price', `one email with the three problems, the stale one left out (got ${JSON.stringify(a.map((x) => x.items))})`);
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
  // Two subscriptions for one band: the first payer's waits behind the other admin's (third review, M4 and 2).
  const h = await start();
  const pro = async (u = PAT) => (await h.ent(u)).billing;
  await h.apply({ subscription_id: 'sam', payer_user_id: SAM });
  await h.apply({ subscription_id: 'pat' });
  ok((await pro())?.holds === false && (await pro()).other_pays === true && (await pro(SAM)).other_pays === false, 'both paid: the one behind knows another admin’s holds the band');
  await h.apply({ subscription_id: 'pat', status: 'past_due', occurred_at: iso(0.01), period_end: iso(30) });
  ok((await pro())?.state === 'card_refused' && (await pro()).other_pays === true, 'its card is refused: still behind, there is one too many');
  ok((await h.mine(PAT))[0]?.other_pays === true, 'and their own list says it too');
  await h.apply({ subscription_id: 'pat', occurred_at: iso(0.02) });
  await h.apply({ subscription_id: 'sam', payer_user_id: SAM, status: 'past_due', occurred_at: iso(0.02) });
  await h.db.exec(`UPDATE public.band_plans SET past_due_since = now() - interval '2 days'`);
  ok((await h.offer(PAT)).reason === 'already_paid', 'an active Pro of their own for this band, not holding it: no second one');
  await h.apply({ subscription_id: 'pat', occurred_at: iso(0.03), cancel_at: iso(20) });
  ok((await h.offer(PAT)).reason === 'already_paid', 'canceled and still running: the same');
}
{
  // The other admin reads, before buying, that the first one's is still there.
  const h = await start();
  ok((await h.offer(SAM)).other_running === false, 'nobody else’s plan: nothing to say');
  await h.apply({ status: 'paused' });
  ok((await h.offer(SAM)).ok === true && (await h.offer(SAM)).other_running === true, 'the first one’s is paused: said before buying');
  ok((await h.offer(PAT)).other_running === false, 'not to its own payer');
  const r = await start();
  await r.apply({});
  await r.apply({ type: 'adjustment.updated', kind: 'refund', occurred_at: iso(0.01) });
  ok((await r.offer(SAM)).ok === true && (await r.offer(SAM)).other_running === true, 'refunded and still running: the same');
  await r.apply({ occurred_at: iso(0.02), cancel_at: iso(30) });
  ok((await r.offer(SAM)).other_running === false, 'canceled too: nothing to say');
}
{
  // A payment Paddle confirmed holds until it arrives or is settled; a second one has its own line.
  const h = await start();
  const age = (d) => h.db.exec(`UPDATE public.payment_waits SET created_at = created_at - interval '${d} days', proved_at = proved_at - interval '${d} days'`);
  const paid = (txn, sub, u = PAT) => h.q1(`SELECT public.bw_payment_proved('${u}', '${A}', 'pro', '${txn}', ${sub ? `'${sub}'` : 'NULL'})`);
  const late = async () => (await h.nightly()).filter((i) => i.what === 'not_arrived').map((i) => i.transaction_id).sort();
  await h.sent(A, 'pro'); await paid('txn_1', 'sub_1'); await paid('txn_1', 'sub_1');
  ok((await h.q('SELECT 1 FROM public.payment_waits')).length === 1, 'said, then confirmed, twice: one payment');
  await h.sent(A, 'pro');
  ok((await h.q('SELECT 1 FROM public.payment_waits')).length === 1, 'said again after Paddle confirmed it: still one');
  ok((await h.offer(SAM)).payment_late === false, 'a moment ago: on its way');
  await age(3);
  ok((await h.offer(SAM)).payment_late === true, 'three days ago: late, and the app says so');
  ok((await h.offer(PAT)).reason === 'payment_arriving' && (await h.offer(SAM)).reason === 'payment_arriving', 'three days later it is not here: nobody pays again for this band');
  ok((await h.offer(PAT, 'bandleader')).reason === 'payment_arriving', 'nor its payer a Bandleader');
  await age(120); await h.alerts();
  ok((await late()).join() === 'txn_1', 'and it stays in the evening list for as long as it takes');
  await h.sent(A, 'pro'); await paid('txn_2', 'sub_2');
  ok((await h.q('SELECT 1 FROM public.payment_waits')).length === 2, 'a second payment has its own line');
  await h.apply({ subscription_id: 'sub_2' });
  await h.db.exec(`UPDATE public.payment_waits SET created_at = created_at - interval '1 hour'`);
  await h.alerts();
  ok((await late()).join() === 'txn_1', `the second one arrived: the first is still missing (got ${await late()})`);
  ok((await h.offer(PAT)).reason === 'already_paid' && (await h.offer(SAM)).reason === 'already_paid', 'the plan is on: nothing "on its way" to the band');
  await h.apply({ subscription_id: 'sub_2', occurred_at: iso(0.01) });
  ok((await late()).join() === 'txn_1', 'and a later event of the second doesn’t close the first');
  await h.q(`SELECT public.bw_billing_settle('wait', 'txn_1', 'refunded')`);
  ok((await late()).length === 0, 'closed by its own number');
  // Paddle had no subscription to name yet when it confirmed them.
  const g = await start();
  await g.q(`SELECT public.bw_payment_proved('${PAT}', '${A}', 'pro', 'txn_a')`);
  await g.db.exec(`UPDATE public.payment_waits SET created_at = created_at - interval '3 days'`);
  await g.q(`SELECT public.bw_payment_proved('${PAT}', '${A}', 'pro', 'txn_b')`);
  await g.apply({ subscription_id: 'sub_b' });
  await g.alerts();
  const left = await g.q('SELECT transaction_id FROM public.payment_waits WHERE settled_at IS NULL');
  ok(left.length === 1 && left[0].transaction_id === 'txn_a', 'without its subscription’s name, one that arrives closes one payment, the last');
  // The plan was here before the app said it.
  const f = await start();
  await f.apply({ subscription_id: 'sub_f' });
  await f.sent(A, 'pro'); await f.q(`SELECT public.bw_payment_proved('${PAT}', '${A}', 'pro', 'txn_f', 'sub_f')`);
  await f.db.exec(`UPDATE public.payment_waits SET created_at = created_at - interval '1 hour'`);
  await f.alerts();
  ok((await f.nightly()).length === 0 && (await f.q('SELECT 1 FROM public.payment_waits WHERE settled_at IS NULL')).length === 0, 'the plan came first: nothing is waited for');
}
{
  // A subscription Paddle refused to cancel when its payer deleted the account: told at the first one.
  const h = await start();
  await h.q(`SELECT public.bw_billing_trouble('PADDLE CANCEL FAILED sub_9')`);
  await h.alerts();
  const t = await h.q('SELECT items FROM public.billing_alerts');
  ok(t.length === 1 && t[0].items[0].error === 'PADDLE CANCEL FAILED sub_9', 'a cancel that failed is told at once');
}
{
  // The cancellation is undone after a full refund: Pro doesn't come back free (5).
  const h = await start();
  await h.apply({ cancel_at: iso(30) });
  await h.apply({ type: 'adjustment.updated', kind: 'refund', occurred_at: iso(0.01) });
  ok((await h.ent(PAT)).billing == null && (await h.errors()).join() === 'refunded', 'refunded and canceled: over');
  await h.apply({ cancel_at: null, occurred_at: iso(0.02) });
  const e = await h.ent(PAT);
  ok(e.plan === 'free' && e.billing?.state === 'refunded', `the cancellation is undone: no free Pro, and they are told it charges again (got ${e.plan}, ${e.billing?.state})`);
  ok((await h.nightly()).some((i) => i.error === 'refunded_running'), 'and it is in the evening list');
  await h.apply({ occurred_at: iso(0.03), period_end: iso(60) });
  ok((await h.ent(PAT)).plan === 'pro', 'the next period is paid: Pro is back');
}
{
  // Canceled while the card was refused, then it ran out: ended, no card to update (7).
  const h = await start();
  await h.rc({ type: 'INITIAL_PURCHASE' });
  await h.rc({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: Date.now() + 10 * 86400e3 });
  await h.rc({ type: 'CANCELLATION', cancel_reason: 'BILLING_ERROR' });
  ok((await h.ent(PAT)).billing?.state === 'card_refused', 'the card is refused');
  await h.rc({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE', expiration_at_ms: Date.now() + 10 * 86400e3 });
  ok((await h.ent(PAT)).billing?.state === 'cancelled' && (await h.ent(PAT)).plan === 'pro', 'canceled in those days: it runs to its end');
  await h.rc({ type: 'EXPIRATION', expiration_reason: 'BILLING_ERROR', expiration_at_ms: Date.now() });
  ok((await h.ent(PAT)).billing == null && (await h.offer(PAT)).ok === true, 'then it is over, and Pro can be bought again');
  const p = await start();
  await p.apply({});
  await p.apply({ status: 'past_due', occurred_at: iso(0.01), cancel_at: iso(30) });
  const b = (await p.ent(PAT)).billing;
  ok(b?.state === 'cancelled' && near(b.until, 7), `on the web the same, to the last day it really has (got ${b?.state} ${b?.until})`);
  const u = await start();
  await u.rc({ type: 'INITIAL_PURCHASE' });
  await u.rc({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' });
  await u.rc({ type: 'UNCANCELLATION' });
  await u.rc({ type: 'BILLING_ISSUE' });
  await u.rc({ type: 'EXPIRATION', expiration_reason: 'BILLING_ERROR', expiration_at_ms: Date.now() });
  ok((await u.ent(PAT)).billing?.state === 'unpaid', 'a cancellation taken back doesn’t count');
}
{
  // A test subscription never takes the band back from a real one (8).
  const h = await fresh();
  await h.before(`INSERT INTO public.plan_settings (key, value) VALUES ('billing_sandbox', '{"band_ids": ["${A}", "${B}"], "user_ids": ["${PAT}"]}')`);
  await h.migrate();
  await h.apply({ subscription_id: 'test' }, 'paddle', true);
  await h.apply({ subscription_id: 'real', occurred_at: iso(0.01) });
  await h.apply({ subscription_id: 'real', status: 'past_due', occurred_at: iso(0.02), period_end: iso(30) });
  await h.day(9);
  await h.q('SELECT public.bw_billing_reconcile()');
  const plan = async () => (await h.ent(PAT)).plan;
  ok((await plan()) === 'free', 'the real card failed for good: Free, not the old test subscription');
  await h.apply({ subscription_id: 'test', occurred_at: iso(0.03) }, 'paddle', true);
  ok((await plan()) === 'free', 'also when the test one says it renewed');
  await h.apply({ subscription_id: 'testlead', price_id: 'pri_lead', band_id: null, occurred_at: iso(0.04) }, 'paddle', true);
  ok((await plan()) === 'free', 'nor a test Bandleader');
  await h.apply({ subscription_id: 'real', occurred_at: iso(0.05), period_end: iso(30) });
  ok((await plan()) === 'pro' && (await h.ent(PAT)).billing?.holds === true, 'the real card works: Pro is back');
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
{
  // The plan was here before Paddle's confirmation, which names no subscription yet: the same payment, not one that never came.
  const paid = (h, txn, sub) => h.q(`SELECT public.bw_payment_proved('${PAT}', '${A}', 'pro', '${txn}', ${sub ? `'${sub}'` : 'NULL'})`);
  const waits = (h) => h.q('SELECT transaction_id, subscription_id, settled_at IS NOT NULL AS settled, proved_at IS NOT NULL AS proved FROM public.payment_waits ORDER BY created_at');
  const late = async (h) => { await h.db.exec(`UPDATE public.payment_waits SET created_at = created_at - interval '1 hour'`); await h.alerts(); return (await h.nightly()).filter((i) => i.what === 'not_arrived').length; };
  const h = await start();
  await h.sent(A, 'pro'); await h.apply({ subscription_id: 'sub_1' }); await paid(h, 'txn_1');
  const w = await waits(h);
  ok(w.length === 1 && w[0].settled && w[0].proved && w[0].transaction_id === 'txn_1' && w[0].subscription_id === 'sub_1', `confirmed without a name after the plan is on: it is the payment just closed (got ${JSON.stringify(w)})`);
  await h.apply({ subscription_id: 'sub_1', occurred_at: iso(0.01), cancel_at: iso(-0.01), status: 'canceled' });
  ok((await h.offer(SAM)).reason !== 'payment_arriving', 'and the band isn’t held by it later');
  ok((await late(h)) === 0, 'nor is it told as one that never came');
  await h.sent(A, 'pro');
  ok((await waits(h)).length === 1 && (await h.offer(PAT)).reason !== 'payment_arriving', 'said again by the app after all that: still the same payment');
  // Its true name comes later, and it is another one: two purchases at once.
  const g = await start();
  await g.sent(A, 'pro'); await g.apply({ subscription_id: 'sub_1' }); await paid(g, 'txn_2'); await paid(g, 'txn_2', 'sub_2');
  ok((await waits(g))[0]?.subscription_id === 'sub_2' && !(await waits(g))[0].settled && (await late(g)) === 1, 'named later, and not the one that arrived: that one is still missing');
  await g.apply({ subscription_id: 'sub_2', occurred_at: iso(0.01) });
  ok((await waits(g)).every((x) => x.settled), 'until it comes');
  const k = await start();
  await paid(k, 'txn_3'); await k.q(`SELECT public.bw_billing_settle('wait', 'txn_3', 'by hand')`); await paid(k, 'txn_3', 'sub_3');
  ok((await waits(k))[0]?.settled === true, 'closed by hand, named later: closed');
}
{
  // Two admins pay for one band (second walk, G1, G2, G3, G5).
  const h = await start();
  const bill = async (u) => (await h.ent(u)).billing ?? {};
  await h.apply({ subscription_id: 'sam', payer_user_id: SAM });
  ok((await bill(SAM)).other_waits === false, 'one payer: nobody else waits');
  await h.apply({ subscription_id: 'pat' });
  ok((await bill(SAM)).other_waits === true && (await bill(PAT)).other_waits === false, 'both pay: whose is in use knows another one waits');
  const mine = async (u) => (await h.mine(u))[0] ?? {};
  ok((await mine(PAT)).holds === false && (await mine(PAT)).other_pays === true && (await mine(SAM)).holds === true && (await mine(SAM)).other_waits === true, 'their own lists say it too');
  const told = async () => { await h.q('SELECT public.bw_two_payers_notices()'); return h.q(`SELECT user_id, band_id, title, body, data FROM public.notifications WHERE data ->> 'kind' = 'two_payers' ORDER BY user_id`); };
  await h.db.exec(`UPDATE public.profiles SET preferred_language = 'it' WHERE id = '${SAM}'`);
  const n = await told();
  ok(n.length === 2 && n[0].user_id === PAT && /Yours isn’t needed and renews on [A-Z][a-z]{2} \d/.test(n[0].body) && n[0].title === 'Night Shift: Pro is paid twice', `the one behind is told theirs isn't needed, and when it renews (got ${JSON.stringify(n[0])})`);
  ok(n[1]?.user_id === SAM && /^È in uso il tuo/.test(n[1].body), `the one in use is told too, in their language (got ${n[1]?.body})`);
  ok((await told()).length === 2, 'once');
  await h.apply({ subscription_id: 'pat', occurred_at: iso(0.01), period_end: iso(60) });
  ok((await told()).length === 4, 'and again when it was charged once more');
  await h.apply({ subscription_id: 'sam', payer_user_id: SAM, status: 'past_due', occurred_at: iso(0.02), period_end: iso(60) });
  ok((await bill(PAT)).other_pays === false && (await bill(PAT)).holds === false, 'the one in use has its card refused: the other isn’t one too many any more');
  const last = (await h.ent(PAT)).refused_until;
  ok(near(last, 7) && (await h.ent(KIM)).refused_until == null, `and the other admin reads the last day (got ${last})`);
  await h.apply({ subscription_id: 'pat', occurred_at: iso(0.03), period_end: iso(90) });
  ok((await told()).length === 4, 'nobody is told to cancel the one the band will need');
  await h.apply({ subscription_id: 'sam', payer_user_id: SAM, occurred_at: iso(0.04), cancel_at: iso(20), period_end: iso(20) });
  ok((await bill(PAT)).other_pays === false && (await bill(SAM)).state === 'cancelled' && (await bill(SAM)).other_waits === true, 'canceled by whose is in use: the other one goes on after it');
  await h.db.exec(`UPDATE public.platform_switches SET enabled = false WHERE key = 'plans_enforced'`);
  await h.apply({ subscription_id: 'sam', payer_user_id: SAM, occurred_at: iso(0.05), period_end: iso(90) });
  ok((await told()).length === 4, 'nothing while the plans are off');
  const no = await h.as(PAT, `SELECT has_function_privilege('authenticated', 'public.bw_two_payers_notices()', 'EXECUTE') AS x`);
  ok(no.x === false, 'the app can’t send them');
  // The founding price goes with the subscription.
  const f = await start();
  await f.apply({ cancel_at: iso(12), period_end: iso(12) });
  ok((await f.ent(PAT)).billing?.founding_ends === false, 'not bought at the founding price: nothing to lose');
  await f.db.exec(`UPDATE public.billing_accounts SET founding = true`);
  ok((await f.ent(PAT)).billing?.founding_ends === true, 'bought at the founding price, after its months: it goes with the subscription');
  await f.db.exec(`INSERT INTO public.plan_founders (band_id, reason, window_until) VALUES ('${A}', 'founding', now() + interval '20 days')`);
  ok((await f.ent(PAT)).billing?.founding_ends === false, 'its founding months still open that day: it can be had again');
}
if (MIG !== '/dev/null') {
  const h = await fresh();
  const FNS = ['bw_billing_apply(text,jsonb,boolean)', 'bw_billing_attach_waiting(uuid)', 'bw_billing_reconcile()', 'bw_bandleader_sync(uuid)', 'bw_band_effective_plan(uuid,timestamp with time zone)', 'bw_band_entitlements(uuid)', 'bw_checkout_offer(uuid,text)', 'bw_plan_ending_notices()', 'bw_plan_ending_text(text,text,text,date)'];
  const defs = async () => JSON.stringify(await h.q(`SELECT pg_get_functiondef(f::regprocedure) AS d FROM unnest(ARRAY[${FNS.map((f) => `'public.${f}'`).join(',')}]) f`));
  const was = await defs();
  await h.migrate();
  const undo = readFileSync(MIG, 'utf8').split('-- @undo\n')[1].split('-- @end')[0].replace(/^-- ?/gm, '');
  await h.db.exec(undo); await h.db.exec(undo);
  ok((await defs()) === was && (await h.q("SELECT 1 FROM pg_proc WHERE proname LIKE 'bw_billing_alert%' OR proname IN ('bw_payment_sent', 'bw_payment_proved', 'bw_refused_until', 'bw_billing_here', 'bw_billing_problem', 'bw_app_store_request', 'bw_refunded_status', 'bw_billing_note_account', 'bw_band_plan_gives_way', 'bw_billing_gives_way', 'bw_payment_account', 'bw_two_payers_notices', 'bw_two_payers_text', 'bw_other_waits', 'bw_other_plan_running', 'bw_band_paid_for_real', 'bw_other_pays')")).length === 0, 'the undo leaves the functions as they were, also twice');
  await h.migrate();
  ok(h.applied && (await h.ent(PAT)).plan === 'free', 'and it goes on again');
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
