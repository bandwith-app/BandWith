import { supabase } from '../supabase';
import { t } from '@/lib/i18n';
import { planRefusal, UserError } from '@/lib/userError';
import { withoutGone } from '@/lib/heldDeletes';
import { RefusedError } from '@/lib/saveAction';
import { serverErrorText } from '@/lib/deletionRefusal';
import { builtinText } from '@/lib/i18n/builtins';
import { newUuid } from '@/lib/uuid';

/* ─────────────────────────────────────────────────────────────────────────
 * Task templates (table `task_templates`, migrations 006 / 008).
 * Writes return their error and treat "0 rows touched" (RLS) as an error.
 * ───────────────────────────────────────────────────────────────────────── */

export type TemplateCategory = 'wedding' | 'corporate' | 'festival' | 'private' | 'rehearsal' | 'other';

export interface TemplateTask {
  id: string;
  title: string;
  /** Days before (<0) / after (>0) the event. Older rows may not have it. */
  dueOffset?: number;
  required?: boolean;
  /** Who does it each time (user ids). Whoever has left the band by then is skipped. */
  who?: string[];
}

export interface TaskTemplate {
  id: string;
  band_id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  tasks: TemplateTask[];
  is_default: boolean;
  created_at: string;
  updated_at?: string | null;
}

export interface TemplateInput {
  name: string;
  description?: string;
  category: TemplateCategory;
  tasks: TemplateTask[];
}

type Result<T> = { data: T | null; error: Error | null };

const noRowsMessage = () => t("This change wasn't saved: you don't have permission to manage this band's templates.");

const asError = (err: unknown, fallback: string) => {
  const plan = planRefusal(err);
  if (plan) return plan;
  return new UserError(serverErrorText(err, fallback), { cause: err });
};

const CATEGORIES: TemplateCategory[] = ['wedding', 'corporate', 'festival', 'private', 'rehearsal', 'other'];

/** Normalises a DB row (tasks JSON may use snake_case or miss ids). The
 *  starter lists' texts are shown in the app language while unchanged. */
export const normalizeTemplate = (row: any): TaskTemplate => ({
  id: row.id,
  band_id: row.band_id,
  name: builtinText(row.name ?? ''),
  description: builtinText(row.description ?? ''),
  category: CATEGORIES.includes(row.category) ? row.category : 'other',
  is_default: !!row.is_default,
  created_at: row.created_at ?? '',
  ...(row.updated_at ? { updated_at: row.updated_at } : {}),
  tasks: (Array.isArray(row.tasks) ? row.tasks : []).map((task: any, i: number) => ({
    id: String(task?.id ?? `${row.id}-${i}`),
    title: builtinText(task?.title ?? ''),
    dueOffset: task?.dueOffset ?? task?.due_offset ?? undefined,
    required: task?.required ?? false,
    ...(Array.isArray(task?.who) && task.who.length > 0 ? { who: task.who.filter((id: unknown) => typeof id === 'string') } : {}),
  })),
});

const toRow = (input: TemplateInput) => ({
  name: input.name.trim(),
  description: (input.description ?? '').trim() || null,
  category: input.category,
  tasks: input.tasks.map((task) => ({
    id: task.id,
    title: task.title,
    ...(task.dueOffset != null ? { dueOffset: task.dueOffset } : {}),
    required: !!task.required,
    ...(task.who?.length ? { who: task.who } : {}),
  })),
});

export async function listTemplates(bandId: string): Promise<Result<TaskTemplate[]>> {
  const { data, error } = await supabase
    .from('task_templates')
    .select('*')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: asError(error, t('Could not load templates.')) };
  return { data: withoutGone('todoList', (data || []).map(normalizeTemplate)), error: null };
}

export async function createTemplate(bandId: string, input: TemplateInput, isDefault = false): Promise<Result<TaskTemplate>> {
  if (!input.name.trim()) return { data: null, error: new UserError(t('Give the template a name.')) };
  const { data, error } = await supabase
    .from('task_templates')
    .insert({ band_id: bandId, ...toRow(input), is_default: isDefault })
    .select()
    .single();
  if (error) return { data: null, error: asError(error, t('Could not save the template.')) };
  if (!data) return { data: null, error: new RefusedError(noRowsMessage()) };
  return { data: normalizeTemplate(data), error: null };
}

const taskKey = (task: TemplateTask) => JSON.stringify([task.title.trim(), task.dueOffset ?? null, !!task.required, task.who ?? []]);

