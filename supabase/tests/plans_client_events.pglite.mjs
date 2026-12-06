// Local check of migrations 217 + 218 (paid plans revision of 2026-12-05,
// phases L2 and L3): one monthly limit for work with clients
// (client_events_month: a gig counts once, at its first send to the client),
// and no limits on deputies, the band's own templates and band gear. Storage
// counts only the band's folders (161's bw_plan_storage_bytes, loaded from
// its file). Tables as 099–216 left them, reduced to the columns read here.
// Failing first: with /dev/null for both migrations every check fails.
//
//   mkdir -p /tmp/pg217 && cd /tmp/pg217 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/plans_client_events.pglite.mjs . && node plans_client_events.pglite.mjs <repo>
//   node plans_client_events.pglite.mjs <repo> /dev/null /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const M217 = process.argv[3] ?? `${REPO}/supabase/migrations/217_plans_client_events_month.sql`;
const M218 = process.argv[4] ?? `${REPO}/supabase/migrations/218_plans_unlimited_people_tools.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const BAND = id(1), ADMIN = id(2), OTHER_BAND = id(3);
const GIG_A = id(10), GIG_B = id(11), GIG_OLD = id(12), GIG_COPY = id(13), GIG_FROM_QUOTE = id(14);
const Q_A = id(20), Q_B = id(21), Q_OLD = id(22), Q_COPY = id(23), Q_LOOSE = id(24);

// 161's storage count, as live (only 161 defines it).
const m161 = readFileSync(`${REPO}/supabase/migrations/161_plan_guards.sql`, 'utf8');
const storageFn = m161.match(/CREATE OR REPLACE FUNCTION public\.bw_plan_storage_bytes[\s\S]*?\$function\$;\n/)[0];

const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role' $$;
CREATE TABLE storage.objects (bucket_id text, name text, metadata jsonb, archived_at timestamptz, is_delete_marker boolean);

CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.plan_limits (plan text, key text, value integer, PRIMARY KEY (plan, key));
CREATE FUNCTION public.bw_band_effective_plan(p uuid, at timestamptz DEFAULT now()) RETURNS text LANGUAGE sql AS $$ SELECT 'free' $$;
CREATE FUNCTION public.bw_plan_month_start(p uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT date_trunc('month', now()) $$;
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid);
CREATE TABLE public.task_templates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, is_default boolean);
CREATE TABLE public.inventory (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, owner_id uuid);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, quote_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, event_id uuid, status text DEFAULT 'draft', sent_at timestamptz,
  updated_at timestamptz, client_email text, client_name text);
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid, band_id uuid, token text,
  snapshot jsonb DEFAULT '{}', version int DEFAULT 1, version_at timestamptz, status text DEFAULT 'draft', sent_at timestamptz,
  updated_at timestamptz, revoked_at timestamptz, recipient_changed_at timestamptz, recipient_email text, recipient_name text);
CREATE TABLE public.quote_link_retired (link_id uuid, quote_id uuid, band_id uuid, token text, status text, sent_at timestamptz,
  reason text, retired_at timestamptz DEFAULT now());
CREATE TABLE public.quote_activity (quote_id uuid, band_id uuid, kind text, channel text, version int, actor_id uuid, link_id uuid);
CREATE TABLE public.contracts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, event_id uuid, type text, sent_at timestamptz);
CREATE FUNCTION public.bw_quote_admin_band(p uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT band_id FROM public.quotes WHERE id = p $$;
CREATE FUNCTION public.bw_quote_link_current(p public.quote_links) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.bw_quote_update_app_message() RETURNS text LANGUAGE sql AS $$ SELECT 'update' $$;
${storageFn}

-- 161 as live: the guard, the old counters and the five triggers.
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_plan_guard\([\s\S]*?\$function\$;\n/)[0]}
CREATE FUNCTION public.bw_plan_count(p_band_id uuid, p_key text) RETURNS bigint LANGUAGE sql AS $$
  SELECT CASE p_key
    WHEN 'deputies' THEN (SELECT count(*) FROM public.band_deputies WHERE band_id = p_band_id)
    WHEN 'gear_items' THEN (SELECT count(*) FROM public.inventory WHERE band_id = p_band_id AND owner_id IS NULL)
    WHEN 'custom_templates' THEN (SELECT count(*) FROM public.task_templates WHERE band_id = p_band_id AND NOT coalesce(is_default, false))
    ELSE 0 END::bigint $$;
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_trg_plan_deputies[\s\S]*?\$function\$;\n/)[0]}
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_trg_plan_gear[\s\S]*?\$function\$;\n/)[0]}
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_trg_plan_templates[\s\S]*?\$function\$;\n/)[0]}
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_trg_plan_contracts[\s\S]*?\$function\$;\n/)[0]}
CREATE TRIGGER bw_plan_deputies BEFORE INSERT ON public.band_deputies FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_deputies();
CREATE TRIGGER bw_plan_gear BEFORE INSERT ON public.inventory FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_gear();
CREATE TRIGGER bw_plan_templates BEFORE INSERT ON public.task_templates FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_templates();
CREATE TRIGGER bw_plan_contracts BEFORE INSERT OR UPDATE OF sent_at ON public.contracts FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_contracts();
CREATE FUNCTION public.bw_quote_link_mark_sent(p_quote_id uuid, p_kind text DEFAULT 'sent', p_channel text DEFAULT NULL,
  p_token text DEFAULT NULL, p_version int DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.quote_links SET status = 'sent', sent_at = coalesce(sent_at, now()) WHERE quote_id = p_quote_id;
  RETURN 'sent';
END $$;
GRANT USAGE ON SCHEMA public, auth, storage TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;

INSERT INTO public.bands VALUES ('${BAND}'), ('${OTHER_BAND}');
INSERT INTO public.events (id, band_id) VALUES ('${GIG_A}', '${BAND}'), ('${GIG_B}', '${BAND}'), ('${GIG_OLD}', '${BAND}'), ('${GIG_COPY}', '${BAND}');
INSERT INTO public.quotes (id, band_id, event_id) VALUES ('${Q_A}', '${BAND}', '${GIG_A}'), ('${Q_B}', '${BAND}', '${GIG_B}'),
  ('${Q_OLD}', '${BAND}', '${GIG_OLD}'), ('${Q_COPY}', '${BAND}', '${GIG_COPY}'), ('${Q_LOOSE}', '${BAND}', NULL);
INSERT INTO public.events (id, band_id, quote_id) VALUES ('${GIG_FROM_QUOTE}', '${BAND}', '${Q_LOOSE}');
INSERT INTO public.quote_links (quote_id, band_id, token) SELECT id, band_id, 'tok-' || id FROM public.quotes;
-- Gig OLD reached the client last month.
UPDATE public.quote_links SET status = 'sent', sent_at = date_trunc('month', now()) - interval '3 days' WHERE quote_id = '${Q_OLD}';
INSERT INTO public.platform_switches VALUES ('plans_enforced', true);
INSERT INTO public.plan_limits VALUES ('free', 'client_events_month', 1), ('free', 'deputies', 1), ('free', 'gear_items', 1),
  ('free', 'custom_templates', 1), ('free', 'storage_mb', 1);
`);

