import React from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet, FormError, PillButton, Selector } from '@/app/components/bw';
import { Check, Minus, Plus, RotateCcw, Upload } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { chordLabel, type SongChart } from '@/lib/ireal';
import { findTempo } from '@/lib/tempoFinder/find';
import { waveformPeaks } from '@/lib/audioDecode';
import { loadForAnalysis, MAX_BYTES, type LoadResult } from '@/lib/chordAnalyzer/load';
import { beatEdges, cellsToChart, unresolved, type Cell } from '@/lib/chordAnalyzer/grid';
import { runAnalysis } from '@/lib/chordAnalyzer/runAnalysis';
import { RATE } from '@/lib/chordAnalyzer/triads';
import { BpmField } from './BpmField';
import { pickerAccept } from '@/lib/filePick';

/*
 * Chords from a recording (Chord Analyzer prototype, 12-15; local dev flag,
 * src/lib/chordAnalyzer/flag.ts). The musician picks their own file (kept in
 * memory, never uploaded), confirms the tempo and the first downbeat, gets a
 * major or minor triad per beat where the sound is clear, decides every
 * uncertain or quiet beat, and applies the grid to the sheet's draft. 4/4 at
 * a steady tempo only. Nothing is guessed beyond the triads: no key,
 * sections or extensions.
 */

type Step = 'pick' | 'loading' | 'beat' | 'analyzing' | 'review' | 'replace';

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const NO_CHORD = 'N.C.';
const PEAKS = 160;

export interface AnalyzeAudioSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** The song's confirmed tempo, if any (else a guess from the recording). */
  bpm?: number | null;
  /** The song's time signature: the prototype reads 4/4 only. */
  timeSignature?: string | null;
  /** The sheet already has a chord chart: applying replaces it (after a yes). */
  hasChart: boolean;
  onApply: (chart: SongChart) => void;
}

/** A Selector here: inverse when chosen, an outline otherwise (as in the song picker). */
const onSheet = (active: boolean) => (active ? 'bg-foreground text-background' : 'border-foreground/85 text-foreground');

