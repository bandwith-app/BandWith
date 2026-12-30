-- ============================================================================
-- 370: a song asked for from its own page, "Ask to practice" (2.2)
-- ----------------------------------------------------------------------------
-- What was there: a song is in somebody's To practice only from a note written at a rehearsal (132). Added:
--
--  1. A note with no rehearsal behind it: an admin asks some of the band, or all of it, to practice a song of the
--     band. The same two tables: event_id is empty, scope 'members', the people in rehearsal_note_assignees,
--     who mark it practiced as they do today. Only an admin writes one, and never of a song that is only suggested.
--     A rehearsal's note keeps its rehearsal, and an ask never gets one.
--  2. One ask a song for each person: a newer one takes the place of the one before, by when it was asked. The app
--     says how long ago (asked_ago, seconds), so a device whose clock is wrong asks at the right time. One that waited on a device with no signal, or is sent a second time, never comes
--     back over a newer one, and tells nobody.
--  3. They are told at once, one notice each, in their language, that opens the song. It is a 'song_updated' row,
--     so the apps already out open the song too. Asked of a song just added, "New song" is not told to them as well (337).
--  4. The song deleted: its asks go with it.
--
-- The apps already out leave out a note with no event: nothing changes in them, but the notice.
-- Additive: no row changed; one new column, written by the app and not read (created_at of an ask is that time). Idempotent. Needs 132, 167, 298, 337.
-- Run 132 or 298 again: run 370 again.
--
-- To take it off (what was asked goes; the rehearsals' notes stay):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS rehearsal_note_assignees_asked ON public.rehearsal_note_assignees;
-- DROP TRIGGER IF EXISTS rehearsal_notes_kind_stays ON public.rehearsal_notes;
-- DROP TRIGGER IF EXISTS rehearsal_notes_song_gone ON public.rehearsal_notes;
-- DROP FUNCTION IF EXISTS public.bw_trg_practice_asked(), public.bw_trg_note_kind_stays(), public.bw_trg_ask_song_gone(), public.bw_practice_text(text, text, jsonb);
-- DELETE FROM public.rehearsal_notes WHERE event_id IS NULL;
-- ALTER TABLE public.rehearsal_notes DROP COLUMN IF EXISTS asked_ago;
-- ALTER TABLE public.rehearsal_notes DROP CONSTRAINT IF EXISTS rehearsal_notes_ask_to_people;
-- ALTER TABLE public.rehearsal_notes ALTER COLUMN event_id SET NOT NULL;
-- DROP POLICY IF EXISTS rehearsal_notes_insert ON public.rehearsal_notes;
-- CREATE POLICY rehearsal_notes_insert ON public.rehearsal_notes FOR INSERT TO authenticated
--   WITH CHECK (public.bw_is_band_member(band_id) AND public.bw_event_band_id(event_id) = band_id AND created_by = auth.uid());
-- DROP POLICY IF EXISTS rehearsal_notes_update ON public.rehearsal_notes;
-- CREATE POLICY rehearsal_notes_update ON public.rehearsal_notes FOR UPDATE TO authenticated
--   USING (public.bw_is_band_member(band_id) AND (public.bw_is_band_admin(band_id) OR created_by = auth.uid()))
--   WITH CHECK (public.bw_is_band_member(band_id) AND public.bw_event_band_id(event_id) = band_id);
-- COMMIT;
-- @end
-- Check: supabase/checks/370_ask_to_practice.sql. Test: supabase/tests/ask_to_practice.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regclass('public.song_notice_queue') IS NULL OR to_regprocedure('public.bw_notify(uuid[], uuid, text, text, text, jsonb, uuid, text, interval)') IS NULL THEN
    RAISE EXCEPTION '370 needs 132, 298 and 337';
  END IF;
END
$guard$;

ALTER TABLE public.rehearsal_notes ALTER COLUMN event_id DROP NOT NULL;
ALTER TABLE public.rehearsal_notes DROP CONSTRAINT IF EXISTS rehearsal_notes_ask_to_people;
ALTER TABLE public.rehearsal_notes ADD CONSTRAINT rehearsal_notes_ask_to_people CHECK (event_id IS NOT NULL OR (scope = 'members' AND session_id IS NULL AND status <> 'marked'));
ALTER TABLE public.rehearsal_notes ADD COLUMN IF NOT EXISTS asked_ago integer;
GRANT INSERT (asked_ago) ON public.rehearsal_notes TO authenticated;
COMMENT ON COLUMN public.rehearsal_notes.asked_ago IS 'An ask to practice (370): seconds between asking and sending. created_at is when it was asked.';
COMMENT ON COLUMN public.rehearsal_notes.event_id IS 'The rehearsal. Empty: an admin asked for the song from its own page (370).';

-- ── Who writes one ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS rehearsal_notes_insert ON public.rehearsal_notes;
CREATE POLICY rehearsal_notes_insert ON public.rehearsal_notes
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_band_member(band_id)
    AND created_by = auth.uid()
    AND (
      public.bw_event_band_id(event_id) = band_id
      OR (event_id IS NULL AND public.bw_is_band_admin(band_id)
          AND EXISTS (SELECT 1 FROM public.songs s WHERE s.id = rehearsal_notes.song_id AND s.band_id = rehearsal_notes.band_id
                         AND coalesce(s.status, '') NOT IN ('suggested', 'archived')))
    )
  );
