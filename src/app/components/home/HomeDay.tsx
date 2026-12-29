import React from 'react';
import { Wallet, Calendar, Check, ChevronRight, ListMusic, UserCheck, UserPlus, X, XCircle } from '@/app/components/icons';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { cn } from '@/app/components/ui/utils';
import { useT, dateName, intlLocale } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { money } from '@/lib/currency';
import { personInitials } from '@/lib/personName';
import { leftOutCount, lineupPlaces, placesIn, type ReadinessKey } from '@/lib/readiness';
import type { SpotFocus } from '@/lib/spotlight';
import type { Change, ChangeKind, ChangesAbove } from '@/lib/whatChanged';
import { FIND_SUB } from '@/app/components/event/EventSpots';
import { readinessItemLabel } from '@/app/components/event/ReadinessSection';
import { coverOf, withCovers, type CoveredBy } from '@/lib/covers';
import { hasLeft, leftLine, leftWord } from '@/lib/lineupAbsent';
import { shortNight } from '@/lib/oneNight';
import { useGigReadinessState, type GigReadinessState, type ReadinessGig } from '@/app/hooks/useGigReadiness';
import { nextStepOf, stepCopy, type GetStartedStep } from './GetStarted';
import { HomeLabel, ROW_TITLE } from './HomeLabel';
import { clockLabel } from './homeFormat';

/**
 * Home on two panes: the band's day on the right side, until a detail opens
 * over it. The next date, who is in and what is missing, what changed, the
 * numbers. HomeView works everything out and draws it here (a portal), so
 * both sides say the same thing from the same data.
 */

const LIST = 'rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border';

const Row: React.FC<{
  icon: React.ReactNode;
  title: string;
  line?: string;
  onOpen?: () => void;
  /** Its next step, as a button of its own; under the words when there is no room beside them. */
  action?: { label: string; name: string; onClick: () => void };
}> = ({ icon, title, line, onOpen, action }) => {
  const Tag = onOpen ? 'button' : 'div';
  return (
    <li className={cn(action && 'flex flex-wrap items-center')}>
      <Tag
        {...(onOpen ? { type: 'button' as const, onClick: onOpen } : {})}
        className={cn(
          'min-h-[64px] flex items-center gap-3 px-4 py-3 text-left',
          action ? 'flex-[1_1_calc(11rem*var(--bw-text-scale,1))] min-w-0' : 'w-full',
          onOpen && 'transition-transform active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-foreground',
        )}
      >
        <span aria-hidden className="w-9 h-9 shrink-0 rounded-full bg-background/60 dark:bg-black/25 flex items-center justify-center text-[11px] font-semibold">{icon}</span>
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="bw-body-md font-medium [overflow-wrap:break-word]">{title}</span>
          {line && <span className="bw-body-sm text-muted-foreground [overflow-wrap:break-word]">{line}</span>}
        </span>
        {onOpen && !action && <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />}
      </Tag>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          aria-label={action.name}
          className="shrink-0 min-h-11 ml-16 @min-[340px]:ml-0 mr-4 mb-3 @min-[340px]:mb-0 px-4 rounded-full border-[1.5px] border-foreground/40 bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          {action.label}
        </button>
      )}
    </li>
  );
};

export const Waiting: React.FC<{ label: string }> = ({ label }) => (
  <div role="status" aria-label={label} className="h-16 rounded-[24px] bg-card animate-pulse motion-reduce:animate-none" />
);

export interface DayPerson {
  name: string;
  userId?: string;
  status?: string;
  /** No longer in the band (lineupLeft). */
  left?: boolean;
  /** Who plays in their place, when they can't. */
  coveredBy?: CoveredBy | null;
}

