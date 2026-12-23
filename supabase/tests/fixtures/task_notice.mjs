// The database 308 goes on, for task_notice_grouped.pglite.mjs and
// task_notice_two_runs.pg.mjs: 291's real trigger, 298's bw_notify, 301's dispatch.
import { readFileSync } from 'node:fs';

const n = (x) => `00000000-0000-0000-0000-${String(x).padStart(12, '0')}`;
const [BAND, BAND2, JONAH, MARTA, LEO, NINA, GIG, GIG2, REH, PAST, WEEKLY, QUOTE, OTHER_GIG] = Array.from({ length: 13 }, (_, i) => n(i + 1));
export const ids = { n, BAND, BAND2, JONAH, MARTA, LEO, NINA, GIG, GIG2, REH, PAST, WEEKLY, QUOTE, OTHER_GIG };

/** One function's last definition in a migration, whatever its dollar tag. */
const fnFrom = (repo, file, name) => {
  const sql = readFileSync(`${repo}/supabase/migrations/${file}`, 'utf8');
  const start = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const tag = start < 0 ? null : sql.slice(start).match(/AS (\$[a-z]*\$)/);
  if (!tag) throw new Error(`${name} not found in ${file}`);
  const body = sql.indexOf(tag[1], start) + tag[1].length;
  return `${sql.slice(start, sql.indexOf(tag[1], body) + tag[1].length)};`;
};

export const schema = (repo) => `
DO $r$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;
DO $r$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;
DO $r$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;
CREATE SCHEMA IF NOT EXISTS extensions; CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net;
-- As Supabase: a new table or function is everyone's until it's taken away.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $f$;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES ('bw_project_url', 'https://db.example.com'), ('bw_push_dispatch_secret', 's');
CREATE TABLE public.test_pushes (id bigserial PRIMARY KEY, body jsonb);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) RETURNS bigint LANGUAGE sql AS $f$
  INSERT INTO public.test_pushes (body) VALUES (body) RETURNING id $f$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, full_name text, preferred_language text,
  notification_preferences jsonb DEFAULT '{}'::jsonb);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, time_zone text);
CREATE TABLE public.band_members (band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, created_by uuid, title text, status text DEFAULT 'confirmed',
  event_type text DEFAULT 'gig', event_date date, date date, start_time time, end_time time, "time" time, quote_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb);
CREATE TABLE public.event_members (event_id uuid REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid, status varchar(20) DEFAULT 'pending');
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, release_reason text, confirmed_once_at timestamptz);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, converted_to_event_id uuid, status text);
CREATE TABLE public.rehearsal_tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  title text NOT NULL, assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL, due_date date, is_completed boolean DEFAULT false,
  assignee_ids uuid[] NOT NULL DEFAULT '{}'::uuid[], required boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text,
  data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, reference_id uuid, reference_type varchar(50), created_at timestamptz DEFAULT clock_timestamp());
CREATE FUNCTION public.bw_is_time_zone(text) RETURNS boolean LANGUAGE sql AS $f$ SELECT $1 IS NOT NULL $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND coalesce(is_active, true)) $f$;
${[
    ['073_baseline_live_policies.sql', 'bw_is_band_member'], ['111_quote_events_private.sql', 'bw_event_is_quote'], ['178_date_on_hold.sql', 'bw_event_quote_private'], ['178_date_on_hold.sql', 'bw_can_view_event'],
    ['216_plans_bandleader_band_tz.sql', 'bw_band_time_zone'], ['250_gig_residency.sql', 'bw_series_lang'],
    ['298_every_change_told_once.sql', 'bw_b8_event_over'], ['298_every_change_told_once.sql', 'bw_notify'],
    ['301_reminders_polls_files_told.sql', 'bw_trg_dispatch_push'], ['291_rehearsal_subs.sql', 'bw_trg_task_assignees_notify'],
  ].map(([file, name]) => fnFrom(repo, file, name)).join('\n')}
CREATE TRIGGER bw_notifications_dispatch_push AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.bw_trg_dispatch_push();
CREATE TRIGGER bw_rehearsal_tasks_assignees_notify AFTER INSERT OR UPDATE OF assignee_ids ON public.rehearsal_tasks
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_task_assignees_notify();
`;

export const seed = `
INSERT INTO auth.users VALUES ('${JONAH}'), ('${MARTA}'), ('${LEO}'), ('${NINA}');
INSERT INTO public.profiles (id, full_name, preferred_language) VALUES ('${JONAH}', 'Jonah Reed', 'en'), ('${MARTA}', 'Marta Diaz', 'en'), ('${LEO}', 'Leo Russo', 'it-IT'), ('${NINA}', 'Nina Alvarez', NULL);
INSERT INTO public.bands VALUES ('${BAND}', 'The Night Shift', 'America/New_York'), ('${BAND2}', 'Hudson Line', 'America/New_York');
INSERT INTO public.band_members VALUES ('${BAND}', '${JONAH}', 'admin'), ('${BAND}', '${MARTA}', 'member'), ('${BAND}', '${LEO}', 'member'),
  ('${BAND2}', '${NINA}', 'admin'), ('${BAND2}', '${MARTA}', 'member');
INSERT INTO public.events (id, band_id, title, event_type, event_date, date) VALUES
  ('${GIG}', '${BAND}', 'Rooftop Session', 'gig', current_date + 5, current_date + 5), ('${GIG2}', '${BAND}', 'Sunday Brunch', 'gig', current_date + 9, current_date + 9),
  ('${REH}', '${BAND}', 'Greenpoint rehearsal', 'rehearsal', current_date + 2, current_date + 2), ('${PAST}', '${BAND}', 'Last week', 'gig', current_date - 7, current_date - 7),
  ('${OTHER_GIG}', '${BAND2}', 'Pier 17', 'gig', current_date + 6, current_date + 6);
INSERT INTO public.events (id, band_id, title, event_type, event_date, is_recurring, recurrence_rule) VALUES
  ('${WEEKLY}', '${BAND}', 'Weekly rehearsal', 'rehearsal', current_date - 30, true, '{"frequency": "weekly"}');
INSERT INTO public.events (id, band_id, title, status, event_date, quote_id) VALUES ('${QUOTE}', '${BAND}', 'Wedding quote', 'pending', current_date + 20, gen_random_uuid());
`;
