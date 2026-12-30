/**
 * To-dos (2.0): mine first, then the band's. One tap ticks, with Undo; each says for which gig or
 * rehearsal and by when. The to-dos stay each gig's own: here they are read together, and "Add a to-do"
 * writes on the gig picked, with the same editor as its page. The band's ready lists are one tap away.
 */
import type { TodoTarget } from '@/lib/todoTargets';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Calendar, Check, ChevronDown, ChevronRight, Clock, Pencil, Plus, LayoutTemplate, User } from '@/app/components/icons';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { BwSheet, IconButton, ScreenHeader } from '@/app/components/bw/Screen';
import { BigDate } from '@/app/components/strong/BigDate';
import { FactRow, FactRows } from '@/app/components/bw/FactRows';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { cn } from '@/app/components/ui/utils';
import { HomeLabel, LIST_TITLE } from '@/app/components/home/HomeLabel';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { GigTodos } from '@/app/components/tasks/GigTodos';
import { taskPeopleNames, type TaskPerson } from '@/app/components/tasks/people';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { useBandTodos } from '@/lib/services/bandTodos';
import { useGigTodos } from '@/lib/services/gigTodos';
import { daysTo, groupTodos, type ShownTodo } from '@/lib/bandTodoList';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { userMessage } from '@/lib/userError';
import { isRefusal } from '@/lib/saveAction';
import { haptic } from '@/lib/haptics';
import { parseLocalDate, todayLocal } from '@/lib/dates';
import { dateName, useT } from '@/lib/i18n';
import { NoteText } from '@/app/components/ui/Accidentals';
import { InPageAction, PageAction } from '@/app/components/bw/PageAction';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { BesidePane } from '@/app/components/bw/BesidePane';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { useHubInFront, useHubWaits, usePickBeside, useRestingId, useRestingTouch } from '@/lib/restingPane';
import { BottomAction } from '@/app/components/bw/BottomAction';

const MANY = 8;

const shortDay = (iso: string) => dateName(parseLocalDate(iso), { weekday: 'short', month: 'short', day: 'numeric' });
/** A date stays on one line: "Tue, Nov" with "17" alone under it reads badly. */
const whole = (date: string) => date.replace(/ /g, '\u00a0');

/** When it is due, in words; nothing once it is done or has no day. */
const dueWords = (todo: ShownTodo, today: string, t: ReturnType<typeof useT>): string | null => {
  const due = todo.due_date;
  if (!due || todo.is_completed) return null;
  const days = daysTo(due, today);
  return days < 0 ? t('Was due {date}', { date: shortDay(due) }) : days === 0 ? t('Due today') : days === 1 ? t('Due tomorrow') : t('Due {date}', { date: shortDay(due) });
};

/**
 * The page of one to-do, beside the list or over it: the day it is due, what it is for, who and by when, and the one
 * tap that does it. Its words, who and when are changed on the gig's page, by the admins: for the others they are facts.
 */
