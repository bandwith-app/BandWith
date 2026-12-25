import React from 'react';
import { AlertTriangle, FileMusic, Mic, RotateCcw, Upload, X } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { ChordChartView } from '@/app/components/ui/ChordChart';
import { useOnlyMine } from '@/lib/songBand';
import { useT } from '@/lib/i18n';
import { chartBarCount, chordLabel } from '@/lib/ireal';
import { structureRows } from '@/lib/songDraft';
import { chordsMissingFromChart } from '@/lib/songFormat';
import type { SongEdit } from '../useSongEdit';
import { EditorNote } from './parts';

/** The song by bars, as the band reads it: where it comes from, another one, none. */
export const EditorChart: React.FC<{ edit: SongEdit; onImport: () => void; onRemove: () => void; onAnalyze?: () => void }> = ({ edit, onImport, onRemove, onAnalyze }) => {
  const t = useT();
  const mine = useOnlyMine();
  const { draft, beforeAnalysis, setBeforeAnalysis } = edit;
  const { chart, lyrics } = draft;
  const missing = React.useMemo(() => chordsMissingFromChart(lyrics, chart), [lyrics, chart]);
  const rows = React.useMemo(() => (chart ? [] : structureRows(lyrics, null).filter((r) => r.name || r.lines)), [lyrics, chart]);
  const analyze = onAnalyze && (
    <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Mic className="w-4 h-4" />} onClick={onAnalyze} data-analyze-audio>
      {t('Analyze audio')}
    </PillButton>
  );
  if (!chart)
    return (
      <div className="flex flex-col gap-5 max-w-3xl">
        <p className="bw-body-lg text-muted-foreground max-w-[46ch]">{mine ? t('No chart yet. With one, you read the song by bars. It comes from iReal Pro or a MusicXML file.') : t('No chart yet. With one, the band reads the song by bars. It comes from iReal Pro or a MusicXML file.')}</p>
        <PillButton variant="outline" size="md" fullWidth={false} className="self-start" icon={<Upload className="w-4 h-4" />} onClick={onImport}>
          {t('Import a chart')}
        </PillButton>
        {analyze}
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
  const bars = chartBarCount(chart);
  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      <div className="flex items-center gap-2 pl-4 pr-2 py-2 rounded-[16px] bg-card text-card-foreground">
        <FileMusic className="w-5 h-5 shrink-0 mr-1" aria-hidden />
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="bw-body-lg truncate">{chart.title || t('Chord chart')}</span>
          <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{bars === 1 ? t('1 bar') : t('{count} bars', { count: bars })}</span>
        </span>
        <IconButton label={t('Replace the chart')} icon={<Upload />} variant="ghost" onClick={onImport} />
        <IconButton label={t('Remove the chart')} icon={<X />} variant="ghost" onClick={onRemove} />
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
                edit.set('chart', beforeAnalysis.chart);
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
      {missing.length > 0 && <EditorNote icon={<AlertTriangle aria-hidden />}>{t('On the words but not in the chart: {chords}', { chords: missing.map(chordLabel).join(', ') })}</EditorNote>}
      <ChordChartView chart={chart} size={24} className="w-full flex flex-col gap-6 pt-2" />
      {analyze}
    </div>
  );
};
