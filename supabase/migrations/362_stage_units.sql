-- ============================================================================
-- 362: one rule for a band's stage units (feet or meters), for members and for the venue (2.1)
-- ----------------------------------------------------------------------------
-- An admin's choice (bands.settings.stage_units), else the band's country, else the place bands.time_zone (216)
-- names, else its currency. The country is admins only, so members and the app's rider read "meters" or "feet"
-- by currency alone: a band in the US with no country and euros (the default before Dec 22) read meters, a band
-- in New Zealand with dollars read feet, and a band with country US and euros read feet in settings and meters
-- on the rider.
--
-- bw_stage_units_of(band) is the rule (no app can call it). bw_my_stage_units() gives each member 'metric' or
-- 'imperial' for their bands: neither the country nor anything else leaves it. bw_rider_view (209) and
-- bw_contract_view (297) ask the same rule.
--
-- Feet: the US with its zones, and Puerto Rico, the US Virgin Islands, Guam, the Northern Marianas and American
-- Samoa. Meters everywhere else, the UK and Canada too.
--
-- Additive: two functions, one line in two live bodies. No row changed. Idempotent. Needs 216, 209 and 297.
-- Run 209 or 297 again: the whole order, 362 last, is in docs/release-checklist.md, step 1. An app of before doesn't call bw_my_stage_units and reads as before; the
-- new app without 362 does too.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_362_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_362_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 362: % is not as 362 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_my_stage_units();
-- DROP FUNCTION IF EXISTS public.bw_stage_units_of(uuid);
-- DROP FUNCTION IF EXISTS public.bw_362_lines();
-- COMMIT;
-- @end
-- Check: supabase/checks/362_stage_units.sql. Test: supabase/tests/stage_units.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_rider_view(text,boolean)') IS NULL OR to_regprocedure('public.bw_contract_view(text,boolean)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'bands' AND c.column_name = 'time_zone') THEN
    RAISE EXCEPTION '362 needs 209, 216 and 297';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.bw_stage_units_of(p_band_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $f$
  SELECT CASE
    WHEN b.settings ->> 'stage_units' IN ('metric', 'imperial') THEN b.settings ->> 'stage_units'
    WHEN nullif(btrim(coalesce(b.pricing_settings ->> 'country', '')), '') IS NOT NULL
      THEN CASE WHEN upper(btrim(b.pricing_settings ->> 'country')) IN ('US', 'PR', 'VI', 'GU', 'MP', 'AS') THEN 'imperial' ELSE 'metric' END
    -- The US and its territories, by every name a device may give the zone.
    WHEN b.time_zone LIKE 'US/%' OR b.time_zone LIKE 'America/Indiana/%' OR b.time_zone LIKE 'America/Kentucky/%'
      OR b.time_zone LIKE 'America/North_Dakota/%' OR b.time_zone = ANY (ARRAY[
        'America/New_York', 'America/Detroit', 'America/Chicago', 'America/Menominee', 'America/Denver', 'America/Boise',
        'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'America/Juneau', 'America/Sitka',
        'America/Metlakatla', 'America/Yakutat', 'America/Nome', 'America/Adak', 'America/Atka', 'America/Indianapolis',
        'America/Fort_Wayne', 'America/Louisville', 'America/Knox_IN', 'America/Shiprock', 'Navajo',
        'Pacific/Honolulu', 'Pacific/Johnston', 'Pacific/Midway', 'Pacific/Wake',
        'America/Puerto_Rico', 'America/St_Thomas', 'America/Virgin', 'Pacific/Guam', 'Pacific/Saipan',
        'Pacific/Pago_Pago', 'Pacific/Samoa']) THEN 'imperial'
    -- Any other zone that names a place (UTC, GMT, EST and Etc/... name none).
    WHEN b.time_zone ~ '^(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific|Brazil|Canada|Chile|Mexico)/' THEN 'metric'
    WHEN upper(btrim(coalesce(b.pricing_currency, ''))) = 'USD' THEN 'imperial'
    ELSE 'metric'
  END
  FROM public.bands b WHERE b.id = p_band_id;
$f$;
REVOKE ALL ON FUNCTION public.bw_stage_units_of(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_my_stage_units()
RETURNS TABLE (band_id uuid, units text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $f$
  SELECT DISTINCT m.band_id, public.bw_stage_units_of(m.band_id)
    FROM public.band_members m
   WHERE m.user_id = auth.uid() AND public.bw_is_band_member(m.band_id);
$f$;
REVOKE ALL ON FUNCTION public.bw_my_stage_units() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_stage_units() TO authenticated;

-- What changes in the two venue functions. Kept, so the undo and the check read the same line.
CREATE OR REPLACE FUNCTION public.bw_362_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  SELECT v.fn, $a$CASE
             WHEN b.settings ->> 'stage_units' IN ('metric', 'imperial') THEN b.settings ->> 'stage_units'
             WHEN nullif(btrim(coalesce(b.pricing_settings ->> 'country', '')), '') IS NOT NULL
               THEN CASE WHEN upper(btrim(b.pricing_settings ->> 'country')) = 'US' THEN 'imperial' ELSE 'metric' END
             WHEN upper(btrim(coalesce(b.pricing_currency, ''))) = 'USD' THEN 'imperial'
             ELSE 'metric'
           END$a$::text, 'public.bw_stage_units_of(b.id) /* 362 */'::text
    FROM (VALUES ('public.bw_rider_view(text,boolean)'), ('public.bw_contract_view(text,boolean)')) v(fn);
$f$;
REVOKE ALL ON FUNCTION public.bw_362_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_362_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '362: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
