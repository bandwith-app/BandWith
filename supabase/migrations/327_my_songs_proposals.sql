-- 327 (Dec 25): a song of My songs (325, 326) proposed to a band.
--
-- One way, not two: a proposal is a row of song_suggestions (108), in the list the admins already
-- have, with the notices they already get.
--   a song the band doesn't have   'new_song', as a member's suggested song has always been
--   the band's song, my version    'version', new: the parts I changed (proposed) and how they were
--                                  when I took the song (original)
-- It is a picture of my song at that moment: I can go on changing mine, send a newer one (it takes
-- the place of the one waiting) or take it back (bw_withdraw_song_suggestion, as today).
--   bw_propose_song           to the admins; where I'm one of them it goes straight in
--   bw_review_song_version    an admin takes the parts they pick, or none, with a reason
-- Neither writes on a band's song that changed while somebody was looking at it (as 304).
--
-- What never travels: my own notes and files, a recording or a sheet kept for My songs or for another
-- band, who else sings.
-- Seen by the admins and by who sent it, until they say yes: a song proposed from My songs. Songs
-- suggested as before (from_my_songs false) are seen by the whole band, as before; so is one an
-- admin has already put in a setlist, or the others would have a hole in it.
--
-- Apps already installed don't know a 'version': bw_review_song_suggestion refuses it ('Update
-- BandWith to review this') and writes nothing.
-- When a My songs place goes (its owner deletes the account), what still waits for an answer goes
-- too. What a band accepted is the band's.
--
-- Four functions are changed in the body that is live, not copied, so nothing of 323 is undone:
--   bw_trg_song_suggestion_fill    keeps what a 'version' carries
--   bw_song_suggestion_text        two texts more, six languages
--   bw_trg_song_suggested          the message, and that it comes from My songs
--   bw_review_song_suggestion      refuses a 'version'
--
-- Additive: no row is changed. Needs 326. Run twice: same result.
-- Undo. What still waits for an answer goes, or the whole band would see it; so do the versions, which
-- nothing before this can read. What a band accepted stays the band's.
-- @undo
-- BEGIN;
-- DO $u$
-- DECLARE
--   g record;
--   r record;
--   v_def text;
-- BEGIN
--   FOR g IN SELECT id, kind, status, song_id FROM public.song_suggestions WHERE from_my_songs AND (status = 'pending' OR kind = 'version') LOOP
--     DELETE FROM public.notifications WHERE reference_id = g.id;
--     DELETE FROM public.song_suggestions WHERE id = g.id;
--     IF g.kind = 'new_song' THEN
--       DELETE FROM public.songs WHERE id = g.song_id AND status = 'suggested';
--     END IF;
--   END LOOP;
--   -- The four functions without what 327 put in them.
--   FOR r IN SELECT * FROM (VALUES
--     ('public.bw_trg_song_suggestion_fill()', $a$  ELSIF NEW\.kind = 'version' THEN\n    NULL; -- 327[^\n]*\n$a$, ''),
--     ('public.bw_song_suggestion_text(text, text, jsonb)', $a$    WHEN 'version\.title' THEN [^\n]*\n    WHEN 'version\.body' THEN [^\n]*\n$a$, ''),
--     ('public.bw_trg_song_suggested()', $a$    -- 327[^\n]*\n([^\n]*created_by), message, from_my_songs\)\n([^\n]*v_by), nullif[^\n]*\n[^\n]*\);$a$, E'\\1)\n\\2);'),
--     ('public.bw_review_song_suggestion(uuid, text, text, jsonb, boolean)', $a$  -- 327[^\n]*\n  IF g\.kind = 'version' THEN\n[^\n]*\n  END IF;\n$a$, '')
--   ) x(fn, added, was) LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     IF v_def !~ r.added THEN
--       RAISE EXCEPTION '% is not as 327 left it', r.fn;
--     END IF;
--     EXECUTE regexp_replace(v_def, r.added, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP POLICY songs_proposed_admins_only ON public.songs;
-- DROP TRIGGER bw_my_songs_going ON public.bands;
-- DROP FUNCTION public.bw_song_proposed_quietly(uuid), public.bw_trg_my_songs_going(), public.bw_propose_song(uuid, uuid, text, jsonb),
--   public.bw_review_song_version(uuid, text, text[], text, jsonb), public.bw_suggest_my_song(public.songs, uuid, uuid, text),
--   public.bw_accept_song_parts(uuid, jsonb, text[]), public.bw_pick_song_parts(jsonb, text[]);
-- ALTER TABLE public.song_suggestions DROP COLUMN from_my_songs;
-- ALTER TABLE public.song_suggestions DROP CONSTRAINT song_suggestions_kind_check;
-- ALTER TABLE public.song_suggestions ADD CONSTRAINT song_suggestions_kind_check CHECK (kind IN ('new_song', 'lyrics', 'chords', 'note'));
-- COMMIT;
-- @end
-- Check: supabase/checks/327_my_songs_proposals.sql. Test: supabase/tests/my_songs_proposals.pglite.mjs

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('public.song_links') IS NULL THEN
    RAISE EXCEPTION '327 needs 326 (song_links)';
  END IF;
END
$$;

ALTER TABLE public.song_suggestions ADD COLUMN IF NOT EXISTS from_my_songs boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.song_suggestions.from_my_songs IS '327: sent from My songs. A new song is seen by the admins and its author only, until accepted; what waits goes with the author''s account.';
ALTER TABLE public.song_suggestions DROP CONSTRAINT IF EXISTS song_suggestions_kind_check;
ALTER TABLE public.song_suggestions ADD CONSTRAINT song_suggestions_kind_check CHECK (kind IN ('new_song', 'lyrics', 'chords', 'note', 'version'));

-- ── The live bodies, a line or two more each ────────────────────────────────
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.bw_trg_song_suggestion_fill()', $a$  ELSE
    -- new_song:$a$,
     $b$  ELSIF NEW.kind = 'version' THEN
    NULL; -- 327: what bw_propose_song wrote (the apps' own rule lets them insert no such row)
  ELSE
    -- new_song:$b$),
    ('public.bw_song_suggestion_text(text, text, jsonb)', $a$    WHEN 'message.suffix' THEN$a$,
     $b$    WHEN 'version.title' THEN '{"en":"New version · {song}","it":"Nuova versione · {song}","es":"Nueva versión · {song}","fr":"Nouvelle version · {song}","de":"Neue Version · {song}","pt":"Nova versão · {song}"}' -- 327
    WHEN 'version.body' THEN '{"en":"{who} proposes their version of the song.","it":"{who} propone la sua versione del brano.","es":"{who} propone su versión de la canción.","fr":"{who} propose sa version du morceau.","de":"{who} schlägt eine eigene Version des Songs vor.","pt":"{who} propõe a sua versão da música."}'
    WHEN 'message.suffix' THEN$b$),
    ('public.bw_trg_song_suggested()', $a$    INSERT INTO public.song_suggestions (band_id, song_id, kind, created_by)
    VALUES (NEW.band_id, NEW.id, 'new_song', v_by);$a$,
     $b$    -- 327: bw_propose_song says so (and the message) for this transaction only.
    INSERT INTO public.song_suggestions (band_id, song_id, kind, created_by, message, from_my_songs)
    VALUES (NEW.band_id, NEW.id, 'new_song', v_by, nullif(current_setting('bw.my_songs_message', true), ''),
            coalesce(current_setting('bw.from_my_songs', true), '') = '1');$b$),
    ('public.bw_review_song_suggestion(uuid, text, text, jsonb, boolean)', $a$  IF g.status IS DISTINCT FROM 'pending' THEN$a$,
     $b$  -- 327: an app that doesn't know it would say yes and change nothing.
  IF g.kind = 'version' THEN
    RAISE EXCEPTION 'Update BandWith to review this' USING ERRCODE = '22023', HINT = 'app_update';
  END IF;
  IF g.status IS DISTINCT FROM 'pending' THEN$b$)
  ) AS x(fn, was, now)
  LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '327: % is not as 108 and 267 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

