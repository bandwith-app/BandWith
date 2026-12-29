/** Track, second step: do the sections match? Each in bars, one after the other. */
import React from 'react';
import { Minus, Plus, Trash2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { linesStay, type PlanSection } from '@/lib/track/plan';
import { CARD, Head } from './parts';
import type { Track } from './useTrack';

const NAMES = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Instrumental', 'Interlude', 'Breakdown', 'Tag', 'Outro'];

/** The sections as they were marked, a bar each. Music before the first one is an intro. */
export function sectionsMarked(sections: PlanSection[], at: number[]): PlanSection[] {
  if (!at.length) return sections;
  const lead = /^intro/i.test(sections[0].name) ? at[0] : 0;
  const out = sections.map((s, i) => (i + 1 < at.length ? { ...s, bars: Math.max(1, at[i + 1] - at[i] + (i ? 0 : lead)) } : s));
  return at[0] > lead ? [{ name: 'Intro', bars: at[0], lines: [] }, ...out] : out;
}

/** The parts as they were heard and named, repeats and all. The words stay on the first time each part is sung. */
export function sectionsNamed(sections: PlanSection[], at: number[], names: string[], end: number, num: number): { sections: PlanSection[]; skip: number[] } {
  if (!at.length) return { sections, skip: [] };
  const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}]/gu, '');
  const left = sections.filter((s) => s.lines.length);
  const out: PlanSection[] = at[0] > 0 ? [{ name: 'Intro', bars: at[0], lines: [] }] : [];
  at.forEach((bar, i) => {
    const bars = Math.max(1, (at[i + 1] ?? Math.max(end, bar + 1)) - bar);
    const k = left.findIndex((s) => plain(s.name) === plain(names[i]));
    const its = k < 0 ? null : left.splice(k, 1)[0];
    out.push({ name: its?.name ?? names[i], bars, lines: (its?.lines ?? []).map((l) => ({ ...l, t: Math.round((l.t / num / its!.bars) * bars) * num })) });
  });
  return { sections: out, skip: left.flatMap((s) => s.lines.map((l) => l.i)).sort((a, b) => a - b) };
}

/** A section cut at a bar: its lines go with the half they are in. */
export function splitAt(sections: PlanSection[], k: number, bars: number, num: number, name: string): PlanSection[] {
  const s = sections[k];
  const cut = bars * num;
  return [
    ...sections.slice(0, k),
    { ...s, bars, lines: s.lines.filter((l) => l.t < cut) },
    { name, bars: s.bars - bars, lines: s.lines.filter((l) => l.t >= cut).map((l) => ({ ...l, t: l.t - cut })) },
    ...sections.slice(k + 1),
  ];
}

