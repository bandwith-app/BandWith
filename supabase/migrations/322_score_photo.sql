-- 322 · Photo to notes: who may read a page, how many, and where a reading
-- waits until its owner has checked it.
--
-- The photo itself is never stored: it goes through the edge function
-- (score-photo) to the reader and is gone. Here are only the notes that came
-- back, until the person accepts or discards them, 48 hours at most.
--
--  1. Which bands may: 130's band_features, key 'score_photo' (the list), with
--     platform_switches over it: a row there set to false stops everybody, the
--     list included; set to true it is on for every band. As this ships there
--     is no row in either: off for everybody.
--  2. score_photo_settings: how many pages a band has a month and how many
--     tries everybody together may cost a month. One row, service role only.
--  3. score_photo_jobs / score_photo_pages: one photographed part, its pages.
--  4. score_photo_tries: one row per try, for counting. No name, no content.
--  5. The functions the edge function calls. Each one checks the person again:
--     active member of the band, own job. Nobody else can call them.
--
-- Additive, idempotent. Test: supabase/tests/score_photo.pglite.mjs
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.band_features') IS NULL OR to_regclass('public.platform_switches') IS NULL THEN
    RAISE EXCEPTION '322 needs 130 (band_features, platform_switches)';
  END IF;
END
$guard$;

