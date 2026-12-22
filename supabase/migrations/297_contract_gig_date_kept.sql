-- ============================================================================
-- 297 · Contracts, 12-20 block 6 review: "Keep this date" (M3) and the
-- client's contract link (M1, case #167).
--
-- 1. Keep this date (M3, #170). The app compares a document's event_date with
--    its linked gig's date and, when they differ, says "The gig moved to
--    {date}." with "Update and send again". The admin may keep the date the
--    client agreed: "Keep this date" stores the gig date it was shown for in
--    contracts.gig_date_kept, and the warning stays away until the gig moves
--    again (to another date).
--
-- 2. The contract's client link (M1, #167), like a rider's (093):
--    · bw_contract_share_link(contract): band admins only; gives the
--      contract its 64-hex view_token (093's column, unique, checked) the
--      first time, and returns it. Riders keep bw_rider_share_link.
--    · bw_contract_view(token, preview): anyone with the token (the client
--      has no account), SECURITY DEFINER, returns only that contract's
--      printable fields: what its PDF prints (title, band, client, event,
--      dates, notes & terms, status) and the band's stage units (the PDF's
--      paper). Not the client's email (the page's PDF leaves that row out),
--      never another contract, never a rider, never the band's other data. A contract changed after sending (Draft again,
--      with its sent_at) returns only {updating, title, band_name}: the page says the band is
--      updating it. The first open by someone outside the band (not a
--      preview) marks it Viewed, as a rider's.
--    · contracts.emailed_at: when send-email last emailed the link (the
--      `contract` type), for the quote emails' rule of one email a minute.
--      Written by the server only (service role); readable by admins.
--    · contracts.view_token_email: the address the current token was last
--      emailed to. Emailing the contract to ANOTHER address issues a new
--      token, so the link the first address got stops working.
--    · Audit of the release (S5): it stops as soon as the contract's address
--      is another one (or none), not only at the next email, so the first
--      client never reads what is written for the second. Put back, it works
--      again. bw_contract_share_link then makes a new token for the new
--      address. A link only copied has no address on record (nobody knows who
--      has it): changing the address leaves it as it is.
--
-- 3. The contract email is guarded on the server (review 2, H1). send-email
--    calls bw_contract_email_begin (service role only) before it sends:
--    admin of the band (the caller's id is passed), not a rider, not a
--    signed contract, the plan's client-event allowance for a first send,
--    one a minute per contract, and at most 30 contract emails per band per
--    day (contract_email_daily, no policy, no grant: server only) and at
--    most 60 per person per day across bands (contract_email_user_daily, the
--    same). Then bw_contract_email_done marks a Draft contract Sent (M3) and
--    bw_contract_email_release gives everything back when Resend refused.
--    Review 3, H1: the plan check cannot be 161's bw_plan_guard, which
--    returns at once unless auth.role() is 'authenticated' (send-email calls
--    with the service key). bw_plan_guard_core is 161's check without that
--    role test (the same counting), internal only; begin runs it on a first
--    send and done runs it again before marking Sent, which closes the race
--    between parallel first sends (a refusal there marks nothing).
--    A BEFORE trigger refuses a signed-in user writing emailed_at or
--    view_token_email (a column REVOKE can't work on 006's table-level
--    grant, and a column-grant list would silently miss every column a later
--    migration adds); service role and these definer functions write them.
--
-- Additive: three nullable columns with no default, two small tables, one
-- trigger and seven functions; no existing policy is changed and no row is
-- changed by the migration. Contracts stay admin-only through 075's policies,
-- which cover the new columns like the others. authenticated keeps its table
-- privileges on contracts; the column grants below are stated anyway, as 093
-- did.
-- ============================================================================
BEGIN;

-- 1. Keep this date ---------------------------------------------------------
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS gig_date_kept date;

COMMENT ON COLUMN public.contracts.gig_date_kept IS
  '12-20 review M3 (297): the linked gig''s date the admin chose not to follow ("Keep this date"); NULL = none.';

GRANT SELECT (gig_date_kept), UPDATE (gig_date_kept) ON public.contracts TO authenticated;

-- 2. The client's link ------------------------------------------------------
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS emailed_at timestamptz;

COMMENT ON COLUMN public.contracts.emailed_at IS
  '12-20 review M1 (297): when send-email last emailed the client the contract link (one a minute); server only.';

GRANT SELECT (emailed_at) ON public.contracts TO authenticated;

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS view_token_email text;

COMMENT ON COLUMN public.contracts.view_token_email IS
  '12-20 review 2 M1 (297): the address the current view_token was last emailed to; a different address gets a new token; server only.';

-- Server-only columns (review 2, H1): signed-in users never write them.
-- current_user is the invoking role: the app's `authenticated`; send-email
-- (service_role) and the SECURITY DEFINER functions below run as another role.
CREATE OR REPLACE FUNCTION public.bw_trg_contract_server_cols()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.emailed_at IS NOT NULL OR NEW.view_token_email IS NOT NULL THEN
        RAISE EXCEPTION 'emailed_at and view_token_email are written by the server only' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.emailed_at IS DISTINCT FROM OLD.emailed_at OR NEW.view_token_email IS DISTINCT FROM OLD.view_token_email THEN
      RAISE EXCEPTION 'emailed_at and view_token_email are written by the server only' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_contract_server_cols() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_contract_server_cols ON public.contracts;
CREATE TRIGGER bw_contract_server_cols BEFORE INSERT OR UPDATE ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_contract_server_cols();

-- Contract emails sent per band and day (America/New_York), for the daily cap. Server only.
CREATE TABLE IF NOT EXISTS public.contract_email_daily (
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  day date NOT NULL,
  n integer NOT NULL DEFAULT 0,
  PRIMARY KEY (band_id, day)
);
ALTER TABLE public.contract_email_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contract_email_daily FROM PUBLIC, anon, authenticated;

-- The same per person (review 3, L4): one admin cannot relay more than a day's cap across bands. Server only.
CREATE TABLE IF NOT EXISTS public.contract_email_user_daily (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  n integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
ALTER TABLE public.contract_email_user_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contract_email_user_daily FROM PUBLIC, anon, authenticated;

-- 161's bw_plan_guard without its role test (review 3, H1). 161 returns early
-- unless auth.role() = 'authenticated', which the service role (send-email) never
-- is. Same counting, same refusal text; bw_plan_guard itself is merged and stays
-- as it is. Internal: only the definer functions below call it.
CREATE OR REPLACE FUNCTION public.bw_plan_guard_core(p_band_id uuid, p_key text, p_add integer DEFAULT 1)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_enforced boolean;
  v_limit integer;
  v_used bigint;
BEGIN
  v_enforced := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_enforced'), false);
  IF NOT v_enforced THEN
    RETURN;
  END IF;
  IF p_band_id IS NULL THEN
    RETURN;
  END IF;
  SELECT l.value INTO v_limit FROM plan_limits l
   WHERE l.plan = public.bw_band_effective_plan(p_band_id, now()) AND l.key = p_key;
  IF v_limit IS NULL THEN
    RETURN;
  END IF;
  v_used := public.bw_plan_count(p_band_id, p_key);
  IF v_used + COALESCE(p_add, 1) > v_limit THEN
    RAISE EXCEPTION 'BW_PLAN_LIMIT:%', p_key
      USING ERRCODE = 'P0001',
            DETAIL = format('BW_PLAN_LIMIT:%s used=%s limit=%s', p_key, v_used, v_limit),
            HINT = 'Your band''s plan limit is reached. Update BandWith to see the options.';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_plan_guard_core(uuid, text, integer) FROM PUBLIC, anon, authenticated, service_role;

-- The admin: the contract's link token (made once, then the same; another one when the last was emailed to another address).
CREATE OR REPLACE FUNCTION public.bw_contract_share_link(p_contract_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
  v_type text;
  v_token text;
  v_emailed text;
  v_email text;
BEGIN
  SELECT c.band_id, c.type, c.view_token, c.view_token_email, lower(btrim(coalesce(c.client_email, '')))
    INTO v_band, v_type, v_token, v_emailed, v_email
    FROM public.contracts c WHERE c.id = p_contract_id FOR UPDATE;
  -- 12-20 review M1 (297): admins of the contract's band only.
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_type = 'rider' THEN
    RAISE EXCEPTION 'A rider has its own web link' USING ERRCODE = '22023';
  END IF;
  -- S5: the old one was emailed to another address and opens nothing any more: a new one, not emailed to anybody yet.
  IF v_token IS NULL OR v_emailed <> v_email THEN
    -- 64 hex characters from two random UUIDs (244 random bits), as 084 and 093.
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    UPDATE public.contracts SET view_token = v_token, view_token_email = NULL, updated_at = now() WHERE id = p_contract_id;
  END IF;
  RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_contract_share_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_contract_share_link(uuid) TO authenticated;

-- The client's page (no account): only this contract's printable fields.
CREATE OR REPLACE FUNCTION public.bw_contract_view(p_token text, p_preview boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.contracts;
  v_u public.contracts;
  v jsonb;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO v_c FROM public.contracts c WHERE c.view_token = p_token AND c.type <> 'rider';
  IF v_c.id IS NULL THEN RETURN NULL; END IF;
  -- S5: emailed to an address the contract no longer has: that client reads nothing more of it.
  IF v_c.view_token_email <> lower(btrim(coalesce(v_c.client_email, ''))) THEN RETURN NULL; END IF;

  -- 12-20 review M1 (297): changed after sending (#168: Draft again, sent_at kept), the band is updating it; none of its text until it is sent again.
  IF v_c.status = 'draft' AND v_c.sent_at IS NOT NULL THEN
    RETURN (SELECT jsonb_build_object('updating', true, 'title', v_c.title, 'band_name', b.name)
              FROM public.bands b WHERE b.id = v_c.band_id);
  END IF;

  -- Viewed: the first time someone outside the band opens it (not the band's preview).
  IF NOT coalesce(p_preview, false) AND (auth.uid() IS NULL OR NOT public.bw_is_band_member(v_c.band_id)) THEN
    UPDATE public.contracts c
       SET viewed_at = coalesce(c.viewed_at, now()),
           status = CASE WHEN c.status = 'sent' THEN 'viewed' ELSE c.status END,
           updated_at = CASE WHEN c.viewed_at IS NULL THEN now() ELSE c.updated_at END
     WHERE c.id = v_c.id
       -- Review 2 L2: only the first open (or a Sent one going to Viewed) writes; every later open is a read.
       AND (c.viewed_at IS NULL OR c.status = 'sent')
       -- S5: the address or the link changed while this open waited: it answers what it had read, not the new text.
       AND c.view_token = p_token
       AND (c.view_token_email IS NULL OR c.view_token_email = lower(btrim(coalesce(c.client_email, ''))))
    RETURNING * INTO v_u;
    IF v_u.id IS NOT NULL THEN v_c := v_u; END IF;
  END IF;

  SELECT jsonb_build_object(
           'title', v_c.title,
           'type', 'contract',
           'status', v_c.status,
           'band_name', b.name,
           'client_name', v_c.client_name,
           'event_name', v_c.event_name,
           'event_date', v_c.event_date,
           'expires_at', v_c.expires_at,
           'content', v_c.content,
           'sent_at', v_c.sent_at,
           'signed_at', v_c.signed_at,
           'updated_at', v_c.updated_at,
           -- The PDF's paper (US Letter when imperial), as bw_rider_view (209) derives the units.
           'stage_units', CASE
             WHEN b.settings ->> 'stage_units' IN ('metric', 'imperial') THEN b.settings ->> 'stage_units'
             WHEN nullif(btrim(coalesce(b.pricing_settings ->> 'country', '')), '') IS NOT NULL
               THEN CASE WHEN upper(btrim(b.pricing_settings ->> 'country')) = 'US' THEN 'imperial' ELSE 'metric' END
             WHEN upper(btrim(coalesce(b.pricing_currency, ''))) = 'USD' THEN 'imperial'
             ELSE 'metric'
           END
         )
    INTO v
    FROM public.bands b
   WHERE b.id = v_c.band_id;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_contract_view(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_contract_view(text, boolean) TO anon, authenticated;

-- 3. The contract email, guarded on the server (review 2, H1; service role only).
-- Everything is decided here in one transaction, so a signed-in user calling
-- send-email in a loop, or twice at once, cannot relay more than the cap.
CREATE OR REPLACE FUNCTION public.bw_contract_email_begin(p_contract_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.contracts;
  v_to text;
  v_day date := (now() AT TIME ZONE 'America/New_York')::date;
  v_cap CONSTANT integer := 30;
  v_user_cap CONSTANT integer := 60;
  v_n integer;
  v_un integer;
  v_wait numeric;
  v_token text;
  v_prev_at timestamptz;
  v_prev_token text;
  v_prev_email text;
  v_prev_at_new timestamptz;
  v_inflight integer;
BEGIN
  SELECT * INTO c FROM public.contracts WHERE id = p_contract_id FOR UPDATE;
  -- Admins of the contract's band only; the same answer for a contract that does not exist.
  IF c.id IS NULL OR p_user_id IS NULL OR NOT public.bw_is_band_admin(c.band_id, p_user_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF c.type = 'rider' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'rider');
  END IF;
  -- A signed contract is never emailed again (the client has it, and so has the band).
  IF c.status = 'signed' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'contract_signed');
  END IF;
  v_to := lower(btrim(coalesce(c.client_email, '')));
  IF v_to !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_client_email');
  END IF;
  -- One a minute per contract.
  IF c.emailed_at IS NOT NULL AND c.emailed_at > now() - interval '1 minute' THEN
    v_wait := extract(epoch FROM (c.emailed_at + interval '1 minute' - now()));
    RETURN jsonb_build_object('ok', false, 'code', 'too_soon', 'retry_after', ceil(v_wait));
  END IF;
  -- The plan: the first send of a contract counts as a client event (242's rule, with the caller's id passed in).
  IF c.sent_at IS NULL
     AND NOT public.bw_client_engagement_sent(c.band_id, COALESCE(c.event_id::text, 'contract:' || c.id::text)) THEN
    PERFORM public.bw_client_send_lock(c.band_id);
    -- Review 4, M1: first sends of the band's other contracts still in flight (begun in the last 2 minutes, not yet
    -- marked Sent) count too, so parallel first sends at limit-1 cannot all pass.
    -- Review 5, L1: counted as the plan counts them (217): one per gig, or per contract without one, and none for
    -- this contract's own gig.
    SELECT count(DISTINCT COALESCE(o.event_id::text, 'contract:' || o.id::text))::integer INTO v_inflight FROM public.contracts o
     WHERE o.band_id = c.band_id AND o.type <> 'rider'
       AND COALESCE(o.event_id::text, 'contract:' || o.id::text) <> COALESCE(c.event_id::text, 'contract:' || c.id::text)
       AND o.sent_at IS NULL AND o.emailed_at > now() - interval '2 minutes'
       AND NOT public.bw_client_engagement_sent(o.band_id, COALESCE(o.event_id::text, 'contract:' || o.id::text));
    BEGIN
      PERFORM public.bw_plan_guard_core(c.band_id, 'client_events_month', 1 + v_inflight);
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM LIKE 'BW_PLAN_LIMIT%' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'plan_limit');
      END IF;
      RAISE;
    END;
  END IF;
  -- The band's daily cap: counted here, under the same transaction as the claim below.
  INSERT INTO public.contract_email_daily AS d (band_id, day, n) VALUES (c.band_id, v_day, 1)
    ON CONFLICT (band_id, day) DO UPDATE SET n = d.n + 1 WHERE d.n < v_cap
    RETURNING d.n INTO v_n;
  IF v_n IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'daily_limit', 'limit', v_cap);
  END IF;
  -- The person's daily cap across bands (review 3, L4); a refusal gives the band's count back.
  INSERT INTO public.contract_email_user_daily AS u (user_id, day, n) VALUES (p_user_id, v_day, 1)
    ON CONFLICT (user_id, day) DO UPDATE SET n = u.n + 1 WHERE u.n < v_user_cap
    RETURNING u.n INTO v_un;
  IF v_un IS NULL THEN
    UPDATE public.contract_email_daily SET n = greatest(n - 1, 0) WHERE band_id = c.band_id AND day = v_day;
    RETURN jsonb_build_object('ok', false, 'code', 'user_daily_limit', 'limit', v_user_cap);
  END IF;

  v_prev_at := c.emailed_at;
  v_prev_token := c.view_token;
  v_prev_email := c.view_token_email;
  v_token := c.view_token;
  -- A link made for another address stops working: a new token for this one (M1).
  IF v_token IS NULL OR (c.view_token_email IS NOT NULL AND c.view_token_email <> v_to) THEN
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  END IF;
  UPDATE public.contracts
     SET emailed_at = now(), view_token = v_token, view_token_email = v_to
   WHERE id = c.id
  RETURNING emailed_at INTO v_prev_at_new;
  RETURN jsonb_build_object(
    'ok', true, 'token', v_token, 'to', v_to, 'at', v_prev_at_new,
    'prev_emailed_at', v_prev_at, 'prev_token', v_prev_token, 'prev_token_email', v_prev_email);
END;
$$;

-- Resend refused: the minute, the day's counts and the link go back as they were (only if no later send took the slot).
-- Review 3, L3: the link goes back only while it is still the one begin made (p_token), and a link that did not exist
-- before stays (the admin may have copied it meanwhile). 297 is unmerged: the 5-argument form is dropped first.
DROP FUNCTION IF EXISTS public.bw_contract_email_release(uuid, timestamptz, timestamptz, text, text);
CREATE OR REPLACE FUNCTION public.bw_contract_email_release(
  p_contract_id uuid, p_at timestamptz, p_prev_at timestamptz, p_prev_token text, p_prev_token_email text,
  p_token text, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
BEGIN
  UPDATE public.contracts
     SET emailed_at = p_prev_at,
         view_token = CASE WHEN view_token = p_token AND p_prev_token IS NOT NULL THEN p_prev_token ELSE view_token END,
         -- S5: no link before, and the only email refused: the one that stays counts as copied.
         view_token_email = CASE WHEN view_token = p_token THEN p_prev_token_email ELSE view_token_email END
   WHERE id = p_contract_id AND emailed_at = p_at
  RETURNING band_id INTO v_band;
  IF v_band IS NOT NULL THEN
    UPDATE public.contract_email_daily SET n = greatest(n - 1, 0)
     WHERE band_id = v_band AND day = (p_at AT TIME ZONE 'America/New_York')::date;
    UPDATE public.contract_email_user_daily SET n = greatest(n - 1, 0)
     WHERE user_id = p_user_id AND day = (p_at AT TIME ZONE 'America/New_York')::date;
  END IF;
END;
$$;

-- Resend accepted it: a Draft contract is Sent now, as the app's own "Mark as sent" does (the first send date stays: 242's trigger).
-- Review 3, H1: a first send is checked against the plan again here (parallel first sends both passed begin); a refusal marks nothing.
-- Review 4, L1: it answers jsonb ({ok: true} or {ok: false, code: 'plan_limit'}) so send-email can tell the app why. 297 is
-- unmerged: the boolean form is dropped first.
DROP FUNCTION IF EXISTS public.bw_contract_email_done(uuid);
CREATE OR REPLACE FUNCTION public.bw_contract_email_done(p_contract_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.contracts;
BEGIN
  SELECT * INTO c FROM public.contracts
   WHERE id = p_contract_id AND type <> 'rider' AND status = 'draft' FOR UPDATE;
  IF c.id IS NULL THEN
    RETURN jsonb_build_object('ok', true);
  END IF;
  IF c.sent_at IS NULL
     AND NOT public.bw_client_engagement_sent(c.band_id, COALESCE(c.event_id::text, 'contract:' || c.id::text)) THEN
    PERFORM public.bw_client_send_lock(c.band_id);
    BEGIN
      PERFORM public.bw_plan_guard_core(c.band_id, 'client_events_month', 1);
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM LIKE 'BW_PLAN_LIMIT%' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'plan_limit');
      END IF;
      RAISE;
    END;
  END IF;
  UPDATE public.contracts
     SET status = 'sent', sent_at = coalesce(sent_at, now()), updated_at = now()
   WHERE id = c.id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.bw_contract_email_begin(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_contract_email_release(uuid, timestamptz, timestamptz, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_contract_email_done(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_contract_email_begin(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.bw_contract_email_release(uuid, timestamptz, timestamptz, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.bw_contract_email_done(uuid) TO service_role;

COMMIT;
