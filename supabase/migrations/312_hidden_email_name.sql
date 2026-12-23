-- ============================================================================
-- 312: a hidden Apple address is never shown as a name
-- ----------------------------------------------------------------------------
-- Dec 23 (App Review 2.1 / Sign in with Apple): the name is no longer required
-- from an Apple account, so more people have none. bw_display_name (066) falls
-- back to the email address; with Hide My Email that is a random one
-- (x7k2pq9w@privaterelay.appleid.com), and notifications would read it out.
-- Those people are "A member", the words 066 already ends with. Everyone else
-- reads as before. Same rule as src/lib/personName.ts and
-- supabase/functions/_shared/chat-push.ts.
--
-- One function re-created, same signature and grants. No table, no row changed.
-- Safe to run more than once.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.bw_display_name(p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    CASE WHEN lower(trim(full_name)) IN (lower(split_part(email, '@', 1)), lower(email)) THEN NULL
         ELSE nullif(trim(full_name), '') END,
    CASE WHEN lower(trim(email)) LIKE '%@privaterelay.appleid.com' THEN NULL
         ELSE nullif(email, '') END,
    'A member')
  FROM public.profiles WHERE id = p_user_id;
$$;
REVOKE ALL ON FUNCTION public.bw_display_name(uuid) FROM PUBLIC, anon, authenticated;
