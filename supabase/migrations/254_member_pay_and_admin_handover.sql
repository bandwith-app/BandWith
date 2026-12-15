-- ============================================================================
-- 254 · Members can follow their pay · an admin can hand the band over
-- ----------------------------------------------------------------------------
-- UX audit 12-15 (D-3, D-4, D-9, E-1), owner decisions 12-15.
--
-- 1. Payout notes (server only, like payout_receipts in 221): who marked a
--    payout as sent, and a member's "I haven't received this".
--      * an admin marks a payout sent (bw_pay_member / bw_pay_event_members,
--        or any update of event_members.paid_at from empty to set): the note
--        keeps who did it ("Sent by Mike · Zelle · Dec 6") and the member is
--        told: a 'fee_changed' notification with data.kind = 'payout_sent'
--        (already pushed by bw_trg_dispatch_push: no allow-list change), in
--        their language. An admin paying their own share is not told.
--      * bw_flag_payout(event, note): the member, on their own row of a gig
--        already played with a fee, not received yet, says the money did
--        not arrive (sent) or never came (owed). The band's active admins
--        get a 'payment_due' notification with data.kind = 'payout_flagged'
--        (already pushed), at most once a day per payout. A new payout
--        marked on the row, or the member's "Received", clears the flag.
--      * the member taps "Received": the admin who sent it gets a quiet
--        in-app 'payment_received' (not pushed: not in the allow-list).
--      * bw_payout_notes(events): read, own rows for a member, every row of
--        the gigs an admin manages (as bw_payout_receipts, 221).
--    Members see only their own fee: the flag and the sender are read only
--    through the RPC, and a member only ever gets their own rows.
--
-- 2. bw_hand_over_admin(band, member): the caller (an active admin) makes an
--    active member the admin and becomes a member, in one transaction. On a
--    plan with one admin (Free) the count never goes over: the plan guard on
--    admins (161) is skipped for this one swap only, through a row of
--    band_admin_handover_marks (band, member, this transaction's
--    txid_current()) that only this function writes and removes, through
--    bw_admin_handover_mark(), which clients cannot execute (the pattern of
--    250's gig_series_bulk_marks, #615). A session setting a client could
--    forge bypasses nothing. The last-
--    admin guard (113) is deferred and sees one admin at commit. Owner,
--    12-15 (E-1): plans never block handing the band over, leaving it, or
--    deleting the account. plans_enforced and plan_limits are untouched.
--    The new admin gets an in-app notice.
--
-- Additive apart from one line in bw_trg_plan_admins (161), re-created here
-- with its body as live plus the hand-over check. Needs 161 and 221.
-- Safe to run more than once.
-- ============================================================================

BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.payout_receipts') IS NULL
     OR to_regprocedure('public.bw_can_manage_event(uuid, uuid)') IS NULL
     OR to_regprocedure('public.bw_plan_guard(uuid, text, integer)') IS NULL THEN
    RAISE EXCEPTION '254 needs 161 (plan guards) and 221 (payouts confirmed) applied first';
  END IF;
END
$guard$;

-- ── 1. Payout notes ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payout_notes (
  event_id         uuid NOT NULL,
  user_id          uuid NOT NULL,
  -- Who marked the payout as sent (NULL: marked before 254, or by the server).
  paid_by          uuid,
  -- "I haven't received this", by the member; cleared by a new payout or "Received".
  flagged_at       timestamptz,
  flag_note        text CHECK (flag_note IS NULL OR char_length(flag_note) <= 200),
  flag_notified_at timestamptz,
  PRIMARY KEY (event_id, user_id),
  FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE
);

COMMENT ON TABLE public.payout_notes IS
  'Who sent a payout and the member''s "I haven''t received this" (254). No grant, no policy: read through bw_payout_notes, written by triggers and bw_flag_payout.';

ALTER TABLE public.payout_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payout_notes FROM PUBLIC;
REVOKE ALL ON public.payout_notes FROM anon, authenticated;

-- Texts (en, it, es, fr, de, pt; English for anything else).
CREATE OR REPLACE FUNCTION public.bw_payout_note_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  j jsonb;
  v text;
  k text;
BEGIN
  j := (CASE p_key
    WHEN 'sent.title' THEN '{"en":"{name} sent you {amount}","it":"{name} ti ha inviato {amount}","es":"{name} te ha enviado {amount}","fr":"{name} t''a envoyé {amount}","de":"{name} hat dir {amount} geschickt","pt":"{name} enviou {amount} para você"}'
    WHEN 'sent.body' THEN '{"en":"{gig}{method}. Tap Received when it arrives.","it":"{gig}{method}. Tocca Ricevuto quando arriva.","es":"{gig}{method}. Toca Recibido cuando llegue.","fr":"{gig}{method}. Touche Reçu quand il arrive.","de":"{gig}{method}. Tippe auf Erhalten, wenn es ankommt.","pt":"{gig}{method}. Toque em Recebido quando chegar."}'
    WHEN 'flag.title' THEN '{"en":"{name} hasn''t received {amount}","it":"{name} non ha ricevuto {amount}","es":"{name} no ha recibido {amount}","fr":"{name} n''a pas reçu {amount}","de":"{name} hat {amount} nicht erhalten","pt":"{name} não recebeu {amount}"}'
    WHEN 'flag.body' THEN '{"en":"{gig}. Check the payout on the gig.{note}","it":"{gig}. Controlla il pagamento nel gig.{note}","es":"{gig}. Revisa el pago en el concierto.{note}","fr":"{gig}. Vérifie le paiement sur le concert.{note}","de":"{gig}. Prüfe die Auszahlung beim Gig.{note}","pt":"{gig}. Confira o pagamento no show.{note}"}'
    WHEN 'received.title' THEN '{"en":"{name} received {amount}","it":"{name} ha ricevuto {amount}","es":"{name} ha recibido {amount}","fr":"{name} a reçu {amount}","de":"{name} hat {amount} erhalten","pt":"{name} recebeu {amount}"}'
    WHEN 'admin.title' THEN '{"en":"You''re the admin of {band}","it":"Ora sei admin di {band}","es":"Ahora eres admin de {band}","fr":"Tu es admin de {band}","de":"Du bist jetzt Admin von {band}","pt":"Agora você é admin de {band}"}'
    WHEN 'admin.body' THEN '{"en":"{name} handed the band over to you.","it":"{name} ti ha passato la band.","es":"{name} te ha pasado la banda.","fr":"{name} t''a confié le groupe.","de":"{name} hat dir die Band übergeben.","pt":"{name} passou a banda para você."}'
    WHEN 'someone' THEN '{"en":"Your band","it":"La tua band","es":"Tu banda","fr":"Ton groupe","de":"Deine Band","pt":"Sua banda"}'
    WHEN 'member' THEN '{"en":"A member","it":"Un membro","es":"Un miembro","fr":"Un membre","de":"Ein Mitglied","pt":"Um membro"}'
  END)::jsonb;
  IF j IS NULL THEN RETURN NULL; END IF;
  v := coalesce(j ->> lower(coalesce(p_lang, 'en')), j ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_payout_note_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- The reader's language, as 178's and 246's notices pick it.
CREATE OR REPLACE FUNCTION public.bw_payout_note_lang(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v text;
BEGIN
  SELECT lower(left(btrim(p.preferred_language), 2)) INTO v FROM public.profiles p WHERE p.id = p_user_id;
  RETURN CASE WHEN v IN ('it', 'es', 'fr', 'de', 'pt') THEN v ELSE 'en' END;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_payout_note_lang(uuid) FROM PUBLIC, anon, authenticated;

-- "$200", "€150", "200 CHF": the band's currency (pricing_currency, 077).
CREATE OR REPLACE FUNCTION public.bw_payout_note_amount(p_amount numeric, p_band_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c text;
  n text;
BEGIN
  SELECT upper(coalesce(nullif(btrim(b.pricing_currency), ''), 'USD')) INTO c FROM public.bands b WHERE b.id = p_band_id;
  c := coalesce(c, 'USD');
  n := CASE WHEN coalesce(p_amount, 0) = trunc(coalesce(p_amount, 0)) THEN to_char(coalesce(p_amount, 0), 'FM999G999G990')
            ELSE to_char(p_amount, 'FM999G999G990D00') END;
  RETURN CASE c WHEN 'USD' THEN '$' || n WHEN 'CAD' THEN '$' || n WHEN 'AUD' THEN '$' || n
                WHEN 'EUR' THEN '€' || n WHEN 'GBP' THEN '£' || n ELSE n || ' ' || c END;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_payout_note_amount(numeric, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_payout_note_name(p_user_id uuid, p_lang text, p_fallback text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    (SELECT nullif(btrim(split_part(btrim(p.full_name), ' ', 1)), '') FROM public.profiles p WHERE p.id = p_user_id),
    public.bw_payout_note_text(p_fallback, p_lang));
$$;
REVOKE ALL ON FUNCTION public.bw_payout_note_name(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- A payout marked sent: keep who did it and tell the member. Unmarked: the
-- sender goes (the flag stays: it was about the money, not the mark).
CREATE OR REPLACE FUNCTION public.bw_trg_payout_sent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_band uuid;
  v_title text;
  v_lang text;
  v_method text;
BEGIN
  IF OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL THEN
    INSERT INTO payout_notes AS n (event_id, user_id, paid_by, flagged_at, flag_note, flag_notified_at)
    VALUES (NEW.event_id, NEW.user_id, v_actor, NULL, NULL, NULL)
    ON CONFLICT (event_id, user_id) DO UPDATE
      SET paid_by = EXCLUDED.paid_by, flagged_at = NULL, flag_note = NULL, flag_notified_at = NULL;

    SELECT e.band_id, nullif(btrim(e.title::text), '') INTO v_band, v_title FROM events e WHERE e.id = NEW.event_id;
    IF v_band IS NOT NULL AND (v_actor IS NULL OR v_actor <> NEW.user_id) THEN
      v_lang := public.bw_payout_note_lang(NEW.user_id);
      v_method := CASE NEW.paid_method
        WHEN 'zelle' THEN 'Zelle' WHEN 'venmo' THEN 'Venmo' WHEN 'cashapp' THEN 'Cash App' WHEN 'paypal' THEN 'PayPal'
        WHEN 'interac' THEN 'Interac' WHEN 'bizum' THEN 'Bizum' WHEN 'satispay' THEN 'Satispay' WHEN 'revolut' THEN 'Revolut'
        WHEN 'wise' THEN 'Wise' WHEN 'payid' THEN 'PayID' WHEN 'upi' THEN 'UPI' ELSE NULL END;
      INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
      VALUES (
        NEW.user_id, v_band, 'fee_changed',
        left(public.bw_payout_note_text('sent.title', v_lang, jsonb_build_object(
          'name', CASE WHEN v_actor IS NULL THEN public.bw_payout_note_text('someone', v_lang)
                       ELSE public.bw_payout_note_name(v_actor, v_lang, 'someone') END,
          'amount', public.bw_payout_note_amount(NEW.fee, v_band))), 255),
        public.bw_payout_note_text('sent.body', v_lang, jsonb_build_object(
          'gig', coalesce(v_title, ''),
          'method', CASE WHEN v_method IS NULL THEN '' WHEN v_title IS NULL THEN v_method ELSE ' · ' || v_method END)),
        jsonb_build_object('server', true, 'kind', 'payout_sent', 'event_id', NEW.event_id, 'band_id', v_band,
                           'channel_id', 'bandwith_finance', 'tag', 'payout-' || NEW.event_id),
        false);
    END IF;
  ELSIF NEW.paid_at IS NULL AND OLD.paid_at IS NOT NULL THEN
    UPDATE payout_notes n SET paid_by = NULL WHERE n.event_id = NEW.event_id AND n.user_id = NEW.user_id;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- Never block the payout itself.
  RAISE WARNING 'bw_trg_payout_sent: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_payout_sent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_payout_sent ON public.event_members;
CREATE TRIGGER bw_payout_sent
  AFTER UPDATE OF paid_at ON public.event_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_payout_sent();

-- "Received" by the member: the flag goes; the admin who sent it is told, quietly.
CREATE OR REPLACE FUNCTION public.bw_trg_payout_received()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_by uuid;
  v_band uuid;
  v_title text;
  v_fee numeric;
  v_lang text;
BEGIN
  IF NEW.confirmed_by IS NULL OR NEW.confirmed_by <> NEW.user_id THEN
    RETURN NULL;
  END IF;
  UPDATE payout_notes n SET flagged_at = NULL, flag_note = NULL, flag_notified_at = NULL
   WHERE n.event_id = NEW.event_id AND n.user_id = NEW.user_id
  RETURNING n.paid_by INTO v_by;
  IF v_by IS NULL OR v_by = NEW.user_id THEN
    RETURN NULL;
  END IF;
  SELECT e.band_id, nullif(btrim(e.title::text), '') INTO v_band, v_title FROM events e WHERE e.id = NEW.event_id;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band, v_by) THEN
    RETURN NULL;
  END IF;
  v_fee := coalesce(NEW.amount, (SELECT em.fee FROM event_members em WHERE em.event_id = NEW.event_id AND em.user_id = NEW.user_id));
  v_lang := public.bw_payout_note_lang(v_by);
  INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
  VALUES (
    v_by, v_band, 'payment_received',
    left(public.bw_payout_note_text('received.title', v_lang, jsonb_build_object(
      'name', public.bw_payout_note_name(NEW.user_id, v_lang, 'member'),
      'amount', public.bw_payout_note_amount(v_fee, v_band))), 255),
    coalesce(v_title, ''),
    jsonb_build_object('server', true, 'kind', 'payout_received', 'event_id', NEW.event_id, 'user_id', NEW.user_id,
                       'band_id', v_band, 'channel_id', 'bandwith_finance'),
    false);
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_payout_received: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_payout_received() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_payout_received ON public.payout_receipts;
CREATE TRIGGER bw_payout_received
  AFTER INSERT ON public.payout_receipts
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_payout_received();

-- "I haven't received this": the member's own payout of a gig already played.
CREATE OR REPLACE FUNCTION public.bw_flag_payout(p_event_id uuid, p_note text DEFAULT NULL)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_fee numeric;
  v_band uuid;
  v_date date;
  v_title text;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
  v_last timestamptz;
  v_at timestamptz := now();
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Sign in to ask about a payout' USING ERRCODE = '42501';
  END IF;
  SELECT em.fee, e.band_id, e.event_date, nullif(btrim(e.title::text), '')
    INTO v_fee, v_band, v_date, v_title
    FROM event_members em JOIN events e ON e.id = em.event_id
   WHERE em.event_id = p_event_id AND em.user_id = v_me
     AND lower(coalesce(em.status::text, '')) = 'confirmed'
     AND coalesce(em.fee, 0) > 0
     AND e.band_id IS NOT NULL
     AND lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed');
  IF NOT FOUND OR NOT public.bw_is_band_member(v_band, v_me) THEN
    RAISE EXCEPTION 'No payout of yours on this gig' USING ERRCODE = 'P0002';
  END IF;
  -- Played (the day after, as everywhere: the band's day can be behind UTC).
  IF v_date IS NULL OR v_date > (now() AT TIME ZONE 'utc')::date THEN
    RAISE EXCEPTION 'The gig has not been played yet' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM payout_receipts r WHERE r.event_id = p_event_id AND r.user_id = v_me) THEN
    RAISE EXCEPTION 'This payout is already closed' USING ERRCODE = '22023';
  END IF;

  SELECT n.flag_notified_at INTO v_last FROM payout_notes n WHERE n.event_id = p_event_id AND n.user_id = v_me;
  INSERT INTO payout_notes AS n (event_id, user_id, flagged_at, flag_note)
  VALUES (p_event_id, v_me, v_at, v_note)
  ON CONFLICT (event_id, user_id) DO UPDATE SET flagged_at = EXCLUDED.flagged_at, flag_note = coalesce(EXCLUDED.flag_note, n.flag_note);

  -- The band's admins, at most once a day for the same payout.
  IF v_last IS NULL OR v_last < v_at - interval '20 hours' THEN
    INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
    SELECT bm.user_id, v_band, 'payment_due',
           left(public.bw_payout_note_text('flag.title', l.lang, jsonb_build_object(
             'name', public.bw_payout_note_name(v_me, l.lang, 'member'),
             'amount', public.bw_payout_note_amount(v_fee, v_band))), 255),
           public.bw_payout_note_text('flag.body', l.lang, jsonb_build_object(
             'gig', concat_ws(' · ', v_title, to_char(v_date, 'YYYY-MM-DD')),
             'note', CASE WHEN v_note IS NULL THEN '' ELSE ' “' || v_note || '”' END)),
           jsonb_build_object('server', true, 'kind', 'payout_flagged', 'event_id', p_event_id, 'user_id', v_me,
                              'band_id', v_band, 'channel_id', 'bandwith_finance', 'tag', 'payout-flag-' || p_event_id || '-' || v_me),
           false
      FROM (SELECT DISTINCT bm0.user_id FROM band_members bm0
             WHERE bm0.band_id = v_band AND bm0.role::text = 'admin'
               AND coalesce(bm0.is_active, true) AND bm0.user_id IS NOT NULL AND bm0.user_id <> v_me) bm
      CROSS JOIN LATERAL (SELECT public.bw_payout_note_lang(bm.user_id) AS lang) l;
    UPDATE payout_notes n SET flag_notified_at = v_at WHERE n.event_id = p_event_id AND n.user_id = v_me;
  END IF;
  RETURN v_at;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_flag_payout(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_flag_payout(uuid, text) TO authenticated;

-- Read: own rows; every row of the gigs the caller manages.
CREATE OR REPLACE FUNCTION public.bw_payout_notes(p_event_ids uuid[])
RETURNS TABLE (event_id uuid, user_id uuid, paid_by uuid, paid_by_name text, flagged_at timestamptz, flag_note text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT n.event_id, n.user_id, n.paid_by,
         (SELECT nullif(btrim(p.full_name), '') FROM profiles p WHERE p.id = n.paid_by),
         n.flagged_at, n.flag_note
    FROM payout_notes n
   WHERE auth.uid() IS NOT NULL
     AND n.event_id = ANY (coalesce(p_event_ids, '{}'::uuid[]))
     AND (n.user_id = auth.uid() OR public.bw_can_manage_event(n.event_id));
$$;
REVOKE ALL ON FUNCTION public.bw_payout_notes(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_payout_notes(uuid[]) TO authenticated;

-- ── 2. Hand the band over to another admin ──────────────────────────────────
-- The mark of a hand-over in progress: RLS on and no grant to the API roles,
-- so no client reads or writes it; it names the current transaction, and
-- bw_hand_over_admin removes it before returning (a failed call rolls it back).
CREATE TABLE IF NOT EXISTS public.band_admin_handover_marks (
  txid    bigint NOT NULL,
  band_id uuid   NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid   NOT NULL,
  PRIMARY KEY (txid, band_id, user_id)
);
ALTER TABLE public.band_admin_handover_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.band_admin_handover_marks FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_admin_handover_mark(p_band_id uuid, p_user_id uuid, p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF p_on THEN
    INSERT INTO band_admin_handover_marks (txid, band_id, user_id) VALUES (txid_current(), p_band_id, p_user_id) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM band_admin_handover_marks WHERE txid = txid_current() AND band_id = p_band_id AND user_id = p_user_id;
  END IF;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_admin_handover_mark(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- 161's bw_trg_plan_admins as live, plus the hand-over: one swap of admins
-- (bw_hand_over_admin below) keeps the count where it was.
CREATE OR REPLACE FUNCTION public.bw_trg_plan_admins()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (NEW.role = 'admin' AND COALESCE(NEW.is_active, true)) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.band_id IS NOT DISTINCT FROM NEW.band_id
     AND OLD.role = 'admin' AND COALESCE(OLD.is_active, true) THEN
    RETURN NEW;
  END IF;
  -- 254: the hand-over (the caller steps down in the same transaction), marked for this transaction only.
  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM band_admin_handover_marks h
                                   WHERE h.txid = txid_current() AND h.band_id = NEW.band_id AND h.user_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;
  PERFORM public.bw_plan_guard(NEW.band_id, 'admins', 1);
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_plan_admins() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_hand_over_admin(p_band_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_band_name text;
  v_lang text;
BEGIN
  IF v_me IS NULL OR NOT public.bw_is_band_admin(p_band_id, v_me) THEN
    RAISE EXCEPTION 'Only a band admin can hand the band over' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_user_id = v_me OR NOT EXISTS (
    SELECT 1 FROM band_members m
     WHERE m.band_id = p_band_id AND m.user_id = p_user_id AND coalesce(m.is_active, true) AND m.role::text <> 'admin'
  ) THEN
    RAISE EXCEPTION 'Pick an active member of the band' USING ERRCODE = 'P0002';
  END IF;

  -- The new admin first (the caller is still an admin, as 071's guard wants),
  -- then the caller steps down. Same transaction: one admin at commit (113).
  PERFORM public.bw_admin_handover_mark(p_band_id, p_user_id, true);
  UPDATE band_members m SET role = 'admin'
   WHERE m.band_id = p_band_id AND m.user_id = p_user_id AND coalesce(m.is_active, true);
  PERFORM public.bw_admin_handover_mark(p_band_id, p_user_id, false);
  UPDATE band_members m SET role = 'member'
   WHERE m.band_id = p_band_id AND m.user_id = v_me;

  SELECT nullif(btrim(b.name::text), '') INTO v_band_name FROM bands b WHERE b.id = p_band_id;
  v_lang := public.bw_payout_note_lang(p_user_id);
  BEGIN
    INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
    VALUES (
      p_user_id, p_band_id, 'member_role_changed',
      left(public.bw_payout_note_text('admin.title', v_lang, jsonb_build_object('band', coalesce(v_band_name, ''))), 255),
      public.bw_payout_note_text('admin.body', v_lang, jsonb_build_object('name', public.bw_payout_note_name(v_me, v_lang, 'member'))),
      jsonb_build_object('server', true, 'kind', 'admin_handover', 'band_id', p_band_id, 'from_user_id', v_me),
      false);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_hand_over_admin notice: %', SQLERRM;
  END;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_hand_over_admin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_hand_over_admin(uuid, uuid) TO authenticated;

COMMIT;