/** Who has not said yes, by name; the ones who have, as a line. */
export const DayLineup: React.FC<{
  lineup: DayPerson[];
  me?: string;
  canFindSub: boolean;
  /** Undefined: read now. Else it is the copy from before: names, never "Everyone is in". */
  unread?: 'waiting' | 'failed';
  onRetry: () => void;
  onOpen: (focus: SpotFocus) => void;
}> = ({ lineup, me, canFindSub, unread, onRetry, onOpen }) => {
  const t = useT();
  const places = lineupPlaces(lineup);
  const is = (m: DayPerson, s: string) => (m.status || '').toLowerCase() === s;
  const going = lineup.filter((m) => is(m, 'confirmed'));
  const allIn = !unread && going.length === lineup.length;
  // First the places still empty, then who has not answered, then whom a sub plays for.
  const rank = (m: DayPerson) => (coverOf(m) ? 2 : is(m, 'declined') ? 0 : 1);
  const open = lineup.filter((m) => !is(m, 'confirmed')).sort((a, b) => rank(a) - rank(b));
  return (
    <section className="flex flex-col gap-3 min-w-0" data-testid="day-lineup">
      <HomeLabel as="h3" meta={lineup.length > 0 && !unread ? placesIn(t, places) : undefined}>{t('Lineup')}</HomeLabel>
      {/* Above the names: they are the last answers known, not today's. */}
      {unread === 'failed' && <LoadFailed compact message={lineup.length > 0 ? t('Couldn’t update. This is a saved copy.') : t('Couldn’t load the lineup')} noSignal={lineup.length > 0 ? t('Couldn’t update. This is a saved copy.') : t('Not loaded')} onRetry={onRetry} />}
      {(lineup.length > 0 || !unread) && <ul className={cn(LIST, '@container')}>
        {lineup.length === 0 && <Row icon={<UserPlus className="w-4 h-4" />} title={t('No musicians on the lineup yet')} onOpen={() => onOpen({ kind: 'lineup' })} />}
        {open.map((m, i) => {
          const sub = coverOf(m);
          return sub ? (
          // Their place is taken: who plays, and for whom.
          <Row
            key={m.userId ?? i}
            icon={personInitials({ full_name: sub.name })}
            title={sub.name}
            line={m.userId === me ? t('plays for you') : t('plays for {name}', { name: m.name })}
            onOpen={() => onOpen({ kind: 'lineup', id: m.userId })}
          />
          ) : (
          <Row
            key={m.userId ?? i}
            icon={personInitials({ full_name: m.name })}
            title={m.userId === me ? t('You') : m.name}
            line={is(m, 'declined') ? (hasLeft(m) ? leftWord(t) : t('Can’t be there')) : is(m, 'maybe') ? t('Maybe') : t('No answer yet')}
            onOpen={() => onOpen({ kind: 'lineup', id: m.userId })}
            action={canFindSub && is(m, 'declined') && m.userId ? {
              label: t('Find a sub', { context: 'button' }),
              name: `${t('Find a sub', { context: 'button' })}: ${m.userId === me ? t('You') : m.name}`,
              onClick: () => onOpen({ kind: 'lineup', id: m.userId, parts: [FIND_SUB] }),
            } : undefined}
          />
          );
        })}
        {going.length > 0 && (
          <Row
            icon={<Check className="w-4 h-4" />}
            title={allIn ? t('Everyone is in') : t('In: {names}', { names: going.map((m) => (m.userId === me ? t('You') : m.name)).join(', ') })}
            line={allIn ? going.map((m) => (m.userId === me ? t('You') : m.name)).join(', ') : undefined}
            onOpen={() => onOpen({ kind: 'lineup' })}
          />
        )}
      </ul>}
    </section>
  );
};

const SPOT: Partial<Record<ReadinessKey, SpotFocus>> = {
  time: { kind: 'details', parts: ['time'] },
  venue: { kind: 'details', parts: ['venue'] },
  setlist: { kind: 'setlist' },
  lyrics: { kind: 'setlist' },
  tasks: { kind: 'todo' },
};

/** The checks still to do; the lineup has its own list beside it. */
export const DayMissing: React.FC<{ state: GigReadinessState; onOpen: (focus: SpotFocus) => void }> = ({ state, onOpen }) => {
  const t = useT();
  const { readiness, failed, reread } = state;
  const todo = readiness?.items.filter((i) => !i.done && i.key !== 'lineup') ?? [];
  return (
    <section className="flex flex-col gap-3 min-w-0" data-testid="day-missing">
      <HomeLabel as="h3" meta={todo.length > 0 && !failed ? t('{count} to go', { count: todo.length }) : undefined}>{t('Still missing')}</HomeLabel>
      {!readiness && !failed && <Waiting label={t('Loading…')} />}
      {(todo.length > 0 || (readiness && !failed)) && (
        <ul className={LIST}>
          {todo.map((i) => (
            <Row key={i.key} icon={<span className="w-3 h-3 rounded-full border-2 border-current" />} title={readinessItemLabel(i, t)} onOpen={() => onOpen(SPOT[i.key] ?? { kind: 'readiness' })} />
          ))}
          {todo.length === 0 && (
            <Row
              icon={<Check className="w-4 h-4" />}
              title={t('Nothing else is missing')}
              line={readiness!.skipped.length > 0 ? leftOutCount(readiness!.skipped.length, t) : undefined}
              onOpen={() => onOpen({ kind: 'readiness' })}
            />
          )}
        </ul>
      )}
      {failed && <LoadFailed compact message={t('Couldn’t check everything for this gig')} noSignal={t('Not loaded')} onRetry={reread} />}
    </section>
  );
};

