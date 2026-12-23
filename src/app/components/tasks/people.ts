import { personName } from '@/lib/personName';

/** Who a to-do can be given to (235): saved as rehearsal_tasks.assignee_ids; the server tells whoever is newly given it. */
export interface TaskPerson {
  id: string;
  name: string;
}

type RosterMember = {
  user_id?: string | null;
  stage_name?: string | null;
  is_active?: boolean | null;
  left_at?: string | null;
  profile?: { full_name?: string | null; email?: string | null } | null;
};

/** The band's members a task can be given to (active, with an account). */
export function bandTaskPeople(members: RosterMember[] | null | undefined, fallback = 'Member'): TaskPerson[] {
  const out: TaskPerson[] = [];
  const seen = new Set<string>();
  for (const m of members ?? []) {
    if (!m?.user_id || seen.has(m.user_id) || m.is_active === false || m.left_at) continue;
    seen.add(m.user_id);
    out.push({ id: m.user_id, name: personName(m.profile ?? {}, '') || m.stage_name || fallback });
  }
  return out;
}

/** People from several lists, each once (the first name found wins). */
export function mergeTaskPeople(...lists: TaskPerson[][]): TaskPerson[] {
  const seen = new Set<string>();
  const out: TaskPerson[] = [];
  for (const list of lists)
    for (const p of list) {
      if (!p.id || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
  return out;
}

/** "Marta C., Leo M." (names of the ids that are known, in their order). */
export function taskPeopleNames(ids: string[], people: TaskPerson[] | Map<string, string>, you?: { id?: string | null; label: string }): string {
  const nameOf = (id: string) =>
    you?.id && id === you.id ? you.label : people instanceof Map ? people.get(id) : people.find((p) => p.id === id)?.name;
  return ids.map(nameOf).filter(Boolean).join(', ');
}
