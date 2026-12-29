/** Bars taken from a score (3.28): whose part, from which bar, how many. Shown before anything changes. */
import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { BwSheet } from '@/app/components/bw/Screen';
import { Minus, Plus } from '@/app/components/icons';
import { PhraseStaff } from '@/app/components/score/PhraseStaff';
import { PartName } from '@/app/components/ui/Accidentals';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';
import type { Phrase } from '@/lib/phrase';
import { scoreParts, type ScorePart } from '@/lib/score/parts';
import { staffAt, takeFrom } from '@/lib/songPage/barMusic';
import { Key } from './musicKeys';

export const TakeSheet: React.FC<{ from: { xml: string; name?: string }; chart: SongChart; at: [number, number]; room: number; count: number; measure?: number; /** From the song's own score: how far the band plays it from the file. */ moved?: number; onClose: () => void; onTake: (p: Phrase) => void }> = ({ from, chart, at, room, count, measure, moved, onClose, onTake }) => {
  const t = useT();
  const parts = React.useMemo<ScorePart[]>(() => { try { return scoreParts(from.xml).filter((p) => p.plays); } catch { return []; } }, [from.xml]);
  const [id, setId] = React.useState(parts[0]?.id), part = parts.find((p) => p.id === id);
  const [first, setFirst] = React.useState(measure ?? 0), [n, setN] = React.useState(count);
  const start = part ? Math.min(first, part.bars - 1) : 0, most = part ? Math.max(1, Math.min(room, part.bars - start)) : 1, k = Math.min(n, most);
  const want = staffAt(chart, at[0], at[1], k, 'G');
  const take = React.useMemo(() => { try { return part ? takeFrom(from.xml, part.id, start, k, want, moved) : null; } catch { return null; } }, [from.xml, part, start, k, want.fifths, want.beats, want.type, moved]);
  const step = (label: string, value: number, shown: string, set: (x: number) => void, lo: number, hi: number) => (
    <div className="flex items-center gap-1 min-h-12">
      <span className="flex-1 min-w-0 bw-body-lg">{label}</span>
      <Key label={t('{what}: less', { what: label })} off={value <= lo} onClick={() => set(value - 1)} className="w-11"><Minus className="w-4 h-4" aria-hidden /></Key>
      <span className="bw-label-sm min-w-16 text-center" aria-live="polite">{shown}</span>
      <Key label={t('{what}: more', { what: label })} off={value >= hi} onClick={() => set(value + 1)} className="w-11"><Plus className="w-4 h-4" aria-hidden /></Key>
    </div>
  );
  const under = k === 1 ? t('It goes under bar {bar} of the chart.', { bar: at[1] + 1 }) : t('It goes under bars {from}–{to} of the chart.', { from: at[1] + 1, to: at[1] + k });
  return (
    <BwSheet tone="light" open zIndex={130} onClose={onClose} overline={<span className="normal-case break-all">{from.name ?? t('The song’s score')}</span>} title={t('Take a phrase')}
      footer={<PillButton spoken={t('Put it in the chart')} disabled={!take || !!take.time || take.silent} onClick={() => take && onTake({ xml: take.cut, bars: k, name: take.name, ...(take.up ? { up: take.up } : {}), ...(chart.key ? { key: chart.key } : {}) })}>{t('Add')}</PillButton>}>
      {!parts.length ? <p role="alert" className="bw-body-md">{t('No notes in this file.')}</p> : (
        <div className="flex flex-col gap-4">
          <div role="group" aria-label={t('Part')} className="flex flex-wrap gap-2">
            {parts.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === id} onClick={() => setId(p.id)} className={cn('h-11 max-w-full px-4 rounded-full border-[1.5px] border-foreground bw-label-md normal-case truncate', p.id === id && 'bg-foreground text-background')}><PartName name={p.name} /></button>
            ))}
          </div>
          <div>
            {step(t('From bar'), start, String(start + 1), setFirst, 0, (part?.bars ?? 1) - 1)}
            {step(t('Bars'), k, String(k), setN, 1, most)}
          </div>
          {take && <div data-take className="rounded-[16px] bg-card text-card-foreground p-4"><PhraseStaff xml={take.cut} semitones={take.up} zoom={1} min={0.4} label={t('{name}, from bar {bar}', { name: take.name, bar: start + 1 })} /></div>}
          <p role="status" className="bw-body-sm text-muted-foreground">
            {take?.time ? t('These bars are in {theirs}, the chart is in {ours} here.', { theirs: take.time, ours: `${want.beats}/${want.type}` }) : take?.silent ? t('Only rests in these bars.') : take?.up ? t('It moves to the chart’s key.') : under}
          </p>
        </div>
      )}
    </BwSheet>
  );
};
