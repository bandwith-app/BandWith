-- ============================================================================
-- 271 · A quote's lineup has nobody twice (urgent 12-20 #294).
--
-- Reopening a saved quote showed its lineup unticked ("4 of 5 selected", no
-- box ticked): a tap on Marta, already in the quote, added her a second time
-- (+$250), and 185's bw_quote_save_musicians stored both rows. The app no
-- longer sends anyone twice; builds already on phones still can, so the save
-- itself keeps one row per band member (the first one sent). Externals and
-- names without a profile stay as sent (two people can share a name).
--
-- Re-creates 185's bw_quote_save_musicians with the same signature, grants and
-- every check; only the INSERT's rows change. bw_quote_save_lineup and
-- bw_quote_save_with_lineup (185) call it, so all three saves get it.
-- No row is changed by the migration itself; no grant changes.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_quote_save_musicians(uuid, jsonb)') IS NULL
     OR to_regprocedure('public.bw_quote_admin_band(uuid)') IS NULL THEN
    RAISE EXCEPTION '271 needs 185 (bw_quote_save_musicians) and 099 (bw_quote_admin_band)';
  END IF;
END;
$guard$;

-- p_musicians: [{user_id, name, instrument, fee, is_external, is_available}]
-- Returns the rows saved, in the order given (a band member sent twice: once,
-- where they first appear).
CREATE OR REPLACE FUNCTION public.bw_quote_save_musicians(p_quote_id uuid, p_musicians jsonb)
RETURNS SETOF public.quote_musicians
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
BEGIN
  IF jsonb_typeof(p_musicians) IS DISTINCT FROM 'array' OR jsonb_array_length(p_musicians) > 100 THEN
    RAISE EXCEPTION 'p_musicians must be an array of at most 100' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_musicians) m
     WHERE nullif(btrim(coalesce(m ->> 'name', '')), '') IS NULL
        OR (m ->> 'fee') IS NOT NULL AND (m ->> 'fee') !~ '^\d{1,8}(\.\d{1,2})?$'
  ) THEN
    RAISE EXCEPTION 'Every musician needs a name and a valid fee' USING ERRCODE = '22023';
  END IF;

  -- One save at a time per quote; the old rows go and the new ones come in this transaction.
  PERFORM 1 FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  DELETE FROM public.quote_musicians qm WHERE qm.quote_id = p_quote_id;

  RETURN QUERY
    INSERT INTO public.quote_musicians (quote_id, user_id, name, instrument, fee, is_external, is_available)
    SELECT p_quote_id, x.uid, x.name, x.instrument, x.fee, x.is_external, x.is_available
      FROM (
        SELECT t.ord,
               -- Only someone of this band (a former member keeps no link, an external none).
               CASE WHEN (m ->> 'user_id') ~ '^[0-9a-fA-F-]{36}$'
                     AND EXISTS (SELECT 1 FROM public.band_members bm
                                  WHERE bm.band_id = v_band AND bm.user_id = (m ->> 'user_id')::uuid)
                    THEN (m ->> 'user_id')::uuid END AS uid,
               left(btrim(m ->> 'name'), 255) AS name,
               nullif(left(btrim(coalesce(m ->> 'instrument', '')), 100), '') AS instrument,
               coalesce((m ->> 'fee')::numeric, 0) AS fee,
               coalesce((m ->> 'is_external')::boolean, false) AS is_external,
               coalesce((m ->> 'is_available')::boolean, true) AS is_available
          FROM jsonb_array_elements(p_musicians) WITH ORDINALITY AS t(m, ord)
      ) x
     -- urgent 12-20 #294: a band member once (where they first appear).
     WHERE x.uid IS NULL
        OR NOT EXISTS (SELECT 1
                         FROM jsonb_array_elements(p_musicians) WITH ORDINALITY AS e(m, ord)
                        WHERE e.ord < x.ord
                          AND (e.m ->> 'user_id') ~ '^[0-9a-fA-F-]{36}$'
                          AND (e.m ->> 'user_id')::uuid = x.uid)
     ORDER BY x.ord
    RETURNING *;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_save_musicians(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_save_musicians(uuid, jsonb) TO authenticated;

COMMIT;
