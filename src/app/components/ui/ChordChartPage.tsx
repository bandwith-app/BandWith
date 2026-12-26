import React from 'react';
import { withoutPhrases } from '@/lib/songPage/charts';
import { usePhrases } from '@/lib/songPage/prefs';
import { chordLabel, type ChartBar, type SongChart } from '@/lib/ireal';
import { chordTokenSymbol, textSymbols, type MusicSymbolId } from '@/lib/musicSymbols';
import { unrollChart } from '@/lib/unrollChart';
import { cuesOf } from '@/lib/songPage/play';
import { signText } from '@/lib/songPage/signWords';
import { inkStyle, SongOverLayer, useBandInks } from './SongOver';
import { useChordTap } from './ChordShapes';
import { MusicSymbol, useMusicSymbolName } from './MusicSymbol';
import { ChevronDown } from '@/app/components/icons';
import { RhythmMarks } from '@/app/components/score/RhythmMarks';
import { PhraseStrip } from '@/app/components/score/PhraseStaff';
import { phraseAt } from '@/lib/phrase';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/songFormat';
import { transposeChart } from '@/lib/transpose';
import { useTranspose } from './Transpose';
import { FULL } from '@/lib/songPage/drawnCell';
import { chartSource, chartSummary, chordFits, chordFontSize, closingSign, type ChartPick, type ChordChartProps } from './ChordChart';

/** The editor: the bar, or the section's name, whose tools are open. */
const PICKED = 'bg-card shadow-[inset_0_0_0_2px_currentColor] text-foreground';

/** A bar line as tall as the bar, from the icons' own parts: pills (thin 1, thick 1.9) and dots, never touching. */
const BarLine: React.FC<{ id: 'repeat-start' | 'repeat-end' | 'final-bar' | 'double-bar' }> = ({ id }) => {
  const nameOf = useMusicSymbolName();
  const thin = <span className="w-[3px] rounded-full bg-current" />;
  const thick = <span className="w-[5.7px] rounded-full bg-current" />;
  const dots = (
    <span className="flex flex-col justify-center gap-[0.28em]">
      <span className="w-[3.5px] h-[3.5px] rounded-full bg-current" />
      <span className="w-[3.5px] h-[3.5px] rounded-full bg-current" />
    </span>
  );
  return (
    <span role="img" aria-label={nameOf(id)} data-symbol={id} className={cn('absolute inset-y-0 flex items-stretch gap-[2.5px]', id === 'repeat-start' ? 'left-0' : 'right-0')}>
      {id === 'repeat-start' ? <>{thick}{thin}{dots}</> : id === 'repeat-end' ? <>{dots}{thin}{thick}</> : id === 'final-bar' ? <>{thin}{thick}</> : <>{thin}{thin}</>}
    </span>
  );
};

/** What a bar shares with the others of its row, so that their chords stay level. */
interface Row {
  /** Signs over the bars (endings, segno, coda, fermata). */
  top: boolean;
  /** Lines of the band's words over the chords. */
  cues: number;
  /** Some bar of the row has a rhythm over its chords. */
  rhythm: boolean;
  /** Written under the bars (D.S. al Coda, Fine, 3×). */
  foot: boolean;
}
interface Around extends Row {
  /** Free bars this bar's words may run over. */
  cueSpan: number;
  /** The bar before, in this row, already drew the line between them. */
  shut: boolean;
  /** The ending this bar is in: where the bracket starts and stops. */
  volta?: { n: number; first: boolean; last: boolean; closed: boolean };
  words: string[];
  /** A coda sign to leave from ("To ⊕"), not the one to land on. */
  leave: boolean;
}

/**
 * One bar. Every marker is a symbol from the registry (src/lib/musicSymbols.ts):
 * bar lines, repeats, endings, segno / coda, fermata, time signature, the road
 * map written on it ("D.C. al Coda", "3×", "Fine").
 */
