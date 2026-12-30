-- ============================================================================
-- 368: one link for the whole band
-- ----------------------------------------------------------------------------
-- An admin shares one link in the band's group. Whoever opens it signs up or in with any address and ASKS to come in;
-- an admin lets them in. It is 256's join request with another door: same table, same answer (bw_decide_join_request),
-- same notices, same Approve and Decline in the app. The invitation of one person by email stays as it is.
--
-- What the link gives, and to whom:
--   * Holding it: the band's name and logo, and who made it. Nothing else of the band, signed in or not.
--   * Asking: a request, never a membership. An admin of the band answers, one of them once.
--   * Always a member. Never an admin, not even who was one before and left.
--   * The one who is in already: `member`, the app opens the band.
--   * The one an admin had invited BY EMAIL to this band, on the address they are signed in with: in at once, an admin
--     has already said yes to that address (bw_accept_invitation, unchanged).
--
-- Its life: 122 random bits, 30 days. One at a time for a band. An admin turns it off or makes a new one, and the one
-- before stops at that moment. Requests already made stay: they were made on a good link. A request lasts 30 days.
-- A link that is off or has run out says only that, except to who is in or has asked already.
--
-- Against abuse: one open request for a person in a band; turned down, no asking again by link for 30 days (the invitation
-- by email works); 10 requests a day for a person, whatever the bands; 20 a day for a link and 30 for a band, whatever
-- became of them and of who made them (band_link_asks); 50 open at a time for a band. Past 3 in an hour the admins get one
-- gathered notice and no more cards: every request waits in Members.
--
-- Who was in a band: band_past_members, written when a membership ends, so that who comes back is said for what they were
-- also when the notices are gone. A request closes by itself when its person is in by another way, and is cancelled when
-- they are taken out: an old one never lets anybody back.
--
-- Apps from before (2.0.2, 2.1.0): they open `?invite=<token>` and know invitations only. So the functions they call answer
-- for a link too. The preview gives the band's name and, to who is signed in, "any email" as the address it was for: with
-- another address than the signed-in one they offer "Ask to join". Accepting (the Join button after signing up, and 2.1.0
-- by itself) MAKES THE REQUEST and returns no band: nobody is let in. Those apps then go on to a Home with no band, so the
-- one who asked gets a notice that says the request waits for an admin. Turned down or past the day's limit, accepting
-- answers invite_not_found ("Ask your band admin for a new one").
--
-- Additive: three tables, one column, ten functions, one trigger on band_members; one line put in four live bodies
-- (bw_368_lines), the rest of each as it was. Rows written only in the new tables. Idempotent. Needs 053, 113, 256, 264
-- (it raises when its lines can't go in). Run 053, 113, 256 or 264 again: run 368 again.
--
-- To take it off (the requests made by link go; who was let in stays):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_368_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_368_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 368: % is not as 368 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
--   DELETE FROM public.band_join_requests WHERE invitation_id IS NULL;
--   ALTER TABLE public.band_join_requests DROP CONSTRAINT IF EXISTS band_join_requests_one_door;
--   ALTER TABLE public.band_join_requests DROP COLUMN IF EXISTS link_id;
--   ALTER TABLE public.band_join_requests ALTER COLUMN invitation_id SET NOT NULL;
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS bw_band_member_zz_link ON public.band_members;
-- DROP FUNCTION IF EXISTS public.bw_trg_band_link_members(), public.bw_band_link_accept(uuid), public.bw_368_lines(), public.bw_band_link(uuid), public.bw_band_link_new(uuid, uuid), public.bw_band_link_off(uuid),
--   public.bw_band_link_look(uuid), public.bw_band_link_preview(uuid), public.bw_band_link_ask(uuid), public.bw_band_link_decide(uuid, boolean),
--   public.bw_band_link_inviter(uuid, uuid), public.bw_band_link_text(text, text, jsonb), public.bw_join_request_people(uuid[]), public.bw_my_join_requests();
-- DROP TABLE IF EXISTS public.band_invite_links, public.band_link_asks, public.band_past_members;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regclass('public.band_join_requests') IS NULL
     OR to_regprocedure('public.bw_decide_join_request(uuid, boolean)') IS NULL
     OR to_regprocedure('public.bw_accept_invitation(uuid, uuid)') IS NULL
     OR to_regprocedure('public.bw_preview_invitation(uuid)') IS NULL THEN
    RAISE EXCEPTION '368 needs 053, 113, 256 and 264 first';
  END IF;
END
$guard$;

-- ── The link ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.band_invite_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  ended_at timestamptz,
  ended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
-- One at a time: a new one ends the one before.
CREATE UNIQUE INDEX IF NOT EXISTS band_invite_links_one_on ON public.band_invite_links (band_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS band_invite_links_band ON public.band_invite_links (band_id, created_at DESC);
-- Nobody reads or writes it but the functions below.
ALTER TABLE public.band_invite_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.band_invite_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.band_invite_links TO service_role;

-- 180's write guard: a later migration that adds such a column attaches it there itself (as 219 and 226).
DO $$
BEGIN
  IF to_regprocedure('public.bw_trg_deleting_account_writes()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS bw_deleting_account_writes ON public.band_invite_links;
    CREATE TRIGGER bw_deleting_account_writes AFTER INSERT OR UPDATE OR DELETE ON public.band_invite_links
      FOR EACH ROW WHEN (auth.uid() IS NOT NULL)
      EXECUTE FUNCTION public.bw_trg_deleting_account_writes('created_by', 'ended_by');
  END IF;
END $$;

-- ── What lasts: who asked (for the limits), and who was in ──────────────────
CREATE TABLE IF NOT EXISTS public.band_link_asks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  link_id uuid NOT NULL REFERENCES public.band_invite_links(id) ON DELETE CASCADE,
  asked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS band_link_asks_band ON public.band_link_asks (band_id, asked_at);
CREATE TABLE IF NOT EXISTS public.band_past_members (
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  removed boolean NOT NULL,
  left_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (band_id, user_id)
);
ALTER TABLE public.band_link_asks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.band_past_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.band_link_asks, public.band_past_members FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.band_link_asks, public.band_past_members TO service_role;

-- 325: my own place (My songs) is not a band to invite people to.
DO $$
BEGIN
  IF to_regprocedure('public.bw_guard_personal_bands()') IS NOT NULL THEN
    PERFORM public.bw_guard_personal_bands();
  END IF;
END $$;

-- Those who went before today, as far as the notices still say.
INSERT INTO public.band_past_members (band_id, user_id, removed, left_at)
SELECT DISTINCT ON (n.band_id, u.id) n.band_id, u.id, coalesce(n.data ->> 'removed', '') = 'true', n.created_at
  FROM public.notifications n
  JOIN public.bands b ON b.id = n.band_id
  JOIN auth.users u ON u.id::text = coalesce(n.data ->> 'member_user_id', n.user_id::text)
 WHERE n.type::text = 'member_left'
   AND NOT EXISTS (SELECT 1 FROM public.band_members bm WHERE bm.band_id = n.band_id AND bm.user_id = u.id AND coalesce(bm.is_active, true))
 ORDER BY n.band_id, u.id, n.created_at DESC, (coalesce(n.data ->> 'removed', '') = 'true') DESC
ON CONFLICT (band_id, user_id) DO NOTHING;

-- ── A request comes from an invitation or from a link ───────────────────────
ALTER TABLE public.band_join_requests ADD COLUMN IF NOT EXISTS link_id uuid REFERENCES public.band_invite_links(id) ON DELETE CASCADE;
ALTER TABLE public.band_join_requests ALTER COLUMN invitation_id DROP NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'band_join_requests_one_door') THEN
    ALTER TABLE public.band_join_requests ADD CONSTRAINT band_join_requests_one_door CHECK (num_nonnulls(invitation_id, link_id) = 1);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS band_join_requests_one_by_link
  ON public.band_join_requests (band_id, user_id) WHERE status = 'pending' AND link_id IS NOT NULL;

-- ── A membership that starts or ends ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_band_link_members()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_band uuid;
  v_user uuid;
  v_status text;
BEGIN
  IF TG_OP <> 'DELETE' AND coalesce(NEW.is_active, true) THEN
    v_band := NEW.band_id; v_user := NEW.user_id; v_status := 'approved';
  ELSIF TG_OP <> 'INSERT' AND coalesce(OLD.is_active, true) THEN
    v_band := OLD.band_id; v_user := OLD.user_id; v_status := 'cancelled';
  ELSE
    RETURN NULL;
  END IF;
  -- Their open request is over, and every admin's card for it.
  WITH closed AS (
    UPDATE band_join_requests SET status = v_status, decided_at = now()
     WHERE band_id = v_band AND user_id = v_user AND status = 'pending'
    RETURNING id
  )
  UPDATE notifications n SET read = true FROM closed
   WHERE n.type = 'system' AND n.data ->> 'kind' = 'join_request' AND n.data ->> 'request_id' = closed.id::text;
  -- Kept: who went, and whether somebody else took them out. Not while the band or the account is going.
  IF v_status = 'cancelled' AND EXISTS (SELECT 1 FROM bands b WHERE b.id = v_band) AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_user) THEN
    BEGIN
      INSERT INTO band_past_members (band_id, user_id, removed)
      VALUES (v_band, v_user, coalesce(auth.uid() <> v_user, false))
      ON CONFLICT (band_id, user_id) DO UPDATE SET removed = EXCLUDED.removed, left_at = now();
    EXCEPTION WHEN OTHERS THEN
      -- Never in the way of somebody going.
      RAISE WARNING 'bw_trg_band_link_members: %', SQLERRM;
    END;
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_band_link_members() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_band_member_zz_link ON public.band_members;
CREATE TRIGGER bw_band_member_zz_link AFTER INSERT OR DELETE OR UPDATE OF is_active ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_link_members();

-- ── Words of the notices, in the reader's language ──────────────────────────
CREATE OR REPLACE FUNCTION public.bw_band_link_text(p_key text, p_lang text, p_vars jsonb)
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
    WHEN 'request.body' THEN '{"en":"With the band''s link ({email}). Approve or decline.","it":"Con il link della band ({email}). Approva o rifiuta.","es":"Con el enlace de la banda ({email}). Aprueba o rechaza.","fr":"Avec le lien du groupe ({email}). Accepte ou refuse.","de":"Mit dem Link der Band ({email}). Annehmen oder ablehnen.","pt":"Com o link da banda ({email}). Aprove ou recuse."}'
    WHEN 'declined.body' THEN '{"en":"{band} didn''t approve it. If you play with them, ask an admin to invite you by email.","it":"{band} non l''ha approvata. Se suoni con loro, chiedi a un admin di invitarti per email.","es":"{band} no la aprobó. Si tocas con ellos, pide a un admin que te invite por correo.","fr":"{band} ne l''a pas acceptée. Si tu joues avec eux, demande à un admin de t''inviter par e-mail.","de":"{band} hat sie nicht angenommen. Wenn du dort spielst, bitte einen Admin, dich per E-Mail einzuladen.","pt":"{band} não aprovou. Se você toca com eles, peça a um admin para convidar você por e-mail."}'
    WHEN 'sent.title' THEN '{"en":"Request sent to {band}","it":"Richiesta inviata a {band}","es":"Solicitud enviada a {band}","fr":"Demande envoyée à {band}","de":"Anfrage an {band} gesendet","pt":"Pedido enviado a {band}"}'
    WHEN 'sent.body' THEN '{"en":"You''re in when an admin approves it. You''ll get a notification.","it":"Entri quando un admin la approva. Riceverai una notifica.","es":"Entrarás cuando un admin la apruebe. Recibirás una notificación.","fr":"Tu entreras quand un admin l''aura acceptée. Tu recevras une notification.","de":"Du bist dabei, sobald ein Admin sie annimmt. Du bekommst eine Mitteilung.","pt":"Você entra quando um admin aprovar. Você receberá uma notificação."}'
    WHEN 'many.title' THEN '{"en":"More people are asking to join {band}","it":"Altre persone chiedono di entrare in {band}","es":"Más personas piden unirse a {band}","fr":"D''autres personnes demandent à rejoindre {band}","de":"Weitere Personen möchten {band} beitreten","pt":"Mais pessoas querem entrar em {band}"}'
    WHEN 'many.body' THEN '{"en":"Open Members to approve or decline.","it":"Apri Membri per approvare o rifiutare.","es":"Abre Miembros para aprobar o rechazar.","fr":"Ouvre Membres pour accepter ou refuser.","de":"Öffne Mitglieder, um anzunehmen oder abzulehnen.","pt":"Abra Membros para aprovar ou recusar."}'
    WHEN 'any_email' THEN '{"en":"any email","it":"qualsiasi email","es":"cualquier correo","fr":"n''importe quel e-mail","de":"jede E-Mail","pt":"qualquer e-mail"}'
  END::jsonb;
  IF t IS NULL THEN RETURN NULL; END IF;
  v := coalesce(t ->> coalesce(p_lang, 'en'), t ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_band_link_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Who invites, for whoever holds the link: their name while they are in the band, never an email address.
CREATE OR REPLACE FUNCTION public.bw_band_link_inviter(p_band_id uuid, p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT nullif(btrim(p.full_name), '')
    FROM profiles p
    JOIN band_members bm ON bm.user_id = p.id AND bm.band_id = p_band_id AND coalesce(bm.is_active, true)
   WHERE p.id = p_user_id AND strpos(p.full_name, '@') = 0
     AND lower(btrim(p.full_name)) IS DISTINCT FROM (SELECT lower(split_part(u.email, '@', 1)) FROM auth.users u WHERE u.id = p_user_id);
$function$;
REVOKE ALL ON FUNCTION public.bw_band_link_inviter(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── The admins' side ────────────────────────────────────────────────────────
-- The band's link as it is now: {state: none | on | off | expired, token, expires_at, ended_at, made_by}.
CREATE OR REPLACE FUNCTION public.bw_band_link(p_band_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  l band_invite_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.bw_is_band_admin(p_band_id, v_uid) THEN RAISE EXCEPTION 'not_band_admin' USING ERRCODE = '42501'; END IF;
  SELECT * INTO l FROM band_invite_links x WHERE x.band_id = p_band_id ORDER BY (x.ended_at IS NULL) DESC, x.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('state', 'none'); END IF;
  IF l.ended_at IS NOT NULL THEN RETURN jsonb_build_object('state', 'off', 'ended_at', l.ended_at); END IF;
  RETURN jsonb_build_object('state', CASE WHEN l.expires_at <= now() THEN 'expired' ELSE 'on' END,
    'token', l.token, 'expires_at', l.expires_at, 'made_by', public.bw_band_link_inviter(p_band_id, l.created_by));
END;
$function$;

-- A new link. `p_old` is the one the admin wants replaced: when another admin has made one meanwhile (or the tap came twice),
-- that one is given back and nothing stops working.
CREATE OR REPLACE FUNCTION public.bw_band_link_new(p_band_id uuid, p_old uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  l band_invite_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.bw_is_band_admin(p_band_id, v_uid) THEN RAISE EXCEPTION 'not_band_admin' USING ERRCODE = '42501'; END IF;
  -- One at a time for a band: two admins, two taps.
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_band_link:' || p_band_id::text, 0));
  SELECT * INTO l FROM band_invite_links x WHERE x.band_id = p_band_id AND x.ended_at IS NULL FOR UPDATE;
  IF FOUND AND l.expires_at > now() AND l.token IS DISTINCT FROM p_old THEN
    RETURN public.bw_band_link(p_band_id);
  END IF;
  UPDATE band_invite_links SET ended_at = now(), ended_by = v_uid WHERE id = l.id;
  INSERT INTO band_invite_links (band_id, created_by, expires_at) VALUES (p_band_id, v_uid, now() + interval '30 days');
  RETURN public.bw_band_link(p_band_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.bw_band_link_off(p_band_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.bw_is_band_admin(p_band_id, v_uid) THEN RAISE EXCEPTION 'not_band_admin' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_band_link:' || p_band_id::text, 0));
  UPDATE band_invite_links SET ended_at = now(), ended_by = v_uid WHERE band_id = p_band_id AND ended_at IS NULL;
  RETURN public.bw_band_link(p_band_id);
END;
$function$;

-- ── Whoever opens it ────────────────────────────────────────────────────────
-- What the page shows, before and after signing in. NULL: not a link of this kind (an invitation's token, or nothing).
-- `me` only for who asks about themselves: member | pending | declined, null when they haven't asked.
CREATE OR REPLACE FUNCTION public.bw_band_link_look(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  l band_invite_links%ROWTYPE;
  b record;
  r band_join_requests%ROWTYPE;
  v_me text;
BEGIN
  SELECT * INTO l FROM band_invite_links x WHERE x.token = p_token;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT x.name, x.logo_url INTO b FROM bands x WHERE x.id = l.band_id;
  IF v_uid IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = l.band_id AND bm.user_id = v_uid AND coalesce(bm.is_active, true)) THEN
      v_me := 'member';
    ELSE
      SELECT * INTO r FROM band_join_requests x WHERE x.band_id = l.band_id AND x.user_id = v_uid AND x.link_id IS NOT NULL ORDER BY x.created_at DESC LIMIT 1;
      v_me := CASE WHEN r.status = 'pending' AND r.expires_at > now() THEN 'pending'
                   WHEN r.status = 'declined' AND r.decided_at > now() - interval '30 days' THEN 'declined' END;
    END IF;
  END IF;
  -- Off or run out: that and no more, to whoever has nothing to do with the band.
  IF (l.ended_at IS NOT NULL OR l.expires_at <= now()) AND v_me IS NULL THEN
    RETURN jsonb_build_object('state', CASE WHEN l.ended_at IS NOT NULL THEN 'off' ELSE 'expired' END);
  END IF;
  RETURN jsonb_build_object(
    'state', CASE WHEN l.ended_at IS NOT NULL THEN 'off' WHEN l.expires_at <= now() THEN 'expired' ELSE 'on' END,
    'band_name', b.name, 'band_logo_url', b.logo_url,
    'inviter_name', public.bw_band_link_inviter(l.band_id, l.created_by),
    'expires_at', l.expires_at, 'me', v_me,
    'band_id', CASE WHEN v_me = 'member' THEN l.band_id END,
    'request_id', CASE WHEN v_me IN ('pending', 'declined') THEN r.id END);
END;
$function$;

-- The same for the apps from before: a row of bw_preview_invitation, with nothing of the band but its name and logo.
CREATE OR REPLACE FUNCTION public.bw_band_link_preview(p_token uuid)
RETURNS TABLE (id uuid, band_id uuid, email text, role text, status text, created_at timestamptz, expires_at timestamptz,
  band_name text, band_logo_url text, band_description text, member_count bigint, inviter_name text, gigs_this_year bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  -- Signed in, the apps from before need an address that isn't theirs to offer "Ask to join". Signed out it stays
  -- empty: they would fill their sign-up with it and lock the field.
  SELECT l.id, l.band_id,
         CASE WHEN auth.uid() IS NULL THEN '' ELSE public.bw_band_link_text('any_email', public.bw_user_lang(auth.uid()), '{}'::jsonb) END,
         'member'::text, 'pending'::text, l.created_at, l.expires_at,
         b.name::text, b.logo_url::text, NULL::text, NULL::bigint, public.bw_band_link_inviter(l.band_id, l.created_by), NULL::bigint
    FROM band_invite_links l
    JOIN bands b ON b.id = l.band_id
   WHERE l.token = p_token AND l.ended_at IS NULL AND l.expires_at > now();
$function$;

-- Asking to come in: {status: member | pending | declined, request_id, band_id}.
CREATE OR REPLACE FUNCTION public.bw_band_link_ask(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  l band_invite_links%ROWTYPE;
  r band_join_requests%ROWTYPE;
  v_inv uuid;
  v_band text;
  v_name text;
  v_instrument text;
  v_admin uuid;
  v_lang text;
  v_many boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  -- One request at a time for a person, whatever the band: the limits below count what is written.
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_band_link_ask:' || v_uid::text, 0));
  -- And one at a time for a link; a link turned off meanwhile is seen here.
  SELECT * INTO l FROM band_invite_links x WHERE x.token = p_token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002'; END IF;

  IF EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = l.band_id AND bm.user_id = v_uid AND coalesce(bm.is_active, true)) THEN
    RETURN jsonb_build_object('status', 'member', 'band_id', l.band_id);
  END IF;
  SELECT * INTO r FROM band_join_requests x WHERE x.band_id = l.band_id AND x.user_id = v_uid AND x.link_id IS NOT NULL ORDER BY x.created_at DESC LIMIT 1;
  IF r.status = 'pending' AND r.expires_at > now() THEN
    RETURN jsonb_build_object('status', 'pending', 'request_id', r.id, 'band_id', l.band_id);
  END IF;

  IF l.ended_at IS NOT NULL THEN RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002'; END IF;
  IF l.expires_at <= now() THEN RAISE EXCEPTION 'invite_expired' USING ERRCODE = 'P0001'; END IF;

  -- An admin has already said yes to this very address, by email.
  SELECT lower(u.email) INTO v_email FROM auth.users u WHERE u.id = v_uid;
  SELECT i.id INTO v_inv FROM band_invitations i
   WHERE i.band_id = l.band_id AND i.status = 'pending' AND lower(i.email) = v_email AND (i.expires_at IS NULL OR i.expires_at > now())
   ORDER BY i.created_at DESC LIMIT 1;
  IF v_inv IS NOT NULL THEN
    PERFORM public.bw_accept_invitation(NULL::uuid, v_inv);
    RETURN jsonb_build_object('status', 'member', 'band_id', l.band_id);
  END IF;

  IF r.status = 'declined' AND r.decided_at > now() - interval '30 days' THEN
    RETURN jsonb_build_object('status', 'declined', 'request_id', r.id);
  END IF;
  IF r.status = 'pending' THEN
    UPDATE band_join_requests SET status = 'expired', decided_at = now() WHERE id = r.id;
  END IF;
  IF (SELECT count(*) FROM band_join_requests x WHERE x.user_id = v_uid AND x.link_id IS NOT NULL AND x.created_at > now() - interval '1 day') >= 10
     OR (SELECT count(*) FROM band_link_asks a WHERE a.link_id = l.id AND a.asked_at > now() - interval '1 day') >= 20
     OR (SELECT count(*) FROM band_link_asks a WHERE a.band_id = l.band_id AND a.asked_at > now() - interval '1 day') >= 30
     OR (SELECT count(*) FROM band_join_requests x WHERE x.band_id = l.band_id AND x.link_id IS NOT NULL AND x.status = 'pending' AND x.expires_at > now()) >= 50 THEN
    RAISE EXCEPTION 'too_many_requests' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO band_join_requests (link_id, band_id, user_id, invited_email, accepted_email, expires_at)
  VALUES (l.id, l.band_id, v_uid, '', coalesce(v_email, ''), now() + interval '30 days')
  RETURNING * INTO r;
  DELETE FROM band_link_asks a WHERE a.band_id = l.band_id AND a.asked_at < now() - interval '2 days';
  INSERT INTO band_link_asks (band_id, link_id) VALUES (l.band_id, l.id);
  v_many := (SELECT count(*) FROM band_link_asks a WHERE a.band_id = l.band_id AND a.asked_at > now() - interval '1 hour') > 3;

  SELECT b.name INTO v_band FROM bands b WHERE b.id = l.band_id;
  SELECT nullif(btrim(p.instrument), '') INTO v_instrument FROM profiles p WHERE p.id = v_uid;
  v_name := coalesce(nullif(btrim(public.bw_display_name(v_uid)), ''), v_email);
  FOR v_admin IN
    SELECT bm.user_id FROM band_members bm WHERE bm.band_id = l.band_id AND bm.role = 'admin' AND coalesce(bm.is_active, true)
  LOOP
    v_lang := public.bw_user_lang(v_admin);
    IF v_many THEN
      -- One for the crowd, once an hour.
      IF NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = v_admin AND n.band_id = l.band_id AND n.data ->> 'kind' = 'join_requests_many' AND n.created_at > now() - interval '1 hour') THEN
        PERFORM public.bw_join_request_notify(v_admin, l.band_id, 'join_requests_many',
          public.bw_band_link_text('many.title', v_lang, jsonb_build_object('band', v_band)),
          public.bw_band_link_text('many.body', v_lang, '{}'::jsonb),
          jsonb_build_object('band_name', v_band));
      END IF;
      CONTINUE;
    END IF;
    PERFORM public.bw_join_request_notify(v_admin, l.band_id, 'join_request',
      public.bw_join_request_text('request.title', v_lang, jsonb_build_object('name', v_name, 'band', v_band)),
      public.bw_band_link_text('request.body', v_lang, jsonb_build_object('email', v_email)),
      jsonb_build_object('request_id', r.id, 'name', v_name, 'email', v_email, 'band_name', v_band, 'instrument', v_instrument, 'by_link', true));
  END LOOP;
  RETURN jsonb_build_object('status', 'pending', 'request_id', r.id, 'band_id', l.band_id);
END;
$function$;

-- The Join button of the apps from before (bw_accept_invitation sends it here): the request is made and no band comes
-- back, so nobody is let in. They go on with no band, and are told by a notice that an admin answers.
CREATE OR REPLACE FUNCTION public.bw_band_link_accept(p_token uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  a jsonb;
  v_band text;
  v_lang text;
BEGIN
  BEGIN
    a := public.bw_band_link_ask(p_token);
  EXCEPTION WHEN OTHERS THEN
    -- Their words for anything else is "something went wrong": "ask your band admin" is the way that works.
    IF SQLERRM = 'too_many_requests' THEN RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002'; END IF;
    RAISE;
  END;
  IF a ->> 'status' = 'member' THEN RETURN (a ->> 'band_id')::uuid; END IF;
  IF a ->> 'status' <> 'pending' THEN RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = v_uid AND n.data ->> 'kind' = 'join_request_sent' AND n.data ->> 'request_id' = a ->> 'request_id') THEN
    SELECT b.name INTO v_band FROM bands b WHERE b.id = (a ->> 'band_id')::uuid;
    v_lang := public.bw_user_lang(v_uid);
    PERFORM public.bw_join_request_notify(v_uid, NULL, 'join_request_sent',
      public.bw_band_link_text('sent.title', v_lang, jsonb_build_object('band', v_band)),
      public.bw_band_link_text('sent.body', v_lang, '{}'::jsonb),
      jsonb_build_object('request_id', a ->> 'request_id', 'band_name', v_band));
  END IF;
  RETURN NULL;
END;
$function$;

-- An admin's answer to a request made by link (bw_decide_join_request sends it here).
CREATE OR REPLACE FUNCTION public.bw_band_link_decide(p_request_id uuid, p_approve boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  r band_join_requests%ROWTYPE;
  v_band text;
  v_lang text;
  v_in boolean;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  -- Two admins at the same moment: the second waits here and reads the first one's answer.
  SELECT * INTO r FROM band_join_requests x WHERE x.id = p_request_id AND x.link_id IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'join_request_not_found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.bw_is_band_admin(r.band_id, v_uid) THEN RAISE EXCEPTION 'not_band_admin' USING ERRCODE = '42501'; END IF;
  IF r.status <> 'pending' THEN RETURN jsonb_build_object('status', r.status, 'band_id', r.band_id); END IF;

  v_in := EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = r.band_id AND bm.user_id = r.user_id AND coalesce(bm.is_active, true));
  v_status := CASE WHEN v_in THEN 'approved' WHEN r.expires_at <= now() THEN 'expired' WHEN p_approve THEN 'approved' ELSE 'declined' END;
  SELECT b.name INTO v_band FROM bands b WHERE b.id = r.band_id;
  v_lang := public.bw_user_lang(r.user_id);

  IF v_status = 'approved' AND NOT v_in THEN
    INSERT INTO band_members (band_id, user_id, role, is_active, left_at, instrument)
    VALUES (r.band_id, r.user_id, 'member'::user_role, true, NULL,
            (SELECT nullif(btrim(p.instrument), '') FROM profiles p WHERE p.id = r.user_id))
    ON CONFLICT (band_id, user_id) DO UPDATE
      -- A row left asleep: always a member, also who was an admin once.
      SET is_active = true, left_at = NULL, role = 'member'::user_role,
          instrument = coalesce(nullif(btrim(band_members.instrument), ''), EXCLUDED.instrument);
    UPDATE profiles SET user_mode = 'member' WHERE id = r.user_id AND (user_mode IS NULL OR user_mode = 'solo');
    PERFORM public.bw_join_request_notify(r.user_id, r.band_id, 'join_request_approved',
      public.bw_join_request_text('approved.title', v_lang, jsonb_build_object('band', v_band)),
      public.bw_join_request_text('approved.body', v_lang, '{}'::jsonb),
      jsonb_build_object('request_id', r.id, 'band_name', v_band, 'band_id', r.band_id));
  ELSIF v_status = 'declined' THEN
    PERFORM public.bw_join_request_notify(r.user_id, NULL, 'join_request_declined',
      public.bw_join_request_text('declined.title', v_lang, '{}'::jsonb),
      public.bw_band_link_text('declined.body', v_lang, jsonb_build_object('band', v_band)),
      jsonb_build_object('request_id', r.id, 'band_name', v_band));
  END IF;
  UPDATE band_join_requests SET status = v_status, decided_at = now(), decided_by = v_uid WHERE id = r.id;
  -- Every admin's card for it is done.
  UPDATE notifications SET read = true
   WHERE type = 'system' AND data ->> 'kind' = 'join_request' AND data ->> 'request_id' = r.id::text;
  RETURN jsonb_build_object('status', v_status, 'band_id', r.band_id);
END;
$function$;

-- Who asks, for the admins who answer: name, instrument, how they came, and whether they were in the band before
-- ('removed' by an admin, 'left' otherwise), so that nobody comes back unseen. Only requests of a band of theirs.
CREATE OR REPLACE FUNCTION public.bw_join_request_people(p_ids uuid[])
RETURNS TABLE (request_id uuid, name text, instrument text, by_link boolean, was_here text, is_member boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT r.id, public.bw_display_name(r.user_id), nullif(btrim(p.instrument), ''), r.link_id IS NOT NULL,
         CASE WHEN past.removed THEN 'removed'
              WHEN past.user_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = r.band_id AND bm.user_id = r.user_id AND NOT coalesce(bm.is_active, true))
                OR EXISTS (SELECT 1 FROM band_join_requests o WHERE o.band_id = r.band_id AND o.user_id = r.user_id AND o.status = 'approved' AND o.id <> r.id) THEN 'left' END,
         EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = r.band_id AND bm.user_id = r.user_id AND coalesce(bm.is_active, true))
    FROM band_join_requests r
    LEFT JOIN profiles p ON p.id = r.user_id
    LEFT JOIN band_past_members past ON past.band_id = r.band_id AND past.user_id = r.user_id
   WHERE r.id = ANY (p_ids[1:100]) AND public.bw_is_band_admin(r.band_id, auth.uid());
$function$;

-- My own requests, with the band's name (I can't read the band): the waiting page after a reload, and my data's export.
CREATE OR REPLACE FUNCTION public.bw_my_join_requests()
RETURNS TABLE (request_id uuid, band_id uuid, band_name text, band_logo_url text, by_link boolean, status text, created_at timestamptz, decided_at timestamptz, expires_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT r.id, r.band_id, b.name::text, b.logo_url::text, r.link_id IS NOT NULL,
         CASE WHEN r.status <> 'pending' THEN r.status
              WHEN EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = r.band_id AND bm.user_id = r.user_id AND coalesce(bm.is_active, true)) THEN 'approved'
              WHEN r.expires_at <= now() THEN 'expired'
              ELSE 'pending' END,
         r.created_at, r.decided_at, r.expires_at
    FROM band_join_requests r
    JOIN bands b ON b.id = r.band_id
   WHERE r.user_id = auth.uid()
   ORDER BY r.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.bw_band_link(uuid), public.bw_band_link_new(uuid, uuid), public.bw_band_link_off(uuid), public.bw_band_link_look(uuid),
  public.bw_band_link_preview(uuid), public.bw_band_link_ask(uuid), public.bw_band_link_decide(uuid, boolean), public.bw_join_request_people(uuid[]),
  public.bw_my_join_requests(), public.bw_band_link_accept(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_band_link(uuid), public.bw_band_link_new(uuid, uuid), public.bw_band_link_off(uuid),
  public.bw_band_link_ask(uuid), public.bw_join_request_people(uuid[]), public.bw_my_join_requests() TO authenticated;
-- The page is open before signing in, as an invitation's (053).
GRANT EXECUTE ON FUNCTION public.bw_band_link_look(uuid) TO anon, authenticated;

-- ── One line in four live bodies ────────────────────────────────────────────
-- Once: the block below puts them in, the undo above takes them out.
CREATE OR REPLACE FUNCTION public.bw_368_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $l$
VALUES
  ('public.bw_preview_invitation(uuid)',
   $w$    AND (bi.expires_at IS NULL OR bi.expires_at > now());$w$,
   $n$    AND (bi.expires_at IS NULL OR bi.expires_at > now())
  UNION ALL SELECT * FROM public.bw_band_link_preview(p_token); -- 368: the band's link$n$),
  ('public.bw_accept_invitation(uuid,uuid)',
   $w$  SELECT * INTO v_inv
  FROM band_invitations bi$w$,
   $n$  -- 368: the band's link never lets in by itself: accepting it asks.
  IF p_token IS NOT NULL AND EXISTS (SELECT 1 FROM band_invite_links l WHERE l.token = p_token) THEN
    RETURN public.bw_band_link_accept(p_token);
  END IF;
  SELECT * INTO v_inv
  FROM band_invitations bi$n$),
  ('public.bw_request_join_with_invite(uuid)',
   $w$  SELECT * INTO v_inv FROM band_invitations bi WHERE bi.token = p_token FOR UPDATE;$w$,
   $n$  IF EXISTS (SELECT 1 FROM band_invite_links l WHERE l.token = p_token) THEN RETURN public.bw_band_link_ask(p_token); END IF; -- 368
  SELECT * INTO v_inv FROM band_invitations bi WHERE bi.token = p_token FOR UPDATE;$n$),
  ('public.bw_decide_join_request(uuid,boolean)',
   $w$  SELECT r.invitation_id INTO v_inv_id FROM band_join_requests r WHERE r.id = p_request_id;$w$,
   $n$  IF EXISTS (SELECT 1 FROM band_join_requests r WHERE r.id = p_request_id AND r.link_id IS NOT NULL) THEN RETURN public.bw_band_link_decide(p_request_id, p_approve); END IF; -- 368
  SELECT r.invitation_id INTO v_inv_id FROM band_join_requests r WHERE r.id = p_request_id;$n$)
$l$;
REVOKE ALL ON FUNCTION public.bw_368_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_368_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '368: % is not as 053, 113, 256 or 264 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
