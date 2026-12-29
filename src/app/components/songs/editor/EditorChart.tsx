import React from 'react';
import { FileMusic, Mic, Music2, Plus, RotateCcw, Trash2, Upload } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { ChordChartView } from '@/app/components/ui/ChordChart';
import { cn } from '@/app/components/ui/utils';
import { useOnlyMine } from '@/lib/songBand';
import { useT } from '@/lib/i18n';
import { chartBarCount, type SongChart } from '@/lib/ireal';
import { structureRows } from '@/lib/songDraft';
import { sectionLabel, songChords } from '@/lib/songFormat';
import { addSection, blankChart, fromWords } from '@/lib/songPage/build';
import { toToken } from '@/lib/songPage/charts';
import { foldChart, hasRoad, playOut, writtenOut } from '@/lib/songPage/play';
import type { SongEdit } from '../useSongEdit';
import { ChordsCheck } from './ChordsCheck';
import { EditorNote } from './parts';
import { useSuggesting } from './suggesting';
import type { BarsBox } from './useBars';
import { NAMES } from './useWordsBox';

/** The song by bars, as the band reads it: a tap on a bar or a section corrects it (useBars). */
export const EditorChart: React.FC<{
  edit: SongEdit;
  bars: BarsBox;
  onChange: (chart: SongChart | null) => void;
  /** The words, or the chart, moved to the song's key. */
  onFix: (to: Partial<SongEdit['draft']>) => void;
  onImport: () => void;
  onAnalyze?: () => void;
  /** The shapes of its chords; on a phone, how it reads too. */
  look: React.ReactNode;
}> = ({ edit, bars, onChange, onFix, onImport, onAnalyze, look }) => {
  const t = useT();
  const mine = useOnlyMine();
  const suggest = useSuggesting();
  const { draft, beforeAnalysis, setBeforeAnalysis } = edit;
  const { chart, lyrics } = draft;
  const [full, setFull] = React.useState(false);
  const rows = React.useMemo(() => (chart ? [] : structureRows(lyrics, null).filter((r) => r.name || r.lines)), [lyrics, chart]);
  const fold = React.useMemo(() => (chart ? foldChart(chart) : null), [chart]);
  const road = hasRoad(chart);
  const out = React.useMemo(() => (chart && road && full ? writtenOut(chart) : null), [chart, road, full]);
  const analyze = onAnalyze && (
    <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Mic className="w-4 h-4" />} onClick={onAnalyze} data-analyze-audio>
      {t('Analyze audio')}
    </PillButton>
  );
  const countOf = (n: number) => (n === 1 ? t('1 bar') : t('{count} bars', { count: n }));
  const first = toToken(draft.key) ?? 'C';
  const start = () => ({ title: draft.title.trim(), key: draft.key, bpm: Number(draft.bpm) || null, time_signature: draft.timeSignature, lyrics });
  const begin = (next: SongChart) => {
    onChange(next);
    bars.open([0, 0]);
  };
  if (!chart) {
    const onWords = songChords(lyrics).some((c) => toToken(c));
    return (
      <div className="flex flex-col gap-5 max-w-3xl">
        {bars.removed && (
          <EditorNote
            action={
              <PillButton size="sm" variant="outline" fullWidth={false} icon={<RotateCcw className="w-4 h-4" />} onClick={() => onChange(bars.removed)}>
                {t('Undo')}
              </PillButton>
            }
          >
            {suggest
              ? t('Chart removed: {what}.', { what: `${bars.removed.title || t('Chord chart')}, ${countOf(chartBarCount(bars.removed))}` })
              : t('Chart removed: {what}. Until you save, nothing is lost.', { what: `${bars.removed.title || t('Chord chart')}, ${countOf(chartBarCount(bars.removed))}` })}
          </EditorNote>
        )}
        <p className="bw-body-lg text-muted-foreground max-w-[46ch]">{mine ? t('No chart yet. With one, you read the song by bars.') : t('No chart yet. With one, the band reads the song by bars.')}</p>
        <div className="flex flex-wrap gap-2">
          {onWords && (
            <PillButton size="md" variant="dark" fullWidth={false} icon={<Music2 className="w-4 h-4" />} onClick={() => begin(fromWords(start()))}>
              {t('From the chords on the words')}
            </PillButton>
          )}
          <PillButton size="md" variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => begin(addSection(blankChart(start()), 'Verse', first))}>
            {t('Write it by hand')}
          </PillButton>
          <PillButton variant="outline" size="md" fullWidth={false} icon={<Upload className="w-4 h-4" />} onClick={onImport}>
            {t('Import a chart')}
          </PillButton>
          {analyze}
        </div>
        {onWords && <p className="bw-body-md text-muted-foreground max-w-[46ch] -mt-2">{t('From the words you get one bar for each chord. Then you correct the ones that last longer.')}</p>}
        {rows.length > 0 && (
          <div className="flex flex-col gap-2 pt-2">
            <h2 className="bw-label-sm text-muted-foreground">{t('The song’s sections, from the words')}</h2>
            <ol aria-label={t('Structure')} className="flex flex-col gap-2">
              {rows.map((r, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-[16px] bg-card text-card-foreground px-4 py-3">
                  <span className="bw-label-md">{r.name || t('Untitled section')}</span>
                  {r.lines > 0 && <span className="bw-body-sm text-muted-foreground">· {r.lines === 1 ? t('1 line') : t('{n} lines', { n: r.lines })}</span>}
                  {r.chords.length > 0 && <span className="bw-body-sm font-mono normal-case">· {r.chords.join(' ')}</span>}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    );
  }
  const count = chartBarCount(chart);
  const played = playOut(chart).reduce((n, p) => n + p.bars.length, 0);
  const view = (on: boolean, label: string, to: boolean) => (
    <button type="button" aria-pressed={on} onClick={() => setFull(to)} className={cn('min-h-11 rounded-full px-4 bw-label-sm whitespace-nowrap', on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground')}>
      {label}
    </button>
  );
  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      <div className="flex items-center gap-2 pl-4 pr-2 py-2 rounded-[16px] bg-card text-card-foreground">
        <FileMusic className="w-5 h-5 shrink-0 mr-1" aria-hidden />
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-body-lg">{t('Chart')}</span>
          <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
            {countOf(count)}
            {played > count && ` · ${t('{count} played', { count: played, context: 'bars' })}`}
          </span>
        </span>
        <PillButton size="sm" variant="outline" fullWidth={false} aria-label={t('Replace the chart')} onClick={onImport}>
          {t('Replace')}
        </PillButton>
        {/* A suggestion changes the band's chart, it can't take it away. */}
        {!suggest?.hasChart && <IconButton label={t('Remove the chart', { context: 'song' })} icon={<Trash2 />} variant="ghost" size="sm" onClick={bars.remove} />}
      </div>
      {chart.source === 'audio-analysis' && beforeAnalysis && (
        <EditorNote
          action={
            <PillButton
              size="sm"
              variant="outline"
              fullWidth={false}
              icon={<RotateCcw className="w-4 h-4" />}
              onClick={() => {
                onChange(beforeAnalysis.chart);
                setBeforeAnalysis(null);
              }}
            >
              {beforeAnalysis.chart ? t('Undo: put the previous chart back') : t('Undo')}
            </PillButton>
          }
        >
          {t('New chords from your recording. Save to keep them.')}
        </EditorNote>
      )}
      <ChordsCheck draft={draft} onChange={onFix} />
      {fold && (
        <EditorNote
          action={
            <PillButton
              size="sm"
              variant="outline"
              fullWidth={false}
              onClick={() => {
                bars.stop();
                onChange(fold);
              }}
            >
              {t('Use repeats')}
            </PillButton>
          }
        >
          {chartBarCount(fold) === 1
            ? t('The same bars come back. With repeat signs it’s {short} bar, not {long}.', { short: 1, long: count })
            : t('The same bars come back. With repeat signs it’s {short} bars, not {long}.', { short: chartBarCount(fold), long: count })}
        </EditorNote>
      )}
      {/* One line where there is room: in Laptop pose and on a phone on its side the bars start higher. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {road && (
          <div role="group" aria-label={t('How the chart is shown')} className="self-start flex max-w-full rounded-full bg-card p-1 overflow-x-auto scrollbar-hide">
            {view(!full, t('With repeats'), false)}
            {view(full, t('Every bar'), true)}
          </div>
        )}
        <p className="bw-body-sm text-muted-foreground">{t('Tap a bar or a section’s name to change it.')}</p>
        <span className="@min-[560px]:ml-auto flex flex-wrap gap-2">{look}</span>
      </div>
      <div data-bars className="-mt-2">
        <ChordChartView page chart={out?.chart ?? chart} cells={out?.cells} pick={out ? written(bars.pick, out.cells) : bars.pick} size={24} showSummary={false} className="w-full flex flex-col gap-6" />
      </div>
      <div role="group" aria-label={t('Add a section')} className="flex flex-col gap-2">
        <span className="bw-label-sm text-muted-foreground">{t('Add a section')}</span>
        <div className="flex flex-wrap gap-2">
          {[...NAMES, 'Coda'].map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => {
                onChange(addSection(chart, x, first));
                bars.open([chart.sections.length, 0]);
              }}
              className="h-11 px-4 rounded-full border border-border bw-label-sm whitespace-nowrap inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden />
              {sectionLabel(x, t)}
            </button>
          ))}
        </div>
      </div>
      {analyze}
    </div>
  );
};

/** Written out in full, a section is the one it is written in. */
const written = (pick: BarsBox['pick'], cells: string[][]): BarsBox['pick'] => ({ ...pick, section: (i) => pick.section(Number(cells[i][0].split(':')[0])) });
