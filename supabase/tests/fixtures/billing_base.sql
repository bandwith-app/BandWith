-- The tables and stubs the billing suites (plans_billing_*.pglite.mjs from 240 on)
-- load before 222, 220, 224 and 225: 160's tables with their real foreign keys
-- (payer_user_id → profiles ON DELETE SET NULL, band_plans → billing_accounts),
-- the Supabase parts outside public, and the app functions 222–225 call.
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE SCHEMA cron;
CREATE TABLE cron.job (jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname = n; INSERT INTO cron.job VALUES (n, s, c); SELECT 1::bigint $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname = n; SELECT true $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, created_at timestamptz DEFAULT now());
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE FUNCTION public.bw_is_band_admin(p uuid, u uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = u AND role = 'admin' AND COALESCE(is_active, true)) $$;
CREATE FUNCTION public.bw_band_plan_usage(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;

CREATE TABLE public.plan_limits (plan text NOT NULL, key text NOT NULL, value integer, PRIMARY KEY (plan, key));
CREATE TABLE public.plan_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.billing_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payer_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  plan text NOT NULL CHECK (plan IN ('pro', 'bandleader')),
  status text NOT NULL CHECK (status IN ('active', 'trialing', 'past_due', 'paused', 'canceled', 'ended')),
  provider text NOT NULL CHECK (provider IN ('paddle', 'apple', 'google')),
  provider_customer_id text, provider_subscription_id text, current_period_end timestamptz, cancel_at timestamptz, last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (provider, provider_subscription_id));
CREATE TABLE public.band_plans (band_id uuid PRIMARY KEY,
  billing_account_id uuid REFERENCES public.billing_accounts(id) ON DELETE SET NULL,
  plan text NOT NULL CHECK (plan IN ('free', 'pro', 'bandleader')),
  source text NOT NULL CHECK (source IN ('paddle', 'apple', 'google', 'grant', 'trial')),
  status text NOT NULL, trial_ends_at timestamptz, past_due_since timestamptz, grant_reason text, grant_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.billing_events (provider text NOT NULL, event_id text NOT NULL, type text NOT NULL, occurred_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(), payload jsonb NOT NULL, processed_at timestamptz, error text, PRIMARY KEY (provider, event_id));
