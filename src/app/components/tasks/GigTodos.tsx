import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TodoEditor, type TodoEditorHandle } from './TodoEditor';
import { useBandLists } from './useBandLists';
import type { TaskPerson } from './people';
import type { GigTodos as Todos, NewTodo } from '@/lib/services/gigTodos';
import { orderTasks } from '@/lib/todos';
import { createTemplate, deleteTemplate, listFromTodos, listTodos } from '@/lib/services/taskTemplates';
import { formDraftKey, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { showAppToast } from '@/lib/appToast';
import { userMessage } from '@/lib/userError';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';

const norm = (s: string) => s.trim().toLowerCase();

/**
 * The to-dos on a gig's or rehearsal's page: admins write them right here, everyone ticks them.
 * Every change is saved as it is made (useGigTodos).
 */
export const GigTodos: React.FC<{
  todos: Todos;
  people: TaskPerson[];
  event: { eventId: string; bandId: string; date?: string | null; title: string };
  meId?: string | null;
  canEdit: boolean;
  activeColor?: string;
  /** A repeating rehearsal: its to-dos are the same on every date, so a list made of them has no days. */
  repeats?: boolean;
  /** Goes up when something else on the page asks to add one. */
  askAdd?: number;
}> = ({ todos, people, event, meId, canEdit, activeColor, repeats, askAdd = 0 }) => {
  const t = useT();
  const editor = useRef<TodoEditorHandle>(null);
  const { eventId, bandId, title } = event;
  const day = event.date ? String(event.date).slice(0, 10) : null;

  // A to-do half typed is there when they come back.
  const key = canEdit ? formDraftKey('todo', meId, eventId) : null;
  const [text, setText] = useState(() => readFormDraft<string>(key)?.value ?? '');
  const draft = useFormDraft(key, text, text.trim() !== '');
  // Their role came after the page: only now is it known whose draft it is.
  const readKey = useRef(key);
  useEffect(() => {
    if (readKey.current === key) return;
    readKey.current = key;
    const kept = readFormDraft<string>(key)?.value;
    if (kept) setText((now) => now || kept);
  }, [key]);
  const type = (now: string) => {
    setText(now);
    if (!now.trim()) draft.clear();
  };

  useEffect(() => {
    if (askAdd > 0) editor.current?.focusAdd();
  }, [askAdd]);

  // The band's own lists, or the ready-made ones for a band with none.
  const [lists, setLists] = useBandLists(canEdit ? bandId : null);

  const tasks = useMemo(() => orderTasks(todos.tasks), [todos.tasks]);
  const rows = tasks.map((task) => ({
    id: task.id, title: task.title, who: task.assignee_ids, due: task.due_date, required: task.required, done: task.is_completed,
    waiting: task.waiting, failed: task.failed, discardable: task.discardable,
  }));

  const use = (id: string) => {
    const list = lists.find((l) => l.id === id);
    if (!list) return;
    const have = new Set(tasks.map((task) => norm(task.title)));
    const add: NewTodo[] = listTodos(list, people).filter((x) => !have.has(norm(x.title)));
    if (add.length === 0) {
      showAppToast(t('“{list}” is already here', { list: list.name }), 'info');
      return;
    }
    haptic.confirm();
    const ids = todos.add(add);
    showAppToast(
      add.length === 1 ? t('“{title}” added', { title: add[0].title }) : t('{count} to-dos added', { count: add.length }),
      'success',
      { label: t('Undo'), onClick: () => todos.removeNow(ids) },
    );
  };

  const saveList = async () => {
    const names = new Set(lists.map((l) => norm(l.name)));
    let name = title.trim() || t('To-do list');
    if (names.has(norm(name))) name = t('{name} (Copy)', { name });
    const { data, error } = await createTemplate(bandId, { name, category: 'other', tasks: listFromTodos(tasks, repeats ? null : day) });
    if (error || !data) {
      showAppToast(userMessage(error, t('The list was not saved')), 'error');
      return;
    }
    haptic.confirm();
    setLists((prev) => [data, ...prev.filter((l) => !l.id.startsWith('starter-'))]);
    showAppToast(t('Saved in your to-do lists as “{name}”', { name: data.name }), 'success', {
      label: t('Undo'),
      onClick: async () => {
        const { error: e } = await deleteTemplate(data.id);
        if (e) showAppToast(userMessage(e, t('Not saved')), 'error');
        else setLists((prev) => prev.filter((l) => l.id !== data.id));
      },
    });
  };

  return (
    <TodoEditor
      ref={editor}
      rows={rows}
      people={people}
      meId={meId}
      eventDate={day}
      canEdit={canEdit}
      activeColor={activeColor}
      text={text}
      onText={type}
      hint={todos.error || todos.loading ? undefined : t('What has to be done, who does it and by when.')}
      onToggle={(id) => {
        haptic.tap();
        todos.toggle(id);
      }}
      onAdd={(titles) => {
        haptic.tap();
        return todos.add(titles.map((x) => ({ title: x })));
      }}
      onChange={(id, { who, ...rest }) => {
        if (rest.title === undefined) haptic.tap();
        todos.change(id, { ...rest, ...(who ? { assignee_ids: who } : {}) });
      }}
      onRemove={(id) => {
        haptic.delete();
        todos.remove(id);
      }}
      onRetry={todos.retry}
      onDiscard={todos.discard}
      lists={lists.map((l) => ({ id: l.id, name: l.name, count: l.tasks.length }))}
      // Before the list is read nobody knows what is already there.
      onUseList={todos.loaded ? use : undefined}
      onSaveList={() => void saveList()}
    />
  );
};
