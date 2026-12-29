import React, { useState } from 'react';
import { AlertCircle, ArrowUpRight, Check, ChevronDown, ChevronRight, ScrollText } from '@/app/components/icons';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { cn } from '@/app/components/ui/utils';
import { dateName, useT } from '@/lib/i18n';
import { spot } from '@/lib/spotlight';
import { channelLabel, playersOf, type InputChannel, type StageData, type StagePlot } from '@/lib/stagePlot';
import type { EventRider } from '@/lib/services/eventStage';
import { shareFile } from '@/lib/nativeFiles';
import { detailOf, inputListCsv, type InputDetails, type MicStand } from '@/lib/inputDetails';
import { standName } from './InputListEditor';
import { StagePlotView } from './StagePlotView';

type T = ReturnType<typeof useT>;

/** "Dec 2" in English (American, like the rest of the gig page), "2 dic" in Italian. */
export const shortDate = (iso?: string | null): string =>
  iso ? dateName(new Date(iso), { day: 'numeric', month: 'short' }) : '';

/**
 * "Sent Dec 1", "Not sent yet". Whether the venue has seen it is not shown:
 * a rider sent as a PDF can't tell.
 */
export function riderStatusLine(rider: EventRider | null, t: T, changed = false, unread = false): string {
  // Not read (no signal) is not "none": the rider may well be there.
  if (!rider) return unread ? t('Couldn’t read the rider. Try again when you’re back online.') : t('No rider yet');
  // 259: the venue's answer was for the stage before this change.
  if (changed) return t('Changed after the venue agreed');
  if (rider.answer) return riderAnswerLine(rider, t) ?? '';
  if (rider.sentAt) return t('Sent {date}', { context: 'rider', date: shortDate(rider.sentAt) });
  return t('Not sent yet');
}

/**
 * What the venue said on the rider page (plan R8): "Approved by Jane D.,
 * production manager, Dec 1", "Changes asked by …", or "Waiting for the venue"
 * for a sent rider with no answer on its version. Null before it is sent.
 * `short`: a list row, without the person's role.
 */
export function riderAnswerLine(rider: EventRider | null, t: T, short = false): string | null {
  const a = rider?.answer;
  if (!a) return rider?.sentAt ? t('Waiting for the venue') : null;
  const who = [a.name, short ? null : a.role].filter(Boolean).join(', ');
  const words = { who, date: shortDate(a.at) };
  if (!who) return a.answer === 'ok' ? t('Approved by the venue, {date}', words) : t('Changes asked by the venue, {date}', words);
  return a.answer === 'ok' ? t('Approved by {who}, {date}', words) : t('Changes asked by {who}, {date}', words);
}

/** The venue's note with its answer (admins), in quotes. */
export const riderAnswerNote = (rider: EventRider | null): string | null => (rider?.answer?.note ? `“${rider.answer.note}”` : null);

/** The gig's section title, inside a card (the tablet's columns): what it is, quieter what it holds, its Edit beside it. */
export const CardHead: React.FC<{ title: string; meta?: string; action?: React.ReactNode }> = ({ title, meta, action }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 min-h-11 min-w-0">
    <h3 className="bw-h2 grow w-min max-w-full [overflow-wrap:break-word]">
      {title}
      {meta && <span className="block bw-label-xs text-muted-foreground">{meta}</span>}
    </h3>
    {action}
  </div>
);

/** "Full band" / "Trio": the app's own tabs. */
export const PlotTabs: React.FC<{ plots: StagePlot[]; active: string | undefined; onPick: (id: string) => void }> = ({
  plots,
  active,
  onPick,
}) => {
  const t = useT();
  if (plots.length < 2) return null;
  return (
    <SegmentedTabs
      variant="chips"
      label={t('Stage layouts')}
      tabs={plots.map((p) => ({ value: p.id, label: p.name }))}
      value={active ?? plots[0].id}
      onChange={onPick}
    />
  );
};

const standLine = (st: MicStand, t: T): string =>
  st === 'tall' ? t('Tall stand') : st === 'short' ? t('Short stand') : st === 'clip' ? t('Clip mount') : '';