/**
 * My changes on the list as the band has it now. `base`: the list my form began from. What I left
 * alone keeps the others' version, what they added stays, what one of us took out is out (unless
 * the other changed it meanwhile).
 */
export function mergeList(base: TemplateInput, mine: TemplateInput, theirs: TemplateInput): TemplateInput {
  const pick = <T,>(b: T, m: T, o: T): T => (JSON.stringify(m) === JSON.stringify(b) ? o : m);
  const was = new Map(base.tasks.map((task) => [task.id, task]));
  const now = new Map(theirs.tasks.map((task) => [task.id, task]));
  const kept = mine.tasks.flatMap((task): TemplateTask[] => {
    const b = was.get(task.id);
    const o = now.get(task.id);
    if (!b) return [task];
    if (!o) return taskKey(task) === taskKey(b) ? [] : [task];
    return [{
      id: task.id,
      title: pick(b.title.trim(), task.title.trim(), o.title.trim()),
      dueOffset: pick(b.dueOffset ?? null, task.dueOffset ?? null, o.dueOffset ?? null) ?? undefined,
      required: pick(!!b.required, !!task.required, !!o.required),
      who: pick(b.who ?? [], task.who ?? [], o.who ?? []),
    }];
  });
  const have = new Set(kept.map((task) => task.id));
  const added = theirs.tasks.filter((task) => {
    const b = was.get(task.id);
    return !have.has(task.id) && (!b || taskKey(task) !== taskKey(b));
  });
  // My order when I moved something, theirs otherwise.
  const order = (list: TemplateTask[]) => list.filter((task) => was.has(task.id)).map((task) => task.id).join();
  const all = [...kept, ...added];
  const moved = order(mine.tasks) !== base.tasks.filter((task) => mine.tasks.some((x) => x.id === task.id)).map((task) => task.id).join();
  if (!moved) {
    const at = new Map(theirs.tasks.map((task, i) => [task.id, i]));
    all.sort((a, b) => (at.get(a.id) ?? theirs.tasks.length) - (at.get(b.id) ?? theirs.tasks.length));
  }
  return {
    name: pick(base.name.trim(), mine.name.trim(), theirs.name.trim()),
    description: pick((base.description ?? '').trim(), (mine.description ?? '').trim(), (theirs.description ?? '').trim()),
    category: pick(base.category, mine.category, theirs.category),
    tasks: all,
  };
}

/** `base`: the list the form began from; another admin's changes since are kept (mergeList). */
export async function updateTemplate(id: string, mine: TemplateInput, base?: TemplateInput): Promise<Result<TaskTemplate>> {
  if (!mine.name.trim()) return { data: null, error: new UserError(t('Give the template a name.')) };
  let seen: string | null | undefined;
  for (let tries = 0; ; tries += 1) {
    let input = mine;
    let at: string | null = null;
    if (base) {
      const now = await supabase.from('task_templates').select('*').eq('id', id);
      if (now.error) return { data: null, error: asError(now.error, t('Could not save the template.')) };
      const row = now.data?.[0];
      if (row) input = mergeList(base, mine, normalizeTemplate(row));
      at = row?.updated_at ?? null;
    }
    // Only over the list just read; the last try goes whatever happened.
    const guarded = !!at && at !== seen && tries < 4;
    const write = supabase.from('task_templates').update(toRow(input)).eq('id', id);
    const { data, error } = await (guarded ? write.eq('updated_at', at!) : write).select();
    if (error) return { data: null, error: asError(error, t('Could not save the template.')) };
    const row = Array.isArray(data) ? data[0] : data;
    if (row) return { data: normalizeTemplate(row), error: null };
    // Saved by someone else since: again on theirs. The same list, and still no: not mine to change.
    if (!guarded) return { data: null, error: new RefusedError(noRowsMessage()) };
    seen = at;
  }
}

/** Inserts a copy named "… (Copy)"; copies are never defaults. */
export const duplicateTemplate = (template: TaskTemplate) =>
  createTemplate(template.band_id, {
    name: t('{name} (Copy)', { name: template.name }),
    description: template.description,
    category: template.category,
    tasks: template.tasks.map((task) => ({ ...task })),
  });

export async function deleteTemplate(id: string): Promise<{ error: Error | null }> {
  const { data, error } = await supabase.from('task_templates').delete().eq('id', id).select('id');
  if (error) return { error: asError(error, t('Could not delete the template.')) };
  if (!data || (Array.isArray(data) && data.length === 0)) return { error: new RefusedError(noRowsMessage()) };
  return { error: null };
}

