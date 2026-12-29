-- Two real accounts in one band: Antonio (admin, Spanish time) and Gianluca (admin for the test), and Marta, a member.
\set ON_ERROR_STOP on
UPDATE public.app_flags SET enabled = true WHERE key IN ('voice_parts', 'follow_tempo', 'count_in', 'ble_live', 'live_pack');
-- As in production since Nov 30: the new Live for everyone.
INSERT INTO public.platform_switches (key, enabled, note) VALUES ('live_v2', true, 'as in production') ON CONFLICT (key) DO UPDATE SET enabled = true;
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new)
SELECT '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', mail, extensions.crypt('two-people-local', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', name), now(), now(), '', '', '', ''
  FROM (VALUES ('a0000000-0000-4000-8000-000000000001', 'toni@two.test', 'Toni Reyes'),
               ('a0000000-0000-4000-8000-000000000002', 'gian@two.test', 'Gian Ferro'),
               ('a0000000-0000-4000-8000-000000000003', 'marta@two.test', 'Marta Cole')) v(id, mail, name);
INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
SELECT gen_random_uuid(), id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now() FROM auth.users;
INSERT INTO public.profiles (id, email, full_name) SELECT id, email, raw_user_meta_data ->> 'full_name' FROM auth.users ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;
UPDATE public.profiles SET preferred_language = 'en', instrument = CASE email WHEN 'toni@two.test' THEN 'Guitar' WHEN 'gian@two.test' THEN 'Piano' ELSE 'Vocals' END;
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.bands (id, name, created_by) VALUES ('b0000000-0000-4000-8000-000000000001', 'The Test Pair', 'a0000000-0000-4000-8000-000000000001');
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'admin'),
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'admin'),
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'member')
  ON CONFLICT (band_id, user_id) DO UPDATE SET role = EXCLUDED.role;
INSERT INTO public.songs (band_id, title, artist, status, added_by, bpm, key, lyrics)
SELECT 'b0000000-0000-4000-8000-000000000001', t, 'The Test Pair', 'ready', 'a0000000-0000-4000-8000-000000000001', 100, 'G', E'# Verse 1\n[G]One line to [C]play\n[D]Another line to [G]play'
  FROM unnest(ARRAY['First Light', 'Paper Boats', 'Slow Avenue', 'Last Train']) t;
-- Songs they have always had: no news to tell (337).
DELETE FROM public.song_notice_queue;
COMMIT;
INSERT INTO public.band_features (band_id, key, enabled) VALUES ('b0000000-0000-4000-8000-000000000001', 'digital_scores', true);
-- 2.1 (360): the track's click comes with the paid plans; production gets this row by hand with the release.
INSERT INTO public.plan_limits (plan, key, value) VALUES ('free', 'click_track', 0) ON CONFLICT DO NOTHING;
