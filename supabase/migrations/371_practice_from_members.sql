-- ============================================================================
-- 371: "Ask to practice" for members: only for me, or an idea for the band (2.2)
-- ----------------------------------------------------------------------------
-- What was there: an admin asks some of the band, or all of it, to practice a song (370). Added, for who isn't one:
--
--  1. Only me: the song in my own To practice. The same note with no rehearsal behind it (370), marked only_me:
--     nobody else reads it, or who it is for, an admin neither. One a song, the newest. It never takes the place of
--     what an admin asked me, nor the other way round. My account deleted, it goes too.
--  2. The band: a suggestion of kind 'practice' (108), with a few words. One waiting a song for each member: a newer
--     one takes the place of the one before, and the song deleted or put away takes them back. The admins find it with the other suggestions and in the bell; no phone
--     rings for it. Never of a song only suggested, or put away.
--  3. The answer. An admin who sends the ask from it says which ideas it answers (rehearsal_notes.ideas): they are
--     accepted once somebody is really asked, and the ask says whose idea it was (idea_by). The author hears once: by
--     the ask, when they are among the people, else "accepted". "Not now" is the rejection of always, in its own words.
--
-- The apps already out: a member's own note is in their To practice; an admin sees the idea with its message, and
-- saying yes there asks for the new app, which is the one that can send it (as 327 did).
-- Lines change in the live bodies of ten functions; the rest stays as it is, with its rights.
-- Additive: no row changed. Idempotent. Needs 108, 327, 337 and 370.
-- Run 108, 180, 267, 314, 327, 337 or 370 again: run 371 again.
--
-- To take it off (what members kept for themselves and the ideas go):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS rehearsal_note_assignees_idea_taken ON public.rehearsal_note_assignees;
-- DROP TRIGGER IF EXISTS rehearsal_note_assignees_mine_gone ON public.rehearsal_note_assignees;
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_371_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_371_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP POLICY IF EXISTS rehearsal_notes_only_mine ON public.rehearsal_notes;
-- DROP POLICY IF EXISTS rehearsal_note_assignees_only_mine ON public.rehearsal_note_assignees;
-- DROP POLICY IF EXISTS rehearsal_notes_insert ON public.rehearsal_notes;
-- DROP POLICY IF EXISTS rehearsal_notes_update ON public.rehearsal_notes;
-- DO $u$
-- BEGIN
--   IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.rehearsal_notes'::regclass AND attname = 'only_me' AND NOT attisdropped) THEN
--     DELETE FROM public.rehearsal_notes WHERE only_me;
--   END IF;
-- END
-- $u$;
-- CREATE POLICY rehearsal_notes_insert ON public.rehearsal_notes FOR INSERT TO authenticated
--   WITH CHECK (public.bw_is_band_member(band_id) AND created_by = auth.uid()
--     AND (public.bw_event_band_id(event_id) = band_id
--       OR (event_id IS NULL AND public.bw_is_band_admin(band_id)
--           AND EXISTS (SELECT 1 FROM public.songs s WHERE s.id = rehearsal_notes.song_id AND s.band_id = rehearsal_notes.band_id
--                          AND coalesce(s.status, '') NOT IN ('suggested', 'archived')))));
-- CREATE POLICY rehearsal_notes_update ON public.rehearsal_notes FOR UPDATE TO authenticated
--   USING (public.bw_is_band_member(band_id) AND (public.bw_is_band_admin(band_id) OR created_by = auth.uid()))
--   WITH CHECK (public.bw_is_band_member(band_id)
--     AND (public.bw_event_band_id(event_id) = band_id
--       OR (event_id IS NULL AND public.bw_is_band_admin(band_id)
--           AND EXISTS (SELECT 1 FROM public.songs s WHERE s.id = rehearsal_notes.song_id AND s.band_id = rehearsal_notes.band_id))));
-- ALTER TABLE public.rehearsal_notes DROP CONSTRAINT IF EXISTS rehearsal_notes_only_me_is_an_ask;
-- ALTER TABLE public.rehearsal_notes DROP COLUMN IF EXISTS only_me, DROP COLUMN IF EXISTS ideas, DROP COLUMN IF EXISTS idea_by;
-- DELETE FROM public.song_suggestions WHERE kind = 'practice';
-- DROP POLICY IF EXISTS song_suggestions_insert ON public.song_suggestions;
-- CREATE POLICY song_suggestions_insert ON public.song_suggestions FOR INSERT TO authenticated
--   WITH CHECK (created_by = auth.uid() AND kind IN ('lyrics', 'chords', 'note') AND status = 'pending' AND public.bw_is_band_member(band_id)
--     AND EXISTS (SELECT 1 FROM public.songs s WHERE s.id = song_id AND s.band_id = song_suggestions.band_id));
-- ALTER TABLE public.song_suggestions DROP CONSTRAINT IF EXISTS song_suggestions_kind_check;
-- ALTER TABLE public.song_suggestions ADD CONSTRAINT song_suggestions_kind_check CHECK (kind IN ('new_song', 'lyrics', 'chords', 'note', 'version'));
-- DROP FUNCTION IF EXISTS public.bw_trg_practice_idea_taken(), public.bw_trg_note_mine_gone(), public.bw_note_only_me(uuid), public.bw_practice_idea(uuid[], uuid, text), public.bw_practice_ideas_off(uuid, uuid, uuid), public.bw_practice_name_gone(uuid), public.bw_371_lines();
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/371_practice_from_members.sql. Test: supabase/tests/practice_from_members.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_trg_practice_asked()') IS NULL OR to_regprocedure('public.bw_propose_song(uuid, uuid, text, jsonb)') IS NULL THEN
    RAISE EXCEPTION '371 needs 327 and 370';
  END IF;