export const TrackSections: React.FC<{ track: Track; onDone: () => void }> = ({ track, onDone }) => {
  const t = useT();
  const { plan, starts, total, len, num, sel, hasFile } = track;
  const bars = (n: number) => (n === 1 ? t('1 bar') : t('{n} bars', { n }));
  /** The lyrics have to be looked at again: a change of the sections took a line's place away. */
  const [lost, setLost] = React.useState(false);
  const write = (sections: PlanSection[]) => {
    // Lines somebody put in place stay at their instant: the sections move around them.
    const kept = plan.ok.lyrics ? linesStay(plan.sections, sections, track.meter) : null;
    if (kept) return track.put({ sections: kept });
    if (plan.ok.lyrics) setLost(true);
    track.put({ sections, tapped: undefined, ok: { ...plan.ok, lyrics: false } });
  };
  const edit = (k: number, change: Partial<PlanSection>) => write(plan.sections.map((s, i) => (i === k ? { ...s, ...change } : s)));

  const bar = Math.round(track.tick / num);
  const canSplit = bar >= total ? !hasFile || len > total : bar > 0 && !starts.includes(bar);
  const split = () => {
    if (bar >= total) {
      write([...plan.sections, { name: 'Verse', bars: hasFile ? Math.max(1, len - total) : 8, lines: [] }]);
      track.setSel(plan.sections.length);
      return;
    }
    const k = starts.findIndex((s, i) => bar > s && bar < s + plan.sections[i].bars);
    if (k < 0) return;
    write(splitAt(plan.sections, k, bar - starts[k], num, plan.sections[k].name));
    track.setSel(k + 1);
  };
  const fits = !hasFile
    ? bars(total)
    : total === len
      ? t('{n} bars, the whole track.', { n: total })
      : total < len
        ? t('The sections: {n} bars. The track: {total}. {left} left at the end.', { n: total, total: len, left: len - total })
        : t('The sections: {n} bars. The track has {total}: take {over} away.', { n: total, total: len, over: total - len });

  // More than a bar of ring-out short, or past the end: nobody can say they match.
  const off = hasFile && Math.abs(total - len) > 1;
  /** Named by ear: no longer a guess, only to be checked. */
  const placed = !off && !plan.ok.sections && !!plan.partsTapped;
  const title = off ? (total < len ? t('The sections end before the track') : t('The sections run past the track')) : plan.ok.sections ? t('The sections match') : placed ? t('Do the sections match now?') : t('Do the sections match?');
  const match = !plan.ok.sections && (
    <PillButton
      variant={off ? 'outline' : 'primary'}
      // "Correspond", in large letters, whole on the narrowest phone: the pill keeps less room at its sides.
      className="[.bw-large-text_&]:px-2"
      onClick={() => {
        track.put({ ok: { ...plan.ok, sections: true, lyrics: plan.ok.lyrics || !track.lines.length } });
        track.done();
        if (track.lines.length) track.setTab('lyrics');
        else onDone();
      }}
    >
      {off ? t('Keep anyway') : t('They match')}
    </PillButton>
  );

  return (
    <>
      <Head title={title}>{placed ? `${t('You placed every part.')} ${fits}` : fits}</Head>
      {placed && match}
      {lost && !plan.ok.lyrics && <p role="status" className="bw-body-md">{t('Check the lyrics again: their places changed.')}</p>}
      <div className="flex flex-wrap gap-2">
        <PillButton
          size="md"
          variant="outline"
          fullWidth={false}
          onClick={() => {
            track.setLoop(false);
            track.setEar({ kind: 'sections', k: 0, at: [], names: [] });
            track.go(0);
          }}
        >
          {t('Tap them while it plays')}
        </PillButton>
        <PillButton size="md" variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} disabled={!canSplit} onClick={split}>
          {t('Section at bar {n}', { n: Math.max(0, Math.min(bar, bar >= total ? total : bar)) + 1 })}
        </PillButton>
      </div>
      <ol className="flex flex-col gap-2" aria-label={t('Sections')}>
        {plan.sections.map((s, k) => {
          const on = k === sel;
          const name = sectionLabel(s.name, t);
          return (
            <li key={k} data-section={k} className={cn(CARD, 'pl-1 pr-2 py-1 border-2 flex flex-wrap items-center justify-end gap-1', on ? 'border-foreground' : 'border-transparent')}>
              <button type="button" onClick={() => track.pick(k)} aria-label={t('{section}, bar {n}', { section: name, n: starts[k] + 1 })} className="w-11 h-11 shrink-0 bw-label-md tabular-nums text-muted-foreground">
                {starts[k] + 1}
              </button>
              {on ? (
                <select aria-label={t('Section name')} value={s.name} onChange={(e) => edit(k, { name: e.target.value })} className="flex-1 min-w-[8rem] h-11 bg-transparent bw-body-lg font-medium outline-none">
                  {[...new Set([s.name, ...NAMES])].map((n) => <option key={n} value={n}>{sectionLabel(n, t)}</option>)}
                </select>
              ) : (
                <button type="button" onClick={() => track.pick(k)} className="flex-1 min-w-[8rem] min-h-11 text-left bw-body-lg font-medium break-words">{name}</button>
              )}
              {/* The count and what changes it go to a second line together, never the plus or the bin alone. */}
              <span data-bars-of className="flex items-center gap-1">
                <IconButton label={t('{section}: one bar less', { section: name })} icon={<Minus />} size="sm" disabled={s.bars < 2} onClick={() => edit(k, { bars: s.bars - 1 })} />
                <span className="min-w-16 text-center bw-body-md tabular-nums">{bars(s.bars)}</span>
                <IconButton label={t('{section}: one bar more', { section: name })} icon={<Plus />} size="sm" onClick={() => edit(k, { bars: s.bars + 1 })} />
                {on && plan.sections.length > 1 && (
                  <IconButton
                    label={t('Remove {name}', { name })}
                    icon={<Trash2 />}
                    size="sm"
                    className="border-transparent"
                    onClick={() => {
                      // A cut version: its lines are not in this file. Back with Undo, or from Lyrics.
                      const gone = [...(plan.skip ?? []), ...s.lines.map((l) => l.i)].sort((a, b) => a - b);
                      // The file doesn't play it: what comes after is earlier in it, and is looked at again.
                      if (plan.ok.lyrics && k < plan.sections.length - 1) setLost(true);
                      track.put({ sections: plan.sections.filter((_, i) => i !== k), ...(gone.length ? { skip: gone } : {}), ...(k < plan.sections.length - 1 ? { tapped: undefined, ok: { ...plan.ok, lyrics: false } } : {}) });
                      track.setSel(Math.max(0, k - 1));
                    }}
                  />
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {!placed && match}
    </>
  );
};
