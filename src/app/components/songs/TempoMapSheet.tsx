/**
 * Tempo map, the review screen (plan part T4): an admin makes the song's
 * tempo map from a click stem (T1) or a MIDI tempo track (T2), checks it on
 * the track's waveform with a preview click, moves bar 1 ("first downbeat
 * at", L4), fixes or adds a tempo change, and saves it on the song. The
 * band's screens then follow the track bar by bar (tempoMap.ts).
 *
 * Opened from the song form under live v2 when the song has a stored track.
 * The files read here (the click stem, the MIDI file) stay on the device.
 */
import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton } from '@/app/components/bw';
import { Check, FileMusic, Minus, Plus, Square, Play, Upload, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useOnlyMine } from '@/lib/songBand';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { userMessage } from '@/lib/userError';
import { barMs, type Meter } from '@/lib/meter';
import { audioKey, tempoMapFor, TEMPO_MAX_BPM, TEMPO_MIN_BPM, type TempoMap, type TempoSegment, type TempoSource } from '@/lib/tempoMap';
import { clickBeats, clickSegments, guessDownbeat, midiSegments, parseMidiTempo } from '@/lib/tempoSources';
import { beatTimes, decodeMono, waveformPeaks } from '@/lib/audioDecode';
import { detectBar1, type Bar1Guess } from '@/lib/trackBar1';

const BUCKETS = 600;
const NUDGE_SMALL = 10;
const NUDGE_BIG = 100;

