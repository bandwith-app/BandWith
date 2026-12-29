/** Track, third step: do the lyrics follow? A line at a time, or one section again by ear. */
import React from 'react';
import { Play } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw';
import { Toggle } from '@/app/components/bw/Toggle';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { MAX_OVERLAP_BARS, overlapPairs } from '@/lib/lineOverlap';
import { liveLines } from '@/lib/lineTiming';
import { tapLines } from '@/lib/syncLines';
import { sectionLabel } from '@/lib/songFormat';
import { samePart } from '@/lib/track/timeline';
import { placeText } from '@/lib/track/plan';
import { Head, Small } from './parts';
import type { Track } from './useTrack';

export const TrackLyrics: React.FC<{ track: Track; onDone: () => void }> = ({ track, onDone }) => {
  const t = useT();
  const { plan, starts, total, num, perBeat, all, lines, tick } = track;
  const [open, setOpen] = React.useState<number | null>(null);
  const { lyrics } = track.draft;
  /** Neighbors sung by two voices: they can stay lit together. */
  const { pairs, live, taps } = React.useMemo(() => ({ pairs: overlapPairs(lyrics), live: liveLines(lyrics), taps: tapLines(lyrics) }), [lyrics]);
  if (!lines.length) return <Small>{t('Add the lyrics to the song and they land on the bars here.')}</Small>;

  const move = (i: number, by: number) => {
    const k = plan.sections.findIndex((s) => s.lines.some((l) => l.i === i));
    const j = all.findIndex((l) => l.i === i);
    // Never past the line before or after it.
    const low = all[j - 1]?.tick ?? -num;
    const high = all[j + 1]?.tick ?? total * num;
    const to = Math.min(high, Math.max(low, all[j].tick + by));
    track.put({ sections: plan.sections.map((s, q) => (q === k ? { ...s, lines: s.lines.map((l) => (l.i === i ? { ...l, t: to - starts[k] * num } : l)) } : s)) });
  };
  const byEar = (k: number) => {
    track.setSel(k);
    track.setLoop(false);
    track.setEar({ kind: 'lyrics', k, at: [] });
    track.go(Math.max(0, track.msAt((starts[k] - 1) * num)));
  };
  const together = (line: number, on: boolean) => {
    const rest = (plan.over ?? []).filter(([l]) => l !== line);
    // The longest there is: the line after the second one turns the first off.
    track.put({ over: on ? [...rest, [line, MAX_OVERLAP_BARS * num] as [number, number]].sort((a, b) => a[0] - b[0]) : rest });
  };
  /** A section of their own at the end, two bars a line. */
  const putBack = () => {
    const skip = plan.skip ?? [];
    const part = lines.slice(0, skip[0] + 1).reverse().find((l) => l.part)?.part;
    track.put({ skip: undefined, sections: [...plan.sections, { name: part ?? 'Verse', bars: skip.length * 2, lines: skip.map((i, n) => ({ i, t: n * 2 * num })) }] });
  };
  const steps = [
    { by: -num, text: t('Bar'), sign: '−', label: t('One bar earlier') },
    { by: -perBeat, text: t('Beat'), sign: '−', label: t('One beat earlier') },
    { by: perBeat, text: t('Beat'), sign: '+', label: t('One beat later') },
    { by: num, text: t('Bar'), sign: '+', label: t('One bar later') },
  ];

  /** Every line was tapped: no longer a guess, only to be checked. */
  const placed = !plan.ok.lyrics && all.length > 0 && all.every((l) => plan.tapped?.includes(l.i));
  const follow = (
    <PillButton
      variant={placed ? 'primary' : 'outline'}
      onClick={() => {
        track.put({ ok: { grid: true, sections: true, lyrics: true } });
        track.done();
        onDone();
      }}
    >
      {t('They follow')}
    </PillButton>
  );

  return (
    <>
      <Head title={plan.ok.lyrics ? t('The lyrics follow') : placed ? t('Do they follow now?') : t('Do the lyrics follow?')}>{plan.ok.lyrics ? t('Tap a line to move it, or do one section again by ear.') : placed ? t('You placed every line. Play it to check.') : t('These places are a guess. Play it once and tap each line as it starts.')}</Head>
      {placed && follow}
      {!plan.ok.lyrics && (
        <PillButton
          variant={placed ? 'outline' : 'primary'}
          onClick={() => {
            const k = plan.sections.findIndex((s) => s.lines.length > 0);
            track.setSel(k);
            track.setLoop(false);
            track.setEar({ kind: 'lyrics', k, at: [], all: true });
            track.go(Math.max(0, track.msAt((starts[k] - 1) * num)));
          }}
        >
          {t('Tap along')}
        </PillButton>
      )}
      {plan.sections.some((s, k) => !s.lines.length && /verse|chorus|bridge/i.test(s.name) && !plan.sections.slice(0, k).some((x) => x.lines.length > 0 && samePart(x.name, s.name))) && (
        <Small>{t('A part sung again has no words here. Write it again in the lyrics, as it is sung.')}</Small>
      )}
      {plan.sections.map((s, k) => s.lines.length > 0 && (
        <section key={k} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => track.pick(k, true)} className="min-h-11 bw-label-md text-left">{t('{section}, bar {n}', { section: sectionLabel(s.name, t), n: starts[k] + 1 })}</button>
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => byEar(k)}>{t('By ear')}</PillButton>
          </div>
          {s.lines.map((l) => {
            const at = starts[k] * num + l.t;
            const next = all[all.findIndex((x) => x.i === l.i) + 1]?.tick ?? total * num;
            const lit = (track.playing || track.now > 0) && tick >= at - 0.05 && tick < next - 0.05;
            const on = open === l.i;
            const pair = pairs.find((p) => p.line === taps[l.i]?.line);
            const both = !!pair && !!plan.over?.some(([x]) => x === pair.line);
            return (
              <div key={l.i} className={cn('rounded-[12px]', on && 'bg-card text-card-foreground')}>
                <button
                  type="button"
                  data-lit={lit || undefined}
                  data-row={l.i}
                  aria-pressed={on}
                  onClick={() => {
                    setOpen(on ? null : l.i);
                    track.setSel(k);
                    if (!track.playing) track.seek(Math.max(0, track.msAt(at)));
                  }}
                  className={cn('w-full min-h-11 px-2 py-2 flex flex-col text-left border-l-2', lit ? 'border-[color:var(--accent)] bg-[color-mix(in_srgb,var(--accent)_32%,transparent)]' : 'border-transparent')}
                >
                  <span className="bw-body-lg">{lines[l.i]?.text || t('Chords only')}</span>
                  <span className="bw-label-xs normal-case tabular-nums text-muted-foreground">{placeText(at, track.meter, t)}</span>
                </button>
                {on && (
                  // A chip is pressed a little above itself: that room is its own, not the line's.
                  <div className="flex flex-wrap items-center gap-2 px-2 pt-1.5 pb-2">
                    {steps.map((x) => <Selector key={x.label} size="md" selected={false} action ariaLabel={x.label} onClick={() => move(l.i, x.by)}>{`${x.sign} ${x.text}`}</Selector>)}
                    <PillButton size="sm" variant="ghost" fullWidth={false} icon={<Play className="w-4 h-4" />} onClick={() => track.go(Math.max(0, track.msAt(at - num / 2)))}>{t('Hear it')}</PillButton>
                  </div>
                )}
                {pair && (
                  <label data-together={pair.line} className="self-start flex items-center gap-3 min-h-11 px-2 cursor-pointer">
                    <Toggle checked={both} onCheckedChange={(v) => together(pair.line, v)} aria-label={t('Together: “{first}” and “{second}”', { first: live[pair.line].text, second: live[pair.with].text })} />
                    <span className="bw-body-sm" aria-hidden>{both ? t('Both lines stay lit while they sing together.') : t('Together')}</span>
                  </label>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {!!plan.skip?.length && (
        <div data-skipped className="flex items-center gap-3">
          <Small className="flex-1">{plan.skip.length === 1 ? t('1 line is not in this track.') : t('{n} lines are not in this track.', { n: plan.skip.length })}</Small>
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={putBack}>{t('Put back')}</PillButton>
        </div>
      )}
      {!plan.ok.lyrics && !placed && follow}
    </>
  );
};
