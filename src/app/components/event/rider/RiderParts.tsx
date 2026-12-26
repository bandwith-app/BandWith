import React, { useState } from 'react';
import { Check, ChevronDown, ChevronRight, ScrollText } from '@/app/components/icons';
import { Tag } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import { intlLocale, useT } from '@/lib/i18n';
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
  iso ? new Date(iso).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' }) : '';

/**
 * "Sent Dec 1", "Not sent yet". Whether the venue has seen it is not shown:
 * a rider sent as a PDF can't tell.
 */
export function riderStatusLine(rider: EventRider | null, t: T, changed = false, unread = false): string {
  // Not read (no signal) is not "none": the rider may well be there.
  if (!rider) return unread ? t('Couldn’t read the rider. Try again when you’re back online.') : t('No rider linked to this gig yet');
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

/** Section heading inside a card: "STAGE PLOT", right-hand meta. */
export const CardHead: React.FC<{ title: string; meta?: React.ReactNode; className?: string }> = ({ title, meta, className }) => (
  <div className={cn('flex items-center justify-between gap-3 min-w-0', className)}>
    <h3 className="bw-h2 min-w-0 truncate">{title}</h3>
    {meta != null && meta !== '' && <span className="bw-label-xs text-muted-foreground shrink-0">{meta}</span>}
  </div>
);

/** "Full band" / "Trio" chips. */
export const PlotTabs: React.FC<{ plots: StagePlot[]; active: string | undefined; onPick: (id: string) => void }> = ({
  plots,
  active,
  onPick,
}) => {
  const t = useT();
  if (plots.length < 2) return null;
  return (
    <div role="tablist" aria-label={t('Stage layouts')} className="flex flex-wrap gap-1.5">
      {plots.map((p) => {
        const on = p.id === active;
        return (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(p.id)}
            className={cn(
              'h-8 px-3.5 rounded-full bw-label-sm uppercase cursor-pointer transition-colors',
              on ? 'bg-foreground text-background' : 'border border-foreground/30 text-foreground',
            )}
          >
            {p.name}
          </button>
        );
      })}
    </div>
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
export const WhoBringsWhat: React.FC<{ stage: StageData; className?: string }> = ({ stage, className }) => {
  const t = useT();
  const list = (items: string[], tick: string) =>
    items.length > 0 ? (
      <ul className="flex flex-col gap-2">
        {items.map((it, i) => (
          <li key={i} className="flex items-start gap-2.5 bw-body-md">
            <Check className={cn('w-4 h-4 mt-[3px] shrink-0', tick)} aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">{it}</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="bw-body-sm opacity-60">{t('Nothing listed yet')}</p>
    );
  return (
    <div className={cn('grid grid-cols-2 gap-2', className)}>
      <div className="rounded-[20px] bg-black text-white p-4 flex flex-col gap-3 min-w-0">
        <span className="bw-label-xs text-white/70">{t('BAND BRINGS')}</span>
        {list(stage.bandBrings, 'text-accent')}
      </div>
      <div className="rounded-[20px] bg-white text-black p-4 flex flex-col gap-3 min-w-0">
        <span className="bw-label-xs text-black/60">{t('VENUE PROVIDES')}</span>
        {list(stage.venueProvides, 'text-black')}
      </div>
    </div>
  );
};

export const VenueAgreedTag: React.FC<{ agreed: boolean }> = ({ agreed }) => {
  const t = useT();
  return agreed ? (
    <Tag className="bg-success/15 text-success h-5 px-2">{t('VENUE AGREED')}</Tag>
  ) : (
    <Tag variant="subtle" className="h-5 px-2">{t('TO AGREE')}</Tag>
  );
};

/** Dark rider card on the Rider & stage screen: version and sent, then the ways to send it. */
export const RiderStatusCard: React.FC<{
  rider: EventRider | null;
  eventTitle: string;
  action?: React.ReactNode;
  /** 259: the stage changed after the venue agreed: their answer no longer holds. */
  changed?: boolean;
  /** The rider could not be read (no signal). */
  unread?: boolean;
}> = ({ rider, eventTitle, action, changed, unread }) => {
  const t = useT();
  const tile = (label: string, value: string) => (
    <div className="rounded-[12px] bg-white/[0.08] px-3 py-2.5 flex flex-col gap-1 min-w-0">
      <span className="bw-label-xs text-white/60">{label}</span>
      <span className="bw-label-md truncate">{value || '—'}</span>
    </div>
  );
  const answerLine = riderAnswerLine(rider, t);
  const answerNote = riderAnswerNote(rider);
  return (
    <section className="rounded-[24px] bg-black text-white p-5 flex flex-col gap-4" aria-label={t('Technical rider')}>
      <div className="flex items-center justify-between gap-3">
        <span className="bw-label-sm min-w-0 truncate">
          {rider ? t('TECHNICAL RIDER · V{version}', { version: rider.version }) : t('TECHNICAL RIDER')}
        </span>
        {changed ? (
          <Tag className="h-5 px-2 bg-warning text-warning-foreground">{t('NOT CONFIRMED')}</Tag>
        ) : rider?.answer ? (
          <Tag className={cn('h-5 px-2', rider.answer.answer === 'ok' ? 'bg-[var(--accent)] text-black' : 'bg-warning text-warning-foreground')}>
            {rider.answer.answer === 'ok' ? t('LOOKS GOOD') : t('NEEDS CHANGES')}
          </Tag>
        ) : rider?.sentAt ? (
          <Tag className="bg-white/15 text-white h-5 px-2">{t('SENT')}</Tag>
        ) : null}
      </div>
      {rider ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            {tile(t('VERSION'), `v${rider.version}`)}
            {tile(t('SENT'), shortDate(rider.sentAt))}
          </div>
          {answerLine && (
            <div role="group" aria-label={t("The venue's answer")} {...spot('rider')} className="rounded-[12px] bg-white/[0.08] px-3 py-2.5 flex flex-col gap-1 min-w-0">
              <span className="bw-label-xs text-white/60">{t('VENUE')}</span>
              <span className="bw-body-sm font-medium break-words">{answerLine}</span>
              {answerNote && <span className="bw-body-sm text-white/70 break-words">{answerNote}</span>}
            </div>
          )}
          <p className="bw-body-sm text-white/70">{t('Linked to {event}.', { event: eventTitle })}</p>
        </>
      ) : (
        <p className="bw-body-sm text-white/70">{riderStatusLine(null, t, false, unread)}</p>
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
  const line = suggested && !rider && !unread ? t('Suggested from the lineup. Check it and save it, then the band sees it.') : riderStatusLine(rider, t, changed, unread);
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
            {[rider ? t('Rider v{version}', { version: rider.version }) : null, inputs ? t('{count} inputs', { count: inputs }) : null]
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
        <span className="w-12 h-12 rounded-[12px] bg-black text-[var(--accent)] flex items-center justify-center shrink-0" aria-hidden>
          <ScrollText className="w-6 h-6" />
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="bw-label-sm truncate">{title}</span>
          <span className="bw-body-sm text-muted-foreground line-clamp-3">{line}</span>
        </span>
        <span className="w-11 h-11 rounded-full bg-black text-white flex items-center justify-center shrink-0" aria-hidden>
          <ChevronRight className="w-5 h-5" />
        </span>
      </span>
      <span className="grid grid-cols-3 gap-2 w-full">
        {tile(t('STAGE PLOT'), plot ? plot.name : '—')}
        {tile(t('INPUTS'), inputs ? t('{count} ch', { count: inputs }) : '—')}
        {tile(t('PLAYERS'), plot ? String(playersOf(plot).length) : '—')}
      </span>
    </button>
  );
};
