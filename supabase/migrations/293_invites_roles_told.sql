-- ============================================================================
-- 293 · Invites and roles say what happened (Dec 20 feedback, block 5 H3).
--
-- 202 / 291  A band invite declined (in the app, or from its link before
--            signing in) tells the admin who sent it, in their inbox: "Emma
--            declined · Invite to Velvet Static". When that admin is no
--            longer an admin of the band, the band's admins are told. Inbox
--            only, no push (the drawing: Leo · Admin · Inbox).
-- 218 / 290  A role change tells the person, in their inbox and with a push:
--            "You're an admin now · Velvet Static: you can see clients,
--            quotes and money", or "You're a member now". Not for a change
--            someone makes to themselves, and not for the hand-over (254
--            writes its own notice for the new admin).
-- 218        Removed from a band: the person's inbox line (046 / 180) now
--            also comes as a push.
-- 220        The name and instrument an admin types for an invite travel
--            with it (band_invitations.invitee_name / invitee_instrument,
--            written by invite-member on the service role). The invitee reads
--            them with the invite's token (bw_invite_details, as the preview
--            of 044), and joining gives their band row that instrument and
--            their profile that name, where those are empty.
--
-- Additive: two columns, new functions and triggers. bw_trg_dispatch_push,
-- bw_accept_invitation, both decline functions and bw_hand_over_admin are not
-- changed: the triggers watch band_invitations.status, band_members.role and
-- the removal notice. Pushes go out the way 256's bw_join_request_notify
-- sends them (type 'system', the kind in data). No row is changed.
-- band_invitations stays closed to clients (232): no grant to anon or
-- authenticated on the table or the new columns; the service role keeps its
-- table grants. Needs 044, 046, 232, 254, 256.
-- Test: supabase/tests/invites_roles_told.pglite.mjs.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.band_invitations') IS NULL
     OR to_regclass('public.band_join_requests') IS NULL
     OR to_regprocedure('public.bw_is_band_admin(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '293 needs 044 (band_invitations), 042 (bw_is_band_admin) and 256 (band_join_requests)';
  END IF;
END;
$guard$;

-- ── 1. 220: what the admin typed for the invite ─────────────────────────────
ALTER TABLE public.band_invitations ADD COLUMN IF NOT EXISTS invitee_name text;
ALTER TABLE public.band_invitations ADD COLUMN IF NOT EXISTS invitee_instrument text;
DO $c$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'band_invitations_invitee_details_len') THEN
    ALTER TABLE public.band_invitations ADD CONSTRAINT band_invitations_invitee_details_len
      CHECK ((invitee_name IS NULL OR char_length(invitee_name) <= 120)
         AND (invitee_instrument IS NULL OR char_length(invitee_instrument) <= 80));
  END IF;
END;
$c$;
-- 232: clients never read or write the table itself (no grant here either).

-- The invitee's own details, by the invite's token (holding it is the proof,
-- as for bw_preview_invitation). Nothing else of the row.
CREATE OR REPLACE FUNCTION public.bw_invite_details(p_token uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
           'name', nullif(btrim(bi.invitee_name), ''),
           'instrument', nullif(btrim(bi.invitee_instrument), ''))
    FROM band_invitations bi
   WHERE p_token IS NOT NULL AND bi.token = p_token AND bi.status IN ('pending', 'accepted')
$$;
REVOKE ALL ON FUNCTION public.bw_invite_details(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_invite_details(uuid) TO anon, authenticated;

-- Joining: the band row gets the invite's instrument when it has none (or
-- only the one copied from the profile by bw_accept_invitation), the profile
-- the invite's name when it has none.
CREATE OR REPLACE FUNCTION public.bw_trg_invite_accepted_details()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inst text := nullif(btrim(NEW.invitee_instrument), '');
  v_name text := nullif(btrim(NEW.invitee_name), '');
BEGIN
  IF NEW.accepted_by IS NULL THEN RETURN NEW; END IF;
  -- Only an empty band instrument: one the joiner chose (saved on the
  -- profile before the accept, copied by bw_accept_invitation) stays theirs.
  IF v_inst IS NOT NULL THEN
    UPDATE band_members m
       SET instrument = v_inst
     WHERE m.band_id = NEW.band_id AND m.user_id = NEW.accepted_by
       AND nullif(btrim(m.instrument), '') IS NULL;
  END IF;
  IF v_name IS NOT NULL THEN
    UPDATE profiles p SET full_name = v_name
     WHERE p.id = NEW.accepted_by AND nullif(btrim(p.full_name), '') IS NULL;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_invite_accepted_details: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_invite_accepted_details() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_invite_accepted_details ON public.band_invitations;