-- ── Proposing ───────────────────────────────────────────────────────────────
/** My song to a band. {status}:
      pending    with the admins
      added      I'm one of them: it is in (p_seen: the band's song as I was looking at it)
      conflict   the band's song is not as I was looking at it: nothing written
      linked     the band already has one by that name: now linked to mine, so what differs can be
                 seen before it is sent; nothing sent */
CREATE OR REPLACE FUNCTION public.bw_propose_song(p_song_id uuid, p_band_id uuid, p_message text DEFAULT NULL, p_seen jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_band text;
  v_admin boolean;
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  m public.songs%ROWTYPE;
  s public.songs%ROWTYPE;
  k public.song_links%ROWTYPE;
  v_mine jsonb;
  v_now jsonb;
  v_parts text[];
  v_new uuid;
  v_id uuid;
BEGIN
  SELECT b.name INTO v_band FROM bands b WHERE b.id = p_band_id AND b.personal_owner IS NULL;
  SELECT x.* INTO m FROM songs x JOIN bands b ON b.id = x.band_id WHERE x.id = p_song_id AND b.personal_owner = v_uid;
  IF v_uid IS NULL OR v_band IS NULL OR m.id IS NULL OR NOT public.bw_is_band_member(p_band_id, v_uid) THEN
    RAISE EXCEPTION 'Not your song or not your band' USING ERRCODE = '42501';
  END IF;
  IF char_length(coalesce(v_message, '')) > 1000 THEN
    RAISE EXCEPTION 'Message too long' USING ERRCODE = '22001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_my_songs:' || v_uid, 0));
  v_admin := public.bw_is_band_admin(p_band_id, v_uid);
  v_mine := public.bw_song_fields(m);
  SELECT * INTO k FROM song_links x WHERE x.song_id = m.id AND x.band_id = p_band_id;

  -- The one still waiting makes room for this one: suggestion first, then song, as every review.
  FOR v_id IN SELECT g.id FROM song_suggestions g
               WHERE g.created_by = v_uid AND g.band_id = p_band_id AND g.status = 'pending' AND g.from_my_songs
                 AND (g.id = k.suggestion_id OR (g.kind = 'version' AND g.song_id = k.source_song_id))
  LOOP
    PERFORM public.bw_withdraw_song_suggestion(v_id);
  END LOOP;

  SELECT * INTO s FROM songs x WHERE x.id = k.source_song_id AND x.band_id = p_band_id AND x.status IS DISTINCT FROM 'archived' FOR UPDATE;
  IF s.id IS NULL THEN
    SELECT * INTO s FROM songs x
     WHERE x.band_id = p_band_id AND coalesce(x.status, '') NOT IN ('suggested', 'archived')
       AND public.bw_song_name_key(x.title, x.artist) = public.bw_song_name_key(m.title, m.artist)
       AND NOT EXISTS (SELECT 1 FROM song_links o WHERE o.owner_id = v_uid AND o.source_song_id = x.id)
     ORDER BY x.created_at, x.id LIMIT 1;
    IF s.id IS NOT NULL THEN
      INSERT INTO song_links (song_id, owner_id, band_id, band_name, source_song_id, base)
      VALUES (m.id, v_uid, p_band_id, v_band, s.id, public.bw_song_fields(s))
      ON CONFLICT (song_id, band_id) DO UPDATE
        SET source_song_id = excluded.source_song_id, band_name = excluded.band_name, base = excluded.base, suggestion_id = NULL, updated_at = now();
      RETURN jsonb_build_object('status', 'linked');
    END IF;

    -- A song the band doesn't have.
    IF v_admin THEN
      v_new := public.bw_copy_song_row(m, p_band_id, v_uid, 'learning', false);
    ELSE
      v_new := public.bw_suggest_my_song(m, p_band_id, v_uid, v_message);
      SELECT g.id INTO v_id FROM song_suggestions g WHERE g.song_id = v_new AND g.kind = 'new_song';
    END IF;
    INSERT INTO song_links (song_id, owner_id, band_id, band_name, source_song_id, base, suggestion_id)
    VALUES (m.id, v_uid, p_band_id, v_band, v_new, v_mine, v_id)
    ON CONFLICT (song_id, band_id) DO UPDATE
      SET source_song_id = excluded.source_song_id, band_name = excluded.band_name, base = excluded.base, suggestion_id = excluded.suggestion_id, updated_at = now();
    RETURN jsonb_build_object('status', CASE WHEN v_admin THEN 'added' ELSE 'pending' END, 'suggestion_id', v_id);
  END IF;

  -- The band's song: what I changed and it doesn't have.
  v_now := public.bw_song_fields(s);
  v_parts := public.bw_song_parts_changed(k.base, v_mine, v_now);
  IF cardinality(v_parts) = 0 THEN
    RAISE EXCEPTION 'Nothing to propose' USING ERRCODE = '22023';
  END IF;
  IF v_admin THEN
    IF NOT public.bw_song_as_seen(p_seen, v_now, ARRAY(SELECT jsonb_object_keys(v_now))) THEN
      RETURN jsonb_build_object('status', 'conflict');
    END IF;
    PERFORM public.bw_accept_song_parts(s.id, v_mine, v_parts);
    UPDATE song_links SET base = base || public.bw_pick_song_parts(v_mine, v_parts), suggestion_id = NULL, updated_at = now() WHERE id = k.id;
    RETURN jsonb_build_object('status', 'added');
  END IF;
  INSERT INTO song_suggestions (band_id, song_id, kind, proposed, original, message, created_by, from_my_songs)
  VALUES (p_band_id, s.id, 'version', public.bw_pick_song_parts(v_mine, v_parts), public.bw_pick_song_parts(k.base, v_parts), v_message, v_uid, true)
  RETURNING id INTO v_id;
  UPDATE song_links SET suggestion_id = v_id, updated_at = now() WHERE id = k.id;
  RETURN jsonb_build_object('status', 'pending', 'suggestion_id', v_id);
