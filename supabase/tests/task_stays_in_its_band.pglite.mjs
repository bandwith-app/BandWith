// Migration 306 (audit of the release, S1): a task is brought into an event
// only by who runs that event's band.
//
// Before: 071's guard looked at the event a task leaves, not at the one it goes
// to. Anyone can make a band; its admin made a task there and moved it into a
// rehearsal of a band where they are only a member, past the rule that only
// admins add tasks (a direct insert is refused).
//
// PGlite with 071's real guard and task policies, then the migration under test.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node task_stays_in_its_band.pglite.mjs <repo> <306-file>
//   node task_stays_in_its_band.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/306_task_stays_in_its_band.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, JONAH, LEO, REH, REH2, OWN_BAND, OWN_REH, SOLO, TASK, OWN_TASK] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id);
const sql071 = readFileSync(`${REPO}/supabase/migrations/071_member_permissions.sql`, 'utf8');
const cut = (from, to) => { const a = sql071.indexOf(from); const b = sql071.indexOf(to, a); if (a < 0 || b < 0) throw new Error(`071: ${from}`); return sql071.slice(a, b + to.length); };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text);
CREATE TABLE public.rehearsal_tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  title text NOT NULL, description text, notes text, assigned_to uuid, due_date date, task_type text, created_by uuid,
  is_completed boolean DEFAULT false, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_can_view_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (e.created_by = p_user_id AND e.band_id IS NULL
    OR EXISTS (SELECT 1 FROM band_members m WHERE m.band_id = e.band_id AND m.user_id = p_user_id))); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (e.created_by = p_user_id AND e.band_id IS NULL
    OR EXISTS (SELECT 1 FROM band_members m WHERE m.band_id = e.band_id AND m.user_id = p_user_id AND m.role = 'admin'))); $f$;
ALTER TABLE public.rehearsal_tasks ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rehearsal_tasks TO authenticated;
CREATE POLICY t_select ON public.rehearsal_tasks FOR SELECT TO authenticated USING (public.bw_can_view_event(event_id));
CREATE POLICY t_insert ON public.rehearsal_tasks FOR INSERT TO authenticated WITH CHECK (public.bw_can_manage_event(event_id));
CREATE POLICY t_update ON public.rehearsal_tasks FOR UPDATE TO authenticated USING (public.bw_can_view_event(event_id)) WITH CHECK (public.bw_can_view_event(event_id));
INSERT INTO public.band_members VALUES ('${BAND}', '${JONAH}', 'admin'), ('${BAND}', '${LEO}', 'member'), ('${OWN_BAND}', '${LEO}', 'admin');
INSERT INTO public.events VALUES ('${REH}', '${BAND}', '${JONAH}', 'Greenpoint rehearsal'), ('${REH2}', '${BAND}', '${JONAH}', 'Second rehearsal'),
  ('${OWN_REH}', '${OWN_BAND}', '${LEO}', 'Own rehearsal'), ('${SOLO}', NULL, '${LEO}', 'Solo gig');
INSERT INTO public.rehearsal_tasks (id, event_id, title) VALUES ('${TASK}', '${REH}', 'Bring the PA'), ('${OWN_TASK}', '${OWN_REH}', 'Own task');
`);
await db.exec(cut('CREATE OR REPLACE FUNCTION public.bw_guard_rehearsal_task_update()', '$$;'));
await db.exec(`CREATE TRIGGER bw_guard_rehearsal_task_update BEFORE UPDATE ON public.rehearsal_tasks FOR EACH ROW EXECUTE FUNCTION public.bw_guard_rehearsal_task_update();`);
const mig = readFileSync(MIG, 'utf8');
await db.exec(mig); // a database without 009's send_push_notification: nothing to close
const push = readFileSync(MIG.replace('306_task_stays_in_its_band', '009_push_tokens'), 'utf8');
await db.exec(push.slice(push.indexOf('CREATE OR REPLACE FUNCTION send_push_notification('), push.indexOf('$$ LANGUAGE', push.indexOf('CREATE OR REPLACE FUNCTION send_push_notification(')))
  + '$$ LANGUAGE plpgsql SECURITY DEFINER;');
await db.exec('GRANT EXECUTE ON FUNCTION public.send_push_notification(uuid, text, text, jsonb) TO anon, authenticated, service_role;');
await db.exec(mig);
await db.exec(mig); // twice: idempotent

/** One statement as that person, rolled back after. */
const as = async (uid, sql) => {
  await db.exec('BEGIN');
  try {
    await db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '${uid ? `{"sub":"${uid}"}` : ''}', true);`);
    const r = await db.query(sql);
    return { n: r.affectedRows ?? r.rows.length };
  } catch (e) { return { error: e.message, code: e.code }; } finally { await db.exec('ROLLBACK'); }
};
const move = (uid, task, to, more = '') => as(uid, `UPDATE public.rehearsal_tasks SET event_id = '${to}'${more} WHERE id = '${task}'`);

const direct = await as(LEO, `INSERT INTO public.rehearsal_tasks (event_id, title) VALUES ('${REH}', 'x')`);
ok(!!direct.error, 'a member cannot add a task to the band\'s rehearsal');
const around = await move(LEO, OWN_TASK, REH, `, title = 'Pay me'`);
ok(around.code === '42501', `S1: nor bring one in from a band they run (${around.error ?? `accepted, ${around.n} row`})`);
ok((await move(LEO, OWN_TASK, REH)).code === '42501', 'S1: nor without changing anything else');
ok((await move(LEO, TASK, OWN_REH)).code === '42501', 'nor take the band\'s task away to their own (071, as before)');
ok((await move(LEO, OWN_TASK, SOLO)).n === 1, 'between two events they run it still works');
ok((await move(JONAH, TASK, REH2)).n === 1, 'an admin moves a task inside the band');
ok((await as(JONAH, `UPDATE public.rehearsal_tasks SET title = 'Bring both PAs' WHERE id = '${TASK}'`)).n === 1, 'and renames it');
ok((await as(LEO, `UPDATE public.rehearsal_tasks SET is_completed = true WHERE id = '${TASK}'`)).n === 1, 'a member marks a task done');
ok(!!(await as(LEO, `UPDATE public.rehearsal_tasks SET title = 'x' WHERE id = '${TASK}'`)).error, 'and still cannot rename it');
const server = await db.query(`UPDATE public.rehearsal_tasks SET event_id = '${REH2}' WHERE id = '${TASK}'`).then((r) => r.affectedRows, (e) => e.message);
ok(server === 1, 'the server itself is not held back');

const canPush = async (r) => (await db.query(`SELECT has_function_privilege('${r}', 'public.send_push_notification(uuid, text, text, jsonb)', 'EXECUTE') AS ok`)).rows[0].ok;
ok(!(await canPush('anon')), 'S7: a stranger cannot call send_push_notification (it fills the notification log)');
ok(!(await canPush('authenticated')), 'S7: nor a signed-in person');
ok(await canPush('service_role'), 'the server still can');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
