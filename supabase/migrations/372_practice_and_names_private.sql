-- ============================================================================
-- 372: who practiced is for the admins, a deleted account leaves no name in a join request, my past bands (2.2)
-- ----------------------------------------------------------------------------
-- Applied to production on Dec 31, 2026, 7:04 AM ET, with the owner's yes, after a fresh backup. The data step below had nothing to change (0).
--
--  1. Ask to practice (370): who a song was asked of, and who practiced it, is read by the band's admins and by each
--     person about themselves. Until now every member could read it, though no screen showed it to them.
--     A REHEARSAL's note stays as it is (132): 2.0.2 and 2.1.0 show every member who the note is for, and read that
--     row whole, practised_at with it. Close it, and those apps show the note as for nobody. No screen, old or new,
--     says who practiced one. The asks (event_id empty) are left out by both apps, but for the person they are for
--     (their own To practice): that row stays theirs to read, so nothing changes in them.
--  2. The account deleted: the notice the admins got when that person asked to join said their name and email, in its
--     title, its words and its data. It now says "Someone asked to join", closed, with no button. It is one line in the
--     live body of bw_account_deletion_notifications (180, 371), before 371's; the rest stays as it is, with its rights.
--     And a trigger, for an account deleted straight in Auth: by then the request is all that says whose notice it was.
--  3. The bands I was in (368 keeps them, no app reads the table): a person reads their own, for Export my data.
--
--     Left out: somebody whose invitation was taken back first, and whose account is then deleted straight in Auth, not
--     from the app. The count below finds those notices.
-- Additive: no row changed. Idempotent. Needs 132, 180, 256, 368, 370 and 371.
-- Run 132, 180 or 371 again: run 372 again.
--
-- THE DATA, APART: NOT part of this migration, and not run by it. NEEDS THE OWNER'S OWN YES.
-- The notices of accounts deleted before today still say the name and the email. This cleans them the same way; it can't
-- be taken back (the names are gone), so: a fresh backup, look at how many first, then run it once, by hand, after 372.
-- How many it would change:
-- @data-count
-- SELECT count(*) AS notices FROM public.notifications n WHERE public.bw_join_request_left_behind(n);
-- @end-data-count
-- The change (it answers how many it changed; a second time, 0):
-- @data
-- SELECT public.bw_join_request_names_out(ARRAY(SELECT n.id FROM public.notifications n WHERE public.bw_join_request_left_behind(n))) AS changed;
-- @end-data
--
-- To take it off (the names already taken out don't come back):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   v_fn constant regprocedure := to_regprocedure('public.bw_account_deletion_notifications(uuid)');
--   v_line constant text := '  PERFORM public.bw_join_request_name_gone(p_uid); -- 372' || chr(10);
-- BEGIN
--   IF strpos(pg_get_functiondef(v_fn), v_line) > 0 THEN EXECUTE replace(pg_get_functiondef(v_fn), v_line, ''); END IF;
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS bw_join_request_name_gone ON public.band_join_requests;
-- DROP FUNCTION IF EXISTS public.bw_trg_join_request_name_gone();
-- DROP FUNCTION IF EXISTS public.bw_join_request_name_gone(uuid);
-- DROP FUNCTION IF EXISTS public.bw_join_request_names_out(uuid[]);
-- DROP FUNCTION IF EXISTS public.bw_join_request_left_behind(public.notifications);
-- DROP FUNCTION IF EXISTS public.bw_my_past_bands();
-- DROP POLICY IF EXISTS rehearsal_note_assignees_select ON public.rehearsal_note_assignees;
-- CREATE POLICY rehearsal_note_assignees_select ON public.rehearsal_note_assignees
--   FOR SELECT TO authenticated
--   USING (public.bw_is_band_member(public.bw_rehearsal_note_band(note_id)));
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/372_practice_and_names_private.sql. Test: supabase/tests/practice_and_names_private.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_practice_name_gone(uuid)') IS NULL OR to_regclass('public.band_past_members') IS NULL
     OR to_regprocedure('public.bw_account_deletion_notifications(uuid)') IS NULL OR to_regclass('public.band_join_requests') IS NULL THEN
    RAISE EXCEPTION '372 needs 180, 256, 368 and 371';
  END IF;
END
$guard$;

-- ── 1. Who practiced ────────────────────────────────────────────────────────
-- 371's rule for what somebody keeps for themselves stays on top of this one.
DROP POLICY IF EXISTS rehearsal_note_assignees_select ON public.rehearsal_note_assignees;
CREATE POLICY rehearsal_note_assignees_select ON public.rehearsal_note_assignees
  FOR SELECT TO authenticated
  USING (
    public.bw_is_band_member(public.bw_rehearsal_note_band(note_id))
    AND (
      user_id = auth.uid()
      -- A rehearsal's note: who it is for, as since 132.
      OR EXISTS (SELECT 1 FROM public.rehearsal_notes n WHERE n.id = note_id AND n.event_id IS NOT NULL)
      OR public.bw_is_band_admin(public.bw_rehearsal_note_band(note_id))
    )
  );

-- ── 2. The account deleted ──────────────────────────────────────────────────
/** A join request's notice that still names somebody whose request and account are both gone. */
CREATE OR REPLACE FUNCTION public.bw_join_request_left_behind(n public.notifications)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT n.type::text = 'system' AND n.data ->> 'kind' = 'join_request' AND n.data ? 'email'
     AND NOT EXISTS (SELECT 1 FROM band_join_requests r WHERE r.id::text = n.data ->> 'request_id')
     AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = lower(n.data ->> 'email'));
