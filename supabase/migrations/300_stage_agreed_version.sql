-- ============================================================================
-- 300 · Stage and rider: "Venue agreed" holds for the version the venue agreed
--       to, and two admins on the same stage never overwrite each other
--       (Dec 20 feedback, block 8, cases 259 and 260).
--
-- 259. The venue answered "Looks good" (210), then an admin changed the plot:
--      "Venue agreed" stayed on, for a stage the venue never saw. Now any
--      change to what the venue agrees to (plots, plot extras, inputs and
--      their details, monitor mixes, mixer, band brings, venue provides)
--      while it is agreed turns it off, in a trigger, so every path is
--      covered (the app, older app builds, "Update gigs coming up", any
--      client). The trigger stamps event_stage.agreed_reset_at: the app says
--      "Changed after the venue agreed" and offers to send the new version.
--      The stamp goes away when anyone says something about the agreement
--      again (a tick or untick, the venue's next answer) or the rider gets a
--      new version (a trigger on contracts). Ticking "The venue agreed" in
--      the same save as a change keeps the tick: that is the admin's word.
--      Day of show (show_info: contact, doors, curfew) is the band's own
--      logistics: changing it does not undo the agreement.
--
-- 260. Two admins on the same stage: the second save wrote its whole stale
--      row over the first one's changes and over the venue's answer. Now
--      every row has a revision, raised by the trigger on each change the
--      band can see. bw_save_event_stage(event, stage, expected revision)
--      writes only while the row is still at the revision the screen loaded
--      (row locked while compared); else it writes nothing and returns the
--      stored stage and who changed it, and the app asks "Marta changed the
--      stage" [See both] [Use mine]. An update that sets `revision` to
--      anything but the stored one is refused (40001), so a stale revision
--      never goes through another door either.
--
-- Columns: event_stage.revision bigint (0 for every row), agreed_reset_at
-- timestamptz (null). Clients can clear agreed_reset_at, never set it; the
-- revision only moves through the trigger. A save that changes nothing the
-- band sees keeps the revision, updated_at and updated_by.
--
-- SECURITY INVOKER for the save: event_stage's policies (092, 178) decide who
-- writes, as for the direct upsert the app did before (admins of the gig's
-- band). Older app builds keep upserting directly: the agreement rule holds
-- for them too; only the revision check needs this function.
--
--      The venue may then give the same "Looks good" on the same link: 210
--      records an identical answer once, so bw_rider_answer is re-created
--      here with that rule skipped for an answer older than the mark.
--
-- Additive: two columns, two trigger functions, one RPC, one trigger on
-- contracts. Two existing functions are re-created, 210's bw_rider_answer (one
-- more optional argument, p_seen: a call without it works as before) and
-- bw_rider_answer_view (it also gives the key p_seen sends back), with the same
-- SECURITY DEFINER, search_path and grants; no policy or row is changed. Needs
-- 210. Safe to run more than once.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.event_stage') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'event_stage' AND column_name = 'monitor_mixes')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'event_stage' AND column_name = 'plot_extras')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'event_stage' AND column_name = 'input_details') THEN
    RAISE EXCEPTION '300 needs 092, 205, 206 and 209 (event_stage with input_details, plot_extras, monitor_mixes)';
  END IF;
  IF to_regclass('public.rider_answers') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'bw_rider_answer') THEN
    RAISE EXCEPTION '300 needs 210 (rider_answers and bw_rider_answer)';
  END IF;
END;
$guard$;

-- --------------------------------------------------------------------
-- 1. The columns
-- --------------------------------------------------------------------

ALTER TABLE public.event_stage ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 0;
ALTER TABLE public.event_stage ADD COLUMN IF NOT EXISTS agreed_reset_at timestamptz;

-- As 205/206/209 do: column grants next to 092's table grant, in case
-- event_stage moves to column grants.
-- Only reading them: the trigger keeps the revision, and a client may only
-- clear the mark (the trigger refuses setting it).
GRANT SELECT (revision, agreed_reset_at), UPDATE (agreed_reset_at) ON public.event_stage TO authenticated;