END
$guard$;

-- ── 1. Only me ──────────────────────────────────────────────────────────────
ALTER TABLE public.rehearsal_notes ADD COLUMN IF NOT EXISTS only_me boolean NOT NULL DEFAULT false;
ALTER TABLE public.rehearsal_notes ADD COLUMN IF NOT EXISTS ideas uuid[];
ALTER TABLE public.rehearsal_notes ADD COLUMN IF NOT EXISTS idea_by uuid[];
COMMENT ON COLUMN public.rehearsal_notes.only_me IS '371: a song its author keeps to practice. Nobody else reads the row.';
COMMENT ON COLUMN public.rehearsal_notes.ideas IS '371: the suggestions (kind practice) this ask answers. Written by the app, not read.';
COMMENT ON COLUMN public.rehearsal_notes.idea_by IS '371: whose idea it was, from those suggestions.';
GRANT INSERT (only_me, ideas) ON public.rehearsal_notes TO authenticated;
GRANT SELECT (only_me, idea_by) ON public.rehearsal_notes TO authenticated;
ALTER TABLE public.rehearsal_notes DROP CONSTRAINT IF EXISTS rehearsal_notes_only_me_is_an_ask;
ALTER TABLE public.rehearsal_notes ADD CONSTRAINT rehearsal_notes_only_me_is_an_ask CHECK (NOT only_me OR event_id IS NULL);

/** Whether a note is one its author keeps for themselves. */
CREATE OR REPLACE FUNCTION public.bw_note_only_me(p_note_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT coalesce((SELECT only_me FROM rehearsal_notes WHERE id = p_note_id), false);
$$;
REVOKE ALL ON FUNCTION public.bw_note_only_me(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_note_only_me(uuid) TO authenticated;

-- On top of every other rule, whatever it is.
DROP POLICY IF EXISTS rehearsal_notes_only_mine ON public.rehearsal_notes;
CREATE POLICY rehearsal_notes_only_mine ON public.rehearsal_notes AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT only_me OR created_by = auth.uid())
  WITH CHECK (NOT only_me OR created_by = auth.uid());
DROP POLICY IF EXISTS rehearsal_note_assignees_only_mine ON public.rehearsal_note_assignees;
CREATE POLICY rehearsal_note_assignees_only_mine ON public.rehearsal_note_assignees AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.bw_note_only_me(note_id) OR (user_id = auth.uid() AND public.bw_rehearsal_note_author(note_id) = auth.uid()))
  WITH CHECK (NOT public.bw_note_only_me(note_id) OR (user_id = auth.uid() AND public.bw_rehearsal_note_author(note_id) = auth.uid()));

