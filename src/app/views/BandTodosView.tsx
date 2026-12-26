/**
 * To-dos (2.0): mine first, then the band's. One tap ticks, with Undo; each says for which gig or
 * rehearsal and by when. The to-dos stay each gig's own: here they are read together, and "Add a to-do"
 * writes on the gig picked, with the same editor as its page. The band's ready lists are one tap away.
 */
import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, ChevronDown, ChevronRight, ListChecks, Loader2, Plus, LayoutTemplate } from '@/app/components/icons';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { BwSheet, Card, ScreenHeader } from '@/app/components/bw/Screen';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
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
import { intlLocale, useT } from '@/lib/i18n';

export interface TodoTarget {
  id: string;
  title: string;
  date: string;
  kind: 'gig' | 'rehearsal' | 'quote';
}

const MANY = 8;

const shortDay = (iso: string) => parseLocalDate(iso).toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' });
/** A date stays on one line: "Tue, Nov" with "17" alone under it reads badly. */
const whole = (date: string) => date.replace(/ /g, '\u00a0');

const Row: React.FC<{ todo: ShownTodo; who: string; today: string; onToggle: () => void; onOpen: () => void }> = ({ todo, who, today, onToggle, onOpen }) => {
  const t = useT();
  const due = todo.due_date;
  const days = due ? daysTo(due, today) : null;
  const dueText =
    due === null || days === null
      ? null
      : todo.is_completed
        ? null
        : days < 0
          ? t('Was due {date}', { date: shortDay(due) })
          : days === 0
            ? t('Due today')
            : days === 1
              ? t('Due tomorrow')
              : t('Due {date}', { date: shortDay(due) });
  const tone = todo.event.type === 'rehearsal' ? 'bg-accent-rehearsal' : 'bg-accent-gig';
  // The day first, as in every list: a long name is what gets cut.
  const gig = [todo.day ? whole(shortDay(todo.day)) : null, todo.event.title || t('Untitled')].filter(Boolean).join(' · ');
  const meta = [who || null, dueText].filter(Boolean).join(' · ');
  return (
    <li className="flex items-stretch" data-testid="band-todo">
      <button
        type="button"
        role="checkbox"
        aria-checked={todo.is_completed}
        aria-label={todo.title}
        onClick={onToggle}
        className="w-[60px] shrink-0 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <DotCheckbox checked={todo.is_completed} activeColor="var(--surface-inverse)" inactiveColor="var(--muted-fg)" />
      </button>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${todo.title}. ${[meta, gig].filter(Boolean).join('. ')}. ${t('Open')}`}
        className="flex-1 min-w-0 min-h-[72px] flex items-center gap-3 py-3 pr-4 text-left cursor-pointer transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
        <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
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
}> = ({ onBack, bandId, userId, canEdit, askWho, people, targets, onOpenEvent, onNewEvent, onOpenLists }) => {
  const t = useT();
  const { todos, savedAt, failed, reload, setDone } = useBandTodos(bandId);
  const today = todayLocal();
  const groups = useMemo(() => (todos ? groupTodos(todos, userId, today) : null), [todos, userId, today]);
  const [showDone, setShowDone] = useState(false);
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

  const row = (todo: ShownTodo, mine: boolean) => {
    const others = todo.assignee_ids.filter((id) => id !== userId);
    const names = taskPeopleNames(mine ? others : todo.assignee_ids, people, { id: userId, label: t('You') });
    const who = mine ? (names ? t('You and {names}', { names }) : '') : names || t('Nobody yet');
    return <Row key={todo.id} todo={todo} who={who} today={today} onToggle={() => void tick(todo)} onOpen={() => onOpenEvent(todo.event_id, todo.day, todo.id)} />;
  };

  const open = groups ? groups.mine.length + groups.band.length : 0;
  const nothing = groups && open === 0;
  const add = canEdit && targets.length > 0;
  const laptop = useLaptopPose();
  const first = groups?.mine[0] ?? groups?.band[0];

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      data-testid="band-todos"
    >
      <ScreenHeader
        sticky
        collapseTitle={t('To-dos')}
        onBack={onBack}
        overline={groups ? (open === 0 ? t('Nothing open') : t('{count} open', { count: open })) : t('For each gig and rehearsal')}
        title={t('To-dos')}
        actions={<AcademyHelpButton article="todo-and-task-templates" />}
        className="max-w-2xl mx-auto w-full"
      >
        {/* iPhone Duo as a laptop: the first to-do large on the Display; its row, to tick, is on the Deck. */}
        {laptop && first && (
          <div className="bw-hub-fold flex flex-col gap-2" aria-hidden data-testid="first-todo">
            <span className="bw-label-sm text-muted-foreground">{groups?.mine.length ? t('Yours', { context: 'todos' }) : t('The rest of the band')}</span>
            <span className="bw-display-lg [overflow-wrap:anywhere]">{first.title}</span>
            <span className="bw-label-sm text-muted-foreground">
              {[first.event.title || t('Untitled'), first.day ? whole(shortDay(first.day)) : null].filter(Boolean).join(' · ')}
            </span>
          </div>
        )}
      </ScreenHeader>
      <div className="flex-1 flex flex-col gap-8 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: add ? 0 : 'calc(max(var(--safe-bottom), var(--bw-hub-end-clear, 0px)) + 40px)' }}>
        <SavedCopyLine savedAt={savedAt} />
        {!groups ? (
          failed ? (
            <LoadFailed message={t('Couldn’t load the to-dos')} onRetry={() => void reload()} />
          ) : (
            <div className="flex items-center justify-center py-20" role="status" aria-label={t('Loading…')}>
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          )
        ) : (
          <>
            {nothing ? (
              <Card className="items-center text-center py-10 gap-4">
                <ListChecks className="w-10 h-10 text-muted-foreground" />
                <div className="flex flex-col gap-1">
                  <h2 className="bw-h3">{groups.done.length > 0 ? t('All done') : t('Nothing to do yet')}</h2>
                  <p className="bw-body-sm text-muted-foreground max-w-xs">
                    {!canEdit
                      ? t('What the band has to do for each gig shows here. The admins write it: {ask}.', { ask: askWho.charAt(0).toLowerCase() + askWho.slice(1) })
                      : targets.length > 0
                        ? t('Write what a gig still needs, who does it and by when. Everyone sees theirs first.')
                        : t('To-dos belong to a gig or a rehearsal. Add the first one, then write what it needs.')}
                  </p>
                </div>
                {canEdit && targets.length === 0 && onNewEvent && (
                  <PillButton size="md" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={onNewEvent}>
                    {t('New gig or rehearsal')}
                  </PillButton>
                )}
              </Card>
            ) : (
              <>
                <section className="flex flex-col gap-3" aria-label={t('Yours', { context: 'todos' })}>
                  <HomeLabel meta={groups.mine.length > 0 ? String(groups.mine.length) : undefined}>
                    {t('Yours', { context: 'todos' })}
                  </HomeLabel>
                  {groups.mine.length > 0 ? (
                    <Rows list={groups.mine}>{(x) => row(x, true)}</Rows>
                  ) : (
                    <p className="rounded-[24px] bg-card px-4 py-5 bw-body-md text-muted-foreground">{t('Nothing for you right now.')}</p>
                  )}
                </section>
                {groups.band.length > 0 && (
                  <section className="flex flex-col gap-3" aria-label={t('The rest of the band')}>
                    <HomeLabel meta={String(groups.band.length)}>{t('The rest of the band')}</HomeLabel>
                    <Rows list={groups.band}>{(x) => row(x, false)}</Rows>
                  </section>
                )}
              </>
            )}
            {groups.done.length > 0 && (
              <section className="flex flex-col gap-3" aria-label={t('Done')}>
                <button
                  type="button"
                  aria-expanded={showDone}
                  onClick={() => setShowDone((v) => !v)}
                  className="min-h-11 flex items-center gap-2 text-left bw-label-md text-foreground"
                >
                  <span className="flex-1">{t('Done')}</span>
                  <span className="bw-label-sm text-muted-foreground">{groups.done.length}</span>
                  <ChevronDown aria-hidden className={cn('w-5 h-5 transition-transform motion-reduce:transition-none', showDone && 'rotate-180')} />
                </button>
                {showDone && <Rows list={groups.done}>{(x) => row(x, !!userId && x.assignee_ids.includes(userId))}</Rows>}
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
        {add && groups && (
          <div className="bw-sticky-cta sticky bottom-0 mt-auto -mx-4 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            <PillButton icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={() => setAdding(true)}>
              {t('Add a to-do')}
            </PillButton>
          </div>
        )}
      </div>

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
                  <Selector key={x.id} size="md" selected={x.id === target.id} onClick={() => setTargetId(x.id)}>
                    {[x.title, x.date ? shortDay(x.date) : null].filter(Boolean).join(' · ')}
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
    </motion.div>
  );
};

export default BandTodosView;