CREATE TRIGGER bw_invite_accepted_details
  AFTER UPDATE OF status ON public.band_invitations
  FOR EACH ROW
  WHEN (NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted')
  EXECUTE FUNCTION public.bw_trg_invite_accepted_details();

-- ── 2. Texts (en, it, es, fr, de, pt; English for anything else) ───────────
CREATE OR REPLACE FUNCTION public.bw_invite_role_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  j jsonb;
  v text;
  k text;
BEGIN
  j := (CASE p_key
    WHEN 'declined.title' THEN '{"en":"{name} declined","it":"{name} ha rifiutato","es":"{name} ha rechazado","fr":"{name} a refusé","de":"{name} hat abgelehnt","pt":"{name} recusou"}'
    WHEN 'declined.body' THEN '{"en":"Invite to {band}","it":"Invito a {band}","es":"Invitación a {band}","fr":"Invitation à {band}","de":"Einladung zu {band}","pt":"Convite para {band}"}'
    WHEN 'admin.title' THEN '{"en":"You''re an admin now","it":"Ora sei admin","es":"Ahora eres admin","fr":"Tu es admin maintenant","de":"Du bist jetzt Admin","pt":"Agora você é admin"}'
    WHEN 'admin.body' THEN '{"en":"{band}: you can see clients, quotes and money.","it":"{band}: puoi vedere clienti, preventivi e soldi.","es":"{band}: puedes ver clientes, presupuestos y dinero.","fr":"{band} : tu vois les clients, les devis et l''argent.","de":"{band}: Du siehst Kunden, Angebote und Geld.","pt":"{band}: você vê clientes, orçamentos e dinheiro."}'
    WHEN 'member.title' THEN '{"en":"You''re a member now","it":"Ora sei membro","es":"Ahora eres miembro","fr":"Tu es membre maintenant","de":"Du bist jetzt Mitglied","pt":"Agora você é membro"}'
    WHEN 'member.body' THEN '{"en":"{band}: you see gigs, rehearsals and songs, and only your own fee.","it":"{band}: vedi gig, prove e brani, e solo il tuo compenso.","es":"{band}: ves conciertos, ensayos y canciones, y solo tu caché.","fr":"{band} : tu vois les concerts, les répétitions et les morceaux, et seulement ton cachet.","de":"{band}: Du siehst Gigs, Proben und Songs, und nur deine eigene Gage.","pt":"{band}: você vê shows, ensaios e músicas, e só o seu cachê."}'
    WHEN 'someone' THEN '{"en":"Someone","it":"Qualcuno","es":"Alguien","fr":"Quelqu''un","de":"Jemand","pt":"Alguém"}'
  END)::jsonb;
  IF j IS NULL THEN RETURN NULL; END IF;
  v := coalesce(j ->> lower(coalesce(p_lang, 'en')), j ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_invite_role_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_invite_role_lang(p_user_id uuid)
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
REVOKE ALL ON FUNCTION public.bw_invite_role_lang(uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. A push to one person (256's way: dispatch secret, push preference) ──
CREATE OR REPLACE FUNCTION public.bw_invite_role_push(p_user uuid, p_title text, p_body text, p_data jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_url text;
  v_secret text;
BEGIN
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
                               'create_in_app', false, 'data', coalesce(p_data, '{}'::jsonb));
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_invite_role_push: %', SQLERRM;
  END;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_invite_role_push(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- ── 4. 202 / 291: a declined invite tells who sent it ───────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_invite_declined_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band text;
  v_to uuid[];
  v_acc_name text;
  v_has_account boolean;
  v_who text;
  v_user uuid;
  v_lang text;
BEGIN
  SELECT nullif(btrim(b.name::text), '') INTO v_band FROM bands b WHERE b.id = NEW.band_id;
  -- Who sent it, while still an admin of the band; else the band's admins.
  IF NEW.invited_by IS NOT NULL AND public.bw_is_band_admin(NEW.band_id, NEW.invited_by) THEN
    v_to := ARRAY[NEW.invited_by];
  ELSE
    SELECT coalesce(array_agg(DISTINCT m.user_id), '{}'::uuid[]) INTO v_to
      FROM band_members m
     WHERE m.band_id = NEW.band_id AND m.role::text = 'admin' AND coalesce(m.is_active, true);
  END IF;
  IF coalesce(array_length(v_to, 1), 0) = 0 THEN RETURN NEW; END IF;

  -- Their name; an account's address is never shown in full (232), nor a
  -- profile name that is the address or its first part (232's guard).
  SELECT true,
         CASE WHEN strpos(coalesce(p.full_name, ''), '@') = 0
               AND lower(btrim(p.full_name)) IS DISTINCT FROM lower(split_part(NEW.email, '@', 1))
              THEN nullif(btrim(p.full_name), '') END
    INTO v_has_account, v_acc_name
    FROM profiles p WHERE lower(p.email) = lower(NEW.email) LIMIT 1;
  v_who := coalesce(v_acc_name, nullif(btrim(NEW.invitee_name), ''),
                    CASE WHEN coalesce(v_has_account, false)
                         THEN left(split_part(NEW.email, '@', 1), 2) || '•••@' || split_part(NEW.email, '@', 2)
                         ELSE NEW.email END);

  FOREACH v_user IN ARRAY v_to LOOP
    v_lang := public.bw_invite_role_lang(v_user);
    INSERT INTO notifications (user_id, band_id, type, title, body, data, read, priority, created_at)
    VALUES (v_user, NEW.band_id, 'system',
            left(public.bw_invite_role_text('declined.title', v_lang, jsonb_build_object('name', v_who)), 255),
            public.bw_invite_role_text('declined.body', v_lang, jsonb_build_object('band', coalesce(v_band, ''))),
            jsonb_build_object('kind', 'invite_declined', 'server', true, 'invitation_id', NEW.id,
                               'band_id', NEW.band_id, 'band_name', v_band, 'name', v_who),
            false, 'normal', now());
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_invite_declined_notify: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_invite_declined_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_invite_declined_notify ON public.band_invitations;
CREATE TRIGGER bw_invite_declined_notify
  AFTER UPDATE OF status ON public.band_invitations
  FOR EACH ROW
  WHEN (NEW.status = 'declined' AND OLD.status IS DISTINCT FROM 'declined')
  EXECUTE FUNCTION public.bw_trg_invite_declined_notify();

-- ── 5. 218 / 290: a role change tells the person ───────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_member_role_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band text;
  v_lang text;
  v_key text := CASE WHEN NEW.role::text = 'admin' THEN 'admin' ELSE 'member' END;
  v_title text;
  v_body text;
  v_id uuid;
  v_data jsonb;
BEGIN
  -- Your own change (stepping down in a hand-over): nothing to tell.
  IF auth.uid() IS NOT DISTINCT FROM NEW.user_id THEN RETURN NEW; END IF;
  -- 254's hand-over tells the new admin itself.
  IF to_regclass('public.band_admin_handover_marks') IS NOT NULL AND EXISTS (
       SELECT 1 FROM band_admin_handover_marks h
        WHERE h.txid = txid_current() AND h.band_id = NEW.band_id AND h.user_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;

  SELECT nullif(btrim(b.name::text), '') INTO v_band FROM bands b WHERE b.id = NEW.band_id;
  v_lang := public.bw_invite_role_lang(NEW.user_id);
  v_title := public.bw_invite_role_text(v_key || '.title', v_lang);
  v_body := public.bw_invite_role_text(v_key || '.body', v_lang, jsonb_build_object('band', coalesce(v_band, '')));
  v_data := jsonb_build_object('kind', 'role_changed', 'server', true, 'role', NEW.role::text,
                               'band_id', NEW.band_id, 'band_name', v_band);
  INSERT INTO notifications (user_id, band_id, type, title, body, data, read, priority, created_at)
  VALUES (NEW.user_id, NEW.band_id, 'system', left(v_title, 255), v_body, v_data, false, 'high', now())
  RETURNING id INTO v_id;
  PERFORM public.bw_invite_role_push(NEW.user_id, v_title, v_body,
    v_data || jsonb_build_object('type', 'system', 'notification_id', v_id));
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_member_role_notify: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_member_role_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_member_role_notify ON public.band_members;
CREATE TRIGGER bw_member_role_notify
  AFTER UPDATE OF role ON public.band_members
  FOR EACH ROW
  WHEN (NEW.role IS DISTINCT FROM OLD.role AND coalesce(NEW.is_active, true) AND coalesce(OLD.is_active, true))
  EXECUTE FUNCTION public.bw_trg_member_role_notify();

-- ── 6. 218: removed from a band comes as a push too ────────────────────────
-- The removed person's own line (046 / 180: member_left, removed, no
-- member_user_id); the band's line about them is not pushed.
CREATE OR REPLACE FUNCTION public.bw_trg_member_removed_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.bw_invite_role_push(NEW.user_id, NEW.title, NEW.body,
    coalesce(NEW.data, '{}'::jsonb) || jsonb_build_object('type', NEW.type, 'notification_id', NEW.id, 'band_id', NEW.band_id));
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_member_removed_push: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_member_removed_push() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_notifications_member_removed_push ON public.notifications;
CREATE TRIGGER bw_notifications_member_removed_push
  AFTER INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type = 'member_left' AND NEW.data ->> 'removed' = 'true' AND NOT (NEW.data ? 'member_user_id')
        AND coalesce(NEW.data ->> 'skip_push', 'false') <> 'true')
  EXECUTE FUNCTION public.bw_trg_member_removed_push();

COMMIT;
