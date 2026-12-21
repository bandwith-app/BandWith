/**
 * What the app gives the editor of a new quote, and what it forgets when: the calendar
 * day and to-do list it was started with belong to that quote only, never to a saved
 * draft opened from it ("Open it").
 */
export interface NewQuoteHost<Q, O extends { openSavedDraft?: boolean }, T> {
  date: string | null;
  tasks: T[] | undefined;
  setOpen: (open: boolean) => void;
  setDate: (date: string | null) => void;
  setTasks: (tasks: undefined) => void;
  save: (quote: Q, opts: O | undefined, ctx: { close: () => void; templateTasks?: T[] }) => Promise<boolean>;
}

export function newQuoteEditorProps<Q, O extends { openSavedDraft?: boolean }, T>(host: NewQuoteHost<Q, O, T>) {
  const forgetStart = () => {
    host.setDate(null);
    host.setTasks(undefined);
  };
  const close = () => {
    host.setOpen(false);
    forgetStart();
  };
  return {
    initialData: host.date ? { eventDate: host.date } : undefined,
    startedWithTasks: !!host.tasks,
    onClose: close,
    onOpenSavedDraft: forgetStart,
    onCreate: (quote: Q, opts?: O) =>
      host.save(quote, opts, {
        // Saved on the way to a waiting draft: the editor stays, to open it.
        close: opts?.openSavedDraft ? () => {} : close,
        templateTasks: host.tasks,
      }),
  };
}
