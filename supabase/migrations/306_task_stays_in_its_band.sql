-- ============================================================================
-- 306: a task is brought into an event only by who runs that event
-- ----------------------------------------------------------------------------
-- 071's guard on rehearsal_tasks lets through whoever runs the event a task is
-- in, and never looks at the event it is moved to. Anyone can make a band; its
-- admin could make a task there and move it (one UPDATE of event_id) into a
-- rehearsal or gig of a band where they are only a member, past the rule that
-- only admins add tasks (the direct insert is refused by the policy). With 291
-- that task could also be marked Required and given to people, who were told.
-- Found by the final audit of the release (S1). The app never moves a task
-- between events.
--
-- 071's body with one check before it; same trigger, so nothing else changes.
--
-- S7 of the same audit: 009's send_push_notification (security definer) could be
-- called by anyone, signed in or not. It sends nothing, it only adds a row to
-- notification_logs, so a stranger could fill that table. Neither the app nor the
-- edge functions call it: only the server keeps it. Not dropped.
--
-- No table, column, policy or row. Needs only 071 (live); idempotent.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.bw_guard_rehearsal_task_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- 306: a task comes into an event only by who runs that event.
  IF auth.uid() IS NOT NULL AND NEW.event_id IS DISTINCT FROM OLD.event_id
     AND NOT coalesce(public.bw_can_manage_event(NEW.event_id), false) THEN
    RAISE EXCEPTION 'Only band admins can add tasks to this event' USING ERRCODE = '42501';
  END IF;
  IF auth.uid() IS NULL OR public.bw_can_manage_event(OLD.event_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.event_id IS DISTINCT FROM OLD.event_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
     OR NEW.due_date IS DISTINCT FROM OLD.due_date
     OR NEW.task_type IS DISTINCT FROM OLD.task_type
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only band admins can edit tasks; members can only mark them done' USING ERRCODE = '42501';
  END IF;
  RETURN NEW; -- is_completed, status, completed_at, updated_at
END;
$$;

DO $$
BEGIN
  IF to_regprocedure('public.send_push_notification(uuid, text, text, jsonb)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.send_push_notification(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

COMMIT;
