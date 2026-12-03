/**
 * Sync lines, the screen (docs/plans/live-ready-songs.md §5, part 3): an
 * admin plays the song's track and taps when each line starts (Undo, Back
 * 5 s, Start over), or, with no track, says how many bars each line lasts.
 * Save writes songs.line_timing; Live then follows the lines where they are
 * sung, and the sections and their chord loops follow the lines (playhead.ts).
 *
 * Opened from the song form (SyncLinesField) under live v2. The taps become
 * ticks from bar 1 through the song's BPM, bar 1 and the tempo map made for
 * this track (syncLines.ts), so the timing survives a tempo change.
 */
import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton } from '@/app/components/bw';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { Check, Minus, Pause, Play, Plus, RotateCcw, SkipBack } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { userMessage } from '@/lib/userError';
import { liveLines, type LineTiming } from '@/lib/lineTiming';
import type { Meter } from '@/lib/meter';
import type { SongChart } from '@/lib/ireal';
import type { TempoSegment } from '@/lib/tempoMap';
import { barsPerLineEstimate, TAP_START, tapLines, tapReducer, timingFromLineBars, timingFromTaps } from '@/lib/syncLines';
import { clockMs } from './TempoMapSheet';

const BACK_S = 5;
const MAX_BARS = 64;

export interface SyncLinesSheetProps {
  songTitle?: string;
  /** The song's lyrics as saved (the timing carries their hash). */
  lyrics: string;
  meter: Meter;
  timeSignature?: string | null;
  bpm: number;
  durationSeconds: number | null;
  /** The song's chord chart (the estimate of a chart song). */
  chart?: SongChart | null;
  /** The track to tap along with (null: no track, bars per line only). */
  trackUrl: (() => Promise<string | null>) | null;
  /** Where bar 1 is in the track, and the track's tempo map (made for this file). */
  firstDownbeatMs: number | null;
  tempo: { segments: TempoSegment[] } | null;
  /** The saved timing, when it belongs to these lyrics. */
  stored: LineTiming | null;
  /** null: back to the estimate. Resolves to an error, or nothing. */
  onSave: (timing: LineTiming | null) => Promise<unknown>;
  onClose: () => void;
}

type Mode = 'tap' | 'bars';