DROP POLICY IF EXISTS rehearsal_notes_update ON public.rehearsal_notes;
CREATE POLICY rehearsal_notes_update ON public.rehearsal_notes
  FOR UPDATE TO authenticated
  USING (public.bw_is_band_member(band_id) AND (public.bw_is_band_admin(band_id) OR created_by = auth.uid()))
  WITH CHECK (
    public.bw_is_band_member(band_id)
    AND (
      public.bw_event_band_id(event_id) = band_id
      OR (event_id IS NULL AND public.bw_is_band_admin(band_id)
          AND EXISTS (SELECT 1 FROM public.songs s WHERE s.id = rehearsal_notes.song_id AND s.band_id = rehearsal_notes.band_id))
    )
  );

-- After 132's guard (by name): what a note is never changes; an ask is of when it was asked.
CREATE OR REPLACE FUNCTION public.bw_trg_note_kind_stays()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.asked_ago := CASE WHEN NEW.event_id IS NULL THEN greatest(coalesce(NEW.asked_ago, 0), 0) END;
    NEW.created_at := NEW.created_at - make_interval(secs => coalesce(NEW.asked_ago, 0));
    RETURN NEW;
  END IF;
  IF (OLD.event_id IS NULL) <> (NEW.event_id IS NULL) THEN
    RAISE EXCEPTION 'A note keeps its rehearsal' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS rehearsal_notes_kind_stays ON public.rehearsal_notes;
CREATE TRIGGER rehearsal_notes_kind_stays BEFORE INSERT OR UPDATE ON public.rehearsal_notes
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_note_kind_stays();

-- The song deleted (its id is emptied, 132): there is nothing left to practice.
CREATE OR REPLACE FUNCTION public.bw_trg_ask_song_gone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM rehearsal_notes WHERE id = NEW.id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS rehearsal_notes_song_gone ON public.rehearsal_notes;
CREATE TRIGGER rehearsal_notes_song_gone AFTER UPDATE OF song_id ON public.rehearsal_notes
  FOR EACH ROW WHEN (NEW.event_id IS NULL AND NEW.song_id IS NULL) EXECUTE FUNCTION public.bw_trg_ask_song_gone();

-- ── The words ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_practice_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}')
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  j jsonb;
  v text;
  k text;
BEGIN
  j := (CASE p_key
    WHEN 'title' THEN '{"en":"To practice · {song}","it":"Da studiare · {song}","es":"Para practicar · {song}","fr":"À travailler · {song}","de":"Zum Üben · {song}","pt":"Para praticar · {song}"}'
    WHEN 'asks' THEN '{"en":"{who} asks you to practice it.","it":"{who} ti chiede di studiarlo.","es":"{who} te pide que la practiques.","fr":"{who} te demande de le travailler.","de":"{who} bittet dich, ihn zu üben.","pt":"{who} pede para você praticar."}'
    WHEN 'asked' THEN '{"en":"The band asks you to practice it.","it":"La band ti chiede di studiarlo.","es":"La banda te pide que la practiques.","fr":"Le groupe te demande de le travailler.","de":"Die Band bittet dich, ihn zu üben.","pt":"A banda pede para você praticar."}'
  END)::jsonb;
  v := coalesce(j ->> p_lang, j ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}')) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$$;

