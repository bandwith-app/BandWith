-- ============================================================================
-- 353: leaving a band, or being removed from one (walk H2, H10, C1)
-- ----------------------------------------------------------------------------
-- What was there: the person lost sight of what the band still owed them (207's
-- statement is for members), the band's questions stayed in their inbox with their
-- buttons, and the admins read only "Marta left the band".
--
--   bw_member_statement (207, 338)  one line: a musician reads their own rows also
--       once they are out of the band (before: members and admins only). Still one
--       musician's gigs, the same columns; somebody else's rows stay admins only.
--   bw_my_former_band_money()  the bands the caller left, and their own pay there in bands they are no longer an
--       active member of: one row per gig they played with a fee. Own rows only
--       (event_members.user_id = auth.uid()): the gig's title, day, place, their
--       fee and its payout, and the band's name. Nothing about anyone else, no
--       client price, no band money.
--   bw_band_member_zz_left_notices  their notices of that band are closed: read,
--       and data.band_left = the band's name (the app then says "You're no longer
--       in <band>" instead of opening or asking). Kept: leaving or removal itself,
--       money, invitations, sub requests (a sub is not a member). Who leaves
--       by their own hand also gets a read line "You left <band>" (data.left_self).
--   bw_band_member_zz_left_owed     with a fee still unpaid on a gig already
--       played, the other admins are told (payment_due, data.kind left_owed).
--       No amount in the notice: it stays in Money.
--
-- No column, no table, no right taken. Apps already out keep working: they see
-- those notices as read. Idempotent. Needs 046, 207, 221, 254, 338.
-- Run 207 again: run 338 and then 353 again.
--
-- To take it off (notices closed meanwhile stay closed):
-- @undo
-- BEGIN;
-- DO $u$
-- DECLARE
--   v_def text := pg_get_functiondef('public.bw_member_statement(uuid, uuid, date, date)'::regprocedure);
-- BEGIN
--   IF strpos(v_def, 'OR p_user_id = auth.uid() -- 353') = 0 THEN RETURN; END IF;
--   EXECUTE replace(v_def, 'OR p_user_id = auth.uid() -- 353: their own rows, also out of the band',
--     'OR (p_user_id = auth.uid() AND public.bw_is_band_member(p_band_id, auth.uid()))');
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS bw_band_member_zz_left_notices ON public.band_members;
-- DROP TRIGGER IF EXISTS bw_band_member_zz_left_owed ON public.band_members;
-- DROP FUNCTION IF EXISTS public.bw_trg_member_left_notices(), public.bw_trg_member_left_owed(), public.bw_my_former_band_money();
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/353_leaving_a_band.sql. Test: supabase/tests/leaving_a_band.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_payout_note_name(uuid, text, text)') IS NULL OR to_regclass('public.payout_receipts') IS NULL
     OR to_regprocedure('public.bw_member_statement(uuid, uuid, date, date)') IS NULL THEN
    RAISE EXCEPTION '353 needs 207, 221 and 254';
  END IF;
END
$guard$;

-- ── Their own statement, also once out of the band ──────────────────────────
DO $do$
DECLARE
  c_was constant text := 'OR (p_user_id = auth.uid() AND public.bw_is_band_member(p_band_id, auth.uid()))';
  c_now constant text := 'OR p_user_id = auth.uid() -- 353: their own rows, also out of the band';
  v_def text := pg_get_functiondef('public.bw_member_statement(uuid, uuid, date, date)'::regprocedure);
BEGIN
  IF strpos(v_def, c_now) > 0 THEN RETURN; END IF;
  IF (length(v_def) - length(replace(v_def, c_was, ''))) / length(c_was) <> 1 THEN
    RAISE EXCEPTION '353: bw_member_statement is not as 338 left it';
  END IF;
  EXECUTE replace(v_def, c_was, c_now);
END
$do$;