export const SyncLinesSheet: React.FC<SyncLinesSheetProps> = ({
  songTitle,
  lyrics,
  meter,
  timeSignature,
  bpm,
  durationSeconds,
  chart,
  trackUrl,
  firstDownbeatMs,
  tempo,
  stored,
  onSave,
  onClose,
}) => {
  const t = useT();
  const order = React.useMemo(() => tapLines(lyrics), [lyrics]);
  const all = React.useMemo(() => liveLines(lyrics), [lyrics]);
  const [mode, setMode] = React.useState<Mode>(trackUrl && stored?.mode !== 'bars' ? 'tap' : 'bars');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // ── Tap along ────────────────────────────────────────────────────────
  const audio = React.useRef<HTMLAudioElement | null>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [trackFailed, setTrackFailed] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(0);
  const [tap, dispatch] = React.useReducer(tapReducer, TAP_START);
  React.useEffect(() => {
    if (!trackUrl) return;
    let live = true;
    trackUrl()
      .then((u) => {
        if (!live) return;
        if (u) setUrl(u);
        else setTrackFailed(true);
      })
      .catch(() => live && setTrackFailed(true));
    return () => {
      live = false;
    };
  }, [trackUrl]);
  React.useEffect(() => () => audio.current?.pause(), []);

  const done = tap.taps.length;
  const total = order.length;
  const next = done < total ? order[done] : null;
  const tapNow = React.useCallback(() => {
    const el = audio.current;
    if (!el || !url || done >= total) return;
    haptic.tap();
    dispatch({ type: 'tap', ms: Math.round(el.currentTime * 1000), total });
  }, [url, done, total]);
  const back = () => {
    const el = audio.current;
    if (!el) return;
    haptic.tap();
    const to = Math.max(0, el.currentTime - BACK_S);
    el.currentTime = to;
    setNow(to);
    dispatch({ type: 'back', to: Math.round(to * 1000) });
  };
  const startOver = () => {
    const el = audio.current;
    haptic.tap();
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setNow(0);
    dispatch({ type: 'reset' });
  };
  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (playing) el.pause();
    else void el.play()?.catch?.(() => setTrackFailed(true));
  };
  // A keyboard: Space taps (the tap button keeps the focus on a phone).
  React.useEffect(() => {
    if (mode !== 'tap') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON' || target.isContentEditable)) return;
      e.preventDefault();
      tapNow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, tapNow]);
  const nextRef = React.useRef<HTMLLIElement | null>(null);
  React.useEffect(() => {
    nextRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [done]);

  // ── Bars per line ────────────────────────────────────────────────────
  const tapped = React.useMemo(() => new Set(order.map((o) => o.line)), [order]);
  const [bars, setBars] = React.useState<number[]>(() => {
    const saved = stored?.mode === 'bars' && stored.bars?.length === all.length ? stored.bars : null;
    const base = saved ?? barsPerLineEstimate({ lyrics, bpm, timeSignature, durationSeconds, chart });
    return all.map((_, i) => (tapped.has(i) ? Math.min(MAX_BARS, Math.max(1, Math.round(base[i] ?? 2))) : 0));
  });
  const step = (i: number, d: number) => {
    haptic.tap();
    setBars((b) => b.map((v, k) => (k === i ? Math.min(MAX_BARS, Math.max(1, v + d)) : v)));
  };

  // ── Save ─────────────────────────────────────────────────────────────
  const timing: LineTiming | null =
    mode === 'bars' ? timingFromLineBars(lyrics, bars, meter) : timingFromTaps(lyrics, tap.taps, { bpm, meter, firstDownbeatMs, tempo });
  const close = () => {
    audio.current?.pause();
    onClose();
  };
  const save = async (value: LineTiming | null) => {
    audio.current?.pause();
    setSaving(true);
    setError(null);
    const e = await onSave(value);
    setSaving(false);
    if (e) {
      setError(userMessage(e, t('Couldn’t save the lines. Try again.')));
      return;
    }
    haptic.confirm();
    onClose();
  };

  const round = 'w-12 h-12 shrink-0 flex items-center justify-center rounded-full border border-white/30 text-white disabled:opacity-30';

  return (
    <BwSheet
      open
      onClose={close}
      overline={songTitle}
      title={t('Sync lines')}
      zIndex={165}
      footer={
        // dark: the ghost button's text on the black sheet (text-foreground is black outside it).
        <div className="dark flex flex-col gap-2">
          {error && <FormError>{error}</FormError>}
          <PillButton variant="white" icon={<Check className="w-4 h-4" />} loading={saving} disabled={!timing} onClick={() => void save(timing)}>
            {t('Save')}
          </PillButton>
          {stored && (
            <PillButton variant="ghost" disabled={saving} onClick={() => void save(null)}>
              {t('Use the estimate')}
            </PillButton>
          )}
        </div>
      }
    >
      <div data-sync-lines-sheet className="dark flex flex-col gap-5 text-white">
        {trackUrl && (
          <SegmentedTabs<Mode>
            label={t('Sync lines')}
            value={mode}
            onChange={setMode}
            tabs={[
              { value: 'tap', label: t('Tap along') },
              { value: 'bars', label: t('Bars per line') },
            ]}
          />
        )}

        {mode === 'tap' && trackUrl ? (
          <>
            <p className="bw-body-sm text-white/70">{t('Play the track and tap when each line starts. Live then follows the lines where they’re sung.')}</p>
            {firstDownbeatMs == null && !tempo && (
              <p className="bw-body-sm text-white/60">{t('Bar 1 is at 0:00 in the track. If the track has a count-in, set bar 1 under Tempo map first.')}</p>
            )}
            {trackFailed && <p className="bw-body-sm text-white">{t('The track can’t be played here. Use bars per line instead.')}</p>}
            {url && (
              <audio
                ref={audio}
                src={url}
                preload="auto"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
                onError={() => setTrackFailed(true)}
              />
            )}
            <div className="flex items-center gap-2">
              <PillButton
                variant="ghost"
                size="md"
                fullWidth={false}
                icon={playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                disabled={!url}
                onClick={toggle}
              >
                {playing ? t('Pause') : t('Play')}
              </PillButton>
              <output className="bw-num flex-1 text-right text-white/70" style={{ fontFamily: 'var(--font-mono)' }}>
                {clockMs(now * 1000)}
              </output>
            </div>

            <button
              type="button"
              data-sync-tap
              disabled={!url || !next}
              onClick={tapNow}
              className="w-full min-h-28 px-5 py-4 rounded-[20px] bg-white text-black flex flex-col items-start justify-center gap-1 text-left active:scale-[0.98] transition-transform disabled:opacity-40"
            >
              <span className="bw-label-sm uppercase">{t('Tap')}</span>
              <span className="bw-body [overflow-wrap:anywhere] line-clamp-2">{next ? next.text : t('Every line is tapped.')}</span>
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              <PillButton variant="ghost" size="md" fullWidth={false} icon={<SkipBack className="w-4 h-4" />} disabled={!url} onClick={back}>
                {t('Back 5 s')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} icon={<RotateCcw className="w-4 h-4" />} disabled={!done} onClick={() => (haptic.tap(), dispatch({ type: 'undo' }))}>
                {t('Undo')}
              </PillButton>
              <PillButton variant="ghost" size="md" fullWidth={false} disabled={!done && now === 0} onClick={startOver}>
                {t('Start over')}
              </PillButton>
            </div>

            <section className="flex flex-col gap-2" aria-label={t('Lyric lines')}>
              <p role="status" className="bw-label-sm text-white/60">
                {t('{done} of {total} lines', { done, total })}
              </p>
              <ol className="flex flex-col">
                {order.map((o, k) => (
                  <li
                    key={o.line}
                    ref={k === done ? nextRef : undefined}
                    aria-current={k === done ? 'step' : undefined}
                    className={cn('flex items-center gap-3 min-h-11 border-b border-white/10', k === done ? 'text-white' : k < done ? 'text-white/70' : 'text-white/40')}
                  >
                    <span className="bw-body-sm flex-1 min-w-0 truncate">
                      {o.text}
                      {o.row && <span className="ml-2 bw-label-xs text-white/50">{t('Chords only')}</span>}
                    </span>
                    <span className="bw-num text-[13px] shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>
                      {k < done ? clockMs(tap.taps[k]) : ''}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </>
        ) : (
          <>
            <p className="bw-body-sm text-white/70">{t('How many bars each line lasts, from bar 1. Live then follows the lines bar by bar.')}</p>
            <ol className="flex flex-col">
              {order.map((o) => (
                <li key={o.line} className="flex items-center gap-2 min-h-14 border-b border-white/10">
                  <span className="bw-body-sm flex-1 min-w-0 [overflow-wrap:anywhere]">
                    {o.text}
                    {o.row && <span className="ml-2 bw-label-xs text-white/50">{t('Chords only')}</span>}
                  </span>
                  <button type="button" className={round} onClick={() => step(o.line, -1)} disabled={bars[o.line] <= 1} aria-label={t('Fewer bars')}>
                    <Minus className="w-4 h-4" />
                  </button>
                  <output className="bw-num w-16 text-center shrink-0" aria-live="polite">
                    {bars[o.line] === 1 ? t('1 bar') : t('{n} bars', { n: bars[o.line] })}
                  </output>
                  <button type="button" className={round} onClick={() => step(o.line, 1)} disabled={bars[o.line] >= MAX_BARS} aria-label={t('More bars')}>
                    <Plus className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </BwSheet>
  );
};