END;
$$;

-- ── The admins' answer ──────────────────────────────────────────────────────
/** p_parts: the ones taken ('name', 'words', 'chart', 'key', 'tempo', 'length', 'note'). p_seen: the
    band's song as the admin was looking at it; where a part taken differs from it, nothing is
    written and both are shown ({conflict, current}). */
CREATE OR REPLACE FUNCTION public.bw_review_song_version(p_id uuid, p_decision text, p_parts text[] DEFAULT '{}', p_reason text DEFAULT NULL, p_seen jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  g record;
  s public.songs%ROWTYPE;
  v_all text[];
  v_parts text[];
  v_status text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  SELECT * INTO g FROM song_suggestions WHERE id = p_id AND kind = 'version' FOR UPDATE;
  IF v_uid IS NULL OR g.id IS NULL OR NOT public.bw_is_band_admin(g.band_id, v_uid) THEN
    RAISE EXCEPTION 'Only band admins can review suggestions' USING ERRCODE = '42501';
  END IF;
  IF g.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'This suggestion was already reviewed' USING ERRCODE = '55000';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('accept', 'reject') THEN
    RAISE EXCEPTION 'Unknown decision' USING ERRCODE = '22023';
  END IF;
  IF char_length(coalesce(v_reason, '')) > 1000 THEN
    RAISE EXCEPTION 'Reason too long' USING ERRCODE = '22001';
  END IF;

  IF p_decision = 'reject' THEN
    v_status := 'rejected';
    UPDATE song_suggestions SET status = v_status, reason = v_reason, reviewed_by = v_uid, reviewed_at = now() WHERE id = g.id;
  ELSE
    SELECT * INTO s FROM songs WHERE id = g.song_id AND band_id = g.band_id FOR UPDATE;
    IF s.id IS NULL THEN
      RAISE EXCEPTION 'The song no longer exists' USING ERRCODE = '55000';
    END IF;
    v_all := ARRAY(SELECT p FROM unnest(ARRAY['name', 'words', 'chart', 'key', 'tempo', 'length', 'note']) p WHERE g.proposed ?| public.bw_song_part_fields(ARRAY[p]));
    v_parts := ARRAY(SELECT p FROM unnest(v_all) p WHERE p = ANY (coalesce(p_parts, '{}')));
    IF cardinality(v_parts) = 0 THEN
      RAISE EXCEPTION 'Nothing chosen' USING ERRCODE = '22023';
    END IF;
    IF NOT public.bw_song_as_seen(p_seen, public.bw_song_fields(s), public.bw_song_part_fields(v_parts)) THEN
      RETURN jsonb_build_object('conflict', true, 'current', public.bw_song_fields(s));
    END IF;
    v_status := CASE WHEN v_parts = v_all THEN 'accepted' ELSE 'accepted_edited' END;
    UPDATE song_suggestions SET status = v_status, reason = v_reason, applied = public.bw_pick_song_parts(g.proposed, v_parts), reviewed_by = v_uid, reviewed_at = now() WHERE id = g.id;
    PERFORM public.bw_accept_song_parts(s.id, g.proposed, v_parts);
    -- The author's own list: these parts are the same on both sides now. The rest keeps its story.
    UPDATE song_links SET base = base || public.bw_pick_song_parts(g.proposed, v_parts), updated_at = now()
     WHERE owner_id = g.created_by AND source_song_id = s.id;
  END IF;
  PERFORM public.bw_notify_song_suggestion_outcome(g.id);
  RETURN jsonb_build_object('status', v_status, 'song_id', g.song_id);
END;
$$;

/** These parts of a version, as columns. */
CREATE OR REPLACE FUNCTION public.bw_pick_song_parts(p_from jsonb, p_parts text[])
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(jsonb_object_agg(f, coalesce(p_from -> f, 'null')), '{}') FROM unnest(public.bw_song_part_fields(p_parts)) f;
$$;

/** Written on the band's song, and the band hears about it as of any change an admin makes (107). */
CREATE OR REPLACE FUNCTION public.bw_accept_song_parts(p_song_id uuid, p_from jsonb, p_parts text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.bw_write_song_parts(p_song_id, p_from, p_parts);
  PERFORM public.bw_notify_song_updated(p_song_id, ARRAY(
    SELECT x.said FROM (VALUES ('name', 'title'), ('name', 'artist'), ('words', 'lyrics'), ('chart', 'chords'), ('key', 'key'),
                               ('tempo', 'tempo'), ('length', 'duration'), ('note', 'notes')) AS x(p, said) WHERE x.p = ANY (p_parts)));
END;
$$;

/** 326's copy, suggested to a band with a message: what the song's own trigger needs to know. */
CREATE OR REPLACE FUNCTION public.bw_suggest_my_song(p_src public.songs, p_band_id uuid, p_uid uuid, p_message text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_new uuid;
BEGIN
  PERFORM set_config('bw.my_songs_message', coalesce(p_message, ''), true), set_config('bw.from_my_songs', '1', true);
  v_new := public.bw_copy_song_row(p_src, p_band_id, p_uid, 'suggested', false);
  PERFORM set_config('bw.my_songs_message', '', true), set_config('bw.from_my_songs', '', true);
  RETURN v_new;
END;
$$;

-- ── Seen by the admins and by who sent it ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_song_proposed_quietly(p_song_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM song_suggestions g WHERE g.song_id = p_song_id AND g.kind = 'new_song' AND g.status = 'pending' AND g.from_my_songs)
     AND NOT EXISTS (SELECT 1 FROM setlist_songs x WHERE x.song_id = p_song_id);
$$;
DROP POLICY IF EXISTS songs_proposed_admins_only ON public.songs;
CREATE POLICY songs_proposed_admins_only ON public.songs AS RESTRICTIVE FOR SELECT TO authenticated
  USING (status IS DISTINCT FROM 'suggested' OR added_by = auth.uid() OR public.bw_is_band_admin(band_id) OR NOT public.bw_song_proposed_quietly(id));

-- ── The place goes: what still waits goes ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_my_songs_going()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  g record;
BEGIN
  FOR g IN SELECT id, kind, song_id FROM song_suggestions WHERE created_by = OLD.personal_owner AND status = 'pending' AND from_my_songs FOR UPDATE LOOP
    DELETE FROM notifications WHERE type = 'song_suggestion' AND reference_id = g.id;
    -- The row first: its song's trigger then finds nothing to answer, and tells nobody.
    DELETE FROM song_suggestions WHERE id = g.id;
    IF g.kind = 'new_song' THEN
      DELETE FROM songs WHERE id = g.song_id AND status = 'suggested';
    END IF;
  END LOOP;
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS bw_my_songs_going ON public.bands;
CREATE TRIGGER bw_my_songs_going BEFORE DELETE ON public.bands
  FOR EACH ROW WHEN (OLD.personal_owner IS NOT NULL) EXECUTE FUNCTION public.bw_trg_my_songs_going();

REVOKE ALL ON FUNCTION public.bw_pick_song_parts(jsonb, text[]), public.bw_accept_song_parts(uuid, jsonb, text[]),
  public.bw_suggest_my_song(public.songs, uuid, uuid, text), public.bw_trg_my_songs_going() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_propose_song(uuid, uuid, text, jsonb), public.bw_review_song_version(uuid, text, text[], text, jsonb), public.bw_song_proposed_quietly(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_propose_song(uuid, uuid, text, jsonb), public.bw_review_song_version(uuid, text, text[], text, jsonb), public.bw_song_proposed_quietly(uuid) TO authenticated;

COMMIT;