-- --------------------------------------------------------------------
-- 2. The trigger: revision, and "venue agreed" for that version only
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_trg_event_stage_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_content boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- A new row starts unmarked, at revision 0, whatever the client sent (a
    -- huge revision would make the row impossible to change).
    NEW.agreed_reset_at := NULL;
    NEW.revision := 0;
    RETURN NEW;
  END IF;

  -- 260: an update written from an older read never goes through.
  IF NEW.revision IS DISTINCT FROM OLD.revision THEN
    RAISE EXCEPTION 'stage_changed: someone changed this stage since it was loaded'
      USING ERRCODE = '40001', HINT = 'Load the stage again and compare.';
  END IF;

  -- The mark is the server's: a client can clear it, never set it.
  IF NEW.agreed_reset_at IS NOT NULL AND NEW.agreed_reset_at IS DISTINCT FROM OLD.agreed_reset_at THEN
    NEW.agreed_reset_at := OLD.agreed_reset_at;
  END IF;

  -- 259: an app from before 300 never reads the reset back, so its next save
  -- sends the old "agreed" again. While the stage is marked, only the save
  -- of 300 (bw_save_event_stage) or the venue's own answer (210, no account)
  -- may turn the agreement back on.
  IF OLD.agreed_reset_at IS NOT NULL AND NOT OLD.venue_agreed AND NEW.venue_agreed
     AND auth.uid() IS NOT NULL
     AND coalesce(current_setting('bw.stage_save', true), '') <> '1' THEN
    NEW.venue_agreed := false;
  END IF;

  -- 259: what the venue agrees to.
  v_content := (NEW.plots, NEW.plot_extras, NEW.inputs, NEW.input_details, NEW.monitor_mixes,
                NEW.mixer, NEW.band_brings, NEW.venue_provides)
               IS DISTINCT FROM
               (OLD.plots, OLD.plot_extras, OLD.inputs, OLD.input_details, OLD.monitor_mixes,
                OLD.mixer, OLD.band_brings, OLD.venue_provides);
  IF v_content AND OLD.venue_agreed AND NEW.venue_agreed THEN
    -- Changed after the venue agreed: not agreed any more, and marked so.
    NEW.venue_agreed := false;
    NEW.agreed_reset_at := now();
  ELSIF NEW.venue_agreed IS DISTINCT FROM OLD.venue_agreed THEN
    -- Someone said something about the agreement since (a tick, an untick,
    -- the venue's answer): the old mark no longer applies.
    NEW.agreed_reset_at := NULL;
  END IF;

  IF v_content OR NEW.venue_agreed IS DISTINCT FROM OLD.venue_agreed OR NEW.show_info IS DISTINCT FROM OLD.show_info THEN
    NEW.revision := OLD.revision + 1;
  ELSE
    -- Nothing the band sees changed: the stage keeps who changed it last, and when.
    -- Not a deleted account's id, though: its ON DELETE SET NULL (092) runs
    -- through here with no one signed in, and the empty value stays.
    NEW.updated_at := OLD.updated_at;
    IF NEW.updated_by IS NOT NULL THEN
      NEW.updated_by := OLD.updated_by;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_event_stage_revision() FROM PUBLIC, anon, authenticated;

-- Named to fire after 092's event_stage_touch (BEFORE triggers run in name
-- order), so a save that changes nothing can put its updated_by back.
DROP TRIGGER IF EXISTS event_stage_version ON public.event_stage;
CREATE TRIGGER event_stage_version
  BEFORE INSERT OR UPDATE ON public.event_stage
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_stage_revision();

-- --------------------------------------------------------------------
-- 3. A new rider version: the mark goes, the venue reads the new one
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_trg_rider_version_unmark()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.event_id IS NOT NULL THEN
    UPDATE public.event_stage s SET agreed_reset_at = NULL
     WHERE s.event_id = NEW.event_id AND s.agreed_reset_at IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_rider_version_unmark() FROM PUBLIC, anon, authenticated;