DROP POLICY IF EXISTS rehearsal_notes_insert ON public.rehearsal_notes;
CREATE POLICY rehearsal_notes_insert ON public.rehearsal_notes
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_band_member(band_id)
    AND created_by = auth.uid()
    AND (
      public.bw_event_band_id(event_id) = band_id
      OR (event_id IS NULL AND (only_me OR public.bw_is_band_admin(band_id))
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
      OR (event_id IS NULL AND (only_me OR public.bw_is_band_admin(band_id))
          AND EXISTS (SELECT 1 FROM public.songs s WHERE s.id = rehearsal_notes.song_id AND s.band_id = rehearsal_notes.band_id))
    )
  );

-- Mine and nobody's any more (my account deleted): it goes.
CREATE OR REPLACE FUNCTION public.bw_trg_note_mine_gone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  DELETE FROM rehearsal_notes n WHERE n.id = OLD.note_id AND n.only_me AND NOT EXISTS (SELECT 1 FROM rehearsal_note_assignees a WHERE a.note_id = n.id);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS rehearsal_note_assignees_mine_gone ON public.rehearsal_note_assignees;
CREATE TRIGGER rehearsal_note_assignees_mine_gone AFTER DELETE ON public.rehearsal_note_assignees
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_note_mine_gone();

-- ── 2. The band: an idea for the admins ─────────────────────────────────────
ALTER TABLE public.song_suggestions DROP CONSTRAINT IF EXISTS song_suggestions_kind_check;
ALTER TABLE public.song_suggestions ADD CONSTRAINT song_suggestions_kind_check CHECK (kind IN ('new_song', 'lyrics', 'chords', 'note', 'version', 'practice'));
DROP POLICY IF EXISTS song_suggestions_insert ON public.song_suggestions;
CREATE POLICY song_suggestions_insert ON public.song_suggestions
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND kind IN ('lyrics', 'chords', 'note', 'practice')
    AND status = 'pending'
    AND public.bw_is_band_member(band_id)
    AND EXISTS (SELECT 1 FROM public.songs s WHERE s.id = song_id AND s.band_id = song_suggestions.band_id)
  );

/** " (Sam’s idea)", for somebody asked: whose it was. Empty when it is nobody's, or its author is gone. */
CREATE OR REPLACE FUNCTION public.bw_practice_idea(p_by uuid[], p_user uuid, p_lang text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  j jsonb := '{"mine":{"en":"Your idea","it":"Idea tua","es":"Idea tuya","fr":"Ton idée","de":"Deine Idee","pt":"Ideia sua"},
               "theirs":{"en":"{who}’s idea","it":"Idea di {who}","es":"Idea de {who}","fr":"Idée de {who}","de":"Idee von {who}","pt":"Ideia de {who}"}}';
  v_who text;
BEGIN
  IF coalesce(cardinality(p_by), 0) = 0 THEN RETURN ''; END IF;
  IF p_user = ANY (p_by) THEN RETURN ' (' || coalesce(j -> 'mine' ->> p_lang, j -> 'mine' ->> 'en') || ')'; END IF;
  SELECT string_agg(public.bw_display_name(u), ', ' ORDER BY i) INTO v_who FROM unnest(p_by) WITH ORDINALITY x(u, i);
  IF v_who IS NULL THEN RETURN ''; END IF;
  RETURN ' (' || replace(coalesce(j -> 'theirs' ->> p_lang, j -> 'theirs' ->> 'en'), '{who}', v_who) || ')';
END;
$$;

/**
 * Somebody's account goes: their name out of the asks that were sent, as who asked and as whose idea it was. Each notice
 * is written again as the ask writes it (370): the name in it can be an older one, or in the reader's language of then.
 */
