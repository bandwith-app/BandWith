import type { EventTaskDraft } from '@/lib/services/eventTasks';

/** Event date (YYYY-MM-DD) shifted by `offset` days; null when unknown. */
export const dueDateFor = (eventDate: string | null | undefined, offset: number | null | undefined): string | null => {
  if (!eventDate || offset == null || !Number.isFinite(offset)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(eventDate);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Math.round(offset)));
  return d.toISOString().slice(0, 10);
};

/**
 * Shown order: required tasks not done yet first (239), then the others in
 * the order they were added.
 */
export function orderTasks<T extends { required: boolean; is_completed: boolean }>(tasks: T[]): T[] {
  const urgent = (t: T) => t.required && !t.is_completed;
  return [...tasks.filter(urgent), ...tasks.filter((t) => !urgent(t))];
}

/** A to-do in a form saved by its own button (New gig, New rehearsal): it has no row yet, or is the one read. */
export interface FormTodo {
  /** The saved one's id, or the form's own. */
  key: string;
  title: string;
  who: string[];
  offset?: number | null;
  due?: string | null;
  required?: boolean;
  done?: boolean;
  /** The day was changed here: only then is it written on a saved one. */
  dueTouched?: boolean;
}

/** A tap in the form. A day counted from the gig follows it when the form's date changes. */
export const patchedFormTodo = <T extends Partial<FormTodo>>(
  todo: T,
  { due, ...rest }: { title?: string; who?: string[]; required?: boolean; due?: { offset: number } | { date: string | null } },
): T => ({
  ...todo,
  ...rest,
  ...(due ? ('offset' in due ? { offset: due.offset, due: null, dueTouched: true } : { offset: null, due: due.date, dueTouched: true }) : {}),
});

/** A day counted from the gig, as the date it is: what is saved, and what stays if the gig moves later. */
export const withDueDate = <T extends { dueOffset?: number | null; dueDate?: string | null }>(draft: T, eventDate: string | null | undefined): T =>
  draft.dueOffset != null && eventDate ? { ...draft, dueOffset: null, dueDate: dueDateFor(eventDate, draft.dueOffset) } : draft;

/** The to-dos of a form as they are saved. `savedIds`: the ones the form read from the event. */
export function formTaskDrafts(tasks: unknown, memberIds: (string | null | undefined)[], savedIds: string[], eventDate?: string | null): EventTaskDraft[] {
  const here = new Set(memberIds.filter(Boolean));
  return (Array.isArray(tasks) ? tasks : []).map((x: any): EventTaskDraft => {
    const saved = !!x.id && savedIds.includes(x.id);
    const was = saved ? x.was : undefined;
    // Who does it (235): the band's members picked ('all' = nobody in particular). No list, or the
    // one read: a saved to-do keeps its people, whoever left the band included.
    const picked: string[] | undefined = Array.isArray(x.assignedTo) ? x.assignedTo.filter((id: unknown) => typeof id === 'string') : undefined;
    const asRead = !!picked && !!was?.assigneeIds && picked.length === was.assigneeIds.length && picked.every((id, i) => id === was.assigneeIds[i]);
    return withDueDate<EventTaskDraft>({
      id: saved ? x.id : undefined,
      title: String(x.title ?? x.text ?? ''),
      // A saved one's day is written only when it was changed here: it stays if the gig moves.
      ...(saved && !x.dueTouched ? {} : { dueOffset: typeof x.dueOffset === 'number' ? x.dueOffset : null, dueDate: x.dueDate ?? null }),
      assigneeIds: asRead ? undefined : picked?.filter((id) => here.has(id)),
      // A to-do list's Required stays on the to-do (239).
      required: typeof x.required === 'boolean' ? x.required : undefined,
      notes: typeof x.notes === 'string' ? x.notes : null,
      was,
    }, eventDate);
  });
}

/** A to-do list's own, for the event of a new quote: who, when and Required as the list has them. */
export const listTodoDrafts = (tasks: { title: string; dueOffset?: number; required?: boolean; who?: string[] }[] | undefined): EventTaskDraft[] =>
  (tasks ?? []).map((x) => ({ title: x.title, dueOffset: x.dueOffset, required: x.required, assigneeIds: x.who }));

/** Said when to-dos are saved here or given to me: Home's "Your turn" reads its own again. */
export const TODOS_CHANGED = 'bw:todos-changed';
export const todosChanged = (): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(TODOS_CHANGED));
};