/** "1:05.250" */
export function clockMs(ms: number): string {
  const v = Math.max(0, Math.round(ms));
  const m = Math.floor(v / 60000);
  const s = Math.floor((v % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(v % 1000).padStart(3, '0')}`;
}

/** A picked file's bytes (FileReader where a File has no arrayBuffer: older WebViews). */
function fileBytes(f: File): Promise<ArrayBuffer> {
  if (typeof f.arrayBuffer === 'function') return f.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(f);
  });
}

export interface TempoMapSheetProps {
  songTitle?: string;
  /** songs.audio_url as stored: the map is made for this file. */
  audio: string;
  /** The track's bytes (the stored file, fetched); null while it can't be had. */
  loadTrack: () => Promise<ArrayBuffer | null>;
  /** The song's BPM (the form's) and meter: how the map counts. */
  songBpm: number | null;
  meter: Meter;
  /** What is saved now (songs.tempo_map raw, songs.first_downbeat_ms). */
  stored: { tempoMap: unknown; firstDownbeatMs: number | null };
  onClose: () => void;
  onSave: (map: TempoMap | null, firstDownbeatMs: number | null) => Promise<unknown>;
  /** No BPM on the song yet: the one the map starts with, for the form. */
  onBpm?: (bpm: number) => void;
}

export const TempoMapSheet: React.FC<TempoMapSheetProps> = ({ songTitle, audio, loadTrack, songBpm, meter, stored, onClose, onSave, onBpm }) => {
  const t = useT();
  const mine = useOnlyMine();
  const own = React.useMemo(() => tempoMapFor(stored.tempoMap, audio), [stored.tempoMap, audio]);
  // A map saved for another file (the track was replaced): made again from here.
  const stale = !own && !!stored.tempoMap;
  const [segments, setSegments] = React.useState<TempoSegment[]>(own?.segments ?? []);
  const [source, setSource] = React.useState<TempoSource>(own?.source ?? 'tap');
  const [downbeat, setDownbeatValue] = React.useState<number>(stored.firstDownbeatMs ?? 0);
  // Bar 1 is set (saved, or moved here): Remove keeps it; never set, it stays unset.
  const [downbeatSet, setDownbeatSet] = React.useState(stored.firstDownbeatMs != null);
  const setDownbeat = React.useCallback((v: number | ((old: number) => number)) => {
    setDownbeatValue(v);
    setDownbeatSet(true);
  }, []);
  // Live-ready songs §6: where bar 1 seems to be in the track, while it is not set.
  const [guess, setGuess] = React.useState<Bar1Guess | null>(null);
  const [guessUsed, setGuessUsed] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  // The track, decoded once for the waveform and the preview.
  const [track, setTrack] = React.useState<{ peaks: Float32Array; durationMs: number; buffer: AudioBuffer } | null>(null);
  const [trackFailed, setTrackFailed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    void (async () => {
      const data = await loadTrack().catch(() => null);
      const dec = data ? await decodeMono(data, 8000) : null;
      if (!live) return;
      if (!dec) {
        setTrackFailed(true);
        return;
      }
      setTrack({ peaks: waveformPeaks(dec.samples, BUCKETS), durationMs: (dec.samples.length / dec.sampleRate) * 1000, buffer: dec.buffer });
      if (stored.firstDownbeatMs == null) setGuess(detectBar1(dec.samples, dec.sampleRate, { bpm: songBpm }));
    })();
    return () => {
      live = false;
    };
    // The track is read once a time the sheet opens; the BPM it compares the count-in with is the one then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadTrack]);

  const beatsPerBar = songBpm ? Math.max(1, Math.round((barMs(meter, songBpm) * songBpm) / 60000)) : meter.beats.length;
  // The click to check by: the map, or with none yet the song's own tempo from bar 1.
  const clickSegs: TempoSegment[] = segments.length ? segments : songBpm ? [{ at: downbeat, bpm: songBpm }] : [];

  const fromClick = async (file: File) => {
    setBusy(t('Finding the clicks…'));
    setNote(null);
    setError(null);
    try {
      const dec = await decodeMono(await fileBytes(file), 22050);
      const clicks = dec ? clickBeats(dec.samples, dec.sampleRate) : [];
      const seg = clickSegments(clicks, songBpm);
      if (seg.length === 0) {
        setNote(t('No clicks found in that file. Pick the click track on its own.'));
        return;
      }
      setSegments(seg);
      setSource('click');
      setDownbeat(guessDownbeat(clicks) ?? seg[0].at);
      if (!songBpm && onBpm) onBpm(Math.round(seg[0].bpm));
      haptic.confirm();
      setNote(t('{n} clicks found. Listen to check it.', { n: clicks.length }));
    } catch {
      setNote(t('That file can’t be read here.'));
    } finally {
      setBusy(null);
    }
  };

  const fromMidi = async (file: File) => {
    setBusy(t('Reading the tempo track…'));
    setNote(null);
    setError(null);
    try {
      const midi = parseMidiTempo(new Uint8Array(await fileBytes(file)));
      if (!midi) {
        setNote(t('That is not a MIDI file we can read. Export it as a standard MIDI file.'));
        return;
      }
      const seg = midiSegments(midi, meter);
      setSegments(seg);
      setSource('midi');
      if (!songBpm && onBpm) onBpm(Math.round(seg[0].bpm));
      haptic.confirm();
      setNote(t('Read from the MIDI file. Listen to check it.'));
    } catch {
      setNote(t('That file can’t be read here.'));
    } finally {
      setBusy(null);
    }
  };

  // ── Preview: the track with a click on the map's beats ──
  const preview = React.useRef<{ ctx: AudioContext; stop: () => void } | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const stopPreview = React.useCallback(() => {
    preview.current?.stop();
    preview.current = null;
    setPlaying(false);
  }, []);
  React.useEffect(() => stopPreview, [stopPreview]);
  const startPreview = () => {
    if (!track) return;
    const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const from = Math.max(0, downbeat - 1000);
    const t0 = ctx.currentTime + 0.1;
    const src = ctx.createBufferSource();
    src.buffer = track.buffer;
    src.connect(ctx.destination);
    src.start(t0, from / 1000);
    const nodes: AudioScheduledSourceNode[] = [src];
    const beats = clickSegs.length ? beatTimes(clickSegs, downbeat, beatsPerBar, Math.min(track.durationMs, from + 180_000)) : [];
    for (const b of beats.slice(0, 2000)) {
      const at = t0 + (b.at - from) / 1000;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = b.bar ? 1760 : 1320;
      gain.gain.setValueAtTime(0.4, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.06);
      nodes.push(osc);
    }
    src.onended = () => stopPreview();
    preview.current = {
      ctx,
      stop: () => {
        nodes.forEach((n) => {
          try {
            n.stop();
          } catch {
            /* already stopped */
          }
        });
        void ctx.close().catch(() => {});
      },
    };
    setPlaying(true);
  };

  const nudge = (d: number) => {
    haptic.tap();
    setDownbeat((v) => Math.max(0, Math.round(v + d)));
  };
  const setSeg = (i: number, patch: Partial<TempoSegment>) => setSegments((all) => all.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const removeSeg = (i: number) => {
    haptic.tap();
    setSegments((all) => all.filter((_, k) => k !== i));
  };
  const addSeg = () => {
    haptic.tap();
    setSegments((all) => {
      const last = all[all.length - 1];
      if (!last) return [{ at: downbeat, bpm: songBpm ?? 120 }];
      return [...all, { at: Math.round(last.at + 8000), bpm: last.bpm }];
    });
  };

  // In order, each one later than the one before, BPMs in range; none: bar 1 only (no map).
  const valid =
    segments.length === 0 ||
    segments.every((s, i) => Number.isFinite(s.at) && s.at >= 0 && s.bpm >= TEMPO_MIN_BPM && s.bpm <= TEMPO_MAX_BPM && (i === 0 || s.at > segments[i - 1].at));

  const save = async (remove: boolean) => {
    stopPreview();
    setSaving(true);
    setError(null);
    // No tempo change listed: bar 1 alone (no map).
    const map: TempoMap | null = remove || !segments.length ? null : { v: 1, audio: audioKey(audio), source, segments };
    const e = await onSave(map, !downbeatSet && remove ? null : downbeat);
    setSaving(false);
    if (e) {
      setError(userMessage(e, t('Couldn’t save the tempo changes. Try again.')));
      return;
    }
    haptic.confirm();
    onClose();
  };

  const clickInput = React.useRef<HTMLInputElement | null>(null);
  const midiInput = React.useRef<HTMLInputElement | null>(null);
  const onPicked = (e: React.ChangeEvent<HTMLInputElement>, readFile: (f: File) => Promise<void>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void readFile(f);
  };

  const round = 'w-11 h-11 min-[390px]:w-12 min-[390px]:h-12 shrink-0 flex items-center justify-center rounded-full border border-white/30 text-white disabled:opacity-30';
  const dur = track?.durationMs ?? Math.max(downbeat + 10_000, (segments[segments.length - 1]?.at ?? 0) + 10_000);
  const ticks = React.useMemo(
    () => (clickSegs.length ? beatTimes(clickSegs, downbeat, beatsPerBar, dur).filter((b) => b.bar) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [segments, songBpm, downbeat, beatsPerBar, dur],
  );

  return (
    <BwSheet
      open
      onClose={() => {
        stopPreview();
        onClose();
      }}
      overline={songTitle}
      title={t('Tempo changes')}
      zIndex={165}
      footer={
        // dark: the ghost button's text on the black sheet (text-foreground is black outside it).
        <div className="dark flex flex-col gap-2">
          {error && <FormError>{error}</FormError>}
          <PillButton variant="white" icon={<Check className="w-4 h-4" />} loading={saving} disabled={!valid || !!busy} onClick={() => void save(false)}>
            {t('Save')}
          </PillButton>
          {own && (
            <PillButton variant="ghost" disabled={saving} onClick={() => void save(true)}>
              {t('Remove the tempo changes')}
            </PillButton>
          )}
        </div>
      }
    >
      <div data-tempo-map-sheet className="dark flex flex-col gap-5 text-white">
        <p className="bw-body-sm text-white/70">{mine ? t('When the track’s tempo changes, the screen follows it bar by bar.') : t('When the track’s tempo changes, the band’s screens follow it bar by bar.')}</p>
        {stale && <p className="bw-body-sm text-white">{t('The saved map was made for another track. Make it again for this one.')}</p>}

        <div role="group" aria-label={t('Make it from')} className="flex flex-col gap-2">
          <PillButton variant="ghost" icon={<Upload className="w-4 h-4" />} disabled={!!busy} onClick={() => clickInput.current?.click()}>
            {t('From a click track')}
          </PillButton>
          <input ref={clickInput} type="file" accept="audio/*" hidden aria-label={t('Click track file')} onChange={(e) => onPicked(e, fromClick)} />
          <PillButton variant="ghost" icon={<FileMusic className="w-4 h-4" />} disabled={!!busy} onClick={() => midiInput.current?.click()}>
            {t('From a MIDI file')}
          </PillButton>
          <input ref={midiInput} type="file" accept=".mid,.midi,audio/midi,audio/x-midi" hidden aria-label={t('MIDI file')} onChange={(e) => onPicked(e, fromMidi)} />
        </div>
        <p className="bw-body-sm text-white/60 -mt-3">{t('Export it from your DAW from the same start as the track. It stays on this device.')}</p>
        {busy && (
          <p role="status" className="bw-body-sm text-white/80">
            {busy}
          </p>
        )}
        {note && (
          <p role="status" className="bw-body-sm text-white">
            {note}
          </p>
        )}

        {/* The track, bar 1 and every bar the map plays. */}
        <figure className="flex flex-col gap-2" aria-label={t('The track with its bars')}>
          <svg viewBox={`0 0 ${BUCKETS} 64`} preserveAspectRatio="none" className="w-full h-16 rounded-[12px] bg-white/5" role="img" aria-hidden={!track}>
            {track &&
              Array.from(track.peaks, (p, i) => <rect key={i} x={i} y={32 - p * 30} width={0.8} height={Math.max(0.5, p * 60)} fill="currentColor" opacity={0.45} />)}
            {ticks.map((b, i) => (
              <rect key={`b${i}`} data-bar-tick x={(b.at / dur) * BUCKETS} y={0} width={0.6} height={64} fill="currentColor" opacity={0.5} />
            ))}
            {segments.slice(1).map((s, i) => (
              <g key={`c${i}`} data-tempo-change fill="currentColor">
                <rect x={(s.at / dur) * BUCKETS} y={0} width={1.5} height={64} />
                <rect x={(s.at / dur) * BUCKETS} y={0} width={8} height={8} />
              </g>
            ))}
            <rect data-downbeat x={(downbeat / dur) * BUCKETS} y={0} width={2.5} height={64} fill="#fff" />
          </svg>
          {trackFailed && <figcaption className="bw-body-sm text-white/60">{t('The track can’t be loaded here; the map can still be made and saved.')}</figcaption>}
        </figure>

        {guess && (
          <section data-bar1-guess={guess.kind} className="flex flex-col gap-2 rounded-[16px] bg-sheet-foreground/[0.08] p-4" aria-label={t('Bar 1 found in the track')}>
            <p className="bw-body-sm text-white">
              {guess.kind === 'count-in'
                ? mine
                  ? t('Count-in found: {n} hits. Bar 1 at {time}, where the music comes in.', { n: guess.hits.length, time: clockMs(guess.ms) })
                  : t('Count-in found: {n} hits. Bar 1 at {time}, where the band comes in.', { n: guess.hits.length, time: clockMs(guess.ms) })
                : mine
                  ? t('The music starts at {time}. Bar 1 there?', { time: clockMs(guess.ms) })
                  : t('The band starts at {time}. Bar 1 there?', { time: clockMs(guess.ms) })}
              {guess.confidence !== 'high' && ` ${t('Check it by ear.')}`}
            </p>
            {guessUsed ? (
              <p role="status" className="bw-body-sm text-white/70">
                {t('Listen with the click to check it, then Save.')}
              </p>
            ) : (
              <PillButton
                variant="white"
                size="md"
                fullWidth={false}
                onClick={() => {
                  haptic.tap();
                  setDownbeat(guess.ms);
                  setGuessUsed(true);
                }}
              >
                {t('Use it')}
              </PillButton>
            )}
          </section>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="bw-label-sm text-white/60 mb-2">{t('Bar 1 starts at')}</legend>
          <div className="flex items-center gap-1 min-[390px]:gap-2">
            <button type="button" className={round} onClick={() => nudge(-NUDGE_BIG)} disabled={downbeat <= 0} aria-label={t('Earlier by {n} ms', { n: NUDGE_BIG })}>
              <Minus className="w-5 h-5" />
            </button>
            <button type="button" className={round} onClick={() => nudge(-NUDGE_SMALL)} disabled={downbeat <= 0} aria-label={t('Earlier by {n} ms', { n: NUDGE_SMALL })}>
              <Minus className="w-3.5 h-3.5" />
            </button>
            <output className="bw-num flex-1 min-w-0 text-center" style={{ fontFamily: 'var(--font-mono)' }} aria-live="polite">
              {clockMs(downbeat)}
            </output>
            <button type="button" className={round} onClick={() => nudge(NUDGE_SMALL)} aria-label={t('Later by {n} ms', { n: NUDGE_SMALL })}>
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button type="button" className={round} onClick={() => nudge(NUDGE_BIG)} aria-label={t('Later by {n} ms', { n: NUDGE_BIG })}>
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </fieldset>

        <PillButton
          variant="ghost"
          icon={playing ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          disabled={!track || !clickSegs.length}
          onClick={() => (playing ? stopPreview() : startPreview())}
        >
          {playing ? t('Stop') : t('Listen with the click')}
        </PillButton>

        <section className="flex flex-col gap-2" aria-label={t('Tempo changes')}>
          <h3 className="bw-label-sm text-white/60">{t('Tempo changes')}</h3>
          {!segments.length && <p className="bw-body-sm text-white/60">{t('None yet: make it from a file, or add the first tempo.')}</p>}
          <ol className="flex flex-col gap-1">
            {segments.map((s, i) => (
              <li key={i} className="flex items-center gap-2 min-h-14 border-b border-white/10">
                <label className="flex flex-col flex-1 min-w-0">
                  <span className="bw-label-xs text-white/50">{t('From (seconds)')}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step={0.1}
                    min={0}
                    value={Math.round(s.at / 100) / 10}
                    onChange={(e) => setSeg(i, { at: Math.max(0, Math.round(Number(e.target.value) * 1000)) })}
                    className="bg-transparent bw-num text-white min-h-11 w-full"
                  />
                </label>
                <label className="flex flex-col w-24">
                  <span className="bw-label-xs text-white/50">BPM</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step={0.1}
                    min={TEMPO_MIN_BPM}
                    max={TEMPO_MAX_BPM}
                    value={Math.round(s.bpm * 10) / 10}
                    onChange={(e) => setSeg(i, { bpm: Number(e.target.value) })}
                    className={cn('bg-transparent bw-num text-white min-h-11 w-full', !(s.bpm >= TEMPO_MIN_BPM && s.bpm <= TEMPO_MAX_BPM) && 'underline decoration-white')}
                  />
                </label>
                <button type="button" className={round} onClick={() => removeSeg(i)} aria-label={t('Remove the change at {time}', { time: clockMs(s.at) })}>
                  <X className="w-5 h-5" />
                </button>
              </li>
            ))}
          </ol>
          <PillButton variant="ghost" icon={<Plus className="w-4 h-4" />} onClick={addSeg}>
            {segments.length ? t('Add a tempo change') : t('Add the first tempo')}
          </PillButton>
          {segments.length > 0 && !valid && <p className="bw-body-sm text-white">{t('Each change comes after the one before, between 20 and 400 BPM.')}</p>}
        </section>
      </div>
    </BwSheet>
  );
};