let applied = true;
for (const f of [M217, M218]) {
  try { await db.exec(readFileSync(f, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
}
ok(applied, '217 and 218 apply');

const asAdmin = `SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', true);`;
const run = async (sql) => {
  try { await db.exec(`BEGIN; ${asAdmin} ${sql}; COMMIT;`); return null; } catch (e) { await db.exec('ROLLBACK').catch(() => {}); return e.message; }
};
const send = (q, kind = 'sent') => run(`SELECT public.bw_quote_link_mark_sent('${q}', '${kind}')`);
const count = async () => {
  try { return Number((await db.query(`SELECT public.bw_plan_count('${BAND}', 'client_events_month') AS n`)).rows[0].n); } catch { return null; }
};
const LIMIT = /BW_PLAN_LIMIT:client_events_month/;

// 1. One client event a month
ok((await count()) === 0, 'nothing sent this month: 0 (last month’s gig does not count)');
ok(!(await send(Q_A)), 'gig A: first quote sent');
ok((await count()) === 1, 'gig A counts once');
ok(!(await send(Q_A, 'reminded')) && !(await send(Q_A)), 'reminder and resend of gig A pass');
await db.exec(`INSERT INTO public.quote_link_retired (link_id, quote_id, band_id, status, sent_at)
  SELECT id, quote_id, band_id, status, sent_at FROM public.quote_links WHERE quote_id = '${Q_A}';
  UPDATE public.quote_links SET status = 'draft', sent_at = NULL, token = 'tok-new' WHERE quote_id = '${Q_A}';`);
ok(!(await send(Q_A)), 'a new link of the same quote passes');
ok(!(await run(`INSERT INTO public.contracts (band_id, event_id, type, sent_at) VALUES ('${BAND}', '${GIG_A}', 'contract', now())`)),
  'the contract of gig A passes');
ok(!(await run(`INSERT INTO public.contracts (band_id, event_id, type, sent_at) VALUES ('${BAND}', '${GIG_B}', 'rider', now())`)),
  'a rider never counts');
ok(!(await run(`INSERT INTO public.contracts (band_id, event_id, type, sent_at) VALUES ('${BAND}', '${GIG_OLD}', 'contract', now())`)),
  'the contract of a gig first sent last month passes');
ok((await count()) === 1, 'still one client event');
ok(LIMIT.test((await send(Q_B)) ?? ''), 'gig B’s quote is refused (BW_PLAN_LIMIT:client_events_month)');
ok(LIMIT.test((await run(`INSERT INTO public.contracts (band_id, event_id, type, sent_at) VALUES ('${BAND}', '${GIG_B}', 'contract', now())`)) ?? ''),
  'gig B’s contract is refused too');
ok(LIMIT.test((await send(Q_COPY)) ?? ''), 'a gig copied from an old one is a new engagement');
ok(!(await run(`INSERT INTO public.contracts (band_id, event_id, type) VALUES ('${BAND}', '${GIG_B}', 'contract')`)), 'a draft contract never counts');
ok(!(await db.exec(`SELECT public.bw_quote_link_mark_sent('${Q_B}')`).then(() => null, (e) => e.message)), 'the service role is never limited');
ok((await count()) === 2, 'the service role’s send counts (2)');
const eng = await db.query(`SELECT public.bw_client_engagement_of_quote('${Q_LOOSE}') AS e`).then((r) => r.rows[0].e, () => null);
ok(eng === GIG_FROM_QUOTE, 'a quote with no gig belongs to the gig made from it');
await db.exec(`UPDATE public.platform_switches SET enabled = false`);
ok(!(await send(Q_COPY)), 'switch off: no limit');
await db.exec(`UPDATE public.platform_switches SET enabled = true`);

// 2. People and tools unlimited (218)
for (const [t, cols] of [['band_deputies', '(band_id)'], ['inventory', '(band_id)'], ['task_templates', '(band_id)']]) {
  let err = null;
  for (let i = 0; i < 3 && !err; i++) err = await run(`INSERT INTO public.${t} ${cols} VALUES ('${BAND}')`);
  ok(!err, `${t}: no limit (3 added over a limit of 1)`);
}
const trg = await db.query(`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname IN ('bw_plan_deputies', 'bw_plan_gear', 'bw_plan_templates')`);
ok(trg.rows[0].n === 0, 'the three guards are gone');
const usage = await db.query(`SELECT public.bw_band_plan_usage('${BAND}') AS u`).then((r) => r.rows[0].u, () => ({}));
ok(JSON.stringify(Object.keys(usage ?? {}).sort()) === JSON.stringify(['admins', 'client_events_month', 'storage_mb']),
  `the app's counters: client_events_month, admins, storage_mb (got ${Object.keys(usage ?? {})})`);

// 3. Storage: only the band's own folders
await db.exec(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES
  ('song-files', '${BAND}/s1/a.pdf', '{"size": 2097152}'),
  ('personal-files', '${ADMIN}/s1/notes/b.pdf', '{"size": 104857600}'),
  ('song-files', '${OTHER_BAND}/s1/c.pdf', '{"size": 104857600}')`);
const mb = await db.query(`SELECT public.bw_plan_count('${BAND}', 'storage_mb') AS n`).then((r) => Number(r.rows[0].n), () => null);
ok(mb === 2, `storage: 2 MB of the band’s files, personal files never count (got ${mb})`);

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