-- After 210's bw_contracts_rider_version_reset (AFTER triggers run in name order).
DROP TRIGGER IF EXISTS bw_contracts_rider_version_unmark ON public.contracts;
CREATE TRIGGER bw_contracts_rider_version_unmark
  AFTER UPDATE OF version ON public.contracts
  FOR EACH ROW
  WHEN (NEW.type = 'rider' AND NEW.version IS DISTINCT FROM OLD.version)
  EXECUTE FUNCTION public.bw_trg_rider_version_unmark();

-- --------------------------------------------------------------------
-- 4. The save: only over the revision the screen loaded
-- --------------------------------------------------------------------

-- p_stage: the columns to write (plots, inputs, input_details, plot_extras,
-- show_info, monitor_mixes, mixer, band_brings, venue_provides,
-- venue_agreed); a column left out is kept. p_expected: the revision the
-- screen loaded, null when it found no row.
--   { "saved": true,  "revision": n, "stage": <row> }
--   { "saved": false, "stage": <stored row>, "by": <uuid or null>, "by_name": <name or null> }
-- by null: the venue's answer (no account) or the server.
CREATE OR REPLACE FUNCTION public.bw_save_event_stage(p_event_id uuid, p_stage jsonb, p_expected bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_allowed text[] := ARRAY['plots', 'inputs', 'input_details', 'plot_extras', 'show_info', 'monitor_mixes',
                            'mixer', 'band_brings', 'venue_provides', 'venue_agreed'];
  v_stage jsonb := CASE WHEN p_stage IS NULL OR jsonb_typeof(p_stage) = 'null' THEN '{}'::jsonb ELSE p_stage END;
  v_bad text[];
  v_row public.event_stage;
  v_set text;
  v_cols text;
  v_vals text;
  v_n int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF p_event_id IS NULL OR jsonb_typeof(v_stage) <> 'object' THEN
    RAISE EXCEPTION 'A gig and its stage are needed' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(k) INTO v_bad FROM jsonb_object_keys(v_stage) AS k WHERE k <> ALL (v_allowed);
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'These stage fields can''t be saved here: %', array_to_string(v_bad, ', ') USING ERRCODE = '22023';
  END IF;
  -- The trigger knows this save reads what it writes over (an admin's tick counts).
  PERFORM set_config('bw.stage_save', '1', true);

  -- Locks the row; the update policy applies, so only those who may change it find it.
  SELECT * INTO v_row FROM public.event_stage s WHERE s.event_id = p_event_id FOR UPDATE;
  IF FOUND THEN
    IF v_row.revision IS DISTINCT FROM p_expected THEN
      RETURN jsonb_build_object('saved', false, 'stage', to_jsonb(v_row), 'by', v_row.updated_by,
        'by_name', (SELECT nullif(btrim(p.full_name), '') FROM public.profiles p WHERE p.id = v_row.updated_by));
    END IF;
    SELECT string_agg(format('%I = r.%I', k, k), ', ') INTO v_set FROM jsonb_object_keys(v_stage) AS k;
    IF v_set IS NOT NULL THEN
      EXECUTE format('UPDATE public.event_stage s SET %s FROM jsonb_populate_record(NULL::public.event_stage, $1) r WHERE s.event_id = $2', v_set)
        USING v_stage, p_event_id;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n = 0 THEN
        RAISE EXCEPTION 'Only band admins can change the stage' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    -- No row the user may change: a new one (the insert policy decides; a
    -- member or someone outside the band is refused here).
    SELECT coalesce(string_agg(format(', %I', k), ''), ''), coalesce(string_agg(format(', r.%I', k), ''), '')
      INTO v_cols, v_vals FROM jsonb_object_keys(v_stage) AS k;
    EXECUTE format('INSERT INTO public.event_stage (event_id, band_id%s) SELECT $2, public.bw_event_band_id($2)%s
                      FROM jsonb_populate_record(NULL::public.event_stage, $1) r ON CONFLICT (event_id) DO NOTHING', v_cols, v_vals)
      USING v_stage, p_event_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 THEN
      -- Someone else made it meanwhile: compare first.
      SELECT * INTO v_row FROM public.event_stage s WHERE s.event_id = p_event_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Only band admins can change the stage' USING ERRCODE = '42501';
      END IF;
      RETURN jsonb_build_object('saved', false, 'stage', to_jsonb(v_row), 'by', v_row.updated_by,
        'by_name', (SELECT nullif(btrim(p.full_name), '') FROM public.profiles p WHERE p.id = v_row.updated_by));
    END IF;
  END IF;

  SELECT * INTO v_row FROM public.event_stage s WHERE s.event_id = p_event_id;
  RETURN jsonb_build_object('saved', true, 'revision', v_row.revision, 'stage', to_jsonb(v_row));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_save_event_stage(uuid, jsonb, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_save_event_stage(uuid, jsonb, bigint) TO authenticated;

-- --------------------------------------------------------------------
-- 5. The venue's same answer again, after a change
-- --------------------------------------------------------------------

-- 210's bw_rider_answer, unchanged but for the "same answer again" return:
-- it no longer applies to an answer older than the stage's mark, so the
-- venue's second "Looks good" on the same link counts (recorded, the stage
-- agreed, the admins told).
-- And an answer is for what the venue has on its page (audit 12-21): a stage
-- changed while the page was open keeps the rider's version, so "Looks good"
-- could agree to a stage nobody showed the venue. The page gets a key of what it
-- shows and sends it back; when they differ nothing is recorded ("stale").

-- What the venue reads, as one key: the version, the notes and the stage, not
-- its own "agreed".
CREATE OR REPLACE FUNCTION public.bw_rider_seen_key(p_contract_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT md5(jsonb_build_array(c.version, c.content, s.event_id, s.plots, s.inputs, s.input_details, s.plot_extras, s.show_info,
                               s.monitor_mixes, s.mixer, s.band_brings, s.venue_provides)::text)
    FROM public.contracts c LEFT JOIN public.event_stage s ON s.event_id = c.event_id
   WHERE c.id = p_contract_id;
$$;
REVOKE ALL ON FUNCTION public.bw_rider_seen_key(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_rider_answer_view(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT c.id INTO v_id FROM public.contracts c WHERE c.view_token = p_token AND c.type = 'rider';
  IF v_id IS NULL THEN RETURN NULL; END IF;
  RETURN public.bw_rider_answer_state(v_id) || jsonb_build_object('seen', public.bw_rider_seen_key(v_id));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rider_answer_view(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_rider_answer_view(text) TO anon, authenticated;

-- One function, not two: a call without p_seen must find exactly one.
DROP FUNCTION IF EXISTS public.bw_rider_answer(text, text, text, text, text, int);
CREATE OR REPLACE FUNCTION public.bw_rider_answer(
  p_token text,
  p_answer text,
  p_name text,
  p_role text,
  p_note text DEFAULT NULL,
  p_version int DEFAULT NULL,
  p_seen text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.contracts;
  v_answer text := lower(btrim(coalesce(p_answer, '')));
  v_name text := nullif(left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 80), '');
  v_role text := nullif(left(regexp_replace(btrim(coalesce(p_role, '')), '\s+', ' ', 'g'), 80), '');
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
  v_state jsonb;
  v_last public.rider_answers;
  v_hour int;
  v_day int;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  -- The lock makes two taps at once count one after the other.
  SELECT * INTO v_c FROM public.contracts c WHERE c.view_token = p_token AND c.type = 'rider' FOR UPDATE;
  IF v_c.id IS NULL THEN RETURN NULL; END IF;

  IF v_answer NOT IN ('ok', 'changes') THEN
    RAISE EXCEPTION 'Answer must be ok or changes' USING ERRCODE = '22023';
  END IF;
  IF v_name IS NULL OR length(v_name) < 2 THEN
    RAISE EXCEPTION 'Type your name' USING ERRCODE = '22023';
  END IF;
  IF v_role IS NULL OR length(v_role) < 2 THEN
    RAISE EXCEPTION 'Type your role' USING ERRCODE = '22023';
  END IF;
  IF v_answer = 'changes' AND v_note IS NULL THEN
    RAISE EXCEPTION 'Say what needs to change' USING ERRCODE = '22023';
  END IF;

  v_state := public.bw_rider_answer_state(v_c.id);
  -- The gig is over: nothing to answer any more.
  IF NOT (v_state ->> 'open')::boolean THEN
    RETURN v_state || jsonb_build_object('closed', true);
  END IF;
  -- The band replaced the version the venue was reading: show the new one first.
  IF p_version IS NOT NULL AND p_version <> v_c.version THEN
    RETURN v_state || jsonb_build_object('stale', true);
  END IF;
  -- Or changed what is on it. The stage is held, so it can't change before the answer is in.
  IF p_seen IS NOT NULL THEN
    PERFORM 1 FROM public.event_stage s WHERE s.event_id = v_c.event_id FOR UPDATE;
    IF p_seen <> public.bw_rider_seen_key(v_c.id) THEN
      RETURN v_state || jsonb_build_object('stale', true);
    END IF;
  END IF;

  -- The same answer again (a double tap, a reload): recorded once. Not when
  -- the stage changed since it (300's mark): that "Looks good" was for the
  -- stage before, and this one is for the stage on the page now.
  SELECT * INTO v_last FROM public.rider_answers a
   WHERE a.contract_id = v_c.id ORDER BY a.created_at DESC, a.id DESC LIMIT 1;
  IF v_last.id IS NOT NULL AND v_last.version = v_c.version AND v_last.answer = v_answer
     AND v_last.name = v_name AND v_last.role = v_role AND v_last.note IS NOT DISTINCT FROM v_note
     AND NOT EXISTS (SELECT 1 FROM public.event_stage s
                      WHERE s.event_id = v_c.event_id AND s.agreed_reset_at > v_last.created_at) THEN
    RETURN v_state;
  END IF;

  SELECT count(*) FILTER (WHERE a.created_at > now() - interval '1 hour'), count(*)
    INTO v_hour, v_day
    FROM public.rider_answers a
   WHERE a.contract_id = v_c.id AND a.created_at > now() - interval '1 day';
  IF v_hour >= 6 OR v_day >= 20 THEN
    RAISE EXCEPTION 'Too many answers, try again later' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.rider_answers (contract_id, band_id, event_id, version, answer, name, role, note)
  VALUES (v_c.id, v_c.band_id, v_c.event_id, v_c.version, v_answer, v_name, v_role, v_note);

  -- Whoever answers has seen it.
  UPDATE public.contracts c
     SET viewed_at = coalesce(c.viewed_at, now()),
         sent_at = coalesce(c.sent_at, now()),
         status = CASE WHEN c.status IN ('draft', 'sent') THEN 'viewed' ELSE c.status END,
         updated_at = now()
   WHERE c.id = v_c.id;

  -- "Venue agreed" on the gig's stage follows the answer.
  IF v_c.event_id IS NOT NULL THEN
    UPDATE public.event_stage s
       SET venue_agreed = (v_answer = 'ok')
     WHERE s.event_id = v_c.event_id AND s.venue_agreed IS DISTINCT FROM (v_answer = 'ok');
  END IF;

  PERFORM public.bw_rider_answer_notify(v_c.id, v_answer, v_name, v_role, v_note);
  RETURN public.bw_rider_answer_state(v_c.id);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rider_answer(text, text, text, text, text, int, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_rider_answer(text, text, text, text, text, int, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