CREATE OR REPLACE FUNCTION public.bw_my_former_band_money()
RETURNS TABLE (
  band_id uuid, band_name text, currency text, event_id uuid, title text, event_date date, venue text,
  fee numeric, paid_at timestamptz, paid_method text, paid_on date, paid_note text, cancelled boolean
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT b.id,
         b.name::text,
         upper(coalesce(nullif(btrim(e.currency::text), ''), nullif(btrim(b.pricing_currency::text), ''), 'USD')),
         e.id,
         e.title::text,
         e.event_date,
         coalesce(nullif(btrim(e.venue_name::text), ''), nullif(btrim(e.venue::text), '')),
         em.fee::numeric,
         em.paid_at, em.paid_method, em.paid_on, em.paid_note,
         lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled')
    FROM event_members em
    JOIN events e ON e.id = em.event_id
    JOIN bands b ON b.id = e.band_id
   WHERE auth.uid() IS NOT NULL
     AND em.user_id = auth.uid()
     AND NOT public.bw_is_band_member(e.band_id, auth.uid())
     -- The gigs of the statement (207, 338), with a fee.
     AND lower(coalesce(e.event_type::text, '')) <> 'rehearsal'
     AND lower(coalesce(em.status::text, '')) = 'confirmed'
     AND coalesce(em.fee, 0) > 0
     AND (lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed')
          OR (lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled') AND em.paid_at IS NOT NULL))
   ORDER BY e.event_date, e.id;
$$;
REVOKE ALL ON FUNCTION public.bw_my_former_band_money() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_former_band_money() TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_member_left_notices()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_band text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF coalesce(NEW.is_active, true) OR NOT coalesce(OLD.is_active, true) THEN RETURN NULL; END IF;
  ELSIF NOT coalesce(OLD.is_active, true) THEN
    RETURN NULL;
  END IF;
  -- The band itself is being deleted: its notices go with it.
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = OLD.band_id;
  IF v_band IS NULL OR OLD.user_id IS NULL OR EXISTS (SELECT 1 FROM public.band_members m
       WHERE m.band_id = OLD.band_id AND m.user_id = OLD.user_id AND coalesce(m.is_active, true)) THEN
    RETURN NULL;
  END IF;
  UPDATE public.notifications n
     SET read = true,
         read_at = coalesce(n.read_at, now()),
         data = coalesce(n.data, '{}'::jsonb) || jsonb_build_object('band_left', v_band)
   WHERE n.user_id = OLD.user_id AND n.band_id = OLD.band_id
     AND n.type::text NOT IN ('member_left', 'payment_received', 'payment_due', 'invite_received', 'invite_sent', 'invite_accepted', 'invite_declined')
     AND n.type::text NOT LIKE 'deputy%';
  -- Second walk H2: who leaves by their own hand has a line saying so (read, no push). It is how their
  -- other devices hear it at once (a member_left notice reads the bands again) and drop the band's chats.
  IF auth.uid() = OLD.user_id AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id)
     AND NOT EXISTS (SELECT 1 FROM public.account_deletions_pending d WHERE d.user_id = OLD.user_id AND d.committed_at IS NOT NULL) THEN
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, read_at)
    SELECT OLD.user_id, OLD.band_id, 'member_left', left(replace(t.title, '{band}', v_band), 255), replace(t.body, '{band}', v_band),
           jsonb_build_object('left_self', true, 'skip_push', true, 'band_id', OLD.band_id), true, now()
      FROM (SELECT public.bw_payout_note_lang(OLD.user_id) AS lang) l
      JOIN (VALUES
        ('en', 'You left {band}', 'You’re no longer in {band}.'),
        ('it', 'Hai lasciato {band}', 'Non sei più in {band}.'),
        ('es', 'Has salido de {band}', 'Ya no estás en {band}.'),
        ('fr', 'Tu as quitté {band}', 'Tu n’es plus dans {band}.'),
        ('de', 'Du hast {band} verlassen', 'Du bist nicht mehr bei {band}.'),
        ('pt', 'Você saiu de {band}', 'Você não está mais em {band}.')
      ) AS t(lang, title, body) ON t.lang = CASE WHEN l.lang IN ('it', 'es', 'fr', 'de', 'pt') THEN l.lang ELSE 'en' END;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- Never stop somebody leaving over a notice.
  RAISE WARNING 'bw_trg_member_left_notices: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_member_left_notices() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_band_member_zz_left_notices ON public.band_members;
CREATE TRIGGER bw_band_member_zz_left_notices
  AFTER DELETE OR UPDATE OF is_active ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_member_left_notices();

CREATE OR REPLACE FUNCTION public.bw_trg_member_left_owed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_band text;
  v_today date;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF coalesce(NEW.is_active, true) OR NOT coalesce(OLD.is_active, true) THEN RETURN NULL; END IF;
  ELSIF NOT coalesce(OLD.is_active, true) THEN
    RETURN NULL;
  END IF;
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = OLD.band_id;
  -- The band or the account going (180 tells the band, with no name): nothing here.
  IF v_band IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id) THEN RETURN NULL; END IF;
  IF to_regclass('public.account_deletions_pending') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.account_deletions_pending d WHERE d.user_id = OLD.user_id AND d.committed_at IS NOT NULL) THEN
      RETURN NULL;
    END IF;
  END IF;
  v_today := (now() AT TIME ZONE public.bw_band_time_zone(OLD.band_id))::date;
  IF NOT EXISTS (
    SELECT 1 FROM public.event_members em JOIN public.events e ON e.id = em.event_id
     WHERE em.user_id = OLD.user_id AND e.band_id = OLD.band_id AND em.paid_at IS NULL AND coalesce(em.fee, 0) > 0
       AND lower(coalesce(em.status::text, '')) = 'confirmed'
       AND lower(coalesce(e.event_type::text, '')) <> 'rehearsal'
       AND lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed')
       AND e.event_date < v_today) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read)
  SELECT a.user_id, OLD.band_id, 'payment_due',
         left(replace(t.title, '{name}', n.name), 255),
         replace(replace(t.body, '{name}', n.name), '{band}', v_band),
         jsonb_build_object('server', true, 'kind', 'left_owed', 'user_id', OLD.user_id, 'band_id', OLD.band_id,
                            'channel_id', 'bandwith_finance', 'tag', 'left-owed-' || OLD.band_id || '-' || OLD.user_id),
         false
    FROM (SELECT DISTINCT m.user_id FROM public.band_members m
           WHERE m.band_id = OLD.band_id AND m.role::text = 'admin' AND coalesce(m.is_active, true)
             AND m.user_id IS NOT NULL AND m.user_id <> OLD.user_id AND m.user_id IS DISTINCT FROM auth.uid()) a
   CROSS JOIN LATERAL (SELECT public.bw_payout_note_lang(a.user_id) AS lang) l
   CROSS JOIN LATERAL (SELECT public.bw_payout_note_name(OLD.user_id, l.lang, 'member') AS name) n
    JOIN (VALUES
      ('en', '{name}: money still owed', '{name} left {band} with gigs not paid yet. They stay in Money.'),
      ('it', '{name}: soldi ancora da dare', '{name} non è più in {band} e ha date non ancora pagate. Restano in Soldi.'),
      ('es', '{name}: dinero pendiente', '{name} ya no está en {band} y tiene fechas sin pagar. Siguen en Dinero.'),
      ('fr', '{name} : argent encore dû', '{name} n’est plus dans {band} et des dates restent à payer. Elles restent dans Argent.'),
      ('de', '{name}: Geld noch offen', '{name} ist nicht mehr bei {band} und hat noch unbezahlte Gigs. Sie bleiben unter Geld.'),
      ('pt', '{name}: dinheiro pendente', '{name} não está mais em {band} e tem datas ainda não pagas. Elas continuam em Dinheiro.')
    ) AS t(lang, title, body) ON t.lang = CASE WHEN l.lang IN ('it', 'es', 'fr', 'de', 'pt') THEN l.lang ELSE 'en' END;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_member_left_owed: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_member_left_owed() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_band_member_zz_left_owed ON public.band_members;
CREATE TRIGGER bw_band_member_zz_left_owed
  AFTER DELETE OR UPDATE OF is_active ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_member_left_owed();

NOTIFY pgrst, 'reload schema';

COMMIT;
