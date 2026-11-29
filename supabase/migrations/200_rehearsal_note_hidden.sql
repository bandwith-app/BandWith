-- ============================================================================
-- 200: rehearsal notes I hid from Home (plan "live v2 & feedback", Q4)
-- ----------------------------------------------------------------------------
-- Home "To practise" lists the songs with open rehearsal notes for me or the
-- band (132, plan A3). "Hide from Home" takes a song's notes off my Home; the
-- To practise page keeps them under "Hidden", and "Show on Home" brings them
-- back. One row per note and person: a new note on the same song shows again.
--
-- Only my own rows: I read, add and remove mine, nobody else sees them (not
-- even admins: it is a personal view, the notes themselves don't change).
-- I can hide only a note I can read (a member of its band). The app writes
-- through the rehearsal notes outbox (offline: sent once back online), so
-- hiding on the phone also hides on the iPad.
--
-- Safe to apply before the app ships: nothing reads it until Q4; the app
-- keeps a waiting hide on the device while the table is missing.
-- RLS on; nothing for anon. Additive and idempotent.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.rehearsal_note_hidden (
  note_id uuid NOT NULL REFERENCES public.rehearsal_notes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (note_id, user_id)
);

CREATE INDEX IF NOT EXISTS rehearsal_note_hidden_user_idx ON public.rehearsal_note_hidden (user_id, hidden_at DESC);

ALTER TABLE public.rehearsal_note_hidden ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rehearsal_note_hidden FROM PUBLIC, anon, authenticated;
GRANT SELECT (note_id, user_id, hidden_at) ON public.rehearsal_note_hidden TO authenticated;
GRANT INSERT (note_id, user_id) ON public.rehearsal_note_hidden TO authenticated;
GRANT DELETE ON public.rehearsal_note_hidden TO authenticated;

DROP POLICY IF EXISTS rehearsal_note_hidden_select ON public.rehearsal_note_hidden;
DROP POLICY IF EXISTS rehearsal_note_hidden_insert ON public.rehearsal_note_hidden;
DROP POLICY IF EXISTS rehearsal_note_hidden_delete ON public.rehearsal_note_hidden;

CREATE POLICY rehearsal_note_hidden_select ON public.rehearsal_note_hidden
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY rehearsal_note_hidden_insert ON public.rehearsal_note_hidden
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.bw_is_band_member(public.bw_rehearsal_note_band(note_id))
  );

CREATE POLICY rehearsal_note_hidden_delete ON public.rehearsal_note_hidden
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

COMMENT ON TABLE public.rehearsal_note_hidden IS
  'Rehearsal notes a person hid from their Home "To practise" (200, plan live v2 Q4). Own rows only.';

COMMIT;