const Bar: React.FC<{ bar: ChartBar; muted: string; line: string; cell?: string; around: Around; /** Ticks figures are joined in: a beat. */ beat?: number; pick?: ChartPick }> = ({ bar, muted, line, cell, around: a, beat, pick }) => {
  const tr = useT();
  const tapOn = useChordTap(true);
  const closing = closingSign(bar);
  const marks = textSymbols(bar.text);
  const foot = marks.filter((m) => m.id !== 'to-coda');
  const toCoda = a.leave || marks.some((m) => m.id === 'to-coda');
  return (
    <div
      data-bar
      // Follow the tempo lights the bar being played (StageFollow: "section:bar").
      data-cell={cell}
      {...pick}
      className={cn('relative min-w-0 flex flex-col', a.words.length > 0 && 'z-[1]', pick && 'cursor-pointer rounded-[8px]', pick?.['data-picked'] && PICKED)}
      style={{
        paddingTop: `calc(${a.top ? '1.2em' : '0em'} + ${a.cues * 19 + (a.rhythm ? 23 : 0)}px + 0.2em)`,
        paddingBottom: a.foot ? 18 : 0,
        ...(bar.span && bar.span > 1 ? { gridColumn: `span ${bar.span}` } : {}),
      }}
    >
      {a.volta && (
        // The bracket runs over the whole ending, open at the corners like every outline; it closes where the ending goes back.
        <span aria-hidden data-volta={a.volta.n} className={cn('absolute top-[2px] left-0 h-[0.85em]', a.volta.last ? 'right-[4px]' : 'right-0')}>
          <span className={cn('absolute top-0 right-0 h-[2px] bg-current', a.volta.first ? 'left-[4.5px] rounded-l-full' : 'left-0', a.volta.last && 'rounded-r-full', a.volta.closed && 'right-[4.5px]')} />
          {a.volta.first && <span className="absolute left-0 top-[2.5px] bottom-0 w-[2px] rounded-full bg-current" />}
          {a.volta.closed && <span className="absolute right-0 top-[2.5px] bottom-0 w-[2px] rounded-full bg-current" />}
        </span>
      )}
      {a.top && (
        <span className="absolute left-[0.35em] right-[0.2em] top-[0.22em] flex items-center gap-[0.35em] text-[0.62em] leading-none">
          {bar.ending && <MusicSymbol id="ending" n={bar.ending} className="pl-[1px] pt-[2px] font-mono text-[12px]" />}
          {bar.segno && <MusicSymbol id="segno" size={1.7} page />}
          {bar.coda && !a.leave && <MusicSymbol id="coda" size={1.5} page />}
          {bar.fermata && <MusicSymbol id="fermata" size={1.4} />}
          {toCoda && (
            <span role="img" aria-label={tr('To coda')} data-symbol="to-coda" className="ml-auto flex items-center gap-1">
              <span className="bw-label-sm normal-case font-bold">{tr('To', { context: 'coda' })}</span> <MusicSymbol id="coda" size={1.5} page decorative />
            </span>
          )}
        </span>
      )}
      {a.words.map((w, i) => (
        <span
          key={i}
          data-cue
          className="absolute left-[6px] rounded-[4px] border-[1.5px] border-current px-1 text-[12px] leading-[15px] font-bold truncate"
          style={{ top: `calc(${a.top ? '1.2em' : '0em'} + ${(a.cues - a.words.length + i) * 19 + 1}px)`, maxWidth: `calc(${a.cueSpan * 100}% - 10px)` }}
        >
          {w}
        </span>
      ))}
      {bar.rhythm && (
        <span className={cn('absolute right-[2px]', bar.repeatStart ? 'left-[0.95em]' : 'left-[7px]')} style={{ top: `calc(${a.top ? '1.2em' : '0em'} + ${a.cues * 19 + 4}px)` }}>
          <RhythmMarks rhythm={bar.rhythm} beat={beat} />
        </span>
      )}
      <div className={cn('relative flex-1 min-w-0 min-h-[2.1em] flex items-center gap-[0.3em] py-[0.2em]', bar.repeatStart ? 'pl-[max(0.95em,23px)]' : 'pl-[0.4em]', closing === 'repeat-end' ? 'pr-[0.85em]' : closing ? 'pr-[0.6em]' : 'pr-[0.2em]', !bar.repeatStart && cn('border-l', a.shut ? 'border-transparent' : line))}>
        {bar.repeatStart && <BarLine id="repeat-start" />}
        {bar.time && <MusicSymbol id="time-signature" name={bar.time} className="text-[0.75em]" />}
        <span className={cn('flex-1 min-w-0 flex flex-wrap items-center gap-x-[0.5em]', bar.chords.length > 1 && 'justify-between')}>
          {bar.chords.map((c, i) => {
            const sym = chordTokenSymbol(c);
            if (sym) {
              return (
                <span key={i} data-chord={i} className={cn('font-semibold whitespace-nowrap flex-1 flex', muted, bar.chords.length === 1 && 'justify-center')}>
                  <MusicSymbol id={sym} size={sym === 'slash' ? 0.9 : 1.1} />
                </span>
              );
            }
            const label = chordLabel(c);
            const tap = tapOn(c, bar.chords.length === 1);
            return (
              // Chord-level follow (chordSync.ts): "section:bar" on the cell + the token index here.
              <span key={i} data-chord={i} {...tap} className={cn('font-semibold whitespace-nowrap', tap.className)} style={{ fontSize: chordFontSize(label, bar) }}>
                {label}
              </span>
            );
          })}
          {bar.end && <MusicSymbol id="end" className={cn('text-[0.5em]', muted)} />}
        </span>
        {closing && <BarLine id={closing} />}
      </div>
      {foot.length > 0 && (
        <span className="absolute right-0 bottom-[1px] flex items-center gap-[0.4em] bw-label-sm normal-case leading-[15px] whitespace-nowrap">
          {foot.map((m, i) => (
            <MusicSymbol key={i} id={m.id} n={m.n} text={m.text} className={m.id === 'comment' ? cn('truncate', muted) : 'not-italic font-bold'} />
          ))}
        </span>
      )}
    </div>
  );
};

