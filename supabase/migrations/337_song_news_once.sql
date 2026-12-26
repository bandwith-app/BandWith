-- ============================================================================
-- 337: a song's news, told once; a sub sees how far a key is from the song's (2.0)
-- ----------------------------------------------------------------------------
-- What was there: who suggests a song or a correction hears the answer (108, 327: accepted, accepted with
-- changes, not accepted, with the reason); the band hears of a changed song (107). It stays as it is. Added:
--
--  1. New songs in the band. Until now the app of whoever added one wrote an inbox row to each member, a row
--     a song, never pushed, and nothing at all for songs added several together, copied from another band or
--     suggested and accepted. Now the server does it, for every way in: a new song waits in song_notice_queue;
--     when a person's songs in a band have been quiet for two minutes (ten at most from the first), one row
--     says how many and which, in their language, pushed once (bw_trg_dispatch_push reads their settings).
--     More songs while that row is unread, within three hours: the same row says so, with no new push.
--     Not told: who added it, who suggested it (they read "accepted"), a song only its admins see (327).
--     The row that an app already installed still writes is left out (bw_trg_song_added_once).
--  2. A new song changed in those minutes is still one notice: "New song".
--  3. An admin on an older app who applies a key, a tempo or a length saves the song first and answers after:
--     its author read "Song updated" and then "accepted". Now "Song updated" waits those two minutes for whoever
--     has something waiting on that song, and is dropped when this admin has accepted it meanwhile.
--  4. Not accepted, and sent from My songs: it says that the song is still there, to change and suggest again.
--  5. Subs: beside the key played that night (330), own_key, the song's own, only where the setlist has another.
--     The same people read it as today: one key more in the answer of two functions, which older apps ignore.
--
-- Additive: no row changed, no grant given, no new right. Idempotent. Needs 107, 108, 308, 325, 327, 330.
-- Run 107, 108, 291, 298, 301, 308 or 327 again: run 337 again.
--
-- To take it off (what waits in line is not told):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $c$ BEGIN
--   IF to_regclass('cron.job') IS NOT NULL THEN PERFORM cron.unschedule('bw-song-notices') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-song-notices'); END IF;
-- END $c$;
-- DROP TRIGGER IF EXISTS songs_news_insert ON public.songs;
-- DROP TRIGGER IF EXISTS songs_news_update ON public.songs;
-- DROP TRIGGER IF EXISTS bw_notifications_song_added_once ON public.notifications;
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM public.bw_337_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 337: % is not as 337 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_song_notice_flush(), public.bw_song_news_write(uuid, uuid, uuid[]), public.bw_song_updated_write(uuid, uuid, uuid, uuid, text[], timestamptz),
--   public.bw_trg_song_news(), public.bw_trg_song_added_once(), public.bw_song_news_text(text, text, jsonb), public.bw_337_lines();
-- DROP TABLE IF EXISTS public.song_notice_queue;
-- COMMIT;
-- @end
-- Check: supabase/checks/337_song_news_once.sql. Test: supabase/tests/song_news_once.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_song_proposed_quietly(uuid)') IS NULL OR to_regprocedure('public.bw_guard_personal_bands()') IS NULL THEN
    RAISE EXCEPTION '337 needs 325 and 327 (My songs)';
  END IF;
END
$guard$;

