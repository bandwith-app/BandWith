-- ============================================================================
-- 310: what is already packed for a gig
-- ----------------------------------------------------------------------------
-- Owner, Dec 22 (gear as easy as the rest of the app): the gig's kit is a list
-- to tick while the van is loaded, by whoever is there, with or without signal.
--
--   event_gear_packed   one row per gig and item: packed or not, who said it last
--                       and when. A row that is unticked stays (packed = false), so
--                       an older tick that arrives late does not bring it back.
--
--   bw_gear_packed(gig)              may the caller tick, and the rows with names
--   bw_pack_gear(gig, item, packed, ago, tap)   ticks or unticks. `ago`: how long
--                       before now it was tapped (no signal then), measured by the
--                       phone, so a phone whose clock is wrong does no harm. The
--                       latest tap wins; two people ticking the same item are both
--                       right, and the first one keeps their name on it. `tap`: a
--                       number that grows with each tap of a person on an item, as
--                       the time on the way is not in `ago`: a tick that travels
--                       slowly never beats the same person's later untick.
--
-- Who: the gig's lineup (not who declined, dropped out or was taken off) and the
-- band's admins, members of the band today. Nobody else reads or writes. Rows are written by the function only.
-- They go with the gig, with the item, and with the account of who ticked.
-- Nothing here names a kit: change the kit and the items still in it keep their tick.
-- Also: a new kit can be saved with the id the phone gave it, so one whose answer got
-- lost is found again and never made twice (the primary key and the band's rules stay).
-- Additive: older apps never ask for it, and an app on a database without it shows
-- the kit as before.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.event_gear_packed (
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  inventory_id uuid NOT NULL REFERENCES public.inventory(id) ON DELETE CASCADE,
  packed boolean NOT NULL DEFAULT true,
  changed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  changed_at timestamptz NOT NULL DEFAULT now(),
  tap bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, inventory_id)
);
CREATE INDEX IF NOT EXISTS idx_event_gear_packed_inventory_id ON public.event_gear_packed(inventory_id);
CREATE INDEX IF NOT EXISTS idx_event_gear_packed_changed_by ON public.event_gear_packed(changed_by);

COMMENT ON TABLE public.event_gear_packed IS
  'What is packed for a gig (310): one row per gig and item, written by bw_pack_gear only.';

-- On the gig's lineup, or an admin of its band; in the band today.
CREATE OR REPLACE FUNCTION public.bw_can_pack_gear(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM events e
     WHERE e.id = p_event_id
       AND e.band_id IS NOT NULL
       AND public.bw_is_band_member(e.band_id)
       AND (public.bw_is_band_admin(e.band_id) OR (
             public.bw_is_on_event_lineup(e.id)
             AND EXISTS (SELECT 1 FROM event_members em
                          WHERE em.event_id = e.id AND em.user_id = auth.uid()
                            AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed'))))
  );
$$;
REVOKE ALL ON FUNCTION public.bw_can_pack_gear(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_can_pack_gear(uuid) TO authenticated;

ALTER TABLE public.event_gear_packed ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Lineup and admins can view what is packed" ON public.event_gear_packed;
CREATE POLICY "Lineup and admins can view what is packed" ON public.event_gear_packed
  FOR SELECT TO authenticated USING (public.bw_can_pack_gear(event_id));

REVOKE ALL ON public.event_gear_packed FROM PUBLIC, anon, authenticated;
GRANT SELECT (event_id, inventory_id, packed, changed_by, changed_at) ON public.event_gear_packed TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_gear_packed(p_event_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE WHEN public.bw_can_pack_gear(p_event_id) THEN jsonb_build_object(
    'may', true,
    'rows', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'inventory_id', g.inventory_id, 'packed', g.packed, 'changed_by', g.changed_by,
               'by_name', CASE WHEN strpos(pr.full_name, '@') = 0 THEN nullif(btrim(pr.full_name), '') END, 'changed_at', g.changed_at, 'tap', g.tap) ORDER BY g.inventory_id)
        FROM event_gear_packed g
        LEFT JOIN profiles pr ON pr.id = g.changed_by
       WHERE g.event_id = p_event_id), '[]'::jsonb))
  ELSE jsonb_build_object('may', false, 'rows', '[]'::jsonb) END;
$$;
REVOKE ALL ON FUNCTION public.bw_gear_packed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_gear_packed(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_pack_gear(p_event_id uuid, p_inventory_id uuid, p_packed boolean, p_ago_ms bigint DEFAULT 0, p_tap bigint DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  -- Never in the future; at most 30 days back.
  v_at timestamptz := now() - make_interval(secs => least(greatest(coalesce(p_ago_ms, 0), 0), 2592000000) / 1000.0);
  v_row event_gear_packed;
BEGIN
  IF p_packed IS NULL THEN
    RAISE EXCEPTION 'packed is missing' USING ERRCODE = '22004';
  END IF;
  IF NOT public.bw_can_pack_gear(p_event_id) THEN
    RAISE EXCEPTION 'Only the lineup and the admins can pack for this gig' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM inventory i JOIN events e ON e.band_id = i.band_id WHERE i.id = p_inventory_id AND e.id = p_event_id) THEN
    RAISE EXCEPTION 'This item is not in the band''s gear' USING ERRCODE = '23503';
  END IF;
  INSERT INTO event_gear_packed AS g (event_id, inventory_id, packed, changed_by, changed_at, tap)
  VALUES (p_event_id, p_inventory_id, p_packed, auth.uid(), v_at, greatest(coalesce(p_tap, 0), 0))
  ON CONFLICT (event_id, inventory_id) DO UPDATE
    SET packed = excluded.packed, changed_by = excluded.changed_by, tap = excluded.tap,
        -- The same again from the same person: only the tap is newer.
        changed_at = CASE WHEN g.packed = excluded.packed THEN g.changed_at ELSE greatest(g.changed_at, excluded.changed_at) END
    WHERE CASE WHEN g.changed_by = excluded.changed_by AND g.tap > 0 AND excluded.tap > 0 THEN g.tap < excluded.tap
               ELSE g.packed <> excluded.packed AND g.changed_at <= excluded.changed_at END;
  SELECT * INTO v_row FROM event_gear_packed WHERE event_id = p_event_id AND inventory_id = p_inventory_id;
  RETURN jsonb_build_object(
    'inventory_id', v_row.inventory_id, 'packed', v_row.packed, 'changed_by', v_row.changed_by,
    'by_name', (SELECT nullif(btrim(pr.full_name), '') FROM profiles pr WHERE pr.id = v_row.changed_by AND strpos(pr.full_name, '@') = 0), 'changed_at', v_row.changed_at, 'tap', v_row.tap);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_pack_gear(uuid, uuid, boolean, bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_pack_gear(uuid, uuid, boolean, bigint, bigint) TO authenticated;

-- Two people loading the same van see each other's ticks.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'event_gear_packed') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.event_gear_packed;
  END IF;
END;
$$;

GRANT INSERT (id) ON public.gear_kits TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
