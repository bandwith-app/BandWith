import React, { useEffect, useRef } from 'react';
import { TodoEditor } from './TodoEditor';
import { useBandLists } from './useBandLists';
import type { TaskPerson } from './people';
import { listTodos } from '@/lib/services/taskTemplates';
import { patchedFormTodo, type FormTodo } from '@/lib/todos';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';

const norm = (s: string) => s.trim().toLowerCase();
let made = 0;
/** The key of a to-do written in a form. */
export const newFormTodoKey = (): string => `todo-${Date.now().toString(36)}-${(made += 1)}`;

/** The Undo of a form's to-dos: held by the form itself, since its to-dos may be on a sheet that closes before it. */
export function useFormUndo(): React.MutableRefObject<string[]> {
  const undo = useRef<string[]>([]);
  // The form gone (saved, closed): there is nothing to put back into.
  useEffect(() => () => undo.current.forEach(dismissAppToast), []);
  return undo;
}

/**
 * The to-dos of a form that is saved with its own button (New gig, New rehearsal): the same block as
 * on the gig's page. They go with the form; one typed and not added counts too.
 */
export const FormTodos: React.FC<{
  todos: FormTodo[];
  onTodos: (change: (prev: FormTodo[]) => FormTodo[]) => void;
  people: TaskPerson[];
  meId?: string | null;
  eventDate?: string | null;
  bandId?: string | null;
  text: string;
  onText: (text: string) => void;
  /** useFormUndo() of the form. */
  undo: React.MutableRefObject<string[]>;
  /** Said while there is none. */
  hint?: string;
  bare?: boolean;
  activeColor?: string;
  /** To-dos offered ready to add. */
  quick?: string[];
}> = ({ todos, onTodos, people, meId, eventDate, bandId, text, onText, undo, hint, bare, activeColor, quick }) => {
  const t = useT();
  const [lists] = useBandLists(bandId);

  const put = (add: Omit<FormTodo, 'key'>[]): string[] => {
    const rows = add.map((x) => ({ ...x, key: newFormTodoKey() }));
    onTodos((prev) => [...prev, ...rows]);
    return rows.map((r) => r.key);
  };

  const use = (id: string) => {
    const list = lists.find((l) => l.id === id);
    if (!list) return;
    const have = new Set(todos.map((x) => norm(x.title)));
    const add = listTodos(list, people).filter((x) => !have.has(norm(x.title)));
    if (add.length === 0) {
      showAppToast(t('“{list}” is already here', { list: list.name }), 'info');
      return;
    }
    haptic.confirm();
    const keys = new Set(put(add.map((x) => ({ title: x.title, who: x.assigneeIds, offset: x.dueOffset ?? null, required: x.required }))));
    undo.current.push(showAppToast(
      add.length === 1 ? t('“{title}” added', { title: add[0].title }) : t('{count} to-dos added', { count: add.length }),
      'success',
      { label: t('Undo'), onClick: () => onTodos((prev) => prev.filter((x) => !keys.has(x.key))) },
    ));
  };

  const remove = (key: string) => {
    const at = todos.findIndex((x) => x.key === key);
    if (at < 0) return;
    haptic.delete();
    const gone = todos[at];
    onTodos((prev) => prev.filter((x) => x.key !== key));
    undo.current.push(showAppToast(t('“{title}” removed', { title: gone.title }), 'info', {
      label: t('Undo'),
      onClick: () => onTodos((prev) => (prev.some((x) => x.key === key) ? prev : [...prev.slice(0, at), gone, ...prev.slice(at)])),
    }));
  };

  return (
    <TodoEditor
      rows={todos.map((x) => ({ ...x, id: x.key }))}
      people={people}
      meId={meId}
      eventDate={eventDate}
      text={text}
      onText={onText}
      liveTitles
      hint={hint ?? t('What has to be done, who does it and by when.')}
      bare={bare}
      activeColor={activeColor}
      onAdd={(titles) => {
        haptic.tap();
        return put(titles.map((title) => ({ title, who: [] })));
      }}
      onChange={(key, patch) => {
        // The words come at every key.
        if (patch.title === undefined) haptic.tap();
        onTodos((prev) => prev.map((x) => (x.key === key ? patchedFormTodo(x, patch) : x)));
      }}
      onRemove={remove}
      lists={lists.map((l) => ({ id: l.id, name: l.name, count: l.tasks.length }))}
      onUseList={use}
      quick={quick}
    />
  );
};