const TodoPane: React.FC<{ /** Taken off the band's list since it was opened: it says so, with nothing to press. */ removed?: boolean; todo: ShownTodo; who: string; today: string; canEdit: boolean; onToggle: () => void; onOpen: () => void; onClose?: () => void; waits: boolean }> = ({ todo, who, today, canEdit: mayEdit, onToggle, onOpen, onClose, waits, removed = false }) => {
  const t = useT();
  const off = removed || ['cancelled', 'canceled'].includes(String(todo.event.status || '').toLowerCase());
  const canEdit = mayEdit && !off;
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const due = todo.due_date;
  const days = due ? daysTo(due, today) : null;
  const gig = [todo.event.title || t('Untitled'), todo.day ? shortDay(todo.day) : null].filter(Boolean).join(' · ');
  const calledOff = ['cancelled', 'canceled'].includes(String(todo.event.status || '').toLowerCase());
  const facts = removed ? t('This to-do was removed.') : calledOff ? t('Canceled') : [todo.required ? t('Required') : null, todo.is_completed ? t('Done', { context: 'todo' }) : dueWords(todo, today, t)].filter(Boolean).join(' · ');
  const change = canEdit ? onOpen : undefined;
  return (
    <BesidePane
      label={todo.title}
      head={
        <PaneHead
          title={todo.title}
          facts={facts || undefined}
          leading={due ? <BigDate date={due} size={56} plain /> : undefined}
          stacks
          actions={canEdit && <IconButton label={t('Edit')} icon={<Pencil />} onClick={onOpen} />}
        />
      }
      foot={setFoot}
      testId="todo-pane"
      onClose={onClose}
      waits={waits}
    >
      <FactRows>
        {/* The gig is there to open for everyone. */}
        <FactRow icon={<Calendar />} label={t('For')} value={gig} onClick={onOpen} />
        <FactRow icon={<User />} label={t('Who')} value={who || t('You')} onClick={change} />
        <FactRow icon={<Clock />} label={t('Due')} value={!due ? t('No date') : days === 0 ? t('Today') : days === 1 ? t('Tomorrow') : shortDay(due)} onClick={change} />
      </FactRows>
      {todo.waiting && <p className="bw-label-sm text-muted-foreground">{t('Waiting for connection')}</p>}
      {!off && (
        <InPageAction slot={foot}>
          <PillButton size="main" variant={todo.is_completed ? 'outline' : 'primary'} icon={todo.is_completed ? undefined : <Check />} onClick={onToggle}>
            {todo.is_completed ? t('Open again') : t('Mark as done')}
          </PillButton>
        </InPageAction>
      )}
    </BesidePane>
  );
};

