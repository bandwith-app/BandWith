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
-- band, who sings what: the band's own voices stay on its lines when it takes my words
-- (bw_keep_voice_parts, the app's keepVoiceParts).
-- What is too long is not sent: 100,000 characters of words (as 108), a megabyte in all.
-- One push for the same song in five minutes, however often it is taken back and sent again; the
-- admins' list always has it.
-- Seen by the admins and by who sent it, until they say yes: a song proposed from My songs. Songs
-- suggested as before (from_my_songs false) are seen by the whole band, as before; so is one an
-- admin has already put in a setlist, or the others would have a hole in it. Until then the band is
-- not told either when an admin saves it (107).
--
-- Apps already installed don't know a 'version': bw_review_song_suggestion refuses it ('Update
-- BandWith to review this') and writes nothing.
-- Out of the band, or with my song deleted, what still waits is taken back (but a song the band has in
-- a setlist: the admins answer). When a My songs place goes (its owner deletes the account), what
-- waits goes. What a band accepted is the band's.
--
-- Five functions are changed in the body that is live, not copied, so nothing of 323 is undone:
--   bw_trg_song_suggestion_fill    keeps what a 'version' carries
--   bw_song_suggestion_text        two texts more, six languages
--   bw_trg_song_suggested          the message, and that it comes from My songs
--   bw_review_song_suggestion      refuses a 'version'
--   bw_notify_song_updated         says nothing of a song proposed quietly, nor to who has just been told
--                                  "accepted" (a version, and the corrections of today: one thing, one notice)
--
-- Additive: no row is changed. Needs 326. Run twice: same result.
-- Undo. What still waits for an answer goes, or the whole band would see it; so do the versions, which
-- nothing before this can read. What a band accepted, or has in a setlist, stays the band's.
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
--       DELETE FROM public.songs s WHERE s.id = g.song_id AND s.status = 'suggested' AND NOT EXISTS (SELECT 1 FROM public.setlist_songs p WHERE p.song_id = s.id);
--     END IF;
--   END LOOP;
--   -- The five functions without what 327 put in them.
--   FOR r IN SELECT * FROM (VALUES
--     ('public.bw_trg_song_suggestion_fill()', $a$  ELSIF NEW\.kind = 'version' THEN\n    PERFORM [^\n]* -- 327[^\n]*\n$a$, ''),
--     ('public.bw_song_suggestion_text(text, text, jsonb)', $a$    WHEN 'version\.title' THEN [^\n]*\n    WHEN 'version\.body' THEN [^\n]*\n$a$, ''),
--     ('public.bw_trg_song_suggested()', $a$    -- 327[^\n]*\n([^\n]*created_by), message, from_my_songs\)\n([^\n]*v_by), nullif[^\n]*\n[^\n]*\);$a$, E'\\1)\n\\2);'),
--     ('public.bw_review_song_suggestion(uuid, text, text, jsonb, boolean)', $a$  -- 327[^\n]*\n  IF g\.kind = 'version' THEN\n[^\n]*\n  END IF;\n$a$, ''),
--     ('public.bw_notify_song_updated(uuid, text[])', $a$  -- 327[^\n]*\n  IF public\.bw_song_proposed_quietly[^\n]*\n$a$, ''),
--     ('public.bw_notify_song_updated(uuid, text[])', $a$\n         -- 327[^\n]*\n         AND NOT EXISTS [^\n]*$a$, '')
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
-- DROP POLICY song_suggestions_not_by_hand ON public.song_suggestions;
-- DROP TRIGGER bw_my_songs_going ON public.bands;
-- DROP TRIGGER bw_my_songs_left_band ON public.band_members;
-- DROP TRIGGER bw_my_songs_link_gone ON public.song_links;
-- DROP TRIGGER bw_notifications_my_songs_again ON public.notifications;
-- DROP FUNCTION public.bw_song_proposed_quietly(uuid), public.bw_trg_my_songs_going(), public.bw_trg_my_songs_left_band(),
--   public.bw_trg_my_songs_link_gone(), public.bw_trg_my_songs_again(), public.bw_take_back_my_proposal(uuid),
--   public.bw_song_proposal_fits(jsonb), public.bw_keep_voice_parts(text, text), public.bw_tidy_voice_lines(text[]),
--   public.bw_whole_line_voice(text), public.bw_is_lyric_heading(text), public.bw_without_chords(text), public.bw_propose_song(uuid, uuid, text, jsonb),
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
-- Only the functions below say so, and only they write a 'version'.
DROP POLICY IF EXISTS song_suggestions_not_by_hand ON public.song_suggestions;
CREATE POLICY song_suggestions_not_by_hand ON public.song_suggestions AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT from_my_songs AND kind <> 'version');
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
    PERFORM public.bw_song_proposal_fits(NEW.proposed); -- 327: what bw_propose_song wrote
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
  IF g.status IS DISTINCT FROM 'pending' THEN$b$),
    ('public.bw_notify_song_updated(uuid, text[])', $a$  -- Known fields only, in a fixed order.$a$,
     $b$  -- 327: not the band's news until an admin says yes.
  IF public.bw_song_proposed_quietly(p_song_id) THEN RETURN 0; END IF;
  -- Known fields only, in a fixed order.$b$),
    -- One thing, one notice: whose version, correction or song this admin has just accepted reads "accepted", which says more.
    ('public.bw_notify_song_updated(uuid, text[])', $a$ AND n.created_at > now() - interval '1 minute')$a$,
     $b$ AND n.created_at > now() - interval '1 minute')
         -- 327: just told that it was accepted.
         AND NOT EXISTS (SELECT 1 FROM public.song_suggestions g WHERE g.song_id = p_song_id AND g.created_by = u AND g.reviewed_by = v_uid AND g.status IN ('accepted', 'accepted_edited') AND g.reviewed_at > now() - interval '1 minute')$b$)
  ) AS x(fn, was, now)
  LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '327: % is not as 107, 108 and 267 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

