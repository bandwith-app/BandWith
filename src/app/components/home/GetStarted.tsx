import React from 'react';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { listBandInvitations } from '@/lib/services/invitations';
import { INVITES_CHANGED } from '@/lib/inviteEvents';
import { SONG_SAVED } from '@/lib/songEdit';
import { HomeLabel, ROW_TITLE } from './HomeLabel';
import { useCardOpen } from '@/app/hooks/useCardOpen';

/**
 * Part U · Home empty state "new band" (Home A rev 2, ec): the admin of a band
 * with nothing in it yet gets three steps (songs, the band, a first date).
 * The next step's button is the lime one, the only one on the screen; done steps show a check.
 */

/** A count that something else on the page can change: up by one each time `event` says so. */
function useSaid(event: string): number {
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    const again = () => setN((x) => x + 1);
    window.addEventListener(event, again);
    return () => window.removeEventListener(event, again);
  }, [event]);
  return n;
}

/**
 * Songs in the band, counted without loading them (null while unknown). `covered`: a page is over Home,
 * where songs may be added; counted again when it goes.
 */
export function useBandSongCount(bandId: string | null | undefined, enabled: boolean, covered = false): number | null {
  const [count, setCount] = React.useState<number | null>(null);
  const saved = useSaid(SONG_SAVED);
  React.useEffect(() => {
    if (!bandId || !enabled) return;
    let alive = true;
    supabase
      .from('songs')
      .select('id', { count: 'exact', head: true })
      .eq('band_id', bandId)
      .then(({ count: n, error }: { count: number | null; error: unknown }) => {
        if (alive && !error) setCount(n ?? 0);
      });
    return () => {
      alive = false;
    };
  }, [bandId, enabled, covered, saved]);
  return enabled ? count : null;
}

export interface GetStartedStep {
  key: 'songs' | 'band' | 'date';
  done: boolean;
  onGo: () => void;
  /** 'band': invites sent that nobody has accepted yet (A-6). */
  waiting?: number;
}

