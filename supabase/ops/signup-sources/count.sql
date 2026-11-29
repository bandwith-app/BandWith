-- Sign-ups by source (plan live-v2 A4). READ-ONLY: two SELECTs, nothing written.
-- The app tags every new account with auth user metadata `signup_src`
-- (site-hero, print:poster, invite, deputy, ref:l.facebook.com, direct…) and
-- `signup_platform` (web, ios, android): src/lib/signupSource.ts.
-- Accounts created before that build have neither: "(before A4)".
-- The Supabase SQL editor shows only the last result: run one block at a time.

-- Block 1: last 30 days, per source and platform.
SELECT coalesce(raw_user_meta_data->>'signup_src', '(before A4)') AS source,
       coalesce(raw_user_meta_data->>'signup_platform', '?')      AS platform,
       count(*)                                                   AS sign_ups,
       count(*) FILTER (WHERE email_confirmed_at IS NOT NULL)     AS confirmed
FROM auth.users
WHERE created_at >= now() - interval '30 days'
GROUP BY 1, 2
ORDER BY sign_ups DESC, source;

-- Block 2: per week, per source (all time).
SELECT date_trunc('week', created_at)::date                       AS week,
       coalesce(raw_user_meta_data->>'signup_src', '(before A4)') AS source,
       count(*)                                                   AS sign_ups
FROM auth.users
GROUP BY 1, 2
ORDER BY week DESC, sign_ups DESC;