-- ── Proposing ───────────────────────────────────────────────────────────────
/** What may be sent: 108's limit for the words, and one for the whole (text, before the database packs it). */
CREATE OR REPLACE FUNCTION public.bw_song_proposal_fits(p_song jsonb)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
BEGIN
  IF char_length(coalesce(p_song ->> 'lyrics', '')) > 100000 OR octet_length(p_song::text) > 1000000 THEN
    RAISE EXCEPTION 'song_suggestions: song too long' USING ERRCODE = '22001';
  END IF;
END;
$$;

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
  v_again boolean;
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

  -- This song sent in the last five minutes, or anything of mine in the last one (108's own limit), also
  -- if taken back since: the admins' phones are left alone (bw_trg_my_songs_again).
  v_again := EXISTS (SELECT 1 FROM song_suggestions g
                      WHERE g.created_by = v_uid AND g.band_id = p_band_id AND g.from_my_songs AND g.created_at > now() - interval '5 minutes'
                        AND (g.id = k.suggestion_id OR g.song_id = k.source_song_id OR g.song_title = m.title OR g.created_at > now() - interval '1 minute'));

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
      PERFORM set_config('bw.my_songs_again', CASE WHEN v_again THEN '1' ELSE '' END, true);
      v_new := public.bw_suggest_my_song(m, p_band_id, v_uid, v_message);
      PERFORM set_config('bw.my_songs_again', '', true);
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
  PERFORM set_config('bw.my_songs_again', CASE WHEN v_again THEN '1' ELSE '' END, true);
  INSERT INTO song_suggestions (band_id, song_id, kind, proposed, original, message, created_by, from_my_songs)
  VALUES (p_band_id, s.id, 'version', public.bw_pick_song_parts(v_mine, v_parts), public.bw_pick_song_parts(k.base, v_parts), v_message, v_uid, true)
  RETURNING id INTO v_id;
  PERFORM set_config('bw.my_songs_again', '', true);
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

/** Who sings what, as the app reads and writes it (src/lib/voiceParts.ts): the three below are its
    normalizeVoiceLines, lineVoice and keepVoiceParts, line by line the same. One list of cases, and
    random texts, run through both (supabase/tests/fixtures/voice-lines.json and voice-lines-random.json, by
    my_songs_proposals.pglite.mjs here and voiceParts.keep.test.ts there). */

/** The text without its chords ([Am], [N.C.]; [x2] and [Chorus] are words). isChordToken in src/lib/lyrics.ts. */
CREATE OR REPLACE FUNCTION public.bw_without_chords(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT regexp_replace(p_text, '\[(?=[^]\s\u00a0]{1,16}\])(?:N\.C\.|[A-G][b#♭♯]?(?:maj|min|dim|aug|sus|add|alt|M|m|o|h|ø|°|\+|-|\^|[0-9]|[b#♭♯]|\(|\)|,)*(?:/[A-G][b#♭♯]?)?)\]', '', 'g');
$$;

/** A heading: "# Chorus", "[Verse 1]" (a chord in brackets is no heading). */
CREATE OR REPLACE FUNCTION public.bw_is_lyric_heading(p_line text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT p_line ~ '^[\s\u00a0]{0,3}#{1,6}[\s\u00a0]+[^\s\u00a0]'
      OR (p_line ~ '^[\s\u00a0]*\[[^]]{1,40}\][\s\u00a0]*$' AND public.bw_without_chords(btrim(p_line, E' \t\n\r\f\x0b\u00a0')) <> '');
$$;

/** Each line's voices closed on the line: one left open goes on, line by line, until it closes or a heading.
    A line of more than 2,000 characters is no line of a song: it stays as it is, and nothing goes on from it. */
CREATE OR REPLACE FUNCTION public.bw_tidy_voice_lines(p_lines text[])
RETURNS text[] LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  c_mark constant text := '\{/?(?:v2|bv|all|sp)\}';
  c_open constant text := '\{(?:v2|bv|all|sp)\}';
  c_sp constant text := E' \t\n\r\f\x0b\u00a0';
  v_line text;
  v_carry text;
  v_open text;
  v_marks text[];
  v_words text[];
  v_tag text;
  v_out text;
  v_was text;
  v_rest text;
  v_hit text;
  v_chords text;
  n integer;
BEGIN
  FOR i IN 1 .. coalesce(cardinality(p_lines), 0) LOOP
    v_line := p_lines[i];
    IF length(v_line) > 2000 OR public.bw_is_lyric_heading(v_line) THEN
      v_carry := NULL;
      CONTINUE;
    END IF;
    CONTINUE WHEN btrim(v_line, c_sp) = '' OR (v_carry IS NULL AND v_line !~* c_mark);
    IF v_carry IS NOT NULL THEN
      n := length(v_line) - length(ltrim(v_line, c_sp));
      v_line := left(v_line, n) || '{' || v_carry || '}' || substr(v_line, n + 1);
    END IF;
    v_line := rtrim(v_line, c_sp);
    v_words := regexp_split_to_array(v_line, c_mark, 'i');
    v_marks := ARRAY(SELECT lower(m[1]) FROM regexp_matches(v_line, '(' || c_mark || ')', 'gi') WITH ORDINALITY x(m, o) ORDER BY o);
    v_out := v_words[1];
    v_open := NULL;
    FOR k IN 1 .. cardinality(v_marks) LOOP
      v_tag := btrim(v_marks[k], '{/}');
      IF v_marks[k] NOT LIKE '{/%' THEN
        IF v_open IS DISTINCT FROM v_tag THEN
          v_out := v_out || CASE WHEN v_open IS NOT NULL THEN '{/' || v_open || '}' ELSE '' END || '{' || v_tag || '}';
          v_open := v_tag;
        END IF;
      ELSIF v_open = v_tag THEN
        v_out := v_out || '{/' || v_tag || '}';
        v_open := NULL;
      END IF;
      v_out := v_out || v_words[k + 1];
    END LOOP;
    IF v_open IS NOT NULL THEN
      v_out := rtrim(v_out, c_sp) || '{/' || v_open || '}';
    END IF;
    LOOP
      v_was := v_out;
      -- "[Am]{bv}" is "{bv}[Am]": the chord belongs to the word inside.
      v_rest := v_out;
      v_out := '';
      LOOP
        v_hit := substring(v_rest from '(?:\[[^]\s\u00a0]{1,16}\])+[\s\u00a0]*' || c_open);
        EXIT WHEN v_hit IS NULL;
        n := strpos(v_rest, v_hit);
        v_chords := substring(v_hit from '^(?:\[[^]\s\u00a0]{1,16}\])+');
        v_out := v_out || left(v_rest, n - 1) || CASE WHEN public.bw_without_chords(v_chords) = '' THEN substring(v_hit from c_open || '$') || v_chords ELSE v_hit END;
        v_rest := substr(v_rest, n + length(v_hit));
      END LOOP;
      v_out := v_out || v_rest;
      -- Spaces stay outside, and an empty voice goes.
      v_out := regexp_replace(v_out, '(' || c_open || ')([\s\u00a0]+)', '\2\1', 'g');
      v_out := regexp_replace(v_out, '([\s\u00a0]+)(\{/(?:v2|bv|all|sp)\})', '\2\1', 'g');
      v_out := regexp_replace(v_out, '\{(v2|bv|all|sp)\}\{/\1\}', '', 'g');
      EXIT WHEN v_out = v_was;
    END LOOP;
    p_lines[i] := rtrim(v_out, c_sp);
    v_carry := v_open;
  END LOOP;
  RETURN p_lines;
END;
$$;

/** The one voice of a tidy line, but lead; null when it is lead, shared by several, or has no words. */
CREATE OR REPLACE FUNCTION public.bw_whole_line_voice(p_line text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  c_mark constant text := '\{/?(?:v2|bv|all|sp)\}';
  v_words text[] := regexp_split_to_array(p_line, c_mark);
  v_marks text[] := ARRAY(SELECT m[1] FROM regexp_matches(p_line, '(' || c_mark || ')', 'g') WITH ORDINALITY x(m, o) ORDER BY o);
  v_now text := '';
  v_found text;
BEGIN
  FOR k IN 1 .. cardinality(v_words) LOOP
    IF k > 1 THEN
      v_now := CASE WHEN v_marks[k - 1] LIKE '{/%' THEN '' ELSE btrim(v_marks[k - 1], '{}') END;
    END IF;
    IF public.bw_without_chords(v_words[k]) ~ '[^\s\u00a0]' THEN
      IF v_now = '' OR v_found <> v_now THEN RETURN NULL; END IF;
      v_found := v_now;
    END IF;
  END LOOP;
  RETURN v_found;
END;
$$;

/** New words over a band's: who sings what stays the band's, whatever p_text says of it. A line with the
    same words is the band's own line, wherever it is now; one changed where it was keeps the voice its
    whole line had. */
CREATE OR REPLACE FUNCTION public.bw_keep_voice_parts(p_band text, p_text text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  c_mark constant text := '\{/?(v2|bv|all|sp)\}';
  c_sp constant text := E' \t\n\r\f\x0b\u00a0';
  v_text text := replace(regexp_replace(p_text, c_mark, '', 'gi'), E'\r\n', E'\n');
  v_old text[];
  v_plain text[];
  v_new text[];
  v_out text[];
  v_hits integer[];
  v_used boolean[];
  v_from integer := 1;
  v_old_to integer;
  v_new_to integer;
  v_voice text;
  o integer;
BEGIN
  IF coalesce(v_text, '') = '' OR coalesce(p_band, '') !~* c_mark THEN RETURN v_text; END IF;
  v_old := public.bw_tidy_voice_lines(string_to_array(replace(p_band, E'\r\n', E'\n'), E'\n'));
  v_plain := ARRAY(SELECT regexp_replace(x, c_mark, '', 'gi') FROM unnest(v_old) WITH ORDINALITY u(x, n) ORDER BY n);
  v_new := string_to_array(v_text, E'\n');
  v_old_to := cardinality(v_old);
  v_new_to := cardinality(v_new);
  v_out := v_new;
  -- The same at the top, the same at the end.
  WHILE v_from <= least(v_old_to, v_new_to) AND v_plain[v_from] = v_new[v_from] LOOP
    v_out[v_from] := v_old[v_from];
    v_from := v_from + 1;
  END LOOP;
  WHILE v_old_to >= v_from AND v_new_to >= v_from AND v_plain[v_old_to] = v_new[v_new_to] LOOP
    v_out[v_new_to] := v_old[v_old_to];
    v_old_to := v_old_to - 1;
    v_new_to := v_new_to - 1;
  END LOOP;
  IF v_new_to < v_from OR v_old_to < v_from THEN RETURN array_to_string(v_out, E'\n'); END IF;
  -- In between, first the words: the old line each new one is, one each.
  v_hits := ARRAY(
    SELECT b.i FROM (SELECT x, i, row_number() OVER (PARTITION BY x ORDER BY i) AS nth FROM unnest(v_new[v_from : v_new_to]) WITH ORDINALITY u(x, i)) m
      LEFT JOIN (SELECT x, i, row_number() OVER (PARTITION BY x ORDER BY i) AS nth FROM unnest(v_plain[v_from : v_old_to]) WITH ORDINALITY u(x, i)) b
             ON b.x = m.x AND b.nth = m.nth
     ORDER BY m.i);
  v_used := ARRAY(SELECT h.i IS NOT NULL FROM generate_series(1, v_old_to - v_from + 1) g LEFT JOIN (SELECT unnest(v_hits) AS i) h ON h.i = g ORDER BY g);
  FOR n IN v_from .. v_new_to LOOP
    IF v_hits[n - v_from + 1] IS NOT NULL THEN
      v_out[n] := v_old[v_from - 1 + v_hits[n - v_from + 1]];
    ELSIF v_old_to = v_new_to OR v_old_to = v_from THEN
      -- Then the place: a line changed where it was, or one line grown into several.
      o := CASE WHEN v_old_to = v_from THEN v_from ELSE n END;
      IF NOT v_used[o - v_from + 1] AND v_new[n] ~ '[^\s\u00a0]' AND NOT public.bw_is_lyric_heading(v_new[n]) THEN
        v_voice := public.bw_whole_line_voice(v_old[o]);
        IF v_voice IS NOT NULL THEN
          v_out[n] := left(v_new[n], length(v_new[n]) - length(ltrim(v_new[n], c_sp))) || '{' || v_voice || '}' || btrim(v_new[n], c_sp) || '{/' || v_voice || '}'
            || right(v_new[n], length(v_new[n]) - length(rtrim(v_new[n], c_sp)));
        END IF;
      END IF;
    END IF;
  END LOOP;
  RETURN array_to_string(v_out, E'\n');
END;
$$;

/** Written on the band's song, and the band hears about it as of any change an admin makes (107). */
CREATE OR REPLACE FUNCTION public.bw_accept_song_parts(p_song_id uuid, p_from jsonb, p_parts text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF 'words' = ANY (p_parts) AND p_from ->> 'lyrics' IS NOT NULL THEN
    p_from := p_from || jsonb_build_object('lyrics', (SELECT public.bw_keep_voice_parts(s.lyrics, p_from ->> 'lyrics') FROM songs s WHERE s.id = p_song_id));
  END IF;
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
  PERFORM public.bw_song_proposal_fits(to_jsonb(p_src));
  PERFORM set_config('bw.my_songs_message', coalesce(p_message, ''), true), set_config('bw.from_my_songs', '1', true);
  v_new := public.bw_copy_song_row(p_src, p_band_id, p_uid, 'suggested', false);
  PERFORM set_config('bw.my_songs_message', '', true), set_config('bw.from_my_songs', '', true);
  RETURN v_new;
END;
$$;

-- ── Seen by the admins and by who sent it ───────────────────────────────────
/** Null for a song of a band one isn't in, as for no song at all (and null lets nobody read it). */
CREATE OR REPLACE FUNCTION public.bw_song_proposed_quietly(p_song_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM song_suggestions g WHERE g.song_id = s.id AND g.kind = 'new_song' AND g.status = 'pending' AND g.from_my_songs)
     AND NOT EXISTS (SELECT 1 FROM setlist_songs x WHERE x.song_id = s.id)
    FROM songs s WHERE s.id = p_song_id AND public.bw_is_band_member(s.band_id);
$$;
DROP POLICY IF EXISTS songs_proposed_admins_only ON public.songs;
CREATE POLICY songs_proposed_admins_only ON public.songs AS RESTRICTIVE FOR SELECT TO authenticated
  USING (status IS DISTINCT FROM 'suggested' OR added_by = auth.uid() OR public.bw_is_band_admin(band_id) OR NOT public.bw_song_proposed_quietly(id));

-- ── Sent again in a moment: in the list, no push ────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_my_songs_again()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(current_setting('bw.my_songs_again', true), '') = '1' THEN
    NEW.data := coalesce(NEW.data, '{}') || '{"skip_push": true}';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS bw_notifications_my_songs_again ON public.notifications;
CREATE TRIGGER bw_notifications_my_songs_again BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.type = 'song_suggestion') EXECUTE FUNCTION public.bw_trg_my_songs_again();

-- ── Out of the band, or my song deleted: what still waits is taken back ─────
/** As bw_withdraw_song_suggestion, when nobody presses it. A song the band already has in a setlist stays for the admins to answer. */
CREATE OR REPLACE FUNCTION public.bw_take_back_my_proposal(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  g record;
BEGIN
  UPDATE song_suggestions x SET status = 'withdrawn', reviewed_at = now()
   WHERE x.id = p_id AND x.status = 'pending' AND x.from_my_songs
     AND NOT (x.kind = 'new_song' AND EXISTS (SELECT 1 FROM setlist_songs r WHERE r.song_id = x.song_id))
  RETURNING x.kind, x.song_id INTO g;
  IF NOT FOUND THEN RETURN; END IF;
  DELETE FROM notifications WHERE type = 'song_suggestion' AND reference_id = p_id AND NOT coalesce(read, false);
  IF g.kind = 'new_song' THEN
    DELETE FROM songs WHERE id = g.song_id AND status = 'suggested';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.bw_trg_my_songs_left_band()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT coalesce(OLD.is_active, true) OR (TG_OP = 'UPDATE' AND coalesce(NEW.is_active, true)) OR OLD.user_id IS NULL
     OR public.bw_is_band_member(OLD.band_id, OLD.user_id) THEN
    RETURN NULL;
  END IF;
  PERFORM public.bw_take_back_my_proposal(g.id) FROM song_suggestions g
    WHERE g.created_by = OLD.user_id AND g.band_id = OLD.band_id AND g.status = 'pending' AND g.from_my_songs;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS bw_my_songs_left_band ON public.band_members;
CREATE TRIGGER bw_my_songs_left_band AFTER DELETE OR UPDATE OF is_active ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_my_songs_left_band();

/** The link goes with my song (326). */
CREATE OR REPLACE FUNCTION public.bw_trg_my_songs_link_gone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.bw_take_back_my_proposal(g.id) FROM song_suggestions g
    WHERE g.created_by = OLD.owner_id AND g.band_id = OLD.band_id AND g.status = 'pending' AND g.from_my_songs
      AND (g.id = OLD.suggestion_id OR (g.kind = 'version' AND g.song_id = OLD.source_song_id));
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS bw_my_songs_link_gone ON public.song_links;
CREATE TRIGGER bw_my_songs_link_gone AFTER DELETE ON public.song_links
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_my_songs_link_gone();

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
    -- A song the band already has in a setlist stays there, with nobody's name: an admin approves it from the song.
    IF g.kind = 'new_song' THEN
      DELETE FROM songs s WHERE s.id = g.song_id AND s.status = 'suggested' AND NOT EXISTS (SELECT 1 FROM setlist_songs r WHERE r.song_id = s.id);
    END IF;
  END LOOP;
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS bw_my_songs_going ON public.bands;
CREATE TRIGGER bw_my_songs_going BEFORE DELETE ON public.bands
  FOR EACH ROW WHEN (OLD.personal_owner IS NOT NULL) EXECUTE FUNCTION public.bw_trg_my_songs_going();

REVOKE ALL ON FUNCTION public.bw_pick_song_parts(jsonb, text[]), public.bw_accept_song_parts(uuid, jsonb, text[]),
  public.bw_suggest_my_song(public.songs, uuid, uuid, text), public.bw_trg_my_songs_going(), public.bw_song_proposal_fits(jsonb),
  public.bw_keep_voice_parts(text, text), public.bw_tidy_voice_lines(text[]), public.bw_whole_line_voice(text), public.bw_is_lyric_heading(text), public.bw_without_chords(text), public.bw_trg_my_songs_again(), public.bw_take_back_my_proposal(uuid),
  public.bw_trg_my_songs_left_band(), public.bw_trg_my_songs_link_gone() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_propose_song(uuid, uuid, text, jsonb), public.bw_review_song_version(uuid, text, text[], text, jsonb), public.bw_song_proposed_quietly(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_propose_song(uuid, uuid, text, jsonb), public.bw_review_song_version(uuid, text, text[], text, jsonb), public.bw_song_proposed_quietly(uuid) TO authenticated;

COMMIT;