/** Who is in and what is missing, for the admins of the next date. */
export const DayNext: React.FC<{
  /** The gig's checks; a rehearsal has none. */
  gig: ReadinessGig | null;
  /** Undefined: nothing known yet. */
  lineup?: DayPerson[];
  /** Undefined: read now; else `lineup` is a copy from before, or not there. */
  unread?: 'waiting' | 'failed';
  onRetryLineup: () => void;
  me?: string;
  /** False while a page is open over the day: read again when it closes. */
  inView: boolean;
  onOpen: (focus: SpotFocus) => void;
}> = ({ gig, lineup, unread, onRetryLineup, me, inView, onOpen }) => {
  const t = useT();
  const state = useGigReadinessState(gig, lineup, true, !!gig && inView);
  const { reread } = state;
  const wasInView = React.useRef(inView);
  React.useEffect(() => {
    if (inView && !wasInView.current && gig) reread();
    wasInView.current = inView;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only as a page over it closes
  }, [inView]);
  // A rehearsal with no lineup of its own is for the whole band: nobody was asked by name.
  const people = lineup && (gig || lineup.length > 0) ? (state.covers ? withCovers(lineup, state.covers) : lineup) : null;
  if (!lineup) {
    return unread === 'failed' ? <LoadFailed compact message={t('Couldn’t load the lineup')} noSignal={t('Not loaded')} onRetry={onRetryLineup} /> : <Waiting label={t('Loading…')} />;
  }
  if (!people && !gig) return null;
  return (
    <div data-day-columns className="grid gap-6 items-start @min-[720px]:grid-cols-2">
      {people && <DayLineup lineup={people} me={me} canFindSub={!!gig} unread={unread} onRetry={onRetryLineup} onOpen={onOpen} />}
      {gig && <DayMissing state={state} onOpen={onOpen} />}
    </div>
  );
};