/** Four bars a row: what each bar shares with its row, and the ending it is in. */
export function rowsOf(bars: ChartBar[]) {
  const rows: number[] = [], cols: number[] = [];
  let row = 0, col = 0;
  for (const b of bars) {
    const n = Math.min(4, b.span ?? 1);
    if (col + n > 4) { row++; col = 0; }
    rows.push(row);
    cols.push(col);
    col += n;
  }
  return { rows, cols };
}
function aroundOf(bars: ChartBar[], words: string[][], leaves: boolean[]): Around[] {
  const { rows } = rowsOf(bars);
  const volta: Around['volta'][] = bars.map(() => undefined);
  bars.forEach((b, i) => {
    if (!b.ending) return;
    let j = i;
    while (j + 1 < bars.length && !closingSign(bars[j]) && !bars[j + 1].ending && !bars[j + 1].repeatStart) j++;
    for (let x = i; x <= j; x++) volta[x] = { n: b.ending, first: x === i, last: x === j, closed: x === j && !!bars[j].repeatEnd };
  });
  const top = bars.map((b, i) => !!(volta[i] || b.segno || b.coda || b.fermata || textSymbols(b.text).some((m) => m.id === 'to-coda')));
  const foot = bars.map((b) => textSymbols(b.text).some((m) => m.id !== 'to-coda'));
  return bars.map((_, j) => {
    const mates = bars.flatMap((__, i) => (rows[i] === rows[j] ? [i] : []));
    let cueSpan = 1;
    while (rows[j + cueSpan] === rows[j] && !words[j + cueSpan].length) cueSpan++;
    return { rhythm: mates.some((i) => bars[i].rhythm), top: mates.some((i) => top[i]), foot: mates.some((i) => foot[i]), cues: Math.max(...mates.map((i) => words[i].length)), cueSpan, shut: rows[j - 1] === rows[j] && !!closingSign(bars[j - 1]), volta: volta[j], words: words[j], leave: leaves[j] };
  });
}

/** Phrases on the staff: after the last bar of each row, the pieces that lie under it. */
export function stripsOf(bars: ChartBar[]): Map<number, { on: number; from: number; bars: number; col: number }[]> {
  const out = new Map<number, { on: number; from: number; bars: number; col: number }[]>();
  if (!bars.some((b) => b.phrase)) return out;
  const { rows, cols } = rowsOf(bars);
  const over = bars.map((_, j) => phraseAt(bars, j));
  for (let j = 0; j < bars.length; ) {
    let k = j + 1;
    while (k < bars.length && over[k] === over[j] && rows[k] === rows[j]) k++;
    if (over[j] >= 0) { const end = rows.lastIndexOf(rows[j]); out.set(end, [...(out.get(end) ?? []), { on: over[j], from: j - over[j], bars: k - j, col: cols[j] }]); }
    j = k;
  }
  return out;
}

