import type { EventTask } from '@/lib/services/eventTasks';
import { occurrenceOn } from '@/lib/recurrenceSkips';
import { parseLocalDate } from '@/lib/dates';

/** A to-do with the gig or rehearsal it is of. */
export interface BandTodo extends EventTask {
  event: { title: string; date: string | null; type: string | null; status: string | null; repeats: boolean; rule: unknown };
}

export const eventOfTask = (row: unknown): BandTodo['event'] => {
  const e = (Array.isArray(row) ? row[0] : row) as Record<string, any> | null | undefined;
  return {
    title: e?.title ?? '',
    date: e?.event_date ? String(e.event_date).slice(0, 10) : null,
    type: e?.event_type ?? null,
    status: e?.status ?? null,
    repeats: !!e?.is_recurring,
    rule: e?.recurrence_rule ?? null,
  };
};

export interface ShownTodo extends BandTodo {
  /** The gig's next day (a rehearsal that repeats: the coming one). */
  day: string | null;
  late: boolean;
}

export interface TodoGroups {
  mine: ShownTodo[];
  band: ShownTodo[];
  done: ShownTodo[];
}

/**
 * What the page shows: the to-dos of what is coming, and of what is over only what was for after it
 * ("Send the invoice"), as in Home's Your turn. Late first, then by day, Required before the others.
 */
export function groupTodos(todos: BandTodo[], userId: string | null | undefined, today: string): TodoGroups {
  const out: TodoGroups = { mine: [], band: [], done: [] };
  for (const x of todos) {
    const e = x.event;
    if (['cancelled', 'canceled'].includes(String(e.status || '').toLowerCase()) || e.type === 'personal') continue;
    const next = e.repeats && e.date ? occurrenceOn({ date: e.date, is_recurring: true, recurrence_rule: e.rule } as Parameters<typeof occurrenceOn>[0], null, today)?.date ?? e.date : e.date;
    const ahead = !next || next >= today;
    const due = x.due_date;
    if (!ahead && !(due && (due >= today || due > (e.date ?? '')))) continue;
    const row: ShownTodo = { ...x, day: next, late: !x.is_completed && !!due && due < today };
    if (x.is_completed) out.done.push(row);
    else if (userId && x.assignee_ids.includes(userId)) out.mine.push(row);
    else out.band.push(row);
  }
  const when = (x: ShownTodo) => x.due_date ?? x.day ?? '9999';
  const order = (a: ShownTodo, b: ShownTodo) =>
    Number(b.late) - Number(a.late) || when(a).localeCompare(when(b)) || Number(b.required) - Number(a.required);
  out.mine.sort(order);
  out.band.sort(order);
  out.done.sort((a, b) => when(b).localeCompare(when(a)));
  return out;
}

/** Whole days from `today` to `day`. */
export const daysTo = (day: string, today: string): number =>
  Math.round((parseLocalDate(day).getTime() - parseLocalDate(today).getTime()) / 86_400_000);
