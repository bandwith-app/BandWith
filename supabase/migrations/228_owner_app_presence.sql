-- 228 · Owner stats (additive): which app each person opens, and the client
-- events of the month per band. Both are read only by the owner-stats edge
-- function (service role), for the owner's home-screen widget.
--
-- app_presence: one row per person and platform (ios, android, web), with the
-- app version and when it was first and last opened. The app calls
-- bw_app_seen at start; a repeat within the hour writes nothing unless the
-- version changed. Nobody but the service role reads the table: the widget
-- shows counts only, never who.
--
-- bw_owner_client_events: 217's client_events_month for every band that has a
-- quote or a contract (the others are 0). plpgsql, so it doesn't need 217 at
-- create time; it calls it when owner-stats asks.
--
-- New table and functions only: no existing table, rule or grant changes.

BEGIN;

CREATE TABLE IF NOT EXISTS public.app_presence (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  app_version text CHECK (app_version IS NULL OR char_length(app_version) <= 40),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, platform)
);
CREATE INDEX IF NOT EXISTS app_presence_last_seen_idx ON public.app_presence (last_seen_at);
ALTER TABLE public.app_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_presence FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_presence TO service_role;

-- The signed-in person opened the app on this platform. Quietly does nothing
-- for no session, an unknown platform or an account without a profile.
CREATE OR REPLACE FUNCTION public.bw_app_seen(p_platform text, p_version text DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_version text := NULLIF(left(btrim(COALESCE(p_version, '')), 40), '');
BEGIN
  IF v_uid IS NULL OR p_platform IS NULL OR p_platform NOT IN ('ios', 'android', 'web') THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = v_uid) THEN
    RETURN;
  END IF;
  INSERT INTO app_presence AS a (user_id, platform, app_version)
  VALUES (v_uid, p_platform, v_version)
  ON CONFLICT (user_id, platform) DO UPDATE
     SET last_seen_at = now(),
         app_version = COALESCE(EXCLUDED.app_version, a.app_version)
   WHERE a.last_seen_at < now() - interval '1 hour'
      OR (EXCLUDED.app_version IS NOT NULL AND a.app_version IS DISTINCT FROM EXCLUDED.app_version);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_app_seen(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_app_seen(text, text) TO authenticated;

-- Client events this month (217), per band that ever had a quote or a contract.
CREATE OR REPLACE FUNCTION public.bw_owner_client_events()
 RETURNS TABLE (band_id uuid, client_events bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT b.id, public.bw_plan_count(b.id, 'client_events_month')
    FROM bands b
   WHERE EXISTS (SELECT 1 FROM quotes q WHERE q.band_id = b.id)
      OR EXISTS (SELECT 1 FROM contracts c WHERE c.band_id = b.id)
   ORDER BY b.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_owner_client_events() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_owner_client_events() TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