/** A list's to-dos for one gig: given to whoever of theirs is among `people`. */
export const listTodos = (list: Pick<TaskTemplate, 'tasks'>, people: { id: string }[]): { title: string; dueOffset?: number; required: boolean; assigneeIds: string[] }[] => {
  const here = new Set(people.map((p) => p.id));
  return list.tasks
    .filter((task) => task.title?.trim())
    .map((task) => ({ title: task.title.trim(), dueOffset: task.dueOffset, required: !!task.required, assigneeIds: (task.who ?? []).filter((id) => here.has(id)) }));
};

/** The other way: a gig's to-dos as a list, their days counted from the gig's. */
export const listFromTodos = (
  tasks: { title: string; due_date: string | null; required: boolean; assignee_ids: string[] }[],
  eventDate: string | null,
): TemplateTask[] =>
  tasks.map((task) => ({
    id: newUuid(),
    title: task.title,
    required: task.required,
    ...(task.due_date && eventDate ? { dueOffset: Math.round((Date.parse(task.due_date) - Date.parse(eventDate)) / 86_400_000) } : {}),
    ...(task.assignee_ids.length > 0 ? { who: task.assignee_ids } : {}),
  }));

/** Starter set offered to bands with no templates. Inserted for real, tagged Default. */
export const STARTER_TEMPLATES: TemplateInput[] = [
  {
    name: 'Wedding gig checklist',
    description: 'Complete checklist for wedding performances',
    category: 'wedding',
    tasks: [
      { id: 't1', title: 'Prepare contract and get it signed', dueOffset: -14, required: true },
      { id: 't2', title: 'Confirm final setlist with the couple', dueOffset: -14, required: true },
      { id: 't3', title: 'Check venue access and load-in times', dueOffset: -7, required: true },
      { id: 't4', title: 'Confirm sound check time', dueOffset: -3, required: true },
      { id: 't5', title: 'Pack equipment checklist', dueOffset: -1, required: true },
      { id: 't6', title: 'Send final invoice', dueOffset: 1, required: false },
    ],
  },
  {
    name: 'Corporate event',
    description: 'Standard corporate gig preparation',
    category: 'corporate',
    tasks: [
      { id: 't1', title: 'Review event brief', dueOffset: -7, required: true },
      { id: 't2', title: 'Confirm dress code', dueOffset: -3, required: false },
      { id: 't3', title: 'Check AV requirements', dueOffset: -3, required: true },
      { id: 't4', title: 'Prepare invoice', dueOffset: -3, required: true },
      { id: 't5', title: 'Sound check', dueOffset: 0, required: true },
    ],
  },
  {
    name: 'Festival set',
    description: 'Festival and outdoor event checklist',
    category: 'festival',
    tasks: [
      { id: 't1', title: 'Submit tech rider', dueOffset: -14, required: true },
      { id: 't2', title: 'Confirm stage time', dueOffset: -7, required: true },
      { id: 't3', title: 'Arrange transport', dueOffset: -3, required: true },
      { id: 't4', title: 'Pack weather gear', dueOffset: -1, required: false },
      { id: 't5', title: 'Collect artist passes', dueOffset: 0, required: true },
    ],
  },
  {
    name: 'Rehearsal session',
    description: 'Pre-rehearsal preparation',
    category: 'rehearsal',
    tasks: [
      { id: 't1', title: 'Book rehearsal room', dueOffset: -7, required: true },
      { id: 't2', title: 'Share setlist with the band', dueOffset: -3, required: true },
      { id: 't3', title: 'Prepare charts and lyrics', dueOffset: -1, required: false },
      { id: 't4', title: 'Check equipment', dueOffset: -1, required: true },
    ],
  },
];

/** The starter set as lists to use at once, for a band that has none (nothing is saved). */
export const starterLists = (bandId: string): TaskTemplate[] =>
  STARTER_TEMPLATES.map((tpl, i) => normalizeTemplate({ ...tpl, id: `starter-${i}`, band_id: bandId, is_default: true }));

export async function insertStarterTemplates(bandId: string): Promise<Result<TaskTemplate[]>> {
  const { data, error } = await supabase
    .from('task_templates')
    .insert(STARTER_TEMPLATES.map((tpl) => ({ band_id: bandId, ...toRow(tpl), is_default: true })))
    .select();
  if (error) return { data: null, error: asError(error, t('Could not add the starter templates.')) };
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  if (rows.length === 0) return { data: null, error: new RefusedError(noRowsMessage()) };
  return { data: rows.map(normalizeTemplate), error: null };
}