/**
 * The input list as CSV for the console or a spreadsheet (plan R2), shared
 * or downloaded as "<gig> - input list.csv".
 */
export async function shareInputListCsv(inputs: InputChannel[], details: InputDetails | undefined, eventTitle: string, t: T) {
  const csv = inputListCsv(inputs, details, {
    ch: t('CH'),
    source: t('SOURCE'),
    mic: t('MIC / DI'),
    stand: t('STAND'),
    phantom: '48V',
    who: t('WHO'),
    notes: t('NOTES'),
    yes: t('Yes'),
    stands: { tall: standName('tall', t), short: standName('short', t), clip: standName('clip', t), none: '' },
  });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  return shareFile(blob, `${eventTitle} - ${t('input list')}.csv`, { title: eventTitle, dialogTitle: t('Export input list') });
}

/** Input list (CH · SOURCE · MIC / DI · WHO), with stand / 48 V / notes under the source. Shows `limit` rows with "Show all". */
export const InputListTable: React.FC<{ inputs: InputChannel[]; details?: InputDetails; limit?: number; compact?: boolean }> = ({
  inputs,
  details,
  limit,
  compact = false,
}) => {
  const t = useT();
  const [all, setAll] = useState(false);
  const rows = !all && limit && inputs.length > limit + 1 ? inputs.slice(0, limit) : inputs;
  if (inputs.length === 0) {
    return <p className="bw-body-sm text-muted-foreground py-2">{t('No channels yet.')}</p>;
  }
  return (
    <div className="flex flex-col">
      {/* The sheet the venue gets: white paper in every theme (src/styles/paper.css), as the stage plot. */}
      <div className="rounded-[16px] border border-border bg-white bw-paper px-3 pb-1" data-paper>
      <table className="w-full border-collapse">
        <thead>
          <tr className="bw-label-xs text-muted-foreground text-left">
            <th scope="col" className="font-normal py-2 pr-2 w-9">{t('CH')}</th>
            <th scope="col" className="font-normal py-2 pr-2">{t('SOURCE')}</th>
            <th scope="col" className={cn('font-normal py-2 pr-2', compact && 'text-right')}>{t('MIC / DI')}</th>
            {!compact && <th scope="col" className="font-normal py-2 text-right">{t('WHO')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => (
            <tr key={c.id} className="border-t border-border">
              <td className="bw-label-sm text-muted-foreground py-2.5 pr-2 tabular-nums">{channelLabel(i)}</td>
              <td className="py-2.5 pr-2 [overflow-wrap:anywhere]">
                <span className="block bw-body-md font-medium">{c.source}</span>
                <ChannelExtras detail={detailOf(c, details)} t={t} />
              </td>
              <td className={cn('py-2.5 pr-2', compact && 'text-right')}>
                {compact ? (
                  <span
                    className={cn(
                      'inline-flex h-5 px-1.5 items-center rounded-[4px] bw-label-xs whitespace-nowrap',
                      c.kind === 'di' ? 'bg-foreground text-background' : 'bg-background',
                    )}
                  >
                    {c.mic.toUpperCase()}
                  </span>
                ) : (
                  <span className="bw-label-xs whitespace-nowrap">{c.mic.toUpperCase()}</span>
                )}
              </td>
              {!compact && <td className="bw-body-sm text-muted-foreground py-2.5 text-right break-words">{c.who}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {rows.length < inputs.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-3 h-12 w-full rounded-full border-[1.5px] border-foreground bw-button-sm inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[var(--press-scale)]"
        >
          {t('SHOW ALL {count} CHANNELS', { count: inputs.length })}
          <ChevronDown className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

const ChannelExtras: React.FC<{ detail: ReturnType<typeof detailOf>; t: T }> = ({ detail, t }) => {
  const stand = standLine(detail.stand, t);
  if (!stand && !detail.phantom && !detail.notes) return null;
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {stand && <span className="bw-label-xs text-muted-foreground">{stand}</span>}
      {detail.phantom && (
        <span className="inline-flex h-5 px-1.5 items-center rounded-[4px] bw-label-xs bg-foreground text-background">48V</span>
      )}
      {detail.notes && <span className="basis-full bw-body-sm text-muted-foreground">{detail.notes}</span>}
    </span>
  );
};

/** Band brings (dark card, lime ticks) | Venue provides (light card). */
export const WhoBringsWhat: React.FC<{ stage: StageData; /** Whoever can't fill it in sees only what is there. */ filled?: boolean; /** Inside a card already. */ bare?: boolean; className?: string }> = ({ stage, filled, bare, className }) => {
  const t = useT();
  const list = (items: string[]) =>
    items.length > 0 ? (
      <ul className="flex flex-col gap-2">
        {items.map((it, i) => (
          <li key={i} className="flex items-start gap-2.5 bw-body-md">
            <Check className="w-4 h-4 mt-[3px] shrink-0" aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">{it}</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="bw-body-sm opacity-60">{t('Nothing listed yet')}</p>
    );
  const both: [string, string[]][] = [[t('BAND BRINGS'), stage.bandBrings], [t('VENUE PROVIDES'), stage.venueProvides]];
  const sides = filled ? both.filter(([, items]) => items.length > 0) : both;
  return (
    <div className={cn('grid gap-2', sides.length > 1 && 'grid-cols-2', className)}>
      {sides.map(([title, items]) => (
        <div key={title} className={cn('flex flex-col gap-3 min-w-0', !bare && 'rounded-[20px] bg-card text-card-foreground p-4')}>
          <span className="bw-label-xs text-muted-foreground">{title}</span>
          {list(items)}
        </div>
      ))}
    </div>
  );
};

/** The rider on the Rider & stage screen: how it stands in plain words, then the ways to send it. */
export const RiderStatusCard: React.FC<{
  rider: EventRider | null;
  action?: React.ReactNode;
  /** 259: the stage changed after the venue agreed: their answer no longer holds. */
  changed?: boolean;
  /** The rider could not be read (no signal). */
  unread?: boolean;
  onRetry?: () => void;
  retrying?: boolean;
  /** No rider yet: what making it is for. */
  why?: string | null;
}> = ({ rider, action, changed, unread, onRetry, retrying, why }) => {
  const t = useT();
  const answerNote = riderAnswerNote(rider);
  /** Something to fix, not only to wait for. */
  const wrong = !!changed || rider?.answer?.answer === 'changes';
  const stands = changed ? t('NOT CONFIRMED') : rider?.answer ? (rider.answer.answer === 'ok' ? t('LOOKS GOOD') : t('NEEDS CHANGES')) : rider && !rider.sentAt ? t('NOT SENT YET') : null;
  const facts = [rider?.sentAt ? t('SENT {date}', { date: shortDate(rider.sentAt).toUpperCase() }) : null, stands].filter(Boolean).join(' · ');
  return (
    <section className="rounded-[24px] bg-card text-card-foreground p-5 flex flex-col gap-4" aria-label={t('Technical rider')}>
      <div className="flex flex-col gap-1.5">
        <h3 className="bw-h2 normal-case [overflow-wrap:anywhere]">{rider ? t('Technical rider · v{version}', { version: rider.version }) : t('Technical rider')}</h3>
        {facts && (
          <p className={cn('flex items-start gap-2 bw-label-sm', wrong ? 'text-foreground' : 'text-muted-foreground')}>
            {wrong && <AlertCircle aria-hidden data-attention className="w-4 h-4 shrink-0" />}
            <span className="min-w-0">{facts}</span>
          </p>
        )}
        {!rider && !unread && <p className="bw-body-sm text-muted-foreground">{[riderStatusLine(null, t), why].filter(Boolean).join('. ')}</p>}
        {!rider && unread && <LoadFailed compact message={t('Couldn’t read the rider')} onRetry={onRetry} retrying={retrying} />}
      </div>
      {rider && (rider.answer || rider.sentAt) && (
        <div role="group" aria-label={t("The venue's answer")} {...spot('rider')} className="flex flex-col gap-1 min-w-0">
          <span className="bw-body-md font-medium break-words">{riderAnswerLine(rider, t)}</span>
          {answerNote && <span className="bw-body-sm text-muted-foreground break-words">{answerNote}</span>}
        </div>
      )}
      {action}
    </section>
  );
};

/**
 * "Rider & stage" card on the gig screen (Figma "Phone · Next"): rider
 * version and sent, then the plot and inputs at a glance. On the
 * iPhone Duo a small plot thumbnail replaces the tiles (Figma "Duo · Next").
 */
export const RiderStageCard: React.FC<{
  rider: EventRider | null;
  stage: StageData | null;
  thumb?: boolean;
  /** 259: the stage changed after the venue agreed. */
  changed?: boolean;
  /** The rider could not be read (no signal). */
  unread?: boolean;
  /** Nobody saved this stage: it is what the app proposes. Said, so it never reads as set up. */
  suggested?: boolean;
  onOpen: () => void;
}> = ({ rider, stage, thumb = false, changed = false, unread = false, suggested = false, onOpen }) => {
  const t = useT();
  const plot = stage?.plots[0];
  const inputs = stage?.inputs.length ?? 0;
  const line = suggested && !rider && !unread ? t('A suggestion from your lineup, not saved yet.') : riderStatusLine(rider, t, changed, unread);
  const title = rider ? t('TECHNICAL RIDER · V{version}', { version: rider.version }) : t('RIDER & STAGE');
  if (thumb) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="w-full bg-card rounded-[20px] p-4 flex items-center gap-4 text-left cursor-pointer active:scale-[0.99] transition-transform"
      >
        <span className="w-[84px] shrink-0">
          {plot ? (
            <StagePlotView plot={plot} size="xs" caption={false} />
          ) : (
            <span className="block aspect-[1.6] rounded-[10px] border-[1.5px] border-dashed border-foreground/25" />
          )}
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="bw-label-xs text-muted-foreground">{t('RIDER & STAGE')}</span>
          <span className="bw-h3 truncate">
            {[rider ? t('Rider v{version}', { version: rider.version }) : null, inputs ? (inputs === 1 ? t('1 input') : t('{count} inputs', { count: inputs })) : null]
              .filter(Boolean)
              .join(' · ') || t('Set up the stage')}
          </span>
          <span className="bw-label-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
            {changed ? (
              <span>{t('NOT CONFIRMED')}</span>
            ) : (
              rider?.sentAt && <span>{t('SENT {date}', { date: shortDate(rider.sentAt).toUpperCase() })}</span>
            )}
            {!rider && <span>{line}</span>}
          </span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0" />
      </button>
    );
  }
  const tile = (label: string, value: string) => (
    <span className="rounded-[12px] bg-background px-3 py-2.5 flex flex-col gap-1 min-w-0">
      <span className="bw-label-xs text-muted-foreground truncate">{label}</span>
      <span className="bw-label-md truncate normal-case">{value}</span>
    </span>
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full bg-card rounded-[20px] p-4 flex flex-col gap-4 text-left cursor-pointer active:scale-[0.99] transition-transform"
    >
      <span className="flex items-center gap-3 w-full min-w-0">
        <span className="w-11 h-11 rounded-full bg-background/60 dark:bg-black/25 flex items-center justify-center shrink-0" aria-hidden>
          <ScrollText className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="bw-label-sm truncate">{title}</span>
          <span className="bw-body-sm text-muted-foreground line-clamp-3">{line}</span>
        </span>
        <ArrowUpRight className="w-5 h-5 shrink-0" aria-hidden />
      </span>
      <span className="grid grid-cols-3 gap-2 w-full">
        {tile(t('STAGE PLOT'), plot ? plot.name : '—')}
        {tile(t('INPUTS'), inputs ? t('{count} ch', { count: inputs }) : '—')}
        {tile(t('PLAYERS'), plot ? String(playersOf(plot).length) : '—')}
      </span>
    </button>
  );
};
