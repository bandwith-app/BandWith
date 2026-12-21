-- 292's subs' email outbox, cut to its contract (who may be written to is
-- 292's own suite): for the suites of 298 and 301 only.
CREATE TABLE public.sub_email_outbox (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid, band_id uuid, kind text,
  email text, payload jsonb, stop_token uuid DEFAULT gen_random_uuid(), dedupe text, day date, send_after timestamptz,
  created_at timestamptz DEFAULT clock_timestamp(), claimed_at timestamptz, sent_at timestamptz, reason text);
CREATE FUNCTION public.bw_sub_email_text(p_text text, p_max integer DEFAULT 80) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT left(btrim(regexp_replace(regexp_replace(coalesce(p_text, ''), '(https?://|www\.)\S+', '', 'gi'), '[[:cntrl:]\s]+', ' ', 'g')), p_max) $f$;
CREATE FUNCTION public.bw_sub_email_reserve(p_request_id uuid, p_kind text, p_dedupe text DEFAULT NULL, p_day date DEFAULT NULL,
  p_send_after timestamptz DEFAULT now(), p_payload jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE v_id uuid; r record;
BEGIN
  SELECT q.band_id, d.email, d.user_id INTO r FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id WHERE q.id = p_request_id;
  IF NOT FOUND THEN RETURN '{"id": null, "reason": "no_request"}'; END IF;
  IF r.user_id IS NOT NULL THEN RETURN '{"id": null, "reason": "has_account"}'; END IF;
  IF p_dedupe IS NOT NULL AND EXISTS (SELECT 1 FROM public.sub_email_outbox o WHERE o.request_id = p_request_id AND o.kind = p_kind AND o.dedupe = p_dedupe) THEN
    RETURN '{"id": null, "reason": "duplicate"}';
  END IF;
  INSERT INTO public.sub_email_outbox (request_id, band_id, kind, email, payload, dedupe, day, send_after)
  VALUES (p_request_id, r.band_id, p_kind, r.email, p_payload, p_dedupe, p_day, p_send_after) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'reason', NULL);
END $f$;
CREATE FUNCTION public.bw_sub_email_update(p_id uuid, p_payload jsonb) RETURNS boolean LANGUAGE plpgsql AS $f$
BEGIN
  UPDATE public.sub_email_outbox SET payload = p_payload WHERE id = p_id AND claimed_at IS NULL AND sent_at IS NULL AND reason IS NULL;
  RETURN FOUND;
END $f$;
CREATE FUNCTION public.bw_sub_email_drop(p_id uuid) RETURNS boolean LANGUAGE plpgsql AS $f$
BEGIN
  UPDATE public.sub_email_outbox SET reason = 'replaced' WHERE id = p_id AND claimed_at IS NULL AND sent_at IS NULL AND reason IS NULL;
  RETURN FOUND;
END $f$;
-- 063's dispatch, recorded (298 before it used the outbox needed it).
CREATE TABLE IF NOT EXISTS public.test_emails (type text, data jsonb);
CREATE OR REPLACE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.test_emails (type, data) VALUES (p_type, p_data) $f$;