-- 2 · Limits ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.score_photo_settings (
  id                  boolean PRIMARY KEY DEFAULT true CHECK (id),
  pages_band_month    int NOT NULL DEFAULT 20 CHECK (pages_band_month >= 0),
  -- One person, in however many bands.
  tries_user_month    int NOT NULL DEFAULT 60 CHECK (tries_user_month >= 0),
  tries_total_month   int NOT NULL DEFAULT 500 CHECK (tries_total_month >= 0),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.score_photo_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- 3 · A photographed part -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.score_photo_jobs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id     uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pages       int NOT NULL CHECK (pages BETWEEN 1 AND 12),
  -- When the person said they may use this music.
  rights_at   timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS score_photo_jobs_user_idx ON public.score_photo_jobs (user_id, created_at);
CREATE INDEX IF NOT EXISTS score_photo_jobs_band_idx ON public.score_photo_jobs (band_id);
CREATE INDEX IF NOT EXISTS score_photo_jobs_created_idx ON public.score_photo_jobs (created_at);

CREATE TABLE IF NOT EXISTS public.score_photo_pages (
  job_id      uuid NOT NULL REFERENCES public.score_photo_jobs(id) ON DELETE CASCADE,
  page        int NOT NULL CHECK (page BETWEEN 1 AND 12),
  state       text NOT NULL DEFAULT 'reading' CHECK (state IN ('reading', 'done', 'failed')),
  -- Only the try that holds this may write the result.
  try_id      uuid NOT NULL,
  tries       int NOT NULL DEFAULT 1,
  started_at  timestamptz NOT NULL DEFAULT now(),
  first       jsonb,
  second      jsonb,
  PRIMARY KEY (job_id, page)
);

-- 4 · Counting ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.score_photo_tries (
  id          uuid PRIMARY KEY,
  band_id     uuid NOT NULL,
  -- Who asked, for this month's limit only: emptied when the month is over.
  user_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  at          timestamptz NOT NULL DEFAULT now(),
  -- false: it gave nothing, so it doesn't count for the band. It cost something, so it counts for the total.
  counts      boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS score_photo_tries_band_idx ON public.score_photo_tries (band_id, at);
CREATE INDEX IF NOT EXISTS score_photo_tries_user_idx ON public.score_photo_tries (user_id, at) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS score_photo_tries_at_idx ON public.score_photo_tries (at);

ALTER TABLE public.score_photo_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_photo_jobs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_photo_pages    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_photo_tries    ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.score_photo_settings, public.score_photo_jobs, public.score_photo_pages, public.score_photo_tries
  FROM PUBLIC, anon, authenticated;

-- 5 · The functions -----------------------------------------------------------
-- The same answer the app works out from bw_band_features (src/lib/flags.ts resolveFlag).
CREATE OR REPLACE FUNCTION public.bw_score_photo_on(p_band uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.platform_switches s WHERE s.key = 'score_photo' AND NOT s.enabled) THEN false
    ELSE coalesce(
      (SELECT f.enabled FROM public.band_features f WHERE f.band_id = p_band AND f.key = 'score_photo'),
      (SELECT s.enabled FROM public.platform_switches s WHERE s.key = 'score_photo'),
      false)
  END
$$;

CREATE OR REPLACE FUNCTION public.bw_score_photo_member(p_user uuid, p_band uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = p_band AND m.user_id = p_user AND m.is_active)
$$;

-- The month is New York's: that is the month the owner's bill and people here live in.
CREATE OR REPLACE FUNCTION public.bw_score_photo_month()
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT date_trunc('month', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York'
$$;

-- What is left under each limit. `why` is the limit's name: the refusal says it, for apps that will tell them apart.
CREATE OR REPLACE FUNCTION public.bw_score_photo_limits(p_band uuid, p_user uuid)
RETURNS TABLE (ord int, why text, n int)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.ord, v.why, v.n::int
  FROM public.score_photo_settings s, LATERAL (VALUES
    (1, 'band', s.pages_band_month - (SELECT count(*) FROM public.score_photo_tries t WHERE t.band_id = p_band AND t.counts AND t.at >= public.bw_score_photo_month())),
    -- Tries that gave nothing are free for the band, but not without end: one band can't use up everybody's.
    (2, 'band_tries', s.pages_band_month * 3 - (SELECT count(*) FROM public.score_photo_tries t WHERE t.band_id = p_band AND t.at >= public.bw_score_photo_month())),
    (3, 'person', s.tries_user_month - (SELECT count(*) FROM public.score_photo_tries t WHERE t.user_id = p_user AND t.at >= public.bw_score_photo_month())),
    (4, 'everybody', s.tries_total_month - (SELECT count(*) FROM public.score_photo_tries t WHERE t.at >= public.bw_score_photo_month()))
  ) AS v (ord, why, n)
$$;

CREATE OR REPLACE FUNCTION public.bw_score_photo_left(p_band uuid, p_user uuid)
RETURNS int
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT greatest(0, min(l.n)) FROM public.bw_score_photo_limits(p_band, p_user) l
$$;

-- The refusal: how many are left, and the limit that is nearest.
CREATE OR REPLACE FUNCTION public.bw_score_photo_short(p_band uuid, p_user uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('error', 'allowance', 'left', coalesce(public.bw_score_photo_left(p_band, p_user), 0),
    'why', (SELECT l.why FROM public.bw_score_photo_limits(p_band, p_user) l ORDER BY l.n, l.ord LIMIT 1))
$$;

-- A reader that never came back gave nothing: the page is the band's again.
CREATE OR REPLACE FUNCTION public.bw_score_photo_refund()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.score_photo_tries t SET counts = false
  FROM public.score_photo_pages p
  WHERE p.try_id = t.id AND t.counts AND p.state = 'reading' AND p.started_at <= now() - interval '7 minutes'
$$;

-- Readings nobody came back for: 48 hours. The counting rows: over a year.
CREATE OR REPLACE FUNCTION public.bw_score_photo_purge()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n int;
BEGIN
  PERFORM public.bw_score_photo_refund();
  UPDATE public.score_photo_tries SET user_id = NULL WHERE user_id IS NOT NULL AND at < public.bw_score_photo_month();
  DELETE FROM public.score_photo_jobs WHERE created_at < now() - interval '48 hours';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  DELETE FROM public.score_photo_tries WHERE at < now() - interval '400 days';
  RETURN v_n;
END;
$$;

CREATE OR REPLACE FUNCTION public.bw_score_photo_start(p_user uuid, p_band uuid, p_pages int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_left int;
  v_job uuid;
BEGIN
  -- Members first: nobody else learns which band is on the list.
  IF NOT public.bw_score_photo_member(p_user, p_band) THEN RETURN jsonb_build_object('error', 'member'); END IF;
  IF NOT public.bw_score_photo_on(p_band) THEN RETURN jsonb_build_object('error', 'off'); END IF;
  PERFORM public.bw_score_photo_refund();
  v_left := coalesce(public.bw_score_photo_left(p_band, p_user), 0);
  IF v_left < p_pages THEN RETURN public.bw_score_photo_short(p_band, p_user); END IF;
  -- A person works on a few parts at once at most: the oldest open ones go.
  DELETE FROM public.score_photo_jobs j
  WHERE j.user_id = p_user
    AND j.id NOT IN (SELECT k.id FROM public.score_photo_jobs k WHERE k.user_id = p_user ORDER BY k.created_at DESC LIMIT 9);
  INSERT INTO public.score_photo_jobs (band_id, user_id, pages) VALUES (p_band, p_user, p_pages) RETURNING id INTO v_job;
  RETURN jsonb_build_object('job', v_job, 'left', v_left);
END;
$$;

-- Takes the right to read one page, once: the allowance is checked and used
-- in the same step, so two phones can't both take the last page.
CREATE OR REPLACE FUNCTION public.bw_score_photo_claim(p_user uuid, p_job uuid, p_page int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.score_photo_jobs;
  v_page public.score_photo_pages;
  v_left int;
  v_try uuid := gen_random_uuid();
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_score_photo', 0));
  SELECT * INTO v_job FROM public.score_photo_jobs WHERE id = p_job AND user_id = p_user FOR UPDATE;
  IF NOT FOUND OR v_job.created_at < now() - interval '48 hours' OR p_page NOT BETWEEN 1 AND v_job.pages THEN
    RETURN jsonb_build_object('error', 'gone');
  END IF;
  IF NOT public.bw_score_photo_member(p_user, v_job.band_id) THEN RETURN jsonb_build_object('error', 'member'); END IF;
  IF NOT public.bw_score_photo_on(v_job.band_id) THEN RETURN jsonb_build_object('error', 'off'); END IF;

  PERFORM public.bw_score_photo_refund();
  SELECT * INTO v_page FROM public.score_photo_pages WHERE job_id = p_job AND page = p_page;
  IF FOUND THEN
    -- Being read now. After seven minutes the reader is gone: try again.
    IF v_page.state = 'reading' AND v_page.started_at > now() - interval '7 minutes' THEN
      RETURN jsonb_build_object('error', 'busy');
    END IF;
    IF v_page.tries >= 3 THEN RETURN jsonb_build_object('error', 'tries'); END IF;
  END IF;

  v_left := coalesce(public.bw_score_photo_left(v_job.band_id, p_user), 0);
  IF v_left < 1 THEN RETURN public.bw_score_photo_short(v_job.band_id, p_user); END IF;

  INSERT INTO public.score_photo_tries (id, band_id, user_id) VALUES (v_try, v_job.band_id, p_user);
  INSERT INTO public.score_photo_pages AS p (job_id, page, try_id) VALUES (p_job, p_page, v_try)
  ON CONFLICT (job_id, page) DO UPDATE
    SET state = 'reading', try_id = v_try, tries = p.tries + 1, started_at = now(), first = NULL, second = NULL;
  RETURN jsonb_build_object('try', v_try, 'left', v_left - 1);
END;
$$;

-- What a try found. Nothing found: the page is given back to the band.
CREATE OR REPLACE FUNCTION public.bw_score_photo_save(p_try uuid, p_first jsonb, p_second jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_first jsonb := coalesce(p_first, p_second);
  v_second jsonb := CASE WHEN p_first IS NULL THEN NULL ELSE p_second END;
  v_saved boolean;
BEGIN
  UPDATE public.score_photo_pages
  SET state = CASE WHEN v_first IS NULL THEN 'failed' ELSE 'done' END, first = v_first, second = v_second
  WHERE try_id = p_try AND state = 'reading';
  v_saved := FOUND;
  IF v_first IS NULL THEN
    UPDATE public.score_photo_tries SET counts = false WHERE id = p_try;
  END IF;
  RETURN v_saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.bw_score_photo_status(p_user uuid, p_job uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.score_photo_jobs;
BEGIN
  SELECT * INTO v_job FROM public.score_photo_jobs WHERE id = p_job AND user_id = p_user AND created_at >= now() - interval '48 hours';
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'gone'); END IF;
  IF NOT public.bw_score_photo_member(p_user, v_job.band_id) THEN RETURN jsonb_build_object('error', 'member'); END IF;
  RETURN jsonb_build_object(
    'left', public.bw_score_photo_left(v_job.band_id, p_user),
    'pages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'page', p.page,
        'state', CASE WHEN p.state = 'reading' AND p.started_at <= now() - interval '7 minutes' THEN 'failed' ELSE p.state END,
        'canRetry', p.tries < 3,
        'first', p.first,
        'second', p.second) ORDER BY p.page)
      FROM public.score_photo_pages p WHERE p.job_id = p_job), '[]'::jsonb));
END;
$$;

-- Accepted or discarded: the readings go at once.
CREATE OR REPLACE FUNCTION public.bw_score_photo_close(p_user uuid, p_job uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.bw_score_photo_refund();
  DELETE FROM public.score_photo_jobs WHERE id = p_job AND user_id = p_user;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION
  public.bw_score_photo_on(uuid),
  public.bw_score_photo_member(uuid, uuid),
  public.bw_score_photo_month(),
  public.bw_score_photo_limits(uuid, uuid),
  public.bw_score_photo_left(uuid, uuid),
  public.bw_score_photo_short(uuid, uuid),
  public.bw_score_photo_refund(),
  public.bw_score_photo_purge(),
  public.bw_score_photo_start(uuid, uuid, int),
  public.bw_score_photo_claim(uuid, uuid, int),
  public.bw_score_photo_save(uuid, jsonb, jsonb),
  public.bw_score_photo_status(uuid, uuid),
  public.bw_score_photo_close(uuid, uuid)
FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.score_photo_settings, public.score_photo_jobs, public.score_photo_pages, public.score_photo_tries TO service_role;
GRANT EXECUTE ON FUNCTION
  public.bw_score_photo_start(uuid, uuid, int),
  public.bw_score_photo_claim(uuid, uuid, int),
  public.bw_score_photo_save(uuid, jsonb, jsonb),
  public.bw_score_photo_status(uuid, uuid),
  public.bw_score_photo_close(uuid, uuid)
TO service_role;

DO $$
BEGIN
  PERFORM cron.unschedule('bw-score-photo-purge')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-score-photo-purge');
  PERFORM cron.schedule('bw-score-photo-purge', '23 * * * *', 'SELECT public.bw_score_photo_purge()');
END;
$$;

COMMIT;
