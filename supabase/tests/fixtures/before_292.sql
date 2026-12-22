-- What 292 asks for that the suites of 298 and 301 don't use: 270's trigger
-- function, 063's dispatch, recorded instead of sent, and the admin check.
CREATE FUNCTION public.bw_trg_deputy_deleted_free_spots() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN OLD; END $f$;
CREATE TABLE IF NOT EXISTS public.test_emails (type text, data jsonb);
CREATE OR REPLACE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.test_emails (type, data) VALUES (p_type, p_data) $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND coalesce(is_active, true)) $f$;
ALTER TABLE deputy_requests ADD COLUMN IF NOT EXISTS role text;
ALTER TABLE band_deputies ADD COLUMN IF NOT EXISTS phone text;