CREATE OR REPLACE FUNCTION public.bw_practice_name_gone(p_uid uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  UPDATE notifications n
     SET body = left(CASE WHEN x.words IS NULL THEN public.bw_practice_text('asks', x.lang, jsonb_build_object('who', x.who))
                          ELSE x.who || ': ' || x.words END || public.bw_practice_idea(array_remove(x.idea_by, p_uid), x.user_id, x.lang), 400)
    FROM (SELECT o.id, o.user_id, r.idea_by, l.lang, nullif(btrim(coalesce(r.body, '')), '') AS words,
                 coalesce(CASE WHEN r.created_by IS DISTINCT FROM p_uid THEN nullif(public.bw_display_name(r.created_by), '') END, public.bw_former_member_label(l.lang)) AS who
            FROM rehearsal_notes r
            JOIN notifications o ON o.type = 'song_updated' AND o.data ->> 'note_id' = r.id::text
           CROSS JOIN LATERAL (SELECT public.bw_user_lang(o.user_id) AS lang) l
           WHERE r.event_id IS NULL AND NOT r.only_me AND (r.created_by = p_uid OR p_uid = ANY (r.idea_by)) AND o.user_id IS DISTINCT FROM p_uid) x
   WHERE n.id = x.id;
  UPDATE rehearsal_notes r SET idea_by = nullif(array_remove(r.idea_by, p_uid), '{}') WHERE p_uid = ANY (r.idea_by);
END;
$$;

/** The ideas waiting on a song are taken back (one author's, if given, but for the one given), and their unread bell rows. */
CREATE OR REPLACE FUNCTION public.bw_practice_ideas_off(p_song uuid, p_by uuid DEFAULT NULL, p_but uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH off AS (
    UPDATE song_suggestions SET status = 'withdrawn', reviewed_at = now()
     WHERE song_id = p_song AND kind = 'practice' AND status = 'pending' AND (p_by IS NULL OR created_by = p_by) AND id IS DISTINCT FROM p_but
    RETURNING id)
  DELETE FROM notifications n USING off WHERE n.type = 'song_suggestion' AND n.reference_id = off.id AND NOT coalesce(n.read, false);
$$;

-- ── A line or two in the live bodies ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_371_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- One a song for each person, of each sort: mine, and what I was asked.
    ('public.bw_trg_practice_asked()', $a$AND o.id <> n.id AND o.created_at > n.created_at$a$, $b$AND o.id <> n.id AND o.only_me = n.only_me AND o.created_at > n.created_at$b$),
    ('public.bw_trg_practice_asked()', $a$AND o.id <> n.id AND a.user_id = NEW.user_id$a$, $b$AND o.id <> n.id AND o.only_me = n.only_me AND a.user_id = NEW.user_id$b$),
    ('public.bw_trg_practice_asked()', $a$ELSE v_who || ': ' || v_words END, 400)$a$, $b$ELSE v_who || ': ' || v_words END || public.bw_practice_idea(n.idea_by, NEW.user_id, v_lang), 400)$b$),
    -- Whose idea an ask was: read under the rights of who sends it.
    ('public.bw_trg_note_kind_stays()', $a$    NEW.created_at := NEW.created_at - make_interval(secs => coalesce(NEW.asked_ago, 0));$a$,
     $b$    NEW.created_at := NEW.created_at - make_interval(secs => coalesce(NEW.asked_ago, 0));
    -- 371
    IF NEW.event_id IS NOT NULL OR NEW.only_me THEN NEW.ideas := NULL; END IF;
    NEW.idea_by := (SELECT array_agg(g.created_by ORDER BY g.created_at) FROM song_suggestions g
                     WHERE g.id = ANY (NEW.ideas) AND g.kind = 'practice' AND g.status IN ('pending', 'accepted') AND g.band_id = NEW.band_id AND g.song_id = NEW.song_id AND g.created_by IS DISTINCT FROM NEW.created_by AND g.created_by IS NOT NULL);$b$),
    ('public.bw_trg_song_suggestion_fill()', $a$  ELSIF NEW.kind = 'version' THEN$a$,
     $b$  ELSIF NEW.kind = 'practice' THEN -- 371: the song as it is, the words in the message. A newer one takes the place of mine still waiting.
    IF EXISTS (SELECT 1 FROM public.songs x WHERE x.id = NEW.song_id AND x.status IN ('suggested', 'archived')) THEN
      RAISE EXCEPTION 'song_suggestions: not a song the band plays' USING ERRCODE = '22023';
    END IF;
    NEW.proposed := '{}'::jsonb;
    NEW.original := '{}'::jsonb;
    PERFORM public.bw_practice_ideas_off(NEW.song_id, NEW.created_by, NEW.id);
  ELSIF NEW.kind = 'version' THEN$b$),
    ('public.bw_song_suggestion_text(text, text, jsonb)', $a$    WHEN 'message.suffix' THEN$a$,
     $b$    WHEN 'practice.title' THEN '{"en":"Song to practice · {song}","it":"Brano da studiare · {song}","es":"Canción para practicar · {song}","fr":"Morceau à travailler · {song}","de":"Song zum Üben · {song}","pt":"Música para praticar · {song}"}' -- 371
    WHEN 'practice.body' THEN '{"en":"{who} suggests the band practices it.","it":"{who} propone che la band lo studi.","es":"{who} propone que la banda la practique.","fr":"{who} propose que le groupe le travaille.","de":"{who} schlägt vor, dass die Band ihn übt.","pt":"{who} sugere que a banda a pratique."}'
    WHEN 'practice_no.title' THEN '{"en":"Not now · {song}","it":"Per ora no · {song}","es":"Por ahora no · {song}","fr":"Pas maintenant · {song}","de":"Jetzt nicht · {song}","pt":"Agora não · {song}"}'
    WHEN 'practice_no.body' THEN '{"en":"{who} won’t ask the band to practice it for now.","it":"{who} per ora non chiede alla band di studiarlo.","es":"{who} no pedirá a la banda que la practique por ahora.","fr":"{who} ne demande pas au groupe de le travailler pour l’instant.","de":"{who} bittet die Band vorerst nicht, ihn zu üben.","pt":"{who} não vai pedir à banda para praticá-la por enquanto."}'
    WHEN 'message.suffix' THEN$b$),
    -- The song deleted, or put away: nothing to ask any more.
    ('public.bw_trg_song_suggestion_close()', $a$    IF OLD.status IS DISTINCT FROM 'suggested' THEN RETURN OLD; END IF;$a$,
     $b$    PERFORM public.bw_practice_ideas_off(OLD.id); -- 371
    IF OLD.status IS DISTINCT FROM 'suggested' THEN RETURN OLD; END IF;$b$),
    ('public.bw_trg_song_suggestion_close()', $a$    IF NOT (OLD.status = 'suggested' AND NEW.status IS DISTINCT FROM 'suggested') THEN RETURN NEW; END IF;$a$,
     $b$    IF NEW.status = 'archived' THEN PERFORM public.bw_practice_ideas_off(NEW.id); END IF; -- 371
    IF NOT (OLD.status = 'suggested' AND NEW.status IS DISTINCT FROM 'suggested') THEN RETURN NEW; END IF;$b$),
    -- In the bell, and no phone rings. A quiet one never silences the next, which does ring.
    ('public.bw_trg_song_suggestion_notify()', $a$'tag', 'song-suggestion-' || NEW.created_by, 'channel_id', 'bandwith_general'),$a$,
     $b$'tag', 'song-suggestion-' || NEW.created_by, 'channel_id', 'bandwith_general')
           || CASE WHEN NEW.kind = 'practice' THEN '{"skip_push": true}'::jsonb ELSE '{}'::jsonb END,$b$),
    ('public.bw_trg_song_suggestion_notify()', $a$AND n.created_at > now() - interval '1 minute')$a$,
     $b$AND (NEW.kind = 'practice' OR n.data ->> 'kind' IS DISTINCT FROM 'practice')
              AND n.created_at > now() - interval '1 minute')$b$),
    ('public.bw_notify_song_suggestion_outcome(uuid)', $a$public.bw_song_suggestion_text(g.status || '.title'$a$,
     $b$public.bw_song_suggestion_text(CASE WHEN g.kind = 'practice' AND g.status = 'rejected' THEN 'practice_no' ELSE g.status END || '.title'$b$),
    ('public.bw_notify_song_suggestion_outcome(uuid)', $a$public.bw_song_suggestion_text(g.status || '.body'$a$,
     $b$public.bw_song_suggestion_text(CASE WHEN g.kind = 'practice' AND g.status = 'rejected' THEN 'practice_no' ELSE g.status END || '.body'$b$),
    ('public.bw_review_song_suggestion(uuid, text, text, jsonb, boolean)', $a$  -- 327: an app that doesn't know it would say yes and change nothing.$a$,
     $b$  -- 371: yes to an idea is the ask itself (bw_trg_practice_idea_taken): an app that can't send it says so.
  IF g.kind = 'practice' AND p_decision = 'accept' THEN
    RAISE EXCEPTION 'Update BandWith to review this' USING ERRCODE = '22023', HINT = 'app_update';
  END IF;
  -- 327: an app that doesn't know it would say yes and change nothing.$b$),
    -- What somebody keeps for themselves can't be reported by others: they can't read it.
    ('public.bw_report_content(uuid, text, uuid, text, text, boolean)', $a$FROM rehearsal_notes n WHERE n.id = p_content_id AND public.bw_is_band_member(n.band_id, v_me);$a$,
     $b$FROM rehearsal_notes n WHERE n.id = p_content_id AND public.bw_is_band_member(n.band_id, v_me) AND (NOT n.only_me OR n.created_by = v_me);$b$),
    -- An account deleted: their name goes from the asks too (who asked, whose idea), and "Not now" stays "Not now".
    ('public.bw_account_deletion_notifications(uuid)', $a$ELSE public.bw_song_suggestion_text(g.status || '.body', x.lang,$a$,
     $b$ELSE public.bw_song_suggestion_text(CASE WHEN g.kind = 'practice' AND g.status = 'rejected' THEN 'practice_no' ELSE g.status END || '.body', x.lang,$b$),
    ('public.bw_account_deletion_notifications(uuid)', $a$  UPDATE public.notifications n
     SET data = public.bw_jsonb_without_person(n.data, p_uid::text)$a$,
     $b$  PERFORM public.bw_practice_name_gone(p_uid); -- 371

  UPDATE public.notifications n
     SET data = public.bw_jsonb_without_person(n.data, p_uid::text)$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_371_lines() FROM PUBLIC, anon, authenticated;
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_371_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '371: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

-- ── 3. The ask is out: its ideas are answered ───────────────────────────────
-- Once for the whole ask, so the author among the people hears it from the ask alone.
CREATE OR REPLACE FUNCTION public.bw_trg_practice_idea_taken()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  g record;
BEGIN
  FOR g IN
    UPDATE song_suggestions s SET status = 'accepted', applied = '{}'::jsonb, reviewed_by = n.created_by, reviewed_at = now()
      FROM rehearsal_notes n
     WHERE n.id IN (SELECT f.note_id FROM fresh f) AND n.event_id IS NULL AND NOT n.only_me
       AND s.id = ANY (n.ideas) AND s.kind = 'practice' AND s.status = 'pending' AND s.band_id = n.band_id AND s.song_id = n.song_id
    RETURNING s.id, s.created_by
  LOOP
    IF g.created_by IS NOT NULL AND NOT EXISTS (SELECT 1 FROM fresh f WHERE f.user_id = g.created_by) THEN
      PERFORM public.bw_notify_song_suggestion_outcome(g.id);
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS rehearsal_note_assignees_idea_taken ON public.rehearsal_note_assignees;
CREATE TRIGGER rehearsal_note_assignees_idea_taken AFTER INSERT ON public.rehearsal_note_assignees
  REFERENCING NEW TABLE AS fresh FOR EACH STATEMENT EXECUTE FUNCTION public.bw_trg_practice_idea_taken();

REVOKE ALL ON FUNCTION public.bw_trg_practice_idea_taken(), public.bw_trg_note_mine_gone(), public.bw_practice_idea(uuid[], uuid, text), public.bw_practice_ideas_off(uuid, uuid, uuid), public.bw_practice_name_gone(uuid)
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