const Row: React.FC<{ todo: ShownTodo; who: string; today: string; onToggle: () => void; onOpen: () => void; /** It is the one beside the list. */ lit?: boolean; }> = ({ todo, who, today, onToggle, onOpen, lit = false }) => {
  const t = useT();
  const dueText = dueWords(todo, today, t);
  const tone = todo.event.type === 'rehearsal' ? 'bg-accent-rehearsal' : 'bg-accent-gig';
  // The day first, as in every list: a long name is what gets cut.
  const gig = [todo.day ? whole(shortDay(todo.day)) : null, todo.event.title || t('Untitled')].filter(Boolean).join(' · ');
  const meta = [who || null, dueText].filter(Boolean).join(' · ');
  return (
    // At large text the words may take the whole row, under the box: they keep its padding then.
    <li className={cn('flex items-stretch', lit && 'bw-row-open')} data-testid="band-todo">
      <button
        type="button"
        role="checkbox"
        aria-checked={todo.is_completed}
        aria-label={todo.title}
        onClick={onToggle}
        className="w-[60px] shrink-0 flex items-center justify-center [[data-wrap-row]>&]:min-h-14 [[data-wrap-row]>&]:pt-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <DotCheckbox checked={todo.is_completed} activeColor={lit ? 'var(--fg)' : 'var(--surface-inverse)'} inactiveColor="var(--muted-fg)" />
      </button>
      <button
        type="button"
        onClick={onOpen}
        data-hub-row=""
        aria-current={lit ? 'true' : undefined}
        aria-label={`${todo.title}. ${[meta, gig].filter(Boolean).join('. ')}. ${t('Open')}`}
        className="flex-1 min-w-0 min-h-[72px] flex items-center gap-3 py-3 pr-4 [[data-wrap-row]>&]:pl-4 text-left cursor-pointer transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className={cn(LIST_TITLE, todo.is_completed && 'text-muted-foreground line-through')}>{todo.title}</span>
          {meta && (
            <span className={cn('flex items-baseline gap-2 bw-label-sm', todo.late ? 'text-foreground' : 'text-muted-foreground')}>
              {todo.late && <AlertCircle aria-hidden data-attention className="w-4 h-4 shrink-0 -my-0.5 translate-y-[3px]" />}
              <span className="min-w-0">{meta}</span>
            </span>
          )}
          <span className="flex items-baseline gap-2 bw-label-sm text-muted-foreground">
            <span aria-hidden className={cn('w-2 h-2 rounded-full shrink-0', tone)} />
            <span className="min-w-0 [overflow-wrap:anywhere] line-clamp-2">{gig}</span>
          </span>
          {todo.waiting && <span className="bw-label-xs text-muted-foreground">{t('Waiting for connection')}</span>}
        </span>
        {/* Lit, it has no mark: a check there would read as done. */}
        {lit ? <span className="w-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
      </button>
    </li>
  );
};

const Rows: React.FC<{ list: ShownTodo[]; children: (todo: ShownTodo) => React.ReactNode }> = ({ list, children }) => {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all || list.length <= MANY + 2 ? list : list.slice(0, MANY);
  return (
    <>
      <ul className="flex flex-col rounded-[24px] overflow-hidden bg-card divide-y divide-border">{shown.map(children)}</ul>
      {shown.length < list.length && (
        <PillButton size="md" variant="outline" fullWidth={false} className="self-start" onClick={() => setAll(true)}>
          {t('Show {n} more', { n: list.length - shown.length })}
        </PillButton>
      )}
    </>
  );
};

/** The to-dos of the gig picked, written with the editor of its page: saved as they are typed. */
const AddOn: React.FC<{ target: TodoTarget; bandId: string; userId?: string; people: TaskPerson[] }> = ({ target, bandId, userId, people }) => {
  const todos = useGigTodos(target.id, { date: target.date || null, title: target.title });
  return <GigTodos todos={todos} people={people} event={{ eventId: target.id, bandId, date: target.date || null, title: target.title }} meId={userId} canEdit activeColor="var(--surface-inverse)" askAdd={1} />;
};

export const BandTodosView: React.FC<{
  onBack: () => void;
  bandId: string;
  /** Said over the page's name, as on every page of the band. */
  bandName?: string;
  userId?: string;
  canEdit: boolean;
  /** Who can add, for the ones who can't ("Ask Leo M."). */
  askWho: string;
  people: TaskPerson[];
  /** The coming gigs and rehearsals to write on, the soonest first. */
  targets: TodoTarget[];
  /** The gig or rehearsal, at its to-dos. */
  onOpenEvent: (eventId: string, date: string | null, todoId: string) => void;
  /** No gig yet: the first one is what is missing. */
  onNewEvent?: () => void;
  onOpenLists: () => void;
}> = ({ onBack, bandId, bandName, userId, canEdit, askWho, people, targets, onOpenEvent, onNewEvent, onOpenLists }) => {
  const t = useT();
  const { todos, savedAt, failed, reload, setDone } = useBandTodos(bandId);
  const today = todayLocal();
  const groups = useMemo(() => (todos ? groupTodos(todos, userId, today) : null), [todos, userId, today]);
  const [showDone, setShowDone] = useState(false);
  useLeftOpen('todos', 'done', showDone, setShowDone, { inList: true });
  const [adding, setAdding] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [moreTargets, setMoreTargets] = useState(false);
  const target = targets.find((x) => x.id === targetId) ?? targets[0] ?? null;

  // Anyone in the band can tick: a refusal is never "Only band admins can do this".
  const why = (error: unknown) => (isRefusal(error) ? t('Not saved. You can’t change this anymore: ask a band admin.') : userMessage(error, t('Not saved')));
  const tick = async (todo: ShownTodo) => {
    const done = !todo.is_completed;
    haptic.confirm();
    const undo = showAppToast(done ? t('Done: “{title}”', { title: todo.title }) : t('Open again: “{title}”', { title: todo.title }), 'success', {
      label: t('Undo'),
      onClick: async () => {
        const error = await setDone({ ...todo, is_completed: done }, !done);
        if (error) showAppToast(why(error), 'error');
      },
    });
    const error = await setDone(todo, done);
    if (error) {
      dismissAppToast(undo);
      showAppToast(why(error), 'error', isRefusal(error) ? undefined : { label: t('Try again'), onClick: () => tick(todo) });
    }
  };

  // Two columns (tablet on its side, computer, the open Duo): a to-do is always beside the list. Elsewhere its page
  // goes over the list: from the shared shell on an upright tablet, full screen on a phone.
  const shell = useHubShell();
  const beside = shell === 'rail' || shell === 'book';
  const waits = useHubWaits('todos');
  const inFront = useHubInFront();
  const pickBeside = usePickBeside();
  const [picked, setPicked] = useState<string | null>(null);
  // The one on the page stays there once done (the list folds it away: "Open again" is there), and also once
  // somebody took it off the list: another never takes its place, with the same button, by itself.
  const all = groups ? [...groups.mine, ...groups.band, ...groups.done] : [];
  const seen = useRef<{ band: string; todo: ShownTodo } | null>(null);
  const was = seen.current?.band === bandId ? seen.current.todo : null;
  // Off the list: taken off the band's to-dos, or its gig called off or gone by. Only the first is "removed".
  const off = !!groups && !!was && !all.some((x) => x.id === was.id);
  const still = off ? todos?.find((x) => x.id === was!.id) : undefined;
  const removed = off && !still;
  const kept = off ? [...all, still ? { ...was!, ...still } : was!] : all;
  const resting = useRestingId({ on: beside, open: picked, ids: kept.map((x) => x.id), first: (groups?.mine[0] ?? groups?.band[0])?.id, scope: bandId });
  useRestingTouch(!!resting, () => setPicked(resting));
  useLeftOpen('todos', 'picked', picked, setPicked, { scope: bandId, ready: !!todos, inList: true });
  const current = beside && inFront ? undefined : kept.find((x) => x.id === (resting ?? picked));
  if (current) seen.current = { band: bandId, todo: current };
  else if (!beside && !picked) seen.current = null;
  /** A second tap at once on the page's button would undo the first. */
  const tickedAt = useRef(new Map<string, number>());
  const litId = beside ? current?.id : undefined;

  const whoDoes = (todo: ShownTodo) => {
    const mine = !!userId && todo.assignee_ids.includes(userId);
    const others = todo.assignee_ids.filter((id) => id !== userId);
    const names = taskPeopleNames(mine ? others : todo.assignee_ids, people, { id: userId, label: t('You') });
    return { mine, who: mine ? (names ? t('You and {names}', { names }) : '') : names || t('Nobody yet') };
  };
  const openGig = (todo: ShownTodo) => onOpenEvent(todo.event_id, todo.day, todo.id);
  const row = (todo: ShownTodo) => (
    <Row
      key={todo.id}
      todo={todo}
      who={whoDoes(todo).who}
      today={today}
      lit={todo.id === litId}
      onToggle={() => void tick(todo)}
      onOpen={beside ? () => pickBeside(() => setPicked(todo.id)) : () => setPicked(todo.id)}
    />
  );

  const open = groups ? groups.mine.length + groups.band.length : 0;
  const nothing = groups && open === 0;
  const add = canEdit && targets.length > 0;
  const firstEvent = !!nothing && canEdit && targets.length === 0 && !!onNewEvent;
  const laptop = useLaptopPose();
  const first = groups?.mine[0] ?? groups?.band[0];

  const openCount = groups && open > 0 ? t('{count} open', { count: open }) : undefined;
  const help = <AcademyHelpButton article="todo-and-task-templates" />;
  const addButton = (variant: 'primary' | 'outline') => (
    <PillButton variant={variant} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={() => setAdding(true)}>
      {t('Add to-do')}
    </PillButton>
  );
  /** Why there is nothing, and how it starts: in the list and, with two columns, beside it. */
  const emptyTitle = groups && groups.done.length > 0 ? t('All done') : t('Nothing to do yet');
  const emptyLine = !canEdit
    ? t('What the band has to do for each gig shows here. The admins write it: {ask}.', { ask: askWho.charAt(0).toLowerCase() + askWho.slice(1) })
    : targets.length > 0
      ? t('Write what a gig still needs, who does it and by when. Everyone sees theirs first.')
      : t('To-dos belong to a gig or a rehearsal. Add the first one, then write what it needs.');
  /** Nothing to open beside the list: the right column says what the list says (bw/StartPage.tsx). */
  const start = !groups
    ? failed
      ? { failed: { message: t('Couldn’t load the to-dos'), onRetry: () => void reload() } }
      : undefined
    : nothing
      ? { empty: true, title: emptyTitle, line: emptyLine }
      : undefined;
  const newEvent = <BottomAction words={t('Create')} about={t('New gig or rehearsal')} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={onNewEvent} />;
  const list = (
    <>
    <SavedCopyLine savedAt={savedAt} />
    {!groups ? (
      failed ? (
        <LoadFailed message={t('Couldn’t load the to-dos')} onRetry={() => void reload()} />
      ) : (
        <SkeletonRows lead="box" />
      )
    ) : (
      <>
        {nothing ? (
          <EmptyState title={emptyTitle}>{emptyLine}</EmptyState>
        ) : (
          <>
            <section className="flex flex-col gap-3" aria-label={t('Yours', { context: 'todos' })}>
              <HomeLabel meta={groups.mine.length > 0 ? String(groups.mine.length) : undefined}>
                {t('Yours', { context: 'todos' })}
              </HomeLabel>
              {groups.mine.length > 0 ? (
                <Rows list={groups.mine}>{row}</Rows>
              ) : (
                <EmptyState>{t('Nothing for you right now.')}</EmptyState>
              )}
            </section>
            {groups.band.length > 0 && (
              <section className="flex flex-col gap-3" aria-label={t('The rest of the band')}>
                <HomeLabel meta={String(groups.band.length)}>{t('The rest of the band')}</HomeLabel>
                <Rows list={groups.band}>{row}</Rows>
              </section>
            )}
          </>
        )}
        {groups.done.length > 0 && (
          <section className="flex flex-col gap-3" aria-label={t('Done', { context: 'todos' })}>
            <button
              type="button"
              aria-expanded={showDone}
              onClick={() => setShowDone((v) => !v)}
              className="min-h-11 flex items-center gap-2 text-left bw-label-md text-foreground"
            >
              <span className="flex-1">{t('Done', { context: 'todos' })}</span>
              <span className="bw-label-sm text-muted-foreground">{groups.done.length}</span>
              <ChevronDown aria-hidden className={cn('w-5 h-5 transition-transform motion-reduce:transition-none', showDone && 'rotate-180')} />
            </button>
            {showDone && <Rows list={groups.done}>{row}</Rows>}
          </section>
        )}
        <HubGroup
          title={t('Ready lists')}
          note={canEdit ? undefined : t('Admins write the to-dos: {ask}. Anyone can tick them.', { ask: askWho.charAt(0).toLowerCase() + askWho.slice(1) })}
        >
          <HubRow icon={<LayoutTemplate />} title={t('To-do lists')} line={canEdit ? t('Write once, add to any gig') : t('What every gig of the band needs')} onClick={onOpenLists} />
        </HubGroup>
      </>
    )}
    </>
  );

  return (
    <>
      {shell ? (
        <HubLayout
          hub="todos"
          title={t('To-dos')}
          overline={bandName}
          context={openCount}
          onBack={onBack}
          actions={help}
          // The next step is on the page beside: adding one more is outlined there.
          primary={add && groups ? (variant) => addButton(current && beside ? 'outline' : variant) : firstEvent ? () => newEvent : undefined}
          detailOpen={!!current}
          waiting={!groups && !failed}
          start={start}
          onCloseDetail={() => setPicked(null)}
          data-testid="band-todos"
        >
          <div className="flex flex-col gap-8">{list}</div>
        </HubLayout>
      ) : (
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
        {...leftScroll('todos', 'list')}
        className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
        style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
        data-testid="band-todos"
      >
        <ScreenHeader
          sticky
          collapseTitle={t('To-dos')}
          onBack={onBack}
          overline={bandName}
          title={t('To-dos')}
          context={openCount}
          actions={help}
          className="max-w-2xl mx-auto w-full"
        >
          {/* iPhone Duo as a laptop: the first to-do large on the Display; its row, to tick, is on the Deck. */}
          {laptop && first && (
            <div className="bw-hub-fold flex flex-col gap-2" aria-hidden data-testid="first-todo">
              <span className="bw-label-sm text-muted-foreground">{groups?.mine.length ? t('Yours', { context: 'todos' }) : t('The rest of the band')}</span>
              <span className="bw-display-lg [overflow-wrap:anywhere]"><NoteText text={first.title} /></span>
              <span className="bw-label-sm text-muted-foreground">
                {[first.event.title || t('Untitled'), first.day ? whole(shortDay(first.day)) : null].filter(Boolean).join(' · ')}
              </span>
            </div>
          )}
        </ScreenHeader>
        <div className="flex-1 flex flex-col gap-8 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: add || firstEvent ? 0 : 'calc(max(var(--safe-bottom), var(--bw-hub-end-clear, 0px)) + 40px)' }}>
          {list}
          {add && groups && <PageAction>{addButton('primary')}</PageAction>}
          {/* A to-do belongs to a gig or a rehearsal: with none, that comes first. */}
          {firstEvent && <PageAction>{newEvent}</PageAction>}
        </div>
      </motion.div>
      )}
      {current && <TodoPane key={current.id} todo={current} who={whoDoes(current).who} today={today} canEdit={canEdit} removed={removed && current.id === was?.id} onToggle={() => { if (Date.now() - (tickedAt.current.get(current.id) ?? 0) < 700) return; tickedAt.current.set(current.id, Date.now()); void tick(current); }} onOpen={() => openGig(current)} onClose={beside ? undefined : () => setPicked(null)} waits={!beside && waits} />}

      <BwSheet
        open={adding && !!target}
        onClose={() => {
          setAdding(false);
          setMoreTargets(false);
          void reload();
        }}
        portal
        zIndex={110}
        tone="light"
        overline={t('Add a to-do')}
        title={target?.title ?? ''}
        footer={
          <PillButton variant="dark" onClick={() => { setAdding(false); setMoreTargets(false); void reload(); }}>
            {t('Done')}
          </PillButton>
        }
      >
        {target && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2" role="group" aria-label={t('For which one')}>
              <span aria-hidden className="bw-label-sm text-muted-foreground">{t('For which one')}</span>
              <div className="flex flex-wrap gap-2">
                {(moreTargets ? targets : targets.slice(0, 3)).map((x) => (
                  <Selector key={x.id} size="md" selected={x.id === target.id} end={x.date ? shortDay(x.date) : null} onClick={() => setTargetId(x.id)}>
                    {x.title}
                  </Selector>
                ))}
                {!moreTargets && targets.length > 3 && (
                  <Selector size="md" selected={false} action onClick={() => setMoreTargets(true)}>
                    {t('{count} more', { count: targets.length - 3 })}
                  </Selector>
                )}
              </div>
            </div>
            {/* Its own to-dos, there to see before writing one twice. */}
            <AddOn key={target.id} target={target} bandId={bandId} userId={userId} people={people} />
          </div>
        )}
      </BwSheet>
    </>
  );
};

export default BandTodosView;