export const AnalyzeAudioSheet: React.FC<AnalyzeAudioSheetProps> = ({ open, onClose, title, bpm: songBpm, timeSignature, hasChart, onApply }) => {
  const t = useT();
  const [step, setStep] = React.useState<Step>('pick');
  const [error, setError] = React.useState<string | null>(null);
  const [audio, setAudio] = React.useState<{ samples: Float32Array; durationMs: number } | null>(null);
  const [bpm, setBpm] = React.useState('');
  const [downbeatMs, setDownbeatMs] = React.useState(0);
  const [cells, setCells] = React.useState<Cell[]>([]);
  const [history, setHistory] = React.useState<Cell[][]>([]);
  const [selected, setSelected] = React.useState<number | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const controller = React.useRef<AbortController | null>(null);
  const notFourFour = !!timeSignature && timeSignature !== '4/4';

  // Everything goes when the sheet closes: samples, cells, any analysis still running.
  const reset = React.useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setStep('pick');
    setError(null);
    setAudio(null);
    setCells([]);
    setHistory([]);
    setSelected(null);
  }, []);
  React.useEffect(() => {
    if (!open) reset();
  }, [open, reset]);
  React.useEffect(() => () => controller.current?.abort(), []);

  const peaks = React.useMemo(() => (audio ? Array.from(waveformPeaks(audio.samples, PEAKS)) : []), [audio]);
  const grid = React.useMemo(
    () => (audio ? beatEdges({ downbeatMs, bpm: Number(bpm), durationMs: audio.durationMs }) : null),
    [audio, downbeatMs, bpm],
  );

  const loadError = (r: Extract<LoadResult, { ok: false }>['reason']) =>
    r === 'too_big'
      ? t('This file is over {mb} MB. Pick a shorter excerpt.', { mb: MAX_BYTES / 1024 / 1024 })
      : r === 'too_long'
        ? t('This recording is over 60 seconds. Pick a shorter excerpt.')
        : r === 'not_audio'
          ? t('Pick an audio file.')
          : t('This file can’t be read on this device. Try another format.');

  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setStep('loading');
    const r = await loadForAnalysis(file);
    if (!r.ok) {
      setError(loadError(r.reason));
      setStep('pick');
      return;
    }
    setAudio({ samples: r.samples, durationMs: r.durationMs });
    const found = songBpm || findTempo(r.samples, RATE)?.bpm;
    setBpm(found ? String(Math.round(found)) : '');
    setDownbeatMs(0);
    setStep('beat');
  };

  const analyze = async () => {
    if (!audio || !grid?.edgesMs.length) return;
    const c = new AbortController();
    controller.current = c;
    setError(null);
    setStep('analyzing');
    try {
      const out = await runAnalysis({ samples: audio.samples, sampleRate: RATE, edgesMs: grid.edgesMs }, c.signal);
      if (c.signal.aborted) return;
      setCells(out);
      setHistory([]);
      setSelected(unresolved(out)[0] ?? null);
      setStep('review');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setError(t('The chords couldn’t be found in this recording. You can still import them or type them in.'));
      setStep('beat');
    } finally {
      if (controller.current === c) controller.current = null;
    }
  };

  const setCell = (i: number, token: string) => {
    setHistory((h) => [...h, cells]);
    const next = cells.map((c, k) => (k === i ? { ...c, token } : c));
    setCells(next);
    const open = unresolved(next);
    setSelected(open.find((k) => k > i) ?? open[0] ?? null);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setCells(prev);
  };

  const open_ = unresolved(cells);
  const apply = () => {
    if (open_.length) return;
    onApply(cellsToChart(cells, { title, bpm: Number(bpm) || undefined }));
    onClose();
  };

  const beatMs = Number(bpm) > 0 ? 60000 / Number(bpm) : 0;
  const nudge = (by: number) => setDownbeatMs((v) => Math.max(0, Math.min(audio ? audio.durationMs - 1 : 0, Math.round(v + by))));

  const footer =
    step === 'beat' ? (
      <PillButton onClick={() => void analyze()} disabled={!grid?.edgesMs.length}>
        {t('Find chords')}
      </PillButton>
    ) : step === 'analyzing' ? (
      <PillButton variant="outline" onClick={() => controller.current?.abort() ?? undefined} data-cancel-analysis>
        {t('Cancel')}
      </PillButton>
    ) : step === 'review' ? (
      <BottomAction words={t('Apply')} about={open_.length ? t('{n} beats to check', { n: open_.length }) : null} spoken={t('Apply to draft')} icon={<Check className="w-5 h-5" />} onClick={() => (hasChart ? setStep('replace') : apply())} disabled={open_.length > 0} />
    ) : step === 'replace' ? (
      <div className="flex flex-col gap-2">
        <BottomAction words={t('Replace')} about={t('The chord chart you have now')} spoken={t('Replace the chord chart')} onClick={apply} />
        <PillButton variant="outline" onClick={() => setStep('review')}>
          {t('Back to the chords')}
        </PillButton>
      </div>
    ) : undefined;

  return (
    <BwSheet open={open} onClose={onClose} overline={title} title={t('Chords from a recording')} footer={footer} tone="light" zIndex={140}>
      <div className="flex flex-col gap-4" data-testid="analyze-audio">
        {error && <FormError>{error}</FormError>}

        {(step === 'pick' || step === 'loading') && (
          <>
            <p className="bw-body-md">
              {notFourFour
                ? t('For now this works on songs in 4/4 only.')
                : t('Pick your own recording of this song, 20 to 30 seconds is best. It stays on this device: nothing is uploaded.')}
            </p>
            {!notFourFour && (
              <PillButton variant="outline" icon={<Upload className="w-4 h-4" />} onClick={() => fileInput.current?.click()} loading={step === 'loading'} fullWidth={false} className="self-start">
                {t('Choose a recording')}
              </PillButton>
            )}
            <p className="bw-body-sm text-muted-foreground">{t('Up to 60 seconds and 10 MB. Major and minor chords only, at a steady tempo.')}</p>
            <input ref={fileInput} type="file" accept={pickerAccept('audio/*')} className="hidden" aria-hidden tabIndex={-1} onChange={(e) => void pickFile(e)} data-analyze-input />
          </>
        )}

        {(step === 'beat' || step === 'analyzing') && audio && (
          <>
            <BpmField value={bpm} onChange={setBpm} />
            <div className="flex flex-col gap-2">
              <span className="bw-label-sm text-muted-foreground">{t('Tap the first downbeat')}</span>
              <button
                type="button"
                className="relative h-24 w-full rounded-[16px] bg-foreground/10 overflow-hidden flex items-center gap-px px-1"
                aria-label={t('First downbeat at {s} s. Tap the waveform to move it.', { s: (downbeatMs / 1000).toFixed(2) })}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setDownbeatMs(Math.round(((e.clientX - r.left) / r.width) * audio.durationMs));
                }}
                data-waveform
              >
                {peaks.map((p, i) => (
                  <span key={i} className="flex-1 rounded-full bg-foreground/50" style={{ height: `${Math.max(4, p * 100)}%` }} aria-hidden />
                ))}
                {grid?.edgesMs
                  .filter((_, i) => i % 4 === 0)
                  .map((ms) => (
                    <span key={ms} className="absolute top-0 bottom-0 w-px bg-foreground/40" style={{ left: `${(ms / audio.durationMs) * 100}%` }} aria-hidden />
                  ))}
                <span className="absolute top-0 bottom-0 w-[3px] bg-accent" style={{ left: `${(downbeatMs / audio.durationMs) * 100}%` }} aria-hidden data-downbeat />
              </button>
              <div className="flex items-center gap-2">
                <PillButton size="sm" variant="outline" fullWidth={false} icon={<Minus className="w-4 h-4" />} onClick={() => nudge(-50)} aria-label={t('Earlier')}>
                  {t('Earlier')}
                </PillButton>
                <PillButton size="sm" variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => nudge(50)} aria-label={t('Later')}>
                  {t('Later')}
                </PillButton>
                {beatMs > 0 && (
                  <PillButton size="sm" variant="ghost" fullWidth={false} onClick={() => nudge(beatMs)}>
                    {t('Next beat')}
                  </PillButton>
                )}
              </div>
            </div>
            {grid && (
              <p className="bw-body-sm text-muted-foreground" role="status">
                {grid.edgesMs.length
                  ? t((grid.edgesMs.length - 1) / 4 === 1 ? '{bars} bar of 4/4. Left out: {before} s before, {after} s after.' : '{bars} bars of 4/4. Left out: {before} s before, {after} s after.', {
                      bars: (grid.edgesMs.length - 1) / 4,
                      before: (grid.leftOut.beforeMs / 1000).toFixed(1),
                      after: (grid.leftOut.afterMs / 1000).toFixed(1),
                    })
                  : t('No full bar of 4/4 after the first downbeat. Check the tempo.')}
              </p>
            )}
            {step === 'analyzing' && <p className="bw-body-md" role="status">{t('Finding the chords…')}</p>}
          </>
        )}

        {(step === 'review' || step === 'replace') && (
          <>
            {step === 'replace' ? (
              <p className="bw-body-md" role="alert">
                {t('This replaces the chord chart in the sheet. Undo in the sheet puts the old one back.')}
              </p>
            ) : (
              <p className="bw-body-sm text-muted-foreground">
                {t('A question mark is a beat the sound didn’t make clear, a dash a quiet one: choose a chord, or No chord, for each.')}
              </p>
            )}
            <div className="flex flex-col gap-2" role="grid" aria-label={t('Chords, one a beat')}>
              {Array.from({ length: cells.length / 4 }, (_, b) => (
                <div key={b} role="row" className="grid grid-cols-[2rem_repeat(4,1fr)] gap-1 items-center">
                  <span className="bw-label-sm text-muted-foreground">{b + 1}</span>
                  {cells.slice(b * 4, b * 4 + 4).map((c, k) => {
                    const i = b * 4 + k;
                    const label = c.token ? (c.token === NO_CHORD ? t('No chord') : chordLabel(c.token)) : c.state === 'quiet' ? '–' : '?';
                    return (
                      <button
                        key={i}
                        type="button"
                        role="gridcell"
                        aria-selected={selected === i}
                        aria-label={t('Bar {bar}, beat {beat}: {chord}', { bar: b + 1, beat: k + 1, chord: c.token ? label : c.state === 'quiet' ? t('quiet, to check') : t('unclear, to check') })}
                        onClick={() => setSelected(i)}
                        className={cn(
                          'h-11 rounded-[12px] border bw-label-md normal-case',
                          c.token ? 'border-foreground/30' : 'border-accent border-dashed',
                          selected === i && 'bg-foreground text-background',
                        )}
                        data-cell={c.token ? 'set' : c.state}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            {step === 'review' && selected !== null && (
              <div className="flex flex-col gap-4" role="group" aria-label={t('Chord for bar {bar}, beat {beat}', { bar: Math.floor(selected / 4) + 1, beat: (selected % 4) + 1 })}>
                <div className="flex flex-wrap gap-x-2 gap-y-4">
                  {selected > 0 && cells[selected - 1].token && (
                    <Selector size="sm" selected={false} onClick={() => setCell(selected, cells[selected - 1].token as string)} className={onSheet(false)}>
                      {t('Same as before')}
                    </Selector>
                  )}
                  <Selector size="sm" selected={cells[selected].token === NO_CHORD} onClick={() => setCell(selected, NO_CHORD)} className={onSheet(cells[selected].token === NO_CHORD)}>
                    {t('No chord')}
                  </Selector>
                </div>
                {[false, true].map((minor) => (
                  <div key={String(minor)} className="flex flex-wrap gap-x-1 gap-y-4">
                    {ROOTS.map((r) => {
                      const tok = minor ? `${r}-` : r;
                      return (
                        <Selector key={tok} size="sm" selected={cells[selected].token === tok} onClick={() => setCell(selected, tok)} className={cn('normal-case', onSheet(cells[selected].token === tok))}>
                          {chordLabel(tok)}
                        </Selector>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
            {step === 'review' && history.length > 0 && (
              <PillButton size="sm" variant="ghost" fullWidth={false} className="self-start" icon={<RotateCcw className="w-4 h-4" />} onClick={undo}>
                {t('Undo')}
              </PillButton>
            )}
          </>
        )}
      </div>
    </BwSheet>
  );
};
