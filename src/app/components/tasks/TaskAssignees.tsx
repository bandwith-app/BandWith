import React, { useId, useState } from 'react';
import { Users } from '@/app/components/icons';
import { Selector } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { personName } from '@/lib/personName';
import { useT } from '@/lib/i18n';

/**
 * "Who does it?" on a task (235): one or more members. Used by the New gig /
 * New rehearsal task rows and the gig's Tasks sheet. Saved as
 * rehearsal_tasks.assignee_ids; the server tells whoever is newly given it.
 */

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

export const TaskAssignees: React.FC<{
  /** The task's text (in the accessible name: "Who does Bring the PA?"). */
  task?: string;
  /** Accessible name when there is no task text yet ("Who does the new task?"). */
  label?: string;
  people: TaskPerson[];
  value: string[];
  onChange: (ids: string[]) => void;
  className?: string;
}> = ({ task, label, people, value, onChange, className }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const groupId = useId();
  const name = label ?? t('Who does {task}?', { task: task ?? '' });
  const names = taskPeopleNames(value, people);
  if (people.length === 0) return null;
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className={cn('flex flex-col gap-2 min-w-0', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? groupId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'self-start inline-flex items-center gap-1.5 min-h-11 -my-2 max-w-full bw-label-sm text-left',
          names ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <Users className="w-4 h-4 shrink-0" aria-hidden />
        <span className="sr-only">{name} </span>
        {names ? <span className="truncate min-w-0">{names}</span> : <span aria-hidden>{t('Who does it?')}</span>}
      </button>
      {open && (
        <div id={groupId} role="group" aria-label={name} className="flex flex-wrap gap-2">
          {people.map((p) => (
            <Selector key={p.id} selected={value.includes(p.id)} onClick={() => toggle(p.id)}>
              {p.name}
            </Selector>
          ))}
        </div>
      )}
    </div>
  );
};