-- ── A line or two in the live bodies ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_337_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_deputy_request_extras(text)', $a$'key', coalesce(ss.key, nullif(btrim(coalesce(s.key, '')), '')),$a$,
     $b$'key', coalesce(ss.key, nullif(btrim(coalesce(s.key, '')), '')),
               'own_key', CASE WHEN ss.key IS NOT NULL THEN coalesce(nullif(btrim(coalesce(s.key, '')), ''), s.chord_chart ->> 'key') END,$b$),
    ('public.bw_deputy_request_rehearsal(text)', $a$'key', coalesce(ss.key, s.key),$a$,
     $b$'key', coalesce(ss.key, s.key), 'own_key', CASE WHEN ss.key IS NOT NULL THEN coalesce(nullif(btrim(coalesce(s.key, '')), ''), s.chord_chart ->> 'key') END,$b$),
    ('public.bw_trg_dispatch_push()', $a$(NEW.type IN ('setlist_updated', 'song_updated') AND$a$, $b$(NEW.type IN ('setlist_updated', 'song_updated', 'song_added') AND$b$),
    ('public.bw_notify_song_suggestion_outcome(uuid)', $a$  INSERT INTO public.notifications ($a$,
     $b$  -- 337: it isn't lost.
  IF g.status = 'rejected' AND g.from_my_songs THEN v_body := v_body || ' ' || public.bw_song_news_text('still_mine', v_lang); END IF;
  INSERT INTO public.notifications ($b$),
    ('public.bw_notify_song_updated(uuid, text[])', $a$  v_who := public.bw_display_name(v_uid);
$a$,
     $b$  v_who := public.bw_display_name(v_uid);
  -- 337: whoever waits for an answer on this song is told in two minutes, unless the answer says it.
  INSERT INTO public.song_notice_queue AS w (song_id, user_id, band_id, kind, by_id, fields)
  SELECT DISTINCT p_song_id, g.created_by, v_band, 'updated', v_uid, v_fields FROM public.song_suggestions g
   WHERE g.song_id = p_song_id AND g.status = 'pending' AND g.created_by <> v_uid AND public.bw_is_band_admin(v_band, v_uid)
  ON CONFLICT (song_id, user_id, kind) DO UPDATE SET by_id = excluded.by_id, queued_at = now(), fields = ARRAY(SELECT DISTINCT f FROM unnest(w.fields || excluded.fields) f);
$b$),
    ('public.bw_notify_song_updated(uuid, text[])', $a$       WHERE u IS NOT NULL AND u <> v_uid
$a$,
     $b$       WHERE u IS NOT NULL AND u <> v_uid
         -- 337: it is in line, or this song itself is still news.
         AND NOT EXISTS (SELECT 1 FROM public.song_notice_queue w WHERE w.song_id = p_song_id AND w.user_id = u)
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_337_lines() FROM PUBLIC, anon, authenticated;
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_337_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '337: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

-- ── What waits to be told ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.song_notice_queue (
  song_id uuid NOT NULL REFERENCES public.songs (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('new', 'updated')),
  by_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  fields text[] NOT NULL DEFAULT '{}',
  first_at timestamptz NOT NULL DEFAULT now(),
  queued_at timestamptz NOT NULL DEFAULT now(),
  attempts smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (song_id, user_id, kind)
);
CREATE INDEX IF NOT EXISTS song_notice_queue_person ON public.song_notice_queue (user_id, band_id);
CREATE INDEX IF NOT EXISTS song_notice_queue_band ON public.song_notice_queue (band_id);
CREATE INDEX IF NOT EXISTS song_notice_queue_by ON public.song_notice_queue (by_id);
COMMENT ON TABLE public.song_notice_queue IS 'Who is about to be told of a song (337): written and emptied by functions only.';
ALTER TABLE public.song_notice_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_notice_queue FROM PUBLIC, anon, authenticated;
-- My songs has no members to tell (325).
SELECT public.bw_guard_personal_bands();

-- A song comes into the band: written there, or suggested and now accepted.
CREATE OR REPLACE FUNCTION public.bw_trg_song_news()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO song_notice_queue (song_id, user_id, band_id, kind, by_id)
  SELECT NEW.id, u, NEW.band_id, 'new', (SELECT x.id FROM auth.users x WHERE x.id = NEW.added_by)
    FROM unnest(public.bw_active_band_member_ids(NEW.band_id)) AS u
   WHERE u IS DISTINCT FROM auth.uid() AND u IS DISTINCT FROM NEW.added_by
  ON CONFLICT DO NOTHING;
  RETURN NULL;
EXCEPTION WHEN others THEN -- a song is always saved
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_song_news: %', SQLERRM;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS songs_news_insert ON public.songs;
CREATE TRIGGER songs_news_insert AFTER INSERT ON public.songs
  FOR EACH ROW WHEN (coalesce(NEW.status, '') NOT IN ('suggested', 'archived')) EXECUTE FUNCTION public.bw_trg_song_news();
DROP TRIGGER IF EXISTS songs_news_update ON public.songs;
CREATE TRIGGER songs_news_update AFTER UPDATE OF status ON public.songs
  FOR EACH ROW WHEN (OLD.status = 'suggested' AND coalesce(NEW.status, '') NOT IN ('suggested', 'archived')) EXECUTE FUNCTION public.bw_trg_song_news();

-- An app from before 2.0 writes its own row a song: the one above says it. What a person's
-- app writes never says it comes from the server, so it never rings a phone. SECURITY INVOKER: it tells who writes.
CREATE OR REPLACE FUNCTION public.bw_trg_song_added_once()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF coalesce(NEW.data ->> 'suggested', '') <> 'true' THEN RETURN NULL; END IF;
    NEW.data := NEW.data - 'kind' - 'server';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS bw_notifications_song_added_once ON public.notifications;
CREATE TRIGGER bw_notifications_song_added_once BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.type = 'song_added')
  EXECUTE FUNCTION public.bw_trg_song_added_once();

-- ── The words ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_song_news_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}')
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  j jsonb;
  v text;
  k text;
BEGIN
  j := (CASE p_key
    WHEN 'one' THEN '{"en":"New song · {song}","it":"Nuovo brano · {song}","es":"Canción nueva · {song}","fr":"Nouveau morceau · {song}","de":"Neuer Song · {song}","pt":"Música nova · {song}"}'
    WHEN 'one.added' THEN '{"en":"{who} added it to the repertoire.","it":"{who} lo ha aggiunto al repertorio.","es":"{who} la ha añadido al repertorio.","fr":"{who} l’a ajouté au répertoire.","de":"{who} hat ihn ins Repertoire aufgenommen.","pt":"{who} a adicionou ao repertório."}'
    WHEN 'one.suggested' THEN '{"en":"{who} suggested it, and now it’s in the repertoire.","it":"L’ha suggerito {who} e ora è nel repertorio.","es":"La sugirió {who} y ya está en el repertorio.","fr":"{who} l’a suggéré, et il est maintenant au répertoire.","de":"{who} hat ihn vorgeschlagen, jetzt ist er im Repertoire.","pt":"{who} a sugeriu, e agora ela está no repertório."}'
    WHEN 'one.there' THEN '{"en":"It’s in the repertoire now.","it":"Ora è nel repertorio.","es":"Ya está en el repertorio.","fr":"Il est maintenant au répertoire.","de":"Er ist jetzt im Repertoire.","pt":"Ela já está no repertório."}'
    WHEN 'many' THEN '{"en":"{n} new songs","it":"{n} nuovi brani","es":"{n} canciones nuevas","fr":"{n} nouveaux morceaux","de":"{n} neue Songs","pt":"{n} músicas novas"}'
    WHEN 'many.added' THEN '{"en":"{who} added {songs}.","it":"{who} ha aggiunto {songs}.","es":"{who} ha añadido {songs}.","fr":"{who} a ajouté {songs}.","de":"Neu von {who}: {songs}.","pt":"{who} adicionou {songs}."}'
    WHEN 'more' THEN '{"en":"{songs} and {n} more","it":"{songs} e altri {n}","es":"{songs} y {n} más","fr":"{songs} et {n} autres","de":"{songs} und {n} weitere","pt":"{songs} e mais {n}"}'
    WHEN 'still_mine' THEN '{"en":"It’s still in My songs: change it and suggest it again when you like.","it":"È ancora in I miei brani: cambialo e suggeriscilo di nuovo quando vuoi.","es":"Sigue en Mis canciones: cámbiala y vuelve a sugerirla cuando quieras.","fr":"Il est toujours dans Mes morceaux : modifie-le et suggère-le à nouveau quand tu veux.","de":"Er ist weiter in Meine Songs: Ändere ihn und schlage ihn wieder vor, wann du willst.","pt":"Ela continua em Minhas músicas: mude e sugira de novo quando quiser."}'
  END)::jsonb;
  v := coalesce(j ->> p_lang, j ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}')) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$$;

-- ── One row for all of them ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_song_news_write(p_user uuid, p_band uuid, p_songs uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_was record;
  v_ids uuid[];
  v_old uuid[];
  v_kept uuid[];
  v_titles text[];
  v_by uuid[];
  v_count integer;
  v_suggested boolean;
  v_lang text := public.bw_user_lang(p_user);
  v_who text;
  v_title text;
  v_body text;
  v_data jsonb;
BEGIN
  IF NOT public.bw_is_band_member(p_band, p_user) THEN RETURN 0; END IF;
  -- Looked at again now: still in the band's list.
  SELECT array_agg(s.id ORDER BY s.created_at, s.id) INTO v_ids FROM songs s
   WHERE s.id = ANY (p_songs) AND s.band_id = p_band AND coalesce(s.status, '') NOT IN ('suggested', 'archived');
  IF v_ids IS NULL THEN RETURN 0; END IF;
  v_count := cardinality(v_ids);
  -- Not read yet, from this morning: the same row, with these too.
  SELECT n.id, n.data INTO v_was FROM notifications n
   WHERE n.user_id = p_user AND n.band_id = p_band AND n.type = 'song_added' AND n.data ->> 'kind' = 'summary'
     AND NOT coalesce(n.read, false) AND n.created_at > now() - interval '3 hours'
   ORDER BY n.created_at DESC LIMIT 1 FOR UPDATE;
  IF v_was.id IS NOT NULL THEN
    -- Those taken out since are no longer news.
    v_old := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v_was.data -> 'song_ids') WITH ORDINALITY y(x, o) ORDER BY o);
    v_kept := ARRAY(SELECT u.id FROM unnest(v_old) WITH ORDINALITY u(id, o) JOIN songs s ON s.id = u.id AND s.band_id = p_band AND coalesce(s.status, '') NOT IN ('suggested', 'archived')
                     WHERE u.id <> ALL (v_ids) ORDER BY o);
    v_count := v_count + (v_was.data ->> 'count')::integer - (cardinality(v_old) - cardinality(v_kept));
    v_ids := v_kept || v_ids;
  END IF;
  -- A push has little room: twenty say "several".
  v_ids := v_ids[1:20];
  SELECT array_agg(btrim(s.title) ORDER BY o), array_agg(DISTINCT s.added_by), bool_or(EXISTS (
           SELECT 1 FROM song_suggestions g WHERE g.song_id = s.id AND g.kind = 'new_song' AND g.status IN ('accepted', 'accepted_edited')))
    INTO v_titles, v_by, v_suggested
    FROM unnest(v_ids) WITH ORDINALITY u(id, o) JOIN songs s ON s.id = u.id;
  v_who := CASE WHEN cardinality(v_by) = 1 AND v_by[1] IS NOT NULL THEN public.bw_display_name(v_by[1]) END;

  IF v_count = 1 THEN
    v_title := public.bw_song_news_text('one', v_lang, jsonb_build_object('song', v_titles[1]));
    v_body := public.bw_song_news_text(CASE WHEN v_who IS NULL THEN 'one.there' WHEN v_suggested THEN 'one.suggested' ELSE 'one.added' END, v_lang, jsonb_build_object('who', v_who));
  ELSE
    v_title := public.bw_song_news_text('many', v_lang, jsonb_build_object('n', v_count));
    v_body := CASE WHEN v_count <= 4 AND cardinality(v_titles) = v_count THEN array_to_string(v_titles, ', ')
                   ELSE public.bw_song_news_text('more', v_lang, jsonb_build_object('songs', array_to_string(v_titles[1:3], ', '), 'n', v_count - cardinality(v_titles[1:3]))) END;
    IF v_who IS NOT NULL AND NOT v_suggested THEN
      v_body := public.bw_song_news_text('many.added', v_lang, jsonb_build_object('who', v_who, 'songs', v_body));
    END IF;
  END IF;
  v_data := jsonb_build_object('server', true, 'kind', 'summary', 'count', v_count, 'song_ids', to_jsonb(v_ids), 'tag', 'new-songs-' || p_band, 'channel_id', 'bandwith_general')
         || CASE WHEN v_count = 1 THEN jsonb_build_object('song_id', v_ids[1], 'song_title', v_titles[1]) ELSE '{}' END;

  IF v_was.id IS NOT NULL THEN
    UPDATE notifications SET title = left(v_title, 255), body = left(v_body, 400), data = v_data, created_at = now() WHERE id = v_was.id;
    RETURN 1;
  END IF;
  RETURN public.bw_notify(ARRAY[p_user], p_band, 'song_added', v_title, left(v_body, 400), v_data, CASE WHEN v_count = 1 THEN v_ids[1] END, 'song');
END;
$$;

/** "Song updated" to who was waiting for an answer: 107's own row, unless this admin has accepted it since. */
CREATE OR REPLACE FUNCTION public.bw_song_updated_write(p_user uuid, p_band uuid, p_song uuid, p_by uuid, p_fields text[], p_since timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_title text;
  v_lang text := public.bw_user_lang(p_user);
  v_who text := coalesce(public.bw_display_name(p_by), public.bw_setlist_text('someone', v_lang));
  v_fields text[] := ARRAY(SELECT f FROM unnest(ARRAY['title', 'artist', 'key', 'tempo', 'duration', 'lyrics', 'chords', 'notes', 'media', 'genres']) WITH ORDINALITY x(f, o) WHERE f = ANY (p_fields) ORDER BY o);
BEGIN
  SELECT s.title INTO v_title FROM songs s WHERE s.id = p_song AND s.band_id = p_band;
  IF v_title IS NULL OR NOT public.bw_is_band_member(p_band, p_user)
     OR EXISTS (SELECT 1 FROM song_suggestions g WHERE g.song_id = p_song AND g.created_by = p_user AND g.reviewed_by = p_by
                   AND g.status IN ('accepted', 'accepted_edited') AND g.reviewed_at > p_since - interval '1 minute')
     OR EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = p_user AND n.type = 'song_updated' AND n.reference_id = p_song AND n.created_at > p_since - interval '1 minute') THEN
    RETURN 0;
  END IF;
  RETURN public.bw_notify(ARRAY[p_user], p_band, 'song_updated',
    public.bw_setlist_text('song.title', v_lang, jsonb_build_object('song', v_title)),
    CASE WHEN cardinality(v_fields) = 0 THEN public.bw_setlist_text('song.body.none', v_lang, jsonb_build_object('who', v_who))
         ELSE public.bw_setlist_text('song.body', v_lang, jsonb_build_object('who', v_who,
                'fields', (SELECT string_agg(public.bw_setlist_text('field.' || f, v_lang), ', ' ORDER BY o) FROM unnest(v_fields) WITH ORDINALITY y(f, o)))) END,
    jsonb_build_object('kind', 'summary', 'song_id', p_song, 'song_title', v_title, 'fields', to_jsonb(v_fields), 'tag', 'song-' || p_song, 'channel_id', 'bandwith_general'),
    p_song, 'song');
END;
$$;

-- As 308's: every minute, whoever has been quiet for two (ten at most from the first).
CREATE OR REPLACE FUNCTION public.bw_song_notice_flush()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  g record;
  d record;
  v_n integer := 0;
BEGIN
  -- pg_cron keeps a row per run, for ever: keep a day of this job's, looked at once an hour.
  IF extract(minute FROM now()) = 11 AND to_regclass('cron.job_run_details') IS NOT NULL THEN
    EXECUTE $q$ DELETE FROM cron.job_run_details WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'bw-song-notices') AND end_time < now() - interval '1 day' $q$;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM song_notice_queue) THEN RETURN 0; END IF;
  -- One run at a time: a second one leaves it to the first.
  IF NOT pg_try_advisory_xact_lock(hashtext('bw_song_notice_flush')) THEN RETURN 0; END IF;
  -- The job was off for a day: that is no news any more.
  DELETE FROM song_notice_queue WHERE queued_at < now() - interval '1 day';
  FOR g IN
    SELECT w.user_id, w.band_id, w.kind, CASE WHEN w.kind = 'updated' THEN w.song_id END AS song_id FROM song_notice_queue w
     GROUP BY 1, 2, 3, 4
    HAVING max(w.queued_at) <= now() - interval '2 minutes' OR min(w.first_at) <= now() - interval '10 minutes'
     ORDER BY min(w.first_at) LIMIT 500
  LOOP
    BEGIN
      -- A song being saved right now is left for the next run, not waited for.
      WITH l AS (
        SELECT w.song_id FROM song_notice_queue w
         WHERE w.user_id = g.user_id AND w.band_id = g.band_id AND w.kind = g.kind AND (g.song_id IS NULL OR w.song_id = g.song_id) FOR UPDATE SKIP LOCKED
      ), x AS (
        DELETE FROM song_notice_queue w USING l WHERE w.song_id = l.song_id AND w.user_id = g.user_id AND w.kind = g.kind RETURNING w.*)
      SELECT array_agg(x.song_id) AS songs, min(x.first_at) AS since, (array_agg(x.by_id))[1] AS by_id,
             ARRAY(SELECT y.f FROM (SELECT unnest(x2.fields) AS f FROM x x2) y) AS fields INTO d FROM x;
      CONTINUE WHEN d.songs IS NULL;
      v_n := v_n + CASE WHEN g.kind = 'new' THEN public.bw_song_news_write(g.user_id, g.band_id, d.songs)
                        ELSE public.bw_song_updated_write(g.user_id, g.band_id, g.song_id, d.by_id, d.fields, d.since) END;
    EXCEPTION WHEN others THEN
      -- Its rows are back in line (this block is undone): five tries, then given up.
      RAISE WARNING 'bw_song_notice_flush % %: %', g.user_id, g.band_id, SQLERRM;
      DELETE FROM song_notice_queue w WHERE w.user_id = g.user_id AND w.band_id = g.band_id AND w.kind = g.kind AND w.attempts >= 4;
      UPDATE song_notice_queue w SET attempts = w.attempts + 1 WHERE w.user_id = g.user_id AND w.band_id = g.band_id AND w.kind = g.kind;
    END;
  END LOOP;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_trg_song_news(), public.bw_trg_song_added_once(), public.bw_song_news_text(text, text, jsonb), public.bw_song_news_write(uuid, uuid, uuid[]),
  public.bw_song_updated_write(uuid, uuid, uuid, uuid, text[], timestamptz), public.bw_song_notice_flush() FROM PUBLIC, anon, authenticated;

DO $c$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE WARNING '337: pg_cron is missing, bw_song_notice_flush is not scheduled';
    RETURN;
  END IF;
  PERFORM cron.unschedule('bw-song-notices') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-song-notices');
  PERFORM cron.schedule('bw-song-notices', '* * * * *', 'SELECT public.bw_song_notice_flush()');
END
$c$;

NOTIFY pgrst, 'reload schema';

COMMIT;