/** A member's own part in it: their answer, their fee, the songs to practice. */
export const DayMine: React.FC<{
  answer?: string;
  fee?: number;
  /** The gig's own; none: the band's. */
  feeCurrency?: string | null;
  practise?: number;
  /** Undefined: read. Their own row could not be read, or not yet. */
  unread?: 'waiting' | 'failed';
  onRetry: () => void;
  onAnswer: () => void;
  onFee?: () => void;
  onPractise?: () => void;
}> = ({ answer, fee, feeCurrency, practise, unread, onRetry, onAnswer, onFee, onPractise }) => {
  const t = useT();
  const said = (answer || '').toLowerCase();
  if (unread === 'waiting') return <Waiting label={t('Loading…')} />;
  const failed = unread === 'failed' && <LoadFailed compact message={t('Couldn’t load the lineup')} onRetry={onRetry} />;
  // A personal gig with no fee, a rehearsal nobody was asked to by name: nothing to say here.
  if (answer === undefined && !fee && !practise) return failed || null;
  return (
    <section className="flex flex-col gap-3 min-w-0" data-testid="day-mine">
      <HomeLabel as="h3">{t('For you')}</HomeLabel>
      <ul className={LIST}>
        {answer !== undefined && (
          <Row
            icon={said === 'confirmed' ? <Check className="w-4 h-4" /> : said === 'declined' ? <X className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
            title={said === 'confirmed' ? t('You\'re in') : said === 'declined' ? t('Can\'t make it') : said === 'maybe' ? t('Maybe') : t('No answer yet')}
            line={t('Your answer')}
            onOpen={onAnswer}
          />
        )}
        {!!fee && <Row icon={<Wallet className="w-4 h-4" />} title={money(fee, 'auto', feeCurrency)} line={t('Your fee')} onOpen={onFee} />}
        {!!practise && <Row icon={<ListMusic className="w-4 h-4" />} title={practise === 1 ? t('1 song') : t('{count} songs', { count: practise })} line={t('To practice')} onOpen={onPractise} />}
      </ul>
      {failed}
    </section>
  );
};

const CHANGE_ICON: Record<ChangeKind, React.ReactNode> = {
  moved: <Calendar className="w-4 h-4" />,
  out: <X className="w-4 h-4" />,
  in: <Check className="w-4 h-4" />,
  cancelled: <XCircle className="w-4 h-4" />,
  confirmed: <Check className="w-4 h-4" />,
  setlist: <ListMusic className="w-4 h-4" />,
  fee: <Wallet className="w-4 h-4" />,
  paid: <Wallet className="w-4 h-4" />,
  joined: <UserPlus className="w-4 h-4" />,
};

const ago = (iso: string, t: ReturnType<typeof useT>): string => {
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return t('now');
  if (mins < 60) return t('{count}m ago', { count: mins });
  return mins < 1440 ? t('{count}h ago', { count: Math.floor(mins / 60) }) : t('{count}d ago', { count: Math.floor(mins / 1440) });
};

/** What a line says, from the event as it is now. */
function changeWords(c: Change, t: ReturnType<typeof useT>): string {
  const name = c.name ?? '';
  switch (c.kind) {
    case 'moved': {
      const d = c.date ? parseLocalDate(c.date) : null;
      const when = [d && !isNaN(d.getTime()) ? dateName(d, { weekday: 'short', month: 'short', day: 'numeric' }) : '', clockLabel(c.time)].filter(Boolean).join(' · ');
      return t('Moved to {when}', { when: when || t('TBD') });
    }
    case 'out': return hasLeft(c) ? leftLine([name], t) : t('{name} can’t be there', { name });
    case 'in': return t('{name} is in', { name });
    case 'cancelled': return t('It’s canceled');
    case 'confirmed': return t('It’s confirmed');
    case 'setlist': return t('The setlist changed');
    case 'fee': return t('Your fee is {amount}', { amount: money(c.amount ?? 0, 'auto', c.currency) });
    case 'paid': return t('Your payout was sent');
    case 'joined': return t('{name} joined the band', { name });
  }
}

export interface DayChanges {
  /** Without what the page already says about the next date. */
  list: (above: ChangesAbove | null) => readonly Change[];
  /** The list could not be read and there is no copy of it. */
  unread: boolean;
  onOpen: (c: Change) => void;
  onRetry: () => void;
}

export const DayNews: React.FC<{ changes: DayChanges; above: ChangesAbove | null }> = ({ changes, above }) => {
  const t = useT();
  const list = changes.list(above);
  if (list.length === 0 && !changes.unread) return null;
  return (
    <section className="flex flex-col gap-3 min-w-0" data-testid="day-changes">
      <HomeLabel>{t('What changed')}</HomeLabel>
      {list.length > 0 ? (
        <ul className={LIST}>
          {list.map((c) => (
            <Row key={c.row.id} icon={CHANGE_ICON[c.kind]} title={changeWords(c, t)} line={[c.title, c.night && shortNight(c.night), ago(c.row.created_at, t)].filter(Boolean).join(' · ')} onOpen={() => changes.onOpen(c)} />
          ))}
        </ul>
      ) : (
        <LoadFailed compact message={t('Couldn’t load what changed')} noSignal={t('Not loaded')} onRetry={changes.onRetry} />
      )}
    </section>
  );
};

/** A band with nothing in it yet: the step to do now, from the Get started list on the left. `main` false: something waits for an answer first. */
export const DayFirstStep: React.FC<{ steps: GetStartedStep[]; main?: boolean }> = ({ steps, main = true }) => {
  const t = useT();
  const step = nextStepOf(steps);
  if (!step) return null;
  const at = steps.indexOf(step);
  const c = stepCopy(step, t);
  return (
    <section className="rounded-[32px] bg-card p-6 flex flex-col items-start gap-5" data-testid="day-first-step">
      {/* The step, not a count: how many are done is on the list beside it. */}
      <span className="bw-label-sm text-muted-foreground">{t('Step {step} of {total}', { step: at + 1, total: steps.length })}</span>
      <div className="flex flex-col gap-2">
        <h2 className={cn(ROW_TITLE, 'text-[32px]')}>{c.title}</h2>
        <p className="bw-body-md text-muted-foreground">{c.hint}</p>
      </div>
      <button type="button" onClick={step.onGo} className={cn('min-h-12 px-6 rounded-full bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform', main ? 'bg-accent text-accent-foreground' : 'border-[1.5px] border-foreground/40 text-foreground')}>
        {c.action}
      </button>
    </section>
  );
};