$$;

/**
 * The name and the email out of these notices, the ones the admins got when somebody asked to join.
 * The request goes with the account, so the notice loses its buttons too: with no request_id every app shows it as plain
 * words. Answers how many it changed. Whose notices: whoever calls it says.
 */
CREATE OR REPLACE FUNCTION public.bw_join_request_names_out(p_notices uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  j jsonb := '{"title":{"en":"Someone asked to join {band}","it":"Qualcuno ha chiesto di entrare in {band}","es":"Alguien pidió unirse a {band}","fr":"Quelqu’un a demandé à rejoindre {band}","de":"Jemand wollte {band} beitreten","pt":"Alguém pediu para entrar em {band}"},
               "body":{"en":"This request is closed.","it":"Questa richiesta è chiusa.","es":"Esta solicitud está cerrada.","fr":"Cette demande est close.","de":"Diese Anfrage ist geschlossen.","pt":"Este pedido está encerrado."}}';
  v_n integer;
BEGIN
  UPDATE notifications n
     SET title = left(replace(coalesce(j -> 'title' ->> x.lang, j -> 'title' ->> 'en'), '{band}', x.band), 255),
         body = coalesce(j -> 'body' ->> x.lang, j -> 'body' ->> 'en'),
         data = (n.data - 'name' - 'email' - 'invited_email' - 'instrument' - 'request_id') || '{"former_member": true}'::jsonb,
         read = true
    FROM (SELECT o.id, public.bw_user_lang(o.user_id) AS lang,
                 coalesce((SELECT b.name FROM bands b WHERE b.id = o.band_id), o.data ->> 'band_name', '') AS band
            FROM notifications o
           WHERE o.id = ANY (p_notices) AND o.type::text = 'system' AND o.data ->> 'kind' = 'join_request' AND o.data ? 'email') x
   WHERE n.id = x.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

/** One person's, when their account goes: by their requests, or by their email when the invitation took the request away. */
CREATE OR REPLACE FUNCTION public.bw_join_request_name_gone(p_uid uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT public.bw_join_request_names_out(ARRAY(
    SELECT n.id FROM notifications n
     WHERE n.type::text = 'system' AND n.data ->> 'kind' = 'join_request' AND n.data ? 'email' AND n.user_id IS DISTINCT FROM p_uid
       AND (EXISTS (SELECT 1 FROM band_join_requests r WHERE r.id::text = n.data ->> 'request_id' AND r.user_id = p_uid)
            OR lower(n.data ->> 'email') = (SELECT lower(u.email) FROM auth.users u WHERE u.id = p_uid))));
$$;

/** An account deleted straight in Auth, not from the app: the request goes with it, and its notices lose the name then. */
CREATE OR REPLACE FUNCTION public.bw_trg_join_request_name_gone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id) THEN
    PERFORM public.bw_join_request_names_out(ARRAY(
      SELECT n.id FROM notifications n
       WHERE n.type::text = 'system' AND n.data ->> 'kind' = 'join_request' AND n.data ->> 'request_id' = OLD.id::text));
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Never in the way of somebody going.
  RAISE WARNING 'bw_trg_join_request_name_gone: %', SQLERRM;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS bw_join_request_name_gone ON public.band_join_requests;
CREATE TRIGGER bw_join_request_name_gone AFTER DELETE ON public.band_join_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_join_request_name_gone();

DO $do$
DECLARE
  v_fn constant regprocedure := to_regprocedure('public.bw_account_deletion_notifications(uuid)');
  v_def text := pg_get_functiondef(v_fn);
  v_was constant text := '  PERFORM public.bw_practice_name_gone(p_uid); -- 371';
  v_now constant text := '  PERFORM public.bw_join_request_name_gone(p_uid); -- 372' || chr(10);
BEGIN
  IF strpos(v_def, v_now) > 0 THEN RETURN; END IF;
  IF (length(v_def) - length(replace(v_def, v_was, ''))) / length(v_was) <> 1 THEN
    RAISE EXCEPTION '372: bw_account_deletion_notifications is not as expected';
  END IF;
  EXECUTE replace(v_def, v_was, v_now || v_was);
END
$do$;

-- ── 3. The bands I was in ───────────────────────────────────────────────────
/** My own past bands (368), for Export my data: nobody else's, and nothing of who else was there. One I came back to is there too, with the day I had left. */
CREATE OR REPLACE FUNCTION public.bw_my_past_bands()
RETURNS TABLE (band_id uuid, band_name text, removed boolean, left_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT p.band_id, b.name::text, p.removed, p.left_at
    FROM band_past_members p JOIN bands b ON b.id = p.band_id
   WHERE p.user_id = auth.uid()
   ORDER BY p.left_at, p.band_id;
$$;

REVOKE ALL ON FUNCTION public.bw_join_request_left_behind(public.notifications), public.bw_join_request_names_out(uuid[]),
  public.bw_join_request_name_gone(uuid), public.bw_trg_join_request_name_gone() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_my_past_bands() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_past_bands() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
