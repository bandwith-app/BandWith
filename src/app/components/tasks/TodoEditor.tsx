import { LinkedText } from '@/app/components/ui/LinkedText';
import React, { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { DatePicker, getTodayStr } from '@/app/components/ui/DatePicker';
import { SortableSongList } from '@/app/components/ui/SortableSongList';
import { Selector, PillField, PillButton } from '@/app/components/bw/Form';
import { IconButton } from '@/app/components/bw/Screen';
import { Calendar, ChevronDown, Copy, Folder, Plus, Trash2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { taskPeopleNames, type TaskPerson } from '@/app/components/tasks/people';
import { dueDateFor } from '@/lib/todos';
import { parseLocalDate } from '@/lib/dates';
import { spot } from '@/lib/spotlight';
import { dateName, useT } from '@/lib/i18n';

/**
 * To-dos, written the same way everywhere: on a gig's or rehearsal's page, in the forms that make
 * one, and in the band's to-do lists. One field: type, Enter, it is there. Who and when are one tap
 * each under the one just added; the arrow on a row opens the rest (the words, Required, Remove).
 *
 * It keeps nothing: `rows` in, what was tapped out. The page saves at once, the forms with the rest.
 */

export interface TodoRow {
  id: string;
  title: string;
  who: string[];
  /** Days from the gig's day (a list, or a gig not made yet). */
  offset?: number | null;
  /** The day itself (a saved to-do). */
  due?: string | null;
  required?: boolean;
  done?: boolean;
  waiting?: boolean;
  /** Not saved, and why. */
  failed?: string;
  /** What was refused is a change to a saved one: it can be let go. */
  discardable?: boolean;
}

export interface TodoRowPatch {
  title?: string;
  who?: string[];
  required?: boolean;
  due?: { offset: number } | { date: string | null };
}

export interface TodoEditorHandle {
  /** To the add field, in view. */
  focusAdd: () => void;
}

export interface TodoEditorProps {
  rows: TodoRow[];
  people: TaskPerson[];
  meId?: string | null;
  /** YYYY-MM-DD; without it (a list) "when" is counted from any gig. */
  eventDate?: string | null;
  canEdit?: boolean;
  /** Ticks. Without it (a form, a list) the row opens instead. */
  onToggle?: (id: string) => void;
  /** Adds these, in order; the new ids. */
  onAdd: (titles: string[]) => string[];
  onChange: (id: string, patch: TodoRowPatch) => void;
  onRemove: (id: string) => void;
  onRetry?: (id: string) => void;
  /** Back to what is saved, for a change that was refused. */
  onDiscard?: (id: string) => void;
  /** Moves a row (a list's own order). */
  onMove?: (from: number, to: number) => void;
  /** What is typed and not added yet. */
  text: string;
  onText: (text: string) => void;
  /** The words of a row at every key (a form saved by its own button), not when the field is left. */
  liveTitles?: boolean;
  /** The band's lists, offered with nothing written yet and behind "Use a list". */
  lists?: { id: string; name: string; count: number }[];
  onUseList?: (id: string) => void;
  onSaveList?: () => void;
  /** To-dos offered ready to add. */
  quick?: string[];
  /** One line while there is nothing: what this is for. */
  hint?: string;
  activeColor?: string;
  /** Inside a card or a sheet: no card of its own. */
  bare?: boolean;
  disabled?: boolean;
}

const PRESETS = [-14, -7, -3, -1, 0, 1] as const;

/** "- Bring the PA", "2. Bring the PA", "[ ] Bring the PA": pasted from a note, only the words. */
export const pastedTodos = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•–]\s+|\d{1,2}[.)]\s+)?(?:\[[ xX]?\]\s*)?/, '').trim())
    .filter(Boolean);

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Words too long for the row (the phone's larger text) go on a second line. */
const chip = 'min-w-11 justify-center h-auto min-h-9 py-1.5 rounded-[18px] [&>span]:whitespace-normal [&>span]:[overflow-wrap:anywhere]';

/** The page's bar is away while the on-screen keyboard is up (index.css, the same two marks): no room kept for it. */
const NO_BAR = '[html[data-platform=android][data-keyboard=open]_&]:scroll-mb-0 [html[data-keyboard-covers]_&]:scroll-mb-0';

/** The words of a row: kept while typed, saved when the field is left, Enter pressed or the row closed. */
const TitleField: React.FC<{ value: string; live?: boolean; onSave: (title: string) => void }> = ({ value, live, onSave }) => {
  const t = useT();
  const [text, setText] = useState(value);
  /** The words before this visit: back to them when it is left with none. */
  const before = useRef(value);
  /** Written by hand since the last save: only then are these words mine to save. */
  const typed = useRef(false);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  // Renamed by someone else meanwhile: theirs, unless a new one is being typed.
  useEffect(() => {
    if (typed.current) return;
    setText(value);
    before.current = value;
  }, [value]);
  const save = () => {
    const { text: now, value: was, onSave: go } = latest.current;
    const title = now.trim();
    if (!typed.current) return;
    typed.current = false;
    if (!title) return;
    // Typed and put back: nothing of mine to save over what someone else wrote meanwhile.
    if (!live && title === before.current) {
      before.current = was;
      setText(was);
      return;
    }
    before.current = title;
    if (title !== was) go(title);
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  // The page left with the field still open: what was typed is saved all the same.
  // (In a form every key is already in it.)
  useEffect(() => () => { if (!live) saveRef.current(); }, [live]);
  return (
    <input
      type="text"
      aria-label={t('To-do')}
      value={text}
      enterKeyHint="done"
      onChange={(e) => {
        typed.current = true;
        setText(e.target.value);
        if (live) onSave(e.target.value.trim() ? e.target.value : before.current);
      }}
      onBlur={() => {
        save();
        // Emptied: a to-do has words. Remove takes it out.
        if (!text.trim()) setText(live ? before.current : value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          save();
        }
      }}
      className="w-full min-w-0 h-11 px-4 rounded-full bg-field border border-border bw-body-md text-foreground focus:outline-none focus:border-2 focus:border-foreground"
    />
  );
};

/**
 * In view, and not under the page's head or bar (its scroll margins). Not `nearest`: Chrome leaves
 * alone what is already inside the scroller, margins or not.
 */
function keepClear(el: HTMLElement): void {
  const px = (v: string) => Number.parseFloat(v) || 0;
  let box = el.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  const view = box?.getBoundingClientRect();
  const at = el.getBoundingClientRect();
  const margins = getComputedStyle(el);
  const [over, under] = [px(margins.scrollMarginTop), px(margins.scrollMarginBottom)];
  const top = Math.max(view?.top ?? 0, 0);
  const bottom = Math.min(view?.bottom ?? Infinity, window.innerHeight);
  // Little room over the keys (the Duo's Laptop pose): the space kept for the page's head would push it under them.
  const tight = over + at.height + under > bottom - top;
  if (at.bottom + under > bottom || (tight && at.top - over < top)) el.scrollIntoView?.({ block: 'end' });
  else if (at.top - over < top) el.scrollIntoView?.({ block: 'start' });
}

export const TodoEditor = React.forwardRef<TodoEditorHandle, TodoEditorProps>(({
  rows, people, meId, eventDate, canEdit = true, onToggle, onAdd, onChange, onRemove, onRetry, onDiscard, onMove, text, onText, liveTitles,
  lists = [], onUseList, onSaveList, quick = [], hint, activeColor = 'var(--fg)', bare, disabled,
}, ref) => {
  const t = useT();
  const baseId = useId();
  const [open, setOpen] = useState<string | null>(null);
  /** Just written: only who and when are asked. */
  const [fresh, setFresh] = useState(false);
  const [showLists, setShowLists] = useState(false);
  const listsBox = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** The page's bar is taller there: the app's own buttons sit under it. */
  const laptop = useLaptopPose();
  const editable = canEdit && !disabled;

  useImperativeHandle(ref, () => ({
    focusAdd: () => {
      field.current?.focus({ preventScroll: true });
      field.current?.scrollIntoView({ block: 'center' });
    },
  }), []);

  // ── Focus after a row went: the next one, or the field ──
  const goTo = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = goTo.current;
    if (at === null) return;
    goTo.current = null;
    const marks = root.current?.querySelectorAll<HTMLElement>('[data-todo-main]');
    (marks?.[Math.min(at, marks.length - 1)] ?? field.current)?.focus();
  }, [rows]);

  // "Use a list" gave its place to the lists: the first of them.
  useEffect(() => {
    if (showLists) listsBox.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [showLists]);

  // Who and when opened under the one just written: the field for the next stays in view, clear of the page's head and bar.
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fresh && line.current) keepClear(line.current);
  }, [fresh, open, rows.length]);

  const close = (id: string) => {
    setOpen(null);
    root.current?.querySelector<HTMLElement>(`[data-todo-open="${CSS.escape(id)}"]`)?.focus();
  };
  const flip = (id: string) => {
    setFresh(false);
    setOpen((now) => (now === id && !fresh ? null : id));
  };

  /** After a tap on a chip that goes: to the field with the keyboard (no click count); a finger doesn't bring the phone's keyboard up. */
  const backToField = (e: React.MouseEvent) => {
    if (e.detail === 0) field.current?.focus({ preventScroll: true });
  };
  const write = (titles: string[]) => {
    const ids = onAdd(titles);
    setFresh(true);
    // One: who and when are right there. A pasted list: each row has its arrow.
    setOpen(ids.length === 1 ? ids[0] : null);
    setSaid(titles.length === 1 ? t('“{title}” added', { title: titles[0] }) : t('{count} to-dos added', { count: titles.length }));
  };
  const add = (titles: string[]) => {
    if (titles.length === 0) return;
    write(titles);
    onText('');
    field.current?.focus();
  };

  /** A button about to go, pressed with the keyboard: on to `next`, not to the top of the page. */
  const passFocus = (from: HTMLElement, next: () => HTMLElement | null | undefined) => {
    if (document.activeElement === from) next()?.focus({ preventScroll: true });
  };

  const remove = (row: TodoRow, index: number) => {
    setOpen(null);
    goTo.current = index;
    onRemove(row.id);
  };

  // ── Words ──
  const shortName = useMemo(() => {
    const seen = new Map<string, number>();
    for (const p of people) seen.set(firstName(p.name), (seen.get(firstName(p.name)) ?? 0) + 1);
    return (p: TaskPerson) => ((seen.get(firstName(p.name)) ?? 0) > 1 ? p.name : firstName(p.name));
  }, [people]);
  // The person writing first: the nearest chip for the most common answer.
  const inOrder = useMemo(() => [...people.filter((p) => p.id === meId), ...people.filter((p) => p.id !== meId)], [people, meId]);
  const today = getTodayStr();
  const day = eventDate ? String(eventDate).slice(0, 10) : null;
  const longDay = (iso: string) => dateName(parseLocalDate(iso), { weekday: 'short', day: 'numeric', month: 'short' });
  const offsetLabel = (n: number): string => {
    switch (n) {
      case -14: return t('2 weeks before');
      case -7: return t('1 week before');
      case -3: return t('3 days before');
      case -1: return t('The day before');
      case 0: return t('On the day');
      case 1: return t('The day after');
      default:
        return n < 0 ? t('{count} days before', { count: -n }) : t('{count} days after', { count: n });
    }
  };
  const dueOf = (row: TodoRow): string | null => row.due ?? (day && row.offset != null ? dueDateFor(day, row.offset) : null);
  const dueText = (row: TodoRow): string | null => {
    const due = dueOf(row);
    if (due) return !row.done && due < today ? t('Was due {date}', { date: longDay(due) }) : t('Due {date}', { date: longDay(due) });
    return row.offset != null ? offsetLabel(row.offset) : null;
  };

  // ── One row ──
  const main = (row: TodoRow) => {
    const who = taskPeopleNames(row.who, people, { id: meId, label: t('You') });
    const meta = [row.required ? t('Required') : null, who || null, dueText(row)].filter(Boolean).join(' · ');
    const isOpen = editable && open === row.id;
    const words = (
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className={cn('bw-body-md [overflow-wrap:anywhere]', row.done && 'text-muted-foreground line-through')}>{!editable && !onToggle ? <LinkedText text={row.title} /> : row.title}</span>
        {meta && (
          <span className={cn('bw-label-xs [overflow-wrap:anywhere]', row.required && !row.done ? 'text-foreground' : 'text-muted-foreground')}>{meta}</span>
        )}
        {row.waiting && !row.failed && <span className="bw-label-xs text-muted-foreground">{t('Waiting for connection')}</span>}
      </span>
    );
    const cls = 'flex-1 min-w-0 min-h-[56px] flex items-center gap-3 py-2.5 text-left cursor-pointer';
    if (onToggle)
      return (
        <button type="button" role="checkbox" aria-checked={!!row.done} data-todo-main data-spot-focus onClick={() => onToggle(row.id)} className={cls}>
          <DotCheckbox checked={!!row.done} activeColor={activeColor} inactiveColor="var(--muted-foreground)" />
          {words}
        </button>
      );
    if (!editable) return <span className={cn(cls, 'cursor-default')}>{words}</span>;
    return (
      <button type="button" data-todo-main aria-expanded={isOpen} onClick={() => flip(row.id)} className={cls}>
        {words}
      </button>
    );
  };

  const arrow = (row: TodoRow) =>
    editable ? (
      <IconButton
        className="-mr-3 shrink-0"
        label={t('Who and when: {title}', { title: row.title })}
        aria-expanded={open === row.id}
        aria-controls={open === row.id ? `${baseId}-${row.id}` : undefined}
        data-todo-open={row.id}
        variant="ghost"
        size="sm"
        icon={<ChevronDown className={cn('transition-transform motion-reduce:transition-none', open === row.id && 'rotate-180')} />}
        onClick={() => flip(row.id)}
      />
    ) : null;

  const problem = (row: TodoRow) =>
    row.failed ? (
      <div className="flex flex-wrap items-center gap-3 pb-3">
        <p role="alert" className="flex-1 min-w-[10rem] bw-label-sm text-destructive [overflow-wrap:anywhere]">{row.failed}</p>
        {onRetry && (
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={(e: React.MouseEvent<HTMLElement>) => {
            passFocus(e.currentTarget, () => e.currentTarget.closest('li')?.querySelector<HTMLElement>('[data-todo-main]'));
            onRetry(row.id);
          }} aria-label={t('Try again: {title}', { title: row.title })}>
            {t('Try again')}
          </PillButton>
        )}
        {onDiscard && row.discardable && (
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={(e: React.MouseEvent<HTMLElement>) => {
            passFocus(e.currentTarget, () => e.currentTarget.closest('li')?.querySelector<HTMLElement>('[data-todo-main]'));
            onDiscard(row.id);
            setSaid(t('Change discarded'));
          }} aria-label={`${t('Discard')}: ${row.title}`}>
            {t('Discard')}
          </PillButton>
        )}
      </div>
    ) : null;

  const panel = (row: TodoRow, index: number) => {
    if (!editable || open !== row.id) return null;
    const due = dueOf(row);
    const isWhen = (n: number) => (day ? due === dueDateFor(day, n) : row.offset === n);
    // A day already gone is not offered (unless it is the one there now).
    const offered = PRESETS.filter((n) => !day || isWhen(n) || (dueDateFor(day, n) ?? '') >= today);
    const own = !PRESETS.some(isWhen);
    /** The chip pressed goes with its day: the keyboard stays among the others. */
    const stay = (e: React.MouseEvent<HTMLElement>) =>
      passFocus(e.currentTarget, () => [...(document.getElementById(`${baseId}-${row.id}-when`)?.querySelectorAll('button') ?? [])].find((b) => b !== e.currentTarget));
    const setWhen = (n: number, e: React.MouseEvent<HTMLElement>) => {
      // Gone by already: once let go it is not offered.
      if (isWhen(n) && day && (dueDateFor(day, n) ?? '') < today) stay(e);
      onChange(row.id, { due: isWhen(n) ? { date: null } : { offset: n } });
    };
    return (
      <div
        id={`${baseId}-${row.id}`}
        role="group"
        aria-label={t('Who and when: {title}', { title: row.title })}
        className="flex flex-col gap-4 pt-1 pb-4"
        // A tap on a chip leaves the cursor, and the keyboard, in the field: the next to-do is typed straight on.
        onMouseDown={(e) => {
          if (fresh && (e.target as HTMLElement).closest('button')) e.preventDefault();
        }}
        // On the phone the app closes the keyboard at a tap outside the field (keyboardDismiss): not here.
        data-keep-keyboard={fresh ? '' : undefined}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.defaultPrevented) return;
          e.preventDefault();
          e.stopPropagation();
          close(row.id);
        }}
      >
        {!fresh && <TitleField key={row.id} value={row.title} live={liveTitles} onSave={(title) => onChange(row.id, { title })} />}
        {inOrder.length > 0 && (
          <div className="flex flex-col gap-2" role="group" aria-label={t('Who')}>
            <span className="bw-label-xs text-muted-foreground" aria-hidden>{t('Who')}</span>
            <div className="flex flex-wrap gap-2">
              {inOrder.map((p) => {
                const on = row.who.includes(p.id);
                return (
                  <Selector
                    key={p.id}
                    size="md"
                    className={chip}
                    selected={on}
                    ariaLabel={p.id === meId ? undefined : p.name}
                    onClick={() => onChange(row.id, { who: on ? row.who.filter((x) => x !== p.id) : [...row.who, p.id] })}
                  >
                    {p.id === meId ? t('You') : shortName(p)}
                  </Selector>
                );
              })}
            </div>
          </div>
        )}
        <div id={`${baseId}-${row.id}-when`} className="flex flex-col gap-2" role="group" aria-label={t('When')}>
          <span className="bw-label-xs text-muted-foreground" aria-hidden>{t('When')}</span>
          <div className="flex flex-wrap gap-2">
            {offered.map((n) => (
              <Selector key={n} size="md" className={chip} selected={isWhen(n)} onClick={(e) => setWhen(n, e)}>
                {offsetLabel(n)}
              </Selector>
            ))}
            {!day && own && row.offset != null && (
              <Selector size="md" className={chip} selected onClick={(e) => { stay(e); onChange(row.id, { due: { date: null } }); }}>
                {offsetLabel(row.offset)}
              </Selector>
            )}
            {day && (
              <DatePicker
                value={due && own ? due : ''}
                placeholder={t('Pick a day')}
                showShortcuts={false}
                onChange={(date) => date && onChange(row.id, { due: { date } })}
                trigger={
                  <button
                    type="button"
                    className={cn(
                      'relative inline-flex items-center gap-1.5 h-9 px-4 rounded-full bw-label-sm whitespace-nowrap max-w-full min-w-0 cursor-pointer after:absolute after:inset-x-0 after:-inset-y-1 after:content-[""]',
                      due && own ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/25 text-foreground',
                    )}
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span className="truncate min-w-0">{due && own ? longDay(due) : t('Pick a day')}</span>
                  </button>
                }
              />
            )}
            {day && due && own && (
              <Selector
                size="md"
                action
                className={chip}
                selected={false}
                onClick={(e) => {
                  stay(e);
                  onChange(row.id, { due: { date: null } });
                }}
              >
                {t('No date')}
              </Selector>
            )}
          </div>
        </div>
        {!fresh && (
          <div className="flex items-center gap-2">
            <Selector size="md" className={chip} selected={!!row.required} onClick={() => onChange(row.id, { required: !row.required })}>
              {t('Required')}
            </Selector>
            <span className="flex-1" />
            <IconButton label={t('Remove {title}', { title: row.title })} variant="ghost" size="sm" className="-mr-3" icon={<Trash2 />} onClick={() => remove(row, index)} />
          </div>
        )}
      </div>
    );
  };

  const typed = text.trim();
  return (
    <div className="flex flex-col gap-3" ref={root} data-todos>
      <p className="sr-only" role="status" aria-live="polite">{said}</p>
      <div className={cn('flex flex-col', bare ? '' : 'rounded-[24px] bg-card px-4 py-1')}>
        {rows.length === 0 && hint && <p className="bw-body-sm text-muted-foreground pt-3">{hint}</p>}
        {rows.length > 0 &&
          (onMove && editable ? (
            <SortableSongList
              songs={rows.map((row) => ({ ...row, uid: row.id }))}
              canReorder
              label={t('To-dos')}
              rowClassName="rounded-none pl-0 border-b border-border last:border-b-0"
              instructions={t('Long-press a to-do and drag it to change the order. With a keyboard, focus the grip and use the up and down arrow keys.')}
              onMove={onMove}
              renderRow={(row) => main(row)}
              rowAction={(row) => arrow(row)}
              rowExtra={(row, index) => panel(row, index)}
            />
          ) : (
            <ul aria-label={t('To-dos')} className="flex flex-col">
              {rows.map((row, i) => (
                <li key={row.id} {...spot('todo', row.id)} data-spot-around="" className={cn('flex flex-col', i > 0 && 'border-t border-border')}>
                  <div className="flex items-center gap-1">
                    {main(row)}
                    {arrow(row)}
                  </div>
                  {problem(row)}
                  {panel(row, i)}
                </li>
              ))}
            </ul>
          ))}
        {editable && (
          <div ref={line} data-keep-keyboard className={cn('py-3 scroll-mt-[calc(116px+env(safe-area-inset-top))]', laptop ? 'scroll-mb-[176px]' : 'scroll-mb-[120px]', NO_BAR, rows.length > 0 && 'border-t border-border')}>
            <PillField
              ref={field}
              label={t('Add a to-do')}
              hideLabel
              value={text}
              onChange={(e) => onText(e.target.value)}
              placeholder={t('Add a to-do')}
              enterKeyHint="done"
              autoComplete="off"
              onKeyDown={(e) => {
                // Who and when are open above, the cursor stays here: Escape closes them.
                if (e.key === 'Escape' && fresh && open) {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(null);
                  return;
                }
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (typed) add([typed]);
              }}
              onPaste={(e) => {
                const lines = pastedTodos(e.clipboardData.getData('text'));
                if (lines.length < 2) return;
                e.preventDefault();
                add(typed ? [typed, ...lines] : lines);
              }}
              trailing={
                <button
                  type="button"
                  aria-label={t('Add')}
                  disabled={!typed}
                  // Keeps the keyboard up for the next one.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => typed && add([typed])}
                  className={cn(
                    'relative w-9 h-9 -mr-2 rounded-full flex items-center justify-center shrink-0 after:absolute after:-inset-1 after:content-[""]',
                    typed ? 'bg-accent text-accent-foreground' : 'text-muted-foreground',
                  )}
                >
                  <Plus className="w-[18px] h-[18px]" aria-hidden />
                </button>
              }
            />
          </div>
        )}
      </div>
      {editable && quick.length > 0 && (
        <div className="flex flex-col gap-2" role="group" aria-label={t('Quick add')}>
          <span className="bw-label-xs text-muted-foreground" aria-hidden>{t('Quick add')}</span>
          <div className="flex flex-wrap gap-2">
            {quick.map((words) => (
              <Selector
                key={words}
                size="md"
                className={chip}
                action
                selected={false}
                icon={<Plus className="w-3.5 h-3.5" />}
                onClick={(e) => {
                  write([words]);
                  backToField(e);
                }}
              >
                {words}
              </Selector>
            ))}
          </div>
        </div>
      )}
      {editable && onUseList && (rows.length === 0 || showLists ? (
        lists.length > 0 && (
          <div ref={listsBox} className="flex flex-col gap-2" role="group" aria-label={t('Or use a list')}>
            <span className="bw-label-xs text-muted-foreground" aria-hidden>{t('Or use a list')}</span>
            <div className="flex flex-wrap gap-2">
              {lists.map((l) => (
                <Selector
                  key={l.id}
                  size="md"
                  className={chip}
                  action
                  selected={false}
                  count={l.count}
                  icon={<Folder className="w-3.5 h-3.5" />}
                  onClick={(e) => {
                    setShowLists(false);
                    setOpen(null);
                    onUseList(l.id);
                    backToField(e);
                  }}
                >
                  {l.name}
                </Selector>
              ))}
            </div>
          </div>
        )
      ) : (
        <div className="flex flex-wrap gap-2">
          {lists.length > 0 && (
            <Selector size="md" className={chip} action selected={false} icon={<Folder className="w-3.5 h-3.5" />} onClick={() => setShowLists(true)}>{t('Use a list')}</Selector>
          )}
          {onSaveList && <Selector size="md" className={chip} action selected={false} icon={<Copy className="w-3.5 h-3.5" />} onClick={onSaveList}>{t('Save as a list')}</Selector>}
        </div>
      ))}
    </div>
  );
});
TodoEditor.displayName = 'TodoEditor';
