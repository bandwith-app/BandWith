-- ====================================================================
-- 230: Two friendly reminders, as a rule (owner, 12-12)
--
-- 1. Quiet band reminder ("band-nudge", send-email type band_nudge).
--    Every day at 15:00 UTC (10 AM in New York), bw_band_nudge_sweep() finds
--    the bands where nothing happened for more than 7 days and emails their
--    admins: two easy first steps, each with a button that opens the app on
--    that step (?go=invite|gig|setlist&band=<id>).
--      * activity = the band's creation, events, setlists, songs, quotes,
--        contracts, rehearsals, messages, members joining, invitations
--        (the same sources as the 12-05 activation baseline);
--      * once per quiet spell: the log key holds the band and the time of
--        its last activity, so a band that wakes up and goes quiet again can
--        get one more, never two for the same spell;
--      * one email per person per run (all their quiet bands named in it),
--        and at most one every 7 days;
--      * never our own bands: test band names, and any band with an admin in
--        beta_capacity_exempt (our team and review accounts: Mirage Music,
--        the partner's bands);
--      * same opt-out as product news (email switch or product news off),
--        checked here and again in send-email.
--
-- 2. Invite reminder on day 7 (replaces the day-5 reminder of 064).
--    A pending invite that runs out without a reminder gets 7 more days,
--    once, and the invited address gets the reminder with the same "Join"
--    button (the token does not change). reminder_sent_at marks the renewal,
--    so it happens once per invite; invite-member clears it when the address
--    is invited again. The admin's "invite expired" email comes when the
--    renewed invite runs out (day 14). Only invites that ran out in the last
--    3 days are renewed: old ones are never revived.
--
-- Nothing is sent by the migration itself; the first sweep runs at the next
-- scheduled time. Safe to run more than once.
-- ====================================================================

CREATE OR REPLACE FUNCTION public.bw_band_nudge_sweep()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_batch jsonb := '[]'::jsonb;
  v_total integer := 0;
BEGIN
  FOR r IN
    WITH real_bands AS (
      SELECT b.id, b.name, b.created_at
      FROM public.bands b
      WHERE lower(trim(b.name)) NOT IN ('gb admin band', 'velvet static', 'gli sprucidi')
        AND lower(trim(b.name)) !~ '^app review band( [0-9]+)?$'
        AND NOT EXISTS (
          SELECT 1 FROM public.band_members m
          JOIN public.beta_capacity_exempt x ON x.user_id = m.user_id
          WHERE m.band_id = b.id AND m.role = 'admin' AND m.is_active AND m.left_at IS NULL
        )
    ), last_activity AS (
      SELECT rb.id, rb.name,
        greatest(
          rb.created_at,
          (SELECT max(greatest(created_at, updated_at)) FROM public.events WHERE band_id = rb.id),
          (SELECT max(greatest(created_at, updated_at)) FROM public.setlists WHERE band_id = rb.id),
          (SELECT max(greatest(created_at, updated_at)) FROM public.songs WHERE band_id = rb.id),
          (SELECT max(greatest(created_at, updated_at)) FROM public.quotes WHERE band_id = rb.id),
          (SELECT max(greatest(created_at, updated_at)) FROM public.contracts WHERE band_id = rb.id),
          (SELECT max(greatest(created_at, updated_at)) FROM public.rehearsal_sessions WHERE band_id = rb.id),
          (SELECT max(created_at) FROM public.messages WHERE band_id = rb.id),
          (SELECT max(joined_at) FROM public.band_members WHERE band_id = rb.id),
          (SELECT max(greatest(created_at, accepted_at)) FROM public.band_invitations WHERE band_id = rb.id)
        ) AS last_at
      FROM real_bands rb
    ), quiet AS (
      SELECT la.id, la.name, la.last_at,
        'band_nudge:' || la.id || ':' || floor(extract(epoch FROM la.last_at))::bigint AS kind
      FROM last_activity la
      WHERE la.last_at < now() - interval '7 days'
    ), due AS (
      SELECT m.user_id, q.id AS band_id, q.kind, q.last_at
      FROM quiet q
      JOIN public.band_members m ON m.band_id = q.id AND m.role = 'admin' AND m.is_active AND m.left_at IS NULL
      JOIN auth.users u ON u.id = m.user_id
      LEFT JOIN public.profiles p ON p.id = u.id
      WHERE u.email IS NOT NULL
        AND u.email_confirmed_at IS NOT NULL
        AND u.deleted_at IS NULL
        AND NOT coalesce(u.is_anonymous, false)
        AND lower(u.email) !~ '@(.+\.)?example\.(com|org|net)$'
        AND lower(u.email) !~ '\.(test|example|invalid|localhost)$'
        AND lower(u.email) !~ '\+test[^@]*@'
        AND coalesce(p.notification_preferences->>'email', 'true') <> 'false'
        AND coalesce(p.notification_preferences->>'product_updates', 'true') <> 'false'
        AND NOT EXISTS (SELECT 1 FROM public.bw_email_log l WHERE l.user_id = m.user_id AND l.kind = q.kind)
        AND NOT EXISTS (
          SELECT 1 FROM public.bw_email_log l
          WHERE l.user_id = m.user_id AND l.kind LIKE 'band_nudge:%' AND l.sent_at > now() - interval '7 days'
        )
    )
    SELECT d.user_id,
      array_agg(d.band_id ORDER BY d.last_at DESC, d.band_id) AS band_ids,
      array_agg(d.kind ORDER BY d.last_at DESC, d.band_id) AS kinds
    FROM due d
    GROUP BY d.user_id
    ORDER BY d.user_id
  LOOP
    -- Claim first (logged before the call), so a retry never sends twice.
    INSERT INTO public.bw_email_log (user_id, kind)
    SELECT r.user_id, k FROM unnest(r.kinds) AS k
    ON CONFLICT DO NOTHING;
    v_batch := v_batch || jsonb_build_object('userId', r.user_id, 'bandIds', to_jsonb(r.band_ids[1:5]));
    v_total := v_total + 1;
    IF jsonb_array_length(v_batch) >= 20 THEN
      PERFORM public.bw_dispatch_email('band_nudge', jsonb_build_object('nudges', v_batch));
      v_batch := '[]'::jsonb;
    END IF;
  END LOOP;
  IF jsonb_array_length(v_batch) > 0 THEN
    PERFORM public.bw_dispatch_email('band_nudge', jsonb_build_object('nudges', v_batch));
  END IF;
  RETURN v_total;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_band_nudge_sweep() FROM PUBLIC, anon, authenticated;

-- 064's sweep, with the reminder moved from "2 days left" to "ran out on
-- day 7: renew once and remind". The expired notice is unchanged.
CREATE OR REPLACE FUNCTION public.bw_email_invite_sweep()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  FOR v_id IN
    UPDATE public.band_invitations
    SET reminder_sent_at = now(),
        expires_at = now() + interval '7 days'
    WHERE status = 'pending'
      AND reminder_sent_at IS NULL
      AND expiry_notified_at IS NULL
      AND expires_at <= now()
      AND expires_at > now() - interval '3 days'
    RETURNING id
  LOOP
    PERFORM public.bw_dispatch_email('onboarding_reminder', jsonb_build_object('invitationId', v_id));
  END LOOP;

  FOR v_id IN
    UPDATE public.band_invitations
    SET expiry_notified_at = now()
    WHERE status = 'pending'
      AND expiry_notified_at IS NULL
      AND invited_by IS NOT NULL
      AND expires_at <= now()
      AND expires_at > now() - interval '3 days'
    RETURNING id
  LOOP
    PERFORM public.bw_dispatch_email('invite_expired', jsonb_build_object('invitationId', v_id));
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_email_invite_sweep() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('bw-band-nudges')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-band-nudges');
  PERFORM cron.schedule('bw-band-nudges', '0 15 * * *', 'SELECT public.bw_band_nudge_sweep()');
END;
$$;
