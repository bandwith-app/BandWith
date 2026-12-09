-- 229: "Get the app" smart banner switches (docs/plans/apk-to-play.md,
-- "Smart banner"). Two rows of public.app_flags (173), both OFF:
--
--   store_banner_ios      the banner on iPhone / iPad browsers → App Store
--   store_banner_android  the banner on Android browsers       → Google Play
--
-- Unlike the kill switches of 173 (built-in default ON, the table only turns
-- things off), these are opt-in: no row, an unreadable table or no answer
-- means no banner. The site and the signed-out web app have no session, so
-- anyone reads the two values through bw_store_banner() (true/false only;
-- anon still has nothing on app_flags itself).
--
-- Turn one on (SQL editor, service role), and off again with false:
--   UPDATE public.app_flags SET enabled = true, note = 'why, who, when', updated_at = now() WHERE key = 'store_banner_android';
--
-- Test: supabase/tests/store_banner.pglite.mjs.

BEGIN;

INSERT INTO public.app_flags (key, enabled, note) VALUES
  ('store_banner_ios',     false, 'Smart banner on iPhone/iPad browsers (bandwith.fun, app.bandwith.fun) -> App Store. Opt-in: off = no banner'),
  ('store_banner_android', false, 'Smart banner on Android browsers (bandwith.fun, app.bandwith.fun) -> Google Play. Opt-in: off = no banner')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.bw_store_banner()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'ios',     coalesce((SELECT f.enabled FROM public.app_flags f WHERE f.key = 'store_banner_ios'), false),
    'android', coalesce((SELECT f.enabled FROM public.app_flags f WHERE f.key = 'store_banner_android'), false)
  );
$$;

REVOKE ALL ON FUNCTION public.bw_store_banner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_store_banner() TO anon, authenticated;

COMMIT;