-- ── Somebody is asked ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_practice_asked()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  n rehearsal_notes%ROWTYPE;
  v_title text;
  v_who text;
  v_lang text;
  v_words text;
BEGIN
  SELECT * INTO n FROM rehearsal_notes WHERE id = NEW.note_id;
  IF n.id IS NULL OR n.event_id IS NOT NULL OR n.song_id IS NULL THEN RETURN NULL; END IF;
  -- One ask a song for each person, the newest: a newer one already there stays, and this one goes.
  IF EXISTS (SELECT 1 FROM rehearsal_note_assignees a JOIN rehearsal_notes o ON o.id = a.note_id
              WHERE a.user_id = NEW.user_id AND o.event_id IS NULL AND o.song_id = n.song_id AND o.id <> n.id AND o.created_at > n.created_at) THEN
    DELETE FROM rehearsal_note_assignees WHERE note_id = n.id AND user_id = NEW.user_id;
    DELETE FROM rehearsal_notes o WHERE o.id = n.id AND NOT EXISTS (SELECT 1 FROM rehearsal_note_assignees x WHERE x.note_id = o.id);
    RETURN NULL;
  END IF;
  -- Else this one takes its place. A note left with nobody goes.
  WITH gone AS (
    DELETE FROM rehearsal_note_assignees a USING rehearsal_notes o
     WHERE o.id = a.note_id AND o.event_id IS NULL AND o.song_id = n.song_id AND o.id <> n.id AND a.user_id = NEW.user_id
    RETURNING a.note_id)
  DELETE FROM rehearsal_notes o USING gone
   WHERE o.id = gone.note_id AND NOT EXISTS (SELECT 1 FROM rehearsal_note_assignees x WHERE x.note_id = o.id AND x.user_id <> NEW.user_id);

  BEGIN -- the ask is always saved
    SELECT s.title INTO v_title FROM songs s WHERE s.id = n.song_id;
    -- It says the song is there: "New song" would be the same news again (337).
    DELETE FROM song_notice_queue w WHERE w.song_id = n.song_id AND w.user_id = NEW.user_id AND w.kind = 'new';
    IF NEW.user_id IS DISTINCT FROM n.created_by THEN
      v_lang := public.bw_user_lang(NEW.user_id);
      v_who := public.bw_display_name(n.created_by);
      v_words := nullif(btrim(coalesce(n.body, '')), '');
      PERFORM public.bw_notify(ARRAY[NEW.user_id], n.band_id, 'song_updated',
        left(public.bw_practice_text('title', v_lang, jsonb_build_object('song', v_title)), 255),
        left(CASE WHEN v_who IS NULL THEN coalesce(v_words, public.bw_practice_text('asked', v_lang))
                  WHEN v_words IS NULL THEN public.bw_practice_text('asks', v_lang, jsonb_build_object('who', v_who))
                  ELSE v_who || ': ' || v_words END, 400),
        -- No reference: 107 and 337 look for "Song updated" by it, and this is not one.
        jsonb_build_object('server', true, 'kind', 'summary', 'practise', true, 'song_id', n.song_id, 'song_title', v_title,
                           'note_id', n.id, 'tag', 'practice-' || n.song_id, 'channel_id', 'bandwith_general'));
    END IF;
  EXCEPTION WHEN others THEN
    IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
    RAISE WARNING 'bw_trg_practice_asked: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS rehearsal_note_assignees_asked ON public.rehearsal_note_assignees;
CREATE TRIGGER rehearsal_note_assignees_asked AFTER INSERT ON public.rehearsal_note_assignees
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_practice_asked();

REVOKE ALL ON FUNCTION public.bw_trg_practice_asked(), public.bw_trg_note_kind_stays(), public.bw_trg_ask_song_gone(), public.bw_practice_text(text, text, jsonb)
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