/** An ending's own time, in words: "2nd" is English only. */
const endingWords = (t: (key: string, vars?: Record<string, number>) => string, n: number): string =>
  n === 1 ? t('Play this the first time') : n === 2 ? t('Play this the second time') : n === 3 ? t('Play this the third time') : t('Play this on time {n}', { n });
/** A chord longer than this would make the whole chart too small to read from a stand: it shrinks by itself. */
const SMALLEST = 0.66;
/**
 * One size for every chord of the chart: the reader's, or the largest that fits the tightest
 * bar (a long chord, a repeat sign beside it). Older phones without container units keep the reader's.
 */
const oneSize = (chart: SongChart, size: number): string | undefined => {
  const fits = chart.sections.flatMap((s) => s.bars.flatMap((b) => b.chords.flatMap((c) => (chordTokenSymbol(c) ? [] : [chordFits(chordLabel(c), b)]))));
  return fits.length ? `max(${(size * SMALLEST).toFixed(2)}px, min(${size}px, ${Math.min(...fits).toFixed(3)}cqw))` : undefined;
};
/** What each sign asks, in plain words; the others keep their name. */
const plainWords = (t: (key: string) => string): Partial<Record<MusicSymbolId, string>> => ({
  'repeat-start': t('The repeat starts here'),
  'repeat-end': t('Go back and play it again'),
  segno: t('Segno: where D.S. goes back to'),
  coda: t('Coda: jump from the first one to the second, only after D.S. or D.C.'),
  'ds-al-coda': t('Back to the segno, then jump at the coda sign'),
  'ds-al-fine': t('Back to the segno, stop at Fine'),
  'dc-al-coda': t('Back to the start, then jump at the coda sign'),
  'dc-al-fine': t('Back to the start, stop at Fine'),
  fine: t('The song ends here, the last time'),
});
/** The signs this chart uses, and nothing else. */
const usedSigns = (chart: SongChart): { id: MusicSymbolId; n?: number }[] => {
  const out = new Map<string, { id: MusicSymbolId; n?: number }>();
  const add = (id: MusicSymbolId, n?: number) => out.set(id + (n ?? ''), { id, n });
  for (const s of chart.sections) for (const b of s.bars) {
    if (b.repeatStart) add('repeat-start');
    if (b.repeatEnd) add('repeat-end');
    if (b.ending) add('ending', b.ending);
    if (b.segno) add('segno');
    if (b.coda) add('coda');
    if (b.fermata) add('fermata');
    for (const m of textSymbols(b.text)) if (m.id !== 'comment') add(m.id === 'to-coda' ? 'coda' : m.id, m.n);
    for (const c of b.chords) { const id = chordTokenSymbol(c); if (id) add(id); }
  }
  return [...out.values()];
};

/**
 * The chart as the new song page draws it (`page` on ChordChartView): bar lines
 * as tall as the bar, ending brackets, the band's words, rhythm and phrases,
 * and a legend of the signs this chart uses.
 */
