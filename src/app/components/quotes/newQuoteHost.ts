/**
 * What the app gives the editor of a new quote, and what it forgets when: the calendar
 * day and to-do list it was started with belong to that quote only, never to a saved
 * draft opened from it ("Open it"). A draft restored or opened brings its own list back.
 */
export type QuoteTemplateTask = { title: string; templateId?: string; dueOffset?: number; required?: boolean; who?: string[] };

export interface NewQuoteHost<Q, O extends { openSavedDraft?: boolean }, T> {
  date: string | null;
  tasks: T[] | undefined;
  /** What was typed on the gig form ("Only a possible date?"): belongs to that quote only too. */
  start?: Partial<NoInfer<Q>> | null;
  setStart?: (start: null) => void;
  setOpen: (open: boolean) => void;
  setDate: (date: string | null) => void;
  setTasks: (tasks: T[] | undefined) => void;
  save: (quote: Q, opts: O | undefined, ctx: { close: () => void; templateTasks?: T[] }) => Promise<boolean>;
}

export function newQuoteEditorProps<Q, O extends { openSavedDraft?: boolean }, T>(host: NewQuoteHost<Q, O, T>) {
  const forgetStart = () => {
    host.setDate(null);
    host.setTasks(undefined);
    host.setStart?.(null);
  };
  const close = () => {
    host.setOpen(false);
    forgetStart();
  };
  return {
    // The day comes from the calendar as text; every quote keeps it as `eventDate`.
    initialData: host.date || host.start ? ({ ...(host.date ? { eventDate: host.date } : {}), ...host.start } as Partial<Q>) : undefined,
    startedWithTasks: !!host.tasks,
    templateTasks: host.tasks,
    onClose: close,
    onForgetStart: forgetStart,
    onDraftTasks: (tasks: T[] | undefined) => host.setTasks(tasks),
    onCreate: (quote: Q, opts?: O) =>
      host.save(quote, opts, {
        // Saved on the way to a waiting draft: the editor stays, to open it.
        close: opts?.openSavedDraft ? () => {} : close,
        templateTasks: host.tasks,
      }),
  };
}
