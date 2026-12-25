-- Is 323 live, whole? Read only. redefined_functions.sql covers the release's own migrations;
-- 323 came after them and changes their functions. Every row must be ok = true: a false one is
-- not applied yet, or one of the migrations named in 323 ran again after it (then run 323 again).
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/323_told_once.sql
SELECT v.fn, coalesce((SELECT bool_and(strpos(pg_get_functiondef(p.oid), v.mark) > 0) FROM pg_proc p
                        WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v.fn), false) AS ok
  FROM (VALUES
    ('bw_notify_setlist', 'AND NOT EXISTS (SELECT 1 FROM public.events e WHERE e.setlist_id = s.id) THEN'),
    ('bw_date_hold_details', 'FMHH12:MI AM'),
    ('bw_app_text', '" Il tuo compenso: {fee}."'),
    ('bw_trg_app_notification_text', $m$nullif(rtrim(d ->> 'venue', ' .'), '')$m$),
    ('bw_trg_event_changed', 'FMHH12:MI AM'),
    ('bw_i18n_short_date', 'Dy, Mon FMDD'),
    ('bw_trg_member_fee_changed', 'Dy, Mon FMDD'),
    ('bw_deputy_request_reply', 'Dy, Mon FMDD'),
    ('bw_deputy_notify', 'Dy, Mon FMDD'),
    ('bw_trg_events_skip_notice', 'Dy, Mon FMDD'),
    ('bw_plan_ending_text', 'Mon FMDD, YYYY'),
    ('bw_trg_band_member_changed', 'invitee_name'),
    ('bw_trg_joined_name', 'member_joined')
  ) v(fn, mark) ORDER BY 1;