export const ChordChartPage: React.FC<ChordChartProps> = ({ chart: original, cells, pick, size, muted = 'text-muted-foreground', line = 'border-border', className, showSummary = true, showLegend = true }) => {
  const tr = useT();
  // Transposed for this reader (TransposeProvider), otherwise as saved.
  const { semitones } = useTranspose();
  // The editor shows what it writes, whatever this reader hides.
  const shown = usePhrases() || !!pick;
  const chart = React.useMemo(() => transposeChart(shown ? original : withoutPhrases(original), semitones), [original, semitones, shown]);
  const summary = chartSummary(chart);
  const nameOf = useMusicSymbolName();
  const played = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const b of unrollChart(chart)) if (!b.part) m.set(`${b.section}:${b.bar}`, (m.get(`${b.section}:${b.bar}`) ?? 0) + 1);
    return m;
  }, [chart]);
  // The coda sign to leave from comes first; the last one is where to land.
  const codas = chart.sections.flatMap((s, i) => s.bars.flatMap((b, j) => (b.coda ? [`${i}:${j}`] : [])));
  const signs = usedSigns(chart);
  const plain = plainWords(tr);
  const { inks } = useBandInks('');
  return (
    <div className="w-full" style={{ containerType: 'inline-size', fontSize: size }}>
      <div className={className ?? 'max-w-3xl mx-auto w-full flex flex-col gap-6 pt-4'} data-inked={!!inks?.chords || undefined} style={{ ...inkStyle(inks), position: 'relative', fontSize: oneSize(chart, size), lineHeight: 1.2 }} data-chart-size={size} {...{ [FULL]: cells ? '' : undefined }}>
        {showSummary && summary && <p className={cn('bw-label-sm normal-case', muted)}>{summary}</p>}
        {chart.sections.map((s, i) => {
          const times = Math.max(1, ...s.bars.map((_, j) => played.get(`${i}:${j}`) ?? 0));
          const around = aroundOf(s.bars, s.bars.map((b, j) => cuesOf(b, played.get(`${i}:${j}`) ?? 1).map((x) => signText(x, tr))), s.bars.map((_, j) => { const at = codas.indexOf(`${i}:${j}`); return at >= 0 && at < codas.length - 1; }));
          const words = cuesOf(s, times).map((x) => signText(x, tr));
          const strips = stripsOf(s.bars);
          // The standard names in the reader's language, as over the words.
          const name = s.label && s.label.length > 2 ? sectionLabel(s.label, tr) : s.label;
          return (
            <section key={i} data-chart-section={cells?.[i]?.[0]?.split(':')[0] ?? i} className="flex flex-col gap-1" aria-label={name ? tr('Section {name}', { name }) : undefined}>
              {(s.label || words.length > 0 || pick) && (
                <h3 data-chart-name={i} {...pick?.section(i)} className={cn('bw-label-md uppercase flex flex-wrap items-center gap-2', pick && 'self-start min-h-11 min-w-11 -ml-2 px-2 rounded-[8px] cursor-pointer', pick?.section(i)['data-picked'] && PICKED)}>
                  {/* A one-letter iReal mark is a rehearsal letter in a box; a name stays a heading. */}
                  {(s.label || pick) && <span className={cn('contents', muted)}>{s.label ? s.label.length <= 2 ? <MusicSymbol id="section" name={s.label} /> : name : tr('Untitled section')}</span>}
                  {words.map((w) => <span key={w} data-cue className="min-w-0 rounded-[4px] border-[1.5px] border-current px-1 normal-case font-sans font-bold text-[12px] leading-[15px] tracking-normal">{w}</span>)}
                </h3>
              )}
              <div data-chart-grid className="grid grid-cols-4 gap-y-[0.45em]" style={{ containerType: 'inline-size' }}>
                {s.bars.map((b, j) => (
                  <React.Fragment key={j}>
                    <Bar bar={b} muted={muted} line={line} cell={cells?.[i]?.[j] ?? `${i}:${j}`} pick={pick?.bar(cells?.[i]?.[j] ?? `${i}:${j}`)} around={around[j]} beat={/^(6|9|12)\/8$/.test(chart.time ?? '') ? 18 : 12} />
                    {strips.get(j)?.map((x) => <PhraseStrip key={x.on} phrase={s.bars[x.on].phrase!} from={x.from} bars={x.bars} col={x.col} first={x.on + x.from} cell={`${i}:${x.on}`} size={size} muted={muted} />)}
                  </React.Fragment>
                ))}
              </div>
            </section>
          );
        })}
        <p className={cn('bw-body-sm', muted)}>{chartSource(chart, tr)}</p>
        {showLegend && signs.length > 0 && (
          <details className={cn('group bw-body-sm', muted)}>
            <summary className="cursor-pointer min-h-11 inline-flex items-center gap-1.5 bw-label-sm normal-case list-none [&::-webkit-details-marker]:hidden">
              {tr('What the symbols mean')}
              <ChevronDown aria-hidden size={16} className="transition-transform group-open:rotate-180" />
            </summary>
            <dl data-legend className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-2 items-center pt-2 text-[16px]">
              {signs.map(({ id, n }) => (
                <React.Fragment key={id + (n ?? '')}>
                  <dt className="flex justify-center min-w-[2.5em] text-foreground"><MusicSymbol id={id} n={n} size={1.4} page decorative /></dt>
                  <dd className={cn('bw-body-sm', muted)}>{id === 'ending' ? endingWords(tr, n ?? 1) : plain[id] ?? nameOf(id, { n })}</dd>
                </React.Fragment>
              ))}
            </dl>
          </details>
        )}
        {!pick && <SongOverLayer lyrics="" view="chart" size={size} />}
      </div>
    </div>
  );
};