/** Invites the band sent that wait for an answer (admins; null while unknown or not asked). Again as one is sent, and as Home is back. */
export function useWaitingInvites(bandId: string | null | undefined, enabled: boolean, covered = false): number | null {
  const [count, setCount] = React.useState<number | null>(null);
  const sent = useSaid(INVITES_CHANGED);
  React.useEffect(() => {
    if (!bandId || !enabled) return;
    let alive = true;
    listBandInvitations(bandId)
      .then(({ invites }) => {
        if (alive) setCount(invites.filter((i) => i.status === 'waiting').length);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [bandId, enabled, covered, sent]);
  return enabled ? count : null;
}

/** One step: a tap anywhere on an open step does what its button says. */
const StepRow: React.FC<{
  step: GetStartedStep;
  index: number;
  lime: boolean;
  copy: { title: string; hint: string; action: string };
}> = ({ step: s, index: i, lime, copy: c }) => {
  const card = useCardOpen(s.done ? undefined : s.onGo);
  return (
    <li {...card} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 min-h-[72px]">
      <span
        aria-hidden
        className={cn(
          'w-11 h-11 rounded-full flex items-center justify-center shrink-0 bw-h3',
          s.done ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-background/60 dark:bg-black/25',
        )}
      >
        {s.done ? <Check className="w-5 h-5" /> : i + 1}
      </span>
      {/* As in Band tools: with long words the button goes under them, no word is split. */}
      <span className="flex-1 basis-[8.5rem] min-w-0 flex flex-col gap-1">
        <span className={cn(ROW_TITLE, s.done && 'line-through opacity-60')}>{c.title}</span>
        <span className="bw-label-sm text-muted-foreground">{c.hint}</span>
      </span>
      {!s.done && (
        <button
          type="button"
          data-card-primary
          onClick={s.onGo}
          aria-label={`${c.action}: ${c.title}`}
          className={cn(
            'ml-auto shrink-0 min-h-11 px-4 rounded-full bw-label-sm whitespace-nowrap active:scale-[var(--press-scale,0.97)] transition-transform',
            lime ? 'bg-accent text-accent-foreground' : 'border-[1.5px] border-foreground/40',
          )}
        >
          {c.action}
        </button>
      )}
    </li>
  );
};

/** What a step says, on the list and on Home's right side alike. */
export function stepCopy(s: GetStartedStep, t: ReturnType<typeof useT>): { title: string; hint: string; action: string } {
  const copy: Record<GetStartedStep['key'], { title: string; hint: string; action: string }> = {
    songs: { title: t('Add your songs'), hint: t('Import a list or add them one by one'), action: t('Add songs') },
    band: { title: t('Invite the band'), hint: t('Invite by email, or share a message'), action: t('Invite') },
    date: { title: t('Add your first date'), hint: t('A gig or a rehearsal'), action: t('Add date') },
  };
  // A-6: invites already out: say so, and "Invite more" is the quiet button.
  return s.key === 'band' && !s.done && (s.waiting ?? 0) > 0
    ? {
        ...copy.band,
        hint: s.waiting === 1 ? t('1 invite sent · waiting for them to join') : t('{count} invites sent · waiting for them to join', { count: s.waiting ?? 0 }),
        action: t('Invite more'),
      }
    : copy[s.key];
}

/**
 * The one step to do next: the screen's only lime button is its. With invites out and nobody in
 * yet the band step waits for them, so the step after it is next.
 */
export const nextStepOf = (steps: GetStartedStep[]): GetStartedStep | undefined =>
  steps.find((s) => !s.done && !(s.key === 'band' && (s.waiting ?? 0) > 0)) ?? steps.find((s) => !s.done);

/** `main` false: the next step has its lime button beside (the wide screen's right side). */
export const GetStarted: React.FC<{ steps: GetStartedStep[]; main?: boolean }> = ({ steps, main = true }) => {
  const t = useT();
  const done = steps.filter((s) => s.done).length;
  const next = main ? nextStepOf(steps)?.key : undefined;
  return (
    <section className="flex flex-col gap-3" aria-label={t('Get started')} data-testid="get-started">
      <HomeLabel turn>
        {t('Get started')} · {t('{done} of {total}', { done, total: steps.length })}
      </HomeLabel>
      <ol className="rounded-[24px] bg-card overflow-hidden divide-y divide-border">
        {steps.map((s, i) => {
          const c = stepCopy(s, t);
          return <StepRow key={s.key} step={s} index={i} lime={s.key === next} copy={c} />;
        })}
      </ol>
    </section>
  );
};

/**
 * A band of one with a date already: the band is still to invite. After what waits for an answer and the gig
 * of the day, never before. The leader can put it away (lib/inviteStep.ts). `main`: nothing else asks for the lime button.
 */
export const InviteStep: React.FC<{ waiting: number; main: boolean; onGo: () => void; onLater: () => void }> = ({ waiting, main, onGo, onLater }) => {
  const t = useT();
  const id = React.useId();
  const c = stepCopy({ key: 'band', done: false, onGo, waiting }, t);
  return (
    <section className="rounded-[24px] bg-card p-5 flex flex-col gap-4" aria-labelledby={id} data-testid="invite-step">
      <div className="flex flex-col gap-1">
        <h2 id={id} className={ROW_TITLE}>{c.title}</h2>
        <p className="bw-label-sm text-muted-foreground">{c.hint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onGo}
          className={cn(
            'min-h-12 px-5 rounded-full bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform',
            main && waiting === 0 ? 'bg-accent text-accent-foreground' : 'border-[1.5px] border-foreground/40',
          )}
        >
          {c.action}
        </button>
        <button type="button" onClick={onLater} className="min-h-12 px-3 bw-label-sm text-muted-foreground underline-offset-4 hover:underline">
          {t('Not now')}
        </button>
      </div>
    </section>
  );
};
