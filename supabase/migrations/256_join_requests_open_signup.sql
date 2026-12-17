-- 256 · UX audit 12-15 E-14 + E-19 (owner decisions 12-15, through the hub).
--
-- 1. Sign-up is open: the BEFORE INSERT trigger bw_beta_gate on auth.users
--    goes ("Sì, toglilo"). beta_capacity, bw_beta_* and bw_capacity_status
--    stay: bw_band_nudge_sweep reads them. Nothing else changes for sign-up.
--
-- 2. An invite opened while signed in with ANOTHER email ("Ok di un admin"):
--    the valid, unexpired link makes a join request, never a membership.
--      * bw_request_join_with_invite(token): needs the token (a forwarded
--        link still needs an admin), the signed-in email must differ from
--        the invited one (same email: bw_accept_invitation, unchanged), one
--        pending request per invite. The band's active admins get an inbox
--        card and a push: "{name} wants to join {band} · With a different
--        email ({email})".
--      * bw_decide_join_request(id, approve): only an active admin of that
--        band (checked here, not in the app). Approve: the requester joins
--        as bw_accept_invitation would add them, the invite is accepted by
--        them, and the request keeps invited_email + accepted_email. Decline:
--        the invite stays open for the right email, the requester gets a
--        polite note. A request expires with its invite.
--      * band_join_requests: readable by the requester and the band's
--        admins only; written only by the two functions.
--    Until approved the requester is no member: no band data (every band
--    rule reads band_members).
--
-- 3. B-13: a member who declines a gig invite sends "Declined", not a drop
--    out. The server title (090's dropout.title) read "se désiste" (fr) and
--    "desistiu" (pt) for a declined invite too; a BEFORE INSERT trigger right
--    after bw_notifications_app_text makes those "ne pourra pas venir" and
--    "não vai poder ir" when data.response = 'declined'. A real drop out and
--    the other languages are untouched.
--
-- Additive: one table, five functions, one trigger added, one dropped. Pushes go
-- straight to send-push (as bw_trg_dispatch_push does), so its type list is
-- not re-created; without vault or pg_net (local tests) only the inbox card.
BEGIN;

-- ── 1. Open sign-up
DROP TRIGGER IF EXISTS bw_beta_gate ON auth.users;

-- ── 2. Join requests
CREATE TABLE IF NOT EXISTS public.band_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid NOT NULL REFERENCES public.band_invitations(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invited_email text NOT NULL,
  accepted_email text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined', 'expired', 'cancelled')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS band_join_requests_one_pending
  ON public.band_join_requests (invitation_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS band_join_requests_band ON public.band_join_requests (band_id, status);
CREATE INDEX IF NOT EXISTS band_join_requests_user ON public.band_join_requests (user_id);

ALTER TABLE public.band_join_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS band_join_requests_read ON public.band_join_requests;
CREATE POLICY band_join_requests_read ON public.band_join_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.bw_is_band_admin(band_id, auth.uid()));
REVOKE ALL ON public.band_join_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.band_join_requests TO authenticated;
GRANT ALL ON public.band_join_requests TO service_role;

-- Text of the three notices, in the recipient's language (English default).
CREATE OR REPLACE FUNCTION public.bw_join_request_text(p_key text, p_lang text, p_vars jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $function$
DECLARE
  t jsonb;
  v text;
  k text;
BEGIN
  t := CASE p_key
    WHEN 'request.title' THEN '{"en":"{name} wants to join {band}","it":"{name} vuole entrare in {band}","es":"{name} quiere unirse a {band}","fr":"{name} veut rejoindre {band}","de":"{name} möchte {band} beitreten","pt":"{name} quer entrar em {band}"}'
    WHEN 'request.body' THEN '{"en":"With a different email ({email}). Approve or decline.","it":"Con un''altra email ({email}). Approva o rifiuta.","es":"Con otro correo ({email}). Aprueba o rechaza.","fr":"Avec une autre adresse ({email}). Accepte ou refuse.","de":"Mit einer anderen E-Mail ({email}). Annehmen oder ablehnen.","pt":"Com outro e-mail ({email}). Aprove ou recuse."}'
    WHEN 'approved.title' THEN '{"en":"You''re in {band}","it":"Sei in {band}","es":"Ya estás en {band}","fr":"Tu as rejoint {band}","de":"Du bist bei {band}","pt":"Você entrou em {band}"}'
    WHEN 'approved.body' THEN '{"en":"An admin approved your request.","it":"Un admin ha approvato la tua richiesta.","es":"Un admin aprobó tu solicitud.","fr":"Un admin a accepté ta demande.","de":"Ein Admin hat deine Anfrage angenommen.","pt":"Um admin aprovou seu pedido."}'
    WHEN 'declined.title' THEN '{"en":"Request not approved","it":"Richiesta non approvata","es":"Solicitud no aprobada","fr":"Demande non acceptée","de":"Anfrage nicht angenommen","pt":"Pedido não aprovado"}'
    WHEN 'declined.body' THEN '{"en":"{band} didn''t approve joining with {email}. Ask an admin to invite the email you use.","it":"{band} non ha approvato l''ingresso con {email}. Chiedi a un admin di invitare l''email che usi.","es":"{band} no aprobó unirte con {email}. Pide a un admin que invite el correo que usas.","fr":"{band} n''a pas accepté l''adresse {email}. Demande à un admin d''inviter celle que tu utilises.","de":"{band} hat den Beitritt mit {email} nicht angenommen. Bitte einen Admin, die E-Mail einzuladen, die du nutzt.","pt":"{band} não aprovou a entrada com {email}. Peça a um admin para convidar o e-mail que você usa."}'
  END::jsonb;
  IF t IS NULL THEN RETURN NULL; END IF;
  v := coalesce(t ->> coalesce(p_lang, 'en'), t ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_join_request_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- An inbox card plus a push to one person. The card never pushes by itself
-- (type system, kind join_request*: not in bw_trg_dispatch_push's list).
CREATE OR REPLACE FUNCTION public.bw_join_request_notify(
  p_user uuid, p_band uuid, p_kind text, p_title text, p_body text, p_data jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_id uuid;
  v_data jsonb := coalesce(p_data, '{}'::jsonb) || jsonb_build_object('kind', p_kind);
  v_url text;
  v_secret text;
BEGIN
  INSERT INTO notifications (user_id, band_id, type, title, body, data, read, priority, created_at)
  VALUES (p_user, p_band, 'system', p_title, p_body, v_data, false,
          CASE WHEN p_kind = 'join_request' THEN 'high' ELSE 'normal' END, now())
  RETURNING id INTO v_id;

  IF coalesce((SELECT notification_preferences->>'push' FROM profiles WHERE id = p_user), 'true') = 'false' THEN
    RETURN;
  END IF;
  IF to_regclass('vault.decrypted_secrets') IS NULL OR to_regnamespace('net') IS NULL THEN
    RETURN;
  END IF;
  BEGIN
    EXECUTE $q$SELECT (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'bw_project_url' LIMIT 1),
                      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'bw_push_dispatch_secret' LIMIT 1)$q$
      INTO v_url, v_secret;
    IF v_url IS NULL OR v_secret IS NULL THEN RETURN; END IF;
    EXECUTE $q$SELECT net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 8000)$q$
      USING rtrim(v_url, '/') || '/functions/v1/send-push',
            jsonb_build_object('Content-Type', 'application/json', 'x-bw-dispatch-secret', v_secret),
            jsonb_build_object('user_id', p_user, 'title', p_title, 'body', coalesce(nullif(p_body, ''), p_title),
                               'create_in_app', false,
                               'data', v_data || jsonb_build_object('type', 'system', 'notification_id', v_id, 'band_id', p_band));
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_join_request_notify: %', SQLERRM;
  END;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_join_request_notify(uuid, uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_request_join_with_invite(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_inv band_invitations%ROWTYPE;
  v_req band_join_requests%ROWTYPE;
  v_band text;
  v_name text;
  v_admin uuid;
  v_lang text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_token IS NULL THEN
    RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT lower(u.email) INTO v_email FROM auth.users u WHERE u.id = v_uid;

  SELECT * INTO v_inv FROM band_invitations bi WHERE bi.token = p_token FOR UPDATE;
  IF NOT FOUND OR v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_inv.expires_at IS NOT NULL AND v_inv.expires_at <= now() THEN
    UPDATE band_invitations SET status = 'expired' WHERE id = v_inv.id;
    UPDATE band_join_requests SET status = 'expired' WHERE invitation_id = v_inv.id AND status = 'pending';
    RAISE EXCEPTION 'invite_expired' USING ERRCODE = 'P0001';
  END IF;
  -- The invited email itself: bw_accept_invitation, exactly as before.
  IF v_inv.email IS NOT DISTINCT FROM v_email THEN
    RAISE EXCEPTION 'invite_email_matches' USING ERRCODE = 'P0001';
  END IF;
  -- Already in the band: nothing to ask.
  IF EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = v_inv.band_id AND bm.user_id = v_uid AND coalesce(bm.is_active, true)) THEN
    RETURN jsonb_build_object('status', 'member', 'band_id', v_inv.band_id);
  END IF;

  SELECT * INTO v_req FROM band_join_requests r WHERE r.invitation_id = v_inv.id AND r.status = 'pending';
  IF FOUND THEN
    IF v_req.user_id = v_uid THEN
      RETURN jsonb_build_object('status', 'pending', 'request_id', v_req.id, 'band_id', v_inv.band_id);
    END IF;
    RAISE EXCEPTION 'join_request_exists' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO band_join_requests (invitation_id, band_id, user_id, invited_email, accepted_email, expires_at)
  VALUES (v_inv.id, v_inv.band_id, v_uid, coalesce(v_inv.email, ''), coalesce(v_email, ''), v_inv.expires_at)
  RETURNING * INTO v_req;

  SELECT b.name INTO v_band FROM bands b WHERE b.id = v_inv.band_id;
  v_name := coalesce(nullif(btrim(public.bw_display_name(v_uid)), ''), v_email);
  FOR v_admin IN
    SELECT bm.user_id FROM band_members bm
     WHERE bm.band_id = v_inv.band_id AND bm.role = 'admin' AND coalesce(bm.is_active, true)
  LOOP
    v_lang := public.bw_user_lang(v_admin);
    PERFORM public.bw_join_request_notify(
      v_admin, v_inv.band_id, 'join_request',
      public.bw_join_request_text('request.title', v_lang, jsonb_build_object('name', v_name, 'band', v_band)),
      public.bw_join_request_text('request.body', v_lang, jsonb_build_object('email', v_email)),
      jsonb_build_object('request_id', v_req.id, 'name', v_name, 'email', v_email, 'band_name', v_band,
                         'invited_email', v_inv.email));
  END LOOP;

  RETURN jsonb_build_object('status', 'pending', 'request_id', v_req.id, 'band_id', v_inv.band_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_request_join_with_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_request_join_with_invite(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_decide_join_request(p_request_id uuid, p_approve boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_req band_join_requests%ROWTYPE;
  v_inv band_invitations%ROWTYPE;
  v_band text;
  v_lang text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_req FROM band_join_requests r WHERE r.id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'join_request_not_found' USING ERRCODE = 'P0002';
  END IF;
  -- Only an active admin of that band decides (also hides other bands' requests).
  IF NOT public.bw_is_band_admin(v_req.band_id, v_uid) THEN
    RAISE EXCEPTION 'not_band_admin' USING ERRCODE = '42501';
  END IF;
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('status', v_req.status);
  END IF;

  SELECT * INTO v_inv FROM band_invitations bi WHERE bi.id = v_req.invitation_id FOR UPDATE;
  IF NOT FOUND OR v_inv.status <> 'pending' THEN
    UPDATE band_join_requests SET status = 'cancelled', decided_at = now(), decided_by = v_uid WHERE id = v_req.id;
    RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF (v_inv.expires_at IS NOT NULL AND v_inv.expires_at <= now())
     OR (v_req.expires_at IS NOT NULL AND v_req.expires_at <= now()) THEN
    UPDATE band_invitations SET status = 'expired' WHERE id = v_inv.id;
    UPDATE band_join_requests SET status = 'expired', decided_at = now() WHERE id = v_req.id;
    RAISE EXCEPTION 'invite_expired' USING ERRCODE = 'P0001';
  END IF;

  SELECT b.name INTO v_band FROM bands b WHERE b.id = v_req.band_id;
  v_lang := public.bw_user_lang(v_req.user_id);

  IF p_approve THEN
    -- As bw_accept_invitation adds an invitee.
    INSERT INTO band_members (band_id, user_id, role, is_active, left_at, instrument)
    VALUES (
      v_inv.band_id, v_req.user_id, COALESCE(v_inv.role, 'member')::user_role, true, NULL,
      (SELECT nullif(btrim(p.instrument), '') FROM profiles p WHERE p.id = v_req.user_id)
    )
    ON CONFLICT (band_id, user_id) DO UPDATE
      SET is_active = true,
          left_at = NULL,
          role = CASE WHEN band_members.role = 'admin' THEN 'admin' ELSE EXCLUDED.role END,
          instrument = coalesce(nullif(btrim(band_members.instrument), ''), EXCLUDED.instrument);
    UPDATE band_invitations SET status = 'accepted', accepted_at = now(), accepted_by = v_req.user_id WHERE id = v_inv.id;
    UPDATE profiles SET user_mode = 'member' WHERE id = v_req.user_id AND (user_mode IS NULL OR user_mode = 'solo');
    UPDATE band_join_requests SET status = 'approved', decided_at = now(), decided_by = v_uid WHERE id = v_req.id;
    PERFORM public.bw_join_request_notify(
      v_req.user_id, v_req.band_id, 'join_request_approved',
      public.bw_join_request_text('approved.title', v_lang, jsonb_build_object('band', v_band)),
      public.bw_join_request_text('approved.body', v_lang, '{}'::jsonb),
      jsonb_build_object('request_id', v_req.id, 'band_name', v_band));
  ELSE
    UPDATE band_join_requests SET status = 'declined', decided_at = now(), decided_by = v_uid WHERE id = v_req.id;
    PERFORM public.bw_join_request_notify(
      v_req.user_id, NULL, 'join_request_declined',
      public.bw_join_request_text('declined.title', v_lang, '{}'::jsonb),
      public.bw_join_request_text('declined.body', v_lang, jsonb_build_object('band', v_band, 'email', v_req.accepted_email)),
      jsonb_build_object('request_id', v_req.id, 'band_name', v_band));
  END IF;

  -- The other admins' cards for this request are done.
  UPDATE notifications SET read = true
   WHERE type = 'system' AND data->>'kind' = 'join_request' AND data->>'request_id' = v_req.id::text;

  RETURN jsonb_build_object('status', CASE WHEN p_approve THEN 'approved' ELSE 'declined' END, 'band_id', v_req.band_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_decide_join_request(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_decide_join_request(uuid, boolean) TO authenticated;

-- ── 3. Declined, not dropped out (B-13)
CREATE OR REPLACE FUNCTION public.bw_trg_decline_notification_title()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_lang text;
BEGIN
  IF NEW.type <> 'member_dropped_out' OR coalesce(NEW.data ->> 'response', '') <> 'declined' OR NEW.title IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT lower(left(btrim(p.preferred_language), 2)) INTO v_lang FROM profiles p WHERE p.id = NEW.user_id;
  IF v_lang = 'fr' AND right(NEW.title, length(' se désiste')) = ' se désiste' THEN
    NEW.title := left(NEW.title, length(NEW.title) - length(' se désiste')) || ' ne pourra pas venir';
  ELSIF v_lang = 'pt' AND right(NEW.title, length(' desistiu')) = ' desistiu' THEN
    NEW.title := left(NEW.title, length(NEW.title) - length(' desistiu')) || ' não vai poder ir';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_decline_notification_title() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_notifications_app_text_decline ON public.notifications;
CREATE TRIGGER bw_notifications_app_text_decline
  BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.type = 'member_dropped_out')
  EXECUTE FUNCTION public.bw_trg_decline_notification_title();

COMMIT;
