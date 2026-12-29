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
 *
 * Together: a switch between two neighboring lines of different voices. On, the
 * first one stays lit until the line after the second starts (`over`,
 * lineOverlap.ts). It never moves where a line starts.
 */
import React from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet, IconButton } from '@/app/components/bw/Screen';
import { FoldSplit, useLaptopPose } from '@/app/components/duo/FoldSplit';
import { FormError, PillButton } from '@/app/components/bw';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { Check, Minus, Pause, Play, Plus, RotateCcw, SkipBack, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { Toggle } from '@/app/components/bw/Toggle';
import { useT } from '@/lib/i18n';
import { useKeepAwake } from '@/lib/posture';
import { useHoldSound } from '@/lib/liveMode';
import { haptic } from '@/lib/haptics';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import { userMessage } from '@/lib/userError';
import { asOver, liveLines, type LineTiming } from '@/lib/lineTiming';
import { MAX_OVERLAP_BARS, overlapPairs } from '@/lib/lineOverlap';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import type { Meter } from '@/lib/meter';
import type { SongChart } from '@/lib/ireal';
import type { TempoSegment } from '@/lib/tempoMap';
import { barsPerLineEstimate, moveLines, msOfTicks, TAP_START, tapLines, tapReducer, timingFromLineBars, timingFromTaps } from '@/lib/syncLines';
import { draftFor, draftKeyOf, writeDraft, type SyncDraft } from '@/lib/syncLinesDraft';
import { playThroughSilentSwitch } from '@/lib/playbackSession';
import { MoveLines } from './MoveLines';
import { clockMs } from './TempoMapSheet';

const BACK_S = 5;
const MAX_BARS = 64;

export interface SyncLinesSheetProps {
  /** The song: taps not saved yet are kept on this device for it, to pick up later (case 38). */
  songId?: string;
  /** The recording tapped along with (recordingKey): taps kept on another one are not picked up here. */
  recording?: string | null;
  /** It is a file just picked, not the song's own yet. */
  picked?: boolean;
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
  /** Instead of "Save": it is kept with the song, whose own Save writes it. */
  doneLabel?: string;
}

type Mode = 'tap' | 'bars';

export const SyncLinesSheet: React.FC<SyncLinesSheetProps> = ({
  songId,
  recording,
  picked = false,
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
  doneLabel,
}) => {
  const t = useT();
  useKeepAwake(); // tapping along a whole song: the screen stays on
  const order = React.useMemo(() => tapLines(lyrics), [lyrics]);
  const all = React.useMemo(() => liveLines(lyrics), [lyrics]);
  const draftKey = draftKeyOf(songId, lyrics, recording);
  // What this device kept from the last opening (read once).
  const [{ draft, asked }] = React.useState(() => draftFor(songId, lyrics, recording, picked));
  /** Lines tapped in the app before, which didn't say on which recording: null, none or answered. */
  const [before, setBefore] = React.useState(asked);
  /** The copy that didn't say its recording: gone once it is in this one's, or answered about. */
  const dropBefore = React.useCallback(() => {
    if (recording && !before) writeDraft(draftKeyOf(songId, lyrics), null);
  }, [before, recording, songId, lyrics]);
  const [mode, setMode] = React.useState<Mode>(() =>
    draft ? (draft.mode === 'tap' && trackUrl ? 'tap' : 'bars') : trackUrl && stored?.mode !== 'bars' ? 'tap' : 'bars',
  );
  // ── Together: two voices at once ──────────────────────────────────────
  const pairs = React.useMemo(() => overlapPairs(lyrics), [lyrics]);
  const helpId = React.useId();
  const overStart = React.useMemo(() => new Map(stored?.over ?? []), [stored]);
  const [over, setOver] = React.useState<Map<number, number>>(() => (draft?.over ? new Map(asOver(draft.over, all.length)) : new Map(overStart)));
  const overList = React.useMemo(() => [...over].sort((a, b) => a[0] - b[0]), [over]);
  const overChanged = over.size !== overStart.size || overList.some(([line, ticks]) => overStart.get(line) !== ticks);
  const setTogether = (line: number, on: boolean) => {
    haptic.tap();
    setOver((was) => {
      const next = new Map(was);
      // The longest there is: the line after the second one turns the first off, wherever a new timing puts it.
      if (on) next.set(line, MAX_OVERLAP_BARS * meter.num);
      else next.delete(line);
      return next;
    });
  };
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // ── Tap along ────────────────────────────────────────────────────────
  const audio = React.useRef<HTMLAudioElement | null>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [trackFailed, setTrackFailed] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(0);
  const [tap, dispatch] = React.useReducer(tapReducer, TAP_START, (start) =>
    draft && draft.taps.length > 0 && draft.taps.length <= order.length ? { taps: [...draft.taps] } : start,
  );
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
  // Picked up from the last opening: the track waits just before the next line.
  const resumeAt = React.useRef(tap.taps.length ? Math.max(0, tap.taps[tap.taps.length - 1] / 1000) : 0);
  const onLoaded = (el: HTMLAudioElement) => {
    if (!resumeAt.current) return;
    el.currentTime = resumeAt.current;
    setNow(resumeAt.current);
    resumeAt.current = 0;
  };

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
    if (playing) return el.pause();
    playThroughSilentSwitch();
    void el.play()?.catch?.(() => setTrackFailed(true));
  };
  // ── Move all lines: timed on this track already, and nothing tapped anew ──
  const [shift, setShift] = React.useState(() => (draft?.shift && stored && draft.from?.join() === stored.at.join() ? draft.shift : 0)); // timed anew since: not on top of that
  const clock = React.useMemo(() => ({ bpm, meter, firstDownbeatMs, tempo }), [bpm, meter, firstDownbeatMs, tempo]);
  /** The saved starts, moved: null when they aren't of this track. */
  const shifted = React.useMemo(() => (stored?.mode === 'tap' ? moveLines(stored, shift, clock) : null), [stored, shift, clock]);
  /** Moved and not saved, whatever tab is open; lines tapped anew go before it, once they are all there. */
  const moved = shift !== 0 ? shifted : null;
  /** The saved lines, to play and to move: not while lines are tapped anew. `until`: where one of a pair goes off. */
  const heard = React.useMemo(() => {
    if (mode !== 'tap' || !shifted || done) return null;
    const msAt = (ticks: number) => Math.max(0, Math.round(msOfTicks(ticks, clock)));
    return order.map((o) => {
      const long = over.get(o.line);
      const second = long == null ? -1 : order.findIndex((x) => x.line === pairs.find((p) => p.line === o.line)?.with);
      const until = second < 0 ? null : msAt(Math.min(shifted.at[order[second].line] + long!, order[second + 1] ? shifted.at[order[second + 1].line] : Infinity));
      return { text: o.text || t('Chords only'), ms: msAt(shifted.at[o.line]), ...(until == null ? {} : { until }) };
    });
  }, [mode, shifted, done, order, clock, over, pairs, t]);
  /** From just before a line, to hear if it lights at the right moment. */
  const playFrom = (ms: number) => {
    const el = audio.current;
    if (!el || !url) return;
    haptic.tap();
    resumeAt.current = 0; // from here, not from where the track was going to start
    el.currentTime = Math.max(0, ms / 1000 - 2);
    setNow(el.currentTime);
    if (playing) return;
    playThroughSilentSwitch();
    void el.play()?.catch?.(() => setTrackFailed(true));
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
  // iPhone Duo Laptop pose (FoldSplit): the lines to read on the Display
  // (upright half), every control on the Deck (the flat half, under the
  // hands), the controls first so they show without scrolling.
  const laptop = useLaptopPose();
  // A short screen (a phone or the closed Duo in landscape): the controls come
  // first and take less height, so Play and the TAP card show as it opens.
  // Not pinned there: under a pinned band ~30 pt were left, so Start over and
  // the tabs could never be scrolled into view (hub, 2nd review of #453).
  const short = useShortScreen() && !laptop;
  // A track that can't be played (an unsupported file, offline without the
  // setlist's pack): the screen turns to bars per line, and no tap control
  // is shown that can't work (hub, 2nd review of #453).
  React.useEffect(() => {
    if (trackFailed) setMode('bars');
  }, [trackFailed]);
  // The next line to tap comes into view after each tap, below the pinned
  // controls. Not on a short screen: nothing is pinned there, and following
  // the list would push the TAP card off the screen. Never on opening (or Start over): nothing to follow yet, and
  // the sheet is still sliding in, so a scroll then hid Play and the tabs
  // (hub review of #453 on the Duo).
  const nextRef = React.useRef<HTMLLIElement | null>(null);
  const controlsRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (done === 0 || short) return;
    const li = nextRef.current;
    const scroller = li ? scrollerOf(li) : null;
    if (!li || !scroller) return;
    const box = scroller.getBoundingClientRect();
    const pinned = controlsRef.current;
    const top = pinned && scroller.contains(pinned) ? pinned.getBoundingClientRect().bottom : box.top;
    const at = li.getBoundingClientRect();
    if (at.bottom > box.bottom) scroller.scrollTop += at.bottom - box.bottom;
    else if (at.top < top) scroller.scrollTop -= top - at.top;
  }, [done, short]);

  // ── Bars per line ────────────────────────────────────────────────────
  const tapped = React.useMemo(() => new Set(order.map((o) => o.line)), [order]);
  const [barsStart] = React.useState<number[]>(() => {
    const saved = stored?.mode === 'bars' && stored.bars?.length === all.length ? stored.bars : null;
    const base = saved ?? barsPerLineEstimate({ lyrics, bpm, timeSignature, durationSeconds, chart });
    return all.map((_, i) => (tapped.has(i) ? Math.min(MAX_BARS, Math.max(1, Math.round(base[i] ?? 2))) : 0));
  });
  const [bars, setBars] = React.useState<number[]>(() =>
    draft?.bars?.length === all.length && draft.bars.every((b) => typeof b === 'number' && b >= 0 && b <= MAX_BARS) ? draft.bars : barsStart,
  );
  const step = (i: number, d: number) => {
    haptic.tap();
    setBars((b) => b.map((v, k) => (k === i ? Math.min(MAX_BARS, Math.max(1, v + d)) : v)));
  };

  // ── Save ─────────────────────────────────────────────────────────────
  const barsChanged = bars.some((b, i) => b !== barsStart[i]);
  /** Where the lines start: tapped (every line), or by the bars on screen. */
  const byTaps = React.useMemo(() => timingFromTaps(lyrics, tap.taps, clock), [lyrics, tap.taps, clock]);
  const byBars = React.useMemo(() => timingFromLineBars(lyrics, bars, meter), [lyrics, bars, meter]);
  /**
   * The saved starts, when they are what the bars say and none was changed: to the tick (they can
   * be on parts of a bar, the screen counts whole ones). Not after a new time signature.
   */
  const sameBars = React.useMemo((): LineTiming | null => {
    if (barsChanged || stored?.mode !== 'bars' || !stored.bars) return null;
    const laid = timingFromLineBars(lyrics, stored.bars, meter).at;
    if (laid.length !== stored.at.length || laid.some((x, i) => Math.abs(x - stored.at[i]) >= 1)) return null;
    const { retap: _retap, ...same } = stored;
    return same;
  }, [barsChanged, stored, lyrics, meter]);
  /** Where the lines start: timed or moved in this opening (the last way used first), else as saved. */
  const newBars = barsChanged ? byBars : null;
  const base = (mode === 'tap' ? byTaps ?? shifted ?? newBars : newBars ?? byTaps) ?? moved ?? stored;
  /**
   * What Save writes, before the overlaps. With Together on the screen, no bars changed: never the
   * estimate over lines tapped (people come to Bars per line for the switch, not for the bars).
   */
  const keep = overChanged || !!moved || (pairs.length > 0 && !(base === stored && stored?.mode === 'bars'));
  const starts =
    mode === 'tap'
      ? // Bars changed in the other tab are not saved over the lines this one shows.
        tap.taps.length ? byTaps : (barsChanged && !shifted) || overChanged || moved ? base ?? byBars : null
      : newBars ?? (keep ? base : sameBars) ?? byBars;
  const withOver = (lt: LineTiming | null): LineTiming | null => {
    if (!lt) return null;
    const { over: _over, ...rest } = lt;
    return overList.length ? { ...rest, over: overList } : rest;
  };
  const timing = withOver(starts);
  // ── Leaving with lines not saved (case 38) ─────────────────────────
  /** Saved: nothing left to keep or ask about (the sheet is closing). */
  const [saved, setSaved] = React.useState(false);
  const dirty = !saving && !saved && (tap.taps.length > 0 || barsChanged || overChanged || !!moved);
  // Kept on this device as I go (also if the app is closed meanwhile).
  const unsaved = React.useMemo(
    (): SyncDraft => ({ v: 1, mode, taps: tap.taps, ...(barsChanged ? { bars } : {}), ...(overChanged ? { over: overList } : {}), ...(moved && stored ? { shift, from: stored.at } : {}) }),
    [mode, tap.taps, bars, barsChanged, overChanged, overList, moved, stored, shift],
  );
  React.useEffect(() => {
    if (saving || saved) return;
    if (writeDraft(draftKey, dirty ? unsaved : null)) dropBefore();
  }, [draftKey, dirty, unsaved, saving, saved, dropBefore]);
  const [asking, setAsking] = React.useState<null | { then?: () => void; cancel?: () => void }>(null);
  // "Save and finish later" on a device that can't keep the taps: the question stays, with the reason.
  const [notKept, setNotKept] = React.useState(false);
  const shut = () => {
    audio.current?.pause();
    onClose();
  };
  const close = () => {
    if (dirty) {
      audio.current?.pause();
      setAsking({});
    } else shut();
  };
  // The tab bar, a notification, another page: the same question first.
  useUnsavedGuard(dirty, (proceed, cancel) => {
    audio.current?.pause();
    asking?.cancel?.();
    setAsking({ then: proceed, cancel });
  });
  const save = async (value: LineTiming | null) => {
    audio.current?.pause();
    setSaving(true);
    setError(null);
    const e = await onSave(value);
    if (!e) setSaved(true);
    setSaving(false);
    if (e) {
      setError(userMessage(e, t('Couldn’t save the lines. Try again.')));
      return false;
    }
    // Lines tapped and not all done stay here, to finish later (bars per line saved in their place: no; saved only for Together: yes).
    const left = tap.taps.length > 0 && tap.taps.length < total && (starts !== byBars || (overChanged && !barsChanged));
    writeDraft(draftKey, value && left ? { v: 1, mode: 'tap', taps: tap.taps } : null);
    // All timed now: the lines tapped before are older than these, whatever recording they were on.
    if (value && !left && recording) writeDraft(draftKeyOf(songId, lyrics), null);
    else dropBefore();
    haptic.confirm();
    onClose();
    return true;
  };

  const round = 'w-12 h-12 shrink-0 flex items-center justify-center rounded-full border border-border text-foreground disabled:opacity-30';

  const deckRef = React.useRef<HTMLDivElement | null>(null);
  useSystemBack(laptop, () => {
    close();
    return true;
  });
  useFocusTrap(deckRef, laptop);

  const tapping = mode === 'tap' && !!trackUrl && !trackFailed;
  useHoldSound(playing && tapping); // no notification over the track
  // Tap along picked while the track can't be played: only the message.
  const tapUnavailable = mode === 'tap' && trackFailed;
  const pickTab = (v: Mode) => {
    // The track comes back where the taps are (its player goes with the tab).
    if (tapping && v !== 'tap') {
      // Not loaded yet: it still starts where it was going to.
      if (audio.current && !resumeAt.current) resumeAt.current = audio.current.currentTime;
      setPlaying(false);
    }
    setMode(v);
  };
  const tabs = trackUrl ? (
    <SegmentedTabs<Mode>
      label={t('Lyrics timing')}
      value={mode}
      onChange={pickTab}
      tabs={[
        { value: 'tap', label: t('Tap along') },
        { value: 'bars', label: t('Bars per line') },
      ]}
    />
  ) : null;
  // The two lines of a pair that is on, and the switch between them: one block, as Live lights them.
  const inPair = (line: number) => pairs.some((p) => over.has(p.line) && (p.line === line || p.with === line));
  const joined = 'border-l-foreground bg-card';
  const pairEdge = (line: number) => (pairs.length ? cn('pl-2 border-l-[3px]', inPair(line) ? joined : 'border-l-transparent') : undefined);
  /** The switch under a line, when the line after it is another voice's. */
  const togetherRow = (line: number) => {
    const pair = pairs.find((p) => p.line === line);
    if (!pair) return null;
    const on = over.has(line);
    const first = pair === pairs[0];
    return (
      <li data-together={line} data-on={on ? '' : undefined} className={cn('flex flex-col pl-2 border-l-[3px] border-b border-b-border', on ? joined : 'border-l-transparent')}>
        <label className="self-start flex items-center gap-3 min-h-11 pr-2 cursor-pointer">
          <Toggle
            checked={on}
            onCheckedChange={(v) => setTogether(line, v)}
            aria-label={t('Together: “{first}” and “{second}”', { first: all[line].text, second: all[pair.with].text })}
            aria-describedby={helpId}
          />
          <span className="bw-label-sm" aria-hidden>
            {t('Together')}
          </span>
        </label>
        {first && (
          <p id={helpId} className="bw-body-sm text-muted-foreground pb-2">
            {t('Both lines stay lit while they sing together.')}
          </p>
        )}
      </li>
    );
  };
  const notes = (
    <>
      <p className="bw-body-sm text-muted-foreground">{t('Play the track and tap when each line starts. The band’s screens then follow the lines where they’re sung.')}</p>
      {firstDownbeatMs == null && !tempo && (
        <p className="bw-body-sm text-muted-foreground">{t('Bar 1 is at 0:00 in the track. If the track has a count-in, set bar 1 under Where the song starts first.')}</p>
      )}
    </>
  );
  const answerBefore = (use: boolean) => {
    haptic.tap();
    if (use && before) {
      dispatch({ type: 'use', taps: before.slice(0, total) });
      const at = before[Math.min(before.length, total) - 1] / 1000;
      setNow(at);
      if (audio.current && audio.current.readyState > 0) audio.current.currentTime = at;
      else resumeAt.current = at;
    }
    setBefore(null);
  };
  // Not over lines tapped on this one: those stay, and the question waits.
  const askBefore = before && !done && (
    <div role="group" aria-labelledby={`${helpId}-before`} className="flex flex-col gap-3 rounded-[20px] bg-card p-4">
      <p id={`${helpId}-before`} className="bw-body-sm">
        {before.length === 1 ? t('You tapped 1 line before. Was it on this recording?') : t('You tapped {n} lines before. Was it on this recording?', { n: before.length })}
      </p>
      <div className="flex flex-wrap gap-2">
        <PillButton size="md" fullWidth={false} onClick={() => answerBefore(true)}>
          {t('Yes, pick up from there')}
        </PillButton>
        <PillButton variant="ghost" size="md" fullWidth={false} onClick={() => answerBefore(false)}>
          {t('Discard')}
        </PillButton>
      </div>
    </div>
  );
  const failed = trackFailed ? <p className="bw-body-sm">{t('The track can’t be played here. Use bars per line instead.')}</p> : null;
  const backButton = (
    <PillButton variant="ghost" size="md" fullWidth={false} icon={<SkipBack className="w-4 h-4" />} disabled={!url} onClick={back}>
      {t('Back 5 s')}
    </PillButton>
  );
  const undoButton = (
    <PillButton variant="ghost" size="md" fullWidth={false} icon={<RotateCcw className="w-4 h-4" />} disabled={!done} onClick={() => (haptic.tap(), dispatch({ type: 'undo' }))}>
      {t('Undo')}
    </PillButton>
  );
  const startOverButton = (
    <PillButton variant="ghost" size="md" fullWidth={false} disabled={!done && now === 0} onClick={startOver}>
      {t('Start over')}
    </PillButton>
  );
  // Pinned while the lines scroll beneath, in the sheet's own colour (read from the sheet itself).
  const [sheetBg, setSheetBg] = React.useState<string | undefined>(undefined);
  React.useLayoutEffect(() => {
    const panel = controlsRef.current?.closest('.bw-sheet');
    if (panel) setSheetBg(getComputedStyle(panel).backgroundColor);
  }, [laptop]);
  // Not over Move all lines: with the text at twice its size they left it no room, and each line plays by itself.
  const pinned = !laptop && !short && !heard;
  const controls = (
    <div
      ref={controlsRef}
      data-sync-controls
      className={cn('flex flex-col gap-4', pinned && 'sticky -top-3 z-10 -mx-5 px-5 pt-3 pb-1')}
      style={pinned ? { background: sheetBg } : undefined}
    >
      <div className="flex items-center gap-2">
        <PillButton
          variant="outline"
          size="md"
          fullWidth={false}
          icon={playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          disabled={!url}
          onClick={toggle}
        >
          {playing ? t('Pause') : t('Play')}
        </PillButton>
        <output className="bw-num flex-1 text-right text-muted-foreground" style={{ fontFamily: 'var(--font-mono)' }}>
          {clockMs(now * 1000)}
        </output>
        {short && backButton}
        {short && undoButton}
      </div>

      <button
        type="button"
        data-sync-tap
        disabled={!url || !next}
        onClick={tapNow}
        className={cn(
          'w-full px-5 py-4 rounded-[20px] bg-surface-inverse text-surface-inverse-foreground flex flex-col items-start justify-center gap-1 text-left active:scale-[0.98] transition-transform disabled:opacity-40',
          laptop || short ? 'min-h-20' : 'min-h-24',
        )}
      >
        <span className="bw-label-sm uppercase">{t('Tap')}</span>
        <span className="bw-body [overflow-wrap:anywhere] line-clamp-2">{next ? next.text : t('Every line is tapped.')}</span>
      </button>

      {!short && (
        <div className="flex items-center gap-2 flex-wrap">
          {backButton}
          {undoButton}
          {startOverButton}
        </div>
      )}
    </div>
  );
  const move = heard && url && (
    <MoveLines
      lines={heard}
      shift={shift}
      onShift={setShift}
      position={() => (resumeAt.current || (audio.current?.currentTime ?? 0)) * 1000}
      playing={playing}
      now={now}
    />
  );
  const lines = (
    <section className="flex flex-col gap-2" aria-label={t('Lyric lines')}>
      <p role="status" className="bw-label-sm text-muted-foreground">
        {total === 1 ? t('{done} of {total} line', { done, total: 1 }) : t('{done} of {total} lines', { done, total })}
      </p>
      <ol className="flex flex-col">
        {order.map((o, k) => (
          <React.Fragment key={o.line}>
            <li
              ref={k === done ? nextRef : undefined}
              aria-current={k === done ? 'step' : undefined}
              className={cn('flex items-center gap-3 min-h-11 border-b border-border', k === done ? 'text-foreground' : 'text-muted-foreground', base && pairEdge(o.line))}
            >
              {heard ? (
                <button
                  type="button"
                  disabled={!url}
                  onClick={() => playFrom(heard[k].ms)}
                  aria-label={t('Play from “{line}”', { line: heard[k].text })}
                  className="flex items-center gap-3 flex-1 min-w-0 min-h-11 text-left text-muted-foreground"
                >
                  <Play className="w-3.5 h-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="bw-body-sm flex-1 min-w-0 truncate">{heard[k].text}</span>
                  <span className="bw-num text-[13px] shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>
                    {clockMs(heard[k].ms)}
                  </span>
                </button>
              ) : (
                <>
                  <span className="bw-body-sm flex-1 min-w-0 truncate">
                    {o.text}
                    {o.row && <span className="ml-2 bw-label-xs text-muted-foreground">{t('Chords only')}</span>}
                  </span>
                  <span className="bw-num text-[13px] shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>
                    {k < done ? clockMs(tap.taps[k]) : ''}
                  </span>
                </>
              )}
            </li>
            {/* In Laptop pose these lines are only to read (every control is on the Deck): the switch is in Bars per line. */}
            {base && !laptop && togetherRow(o.line)}
          </React.Fragment>
        ))}
      </ol>
    </section>
  );
  const barsIntro = <p className="bw-body-sm text-muted-foreground">{t('How many bars each line lasts, from bar 1. The screens then follow the lines bar by bar.')}</p>;
  // The number big and the unit small under it: "2" and "bars" no longer wrap
  // apart in the 64 px box (Duo shot, hub's second review of #453). The text
  // read out stays "2 bars", in every language (the number is found in it).
  const barsLabel = (n: number) => {
    const label = n === 1 ? t('1 bar') : t('{n} bars', { n });
    const at = label.indexOf(String(n));
    if (at < 0) return <span className="bw-label-sm">{label}</span>;
    const unit = (label.slice(0, at) + label.slice(at + String(n).length)).trim();
    return (
      <>
        <span className="bw-num">{n}</span>{' '}
        <span data-bars-unit className="bw-label-xs uppercase text-muted-foreground">
          {unit}
        </span>
      </>
    );
  };
  const barsList = (
    <ol className="flex flex-col">
      {order.map((o) => (
        <React.Fragment key={o.line}>
          <li className={cn('flex items-center gap-2 min-h-14 border-b border-border', pairEdge(o.line))}>
            <span className="bw-body-sm flex-1 min-w-0 [overflow-wrap:anywhere]">
              {o.text}
              {o.row && <span className="ml-2 bw-label-xs text-muted-foreground">{t('Chords only')}</span>}
            </span>
            <button type="button" className={round} onClick={() => step(o.line, -1)} disabled={bars[o.line] <= 1} aria-label={t('Fewer bars')}>
              <Minus className="w-4 h-4" />
            </button>
            <output className="w-16 shrink-0 flex flex-col items-center gap-1 text-center" aria-live="polite">
              {barsLabel(bars[o.line])}
            </output>
            <button type="button" className={round} onClick={() => step(o.line, 1)} disabled={bars[o.line] >= MAX_BARS} aria-label={t('More bars')}>
              <Plus className="w-4 h-4" />
            </button>
          </li>
          {togetherRow(o.line)}
        </React.Fragment>
      ))}
    </ol>
  );
  const footer = (
    <div className="flex flex-col gap-2">
      {error && <FormError>{error}</FormError>}
      <div className={cn('flex gap-2', short || laptop ? 'flex-row items-center [&>*]:flex-1' : 'flex-col')}>
        <PillButton icon={<Check className="w-4 h-4" />} loading={saving} disabled={!timing} onClick={() => void save(timing)}>
          {doneLabel ?? t('Save')}
        </PillButton>
        {stored && (
          <PillButton variant="ghost" disabled={saving} onClick={() => void save(null)}>
            {t('Use the estimate')}
          </PillButton>
        )}
      </div>
    </div>
  );
  // "Save 12 lines?": taps not all done are kept on this device to finish
  // later; a complete sync (every line tapped, or bars per line) is saved.
  // Also with Bars per line open only to look: what is new here is the taps.
  const partial = tap.taps.length > 0 && tap.taps.length < total && (mode === 'tap' || (keep && !overChanged && !!starts && starts === stored));
  // Closed on Tap along with only the bars changed: the question names them, and can save them.
  const toSave = timing ?? (tap.taps.length ? null : withOver(newBars));
  const answer = (how: 'later' | 'keep' | 'discard' | 'save') => {
    const then = asking?.then;
    setNotKept(false);
    if (how === 'keep') {
      asking?.cancel?.();
      setAsking(null);
      return;
    }
    if (how === 'save') {
      void save(toSave).then((ok) => {
        setAsking(null);
        if (ok) then?.();
      });
      return;
    }
    if (how === 'discard') {
      writeDraft(draftKey, null);
      dropBefore();
    } else if (!writeDraft(draftKey, { ...unsaved, mode: partial ? 'tap' : mode })) {
      setNotKept(true);
      return;
    }
    setAsking(null);
    shut();
    then?.();
  };
  const questionTitle =
    partial || (starts && starts === byTaps)
      ? tap.taps.length === 1
        ? t('Save 1 line?')
        : t('Save {n} lines?', { n: tap.taps.length })
      : (overChanged && !barsChanged) || (moved && starts === moved)
        ? t('Save your changes?')
        : t('Save the bars per line?');
  const question = (
    <BwSheet
      open={!!asking}
      onClose={() => answer('keep')}
      overline={t('Lyrics timing')}
      title={questionTitle}
      tone="light"
      zIndex={210}
      portal
      footer={
        <div className="flex flex-col gap-2">
          {error && <FormError>{error}</FormError>}
          {notKept && (
            <FormError>{t('This device couldn’t keep your taps: it may be out of space. Keep this open, tap the other lines and save.')}</FormError>
          )}
          {partial || !toSave ? (
            <BottomAction words={t('Save')} about={t('You finish it later')} spoken={t('Save and finish later')} onClick={() => answer('later')} />
          ) : (
            <PillButton loading={saving} onClick={() => answer('save')}>
              {doneLabel ?? t('Save')}
            </PillButton>
          )}
          <PillButton variant="outline" disabled={saving} onClick={() => answer('keep')}>
            {t('Keep going')}
          </PillButton>
          <PillButton variant="ghost" disabled={saving} onClick={() => answer('discard')}>
            {t('Discard')}
          </PillButton>
        </div>
      }
    >
      <p className="bw-body-md text-muted-foreground">
        {notKept ? null : partial || !toSave
          ? t('Your taps stay on this device. Open Lyrics timing again to pick up where you left off.')
          : t('Save the timing of every line, or keep going.')}
      </p>
    </BwSheet>
  );

  // Outside both layouts: turning the Duo into or out of Laptop pose keeps the track playing.
  const player =
    tapping && url ? (
      <audio
        ref={audio}
        src={url}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
        onError={() => setTrackFailed(true)}
        onLoadedMetadata={(e) => onLoaded(e.currentTarget)}
      />
    ) : null;

  if (laptop) {
    return (
      <>
        {player}
        {question}
        <FoldSplit
          zIndex={200}
          displayLabel={t('Lyrics timing')}
          deckLabel={t('Lyrics timing')}
          display={
            <div className="bw-fold-pad flex flex-col gap-4 py-5">
              <div className="flex flex-col gap-1">
                {songTitle && <p className="bw-label-sm text-muted-foreground">{songTitle}</p>}
                <p className="bw-h1">{t('Lyrics timing')}</p>
              </div>
              {failed}
              {tapping ? lines : barsIntro}
            </div>
          }
          deck={
            // The whole Deck, over the tab bar (as the Academy in this pose): the controls never sit under the rail.
            <div
              ref={deckRef}
              role="dialog"
              aria-modal="true"
              aria-label={t('Lyrics timing')}
              tabIndex={-1}
              data-sync-lines-sheet
              className="absolute inset-0 flex flex-col bg-background text-foreground outline-none"
              style={{ paddingBottom: 'var(--safe-bottom, 0px)' }}
            >
              <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-3 bw-status-clear">
                <span className="bw-label-sm">{t('Lyrics timing')}</span>
                <IconButton label={t('Close')} icon={<X />} size="sm" onClick={close} />
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-3 flex flex-col gap-4" tabIndex={0}>
                {tapping ? (
                  <>
                    {askBefore}
                    {controls}
                    {move}
                    {tabs}
                    {notes}
                  </>
                ) : (
                  <>
                    {tabs}
                    {!tapUnavailable && barsList}
                  </>
                )}
              </div>
              <div className="shrink-0 px-5 pt-2 pb-4">{footer}</div>
            </div>
          }
        />
      </>
    );
  }

  return (
    <>
      {player}
      {question}
      <BwSheet open onClose={close} overline={songTitle} title={t('Lyrics timing')} tone="light" zIndex={165} footer={footer}>
        <div data-sync-lines-sheet className="flex flex-col gap-5">
          {!(tapping && short) && tabs}
          {tapping && short ? (
            // Start over and the tabs right after the controls (nothing is pinned here): a short scroll reaches them.
            <>
              {askBefore}
              {controls}
              {move}
              <div>{startOverButton}</div>
              {tabs}
              {notes}
              {lines}
            </>
          ) : tapping ? (
            // The controls right under the tabs, the how-to after them: the closed Duo shows Back 5 s and Undo as it opens.
            <>
              {askBefore}
              {controls}
              {move}
              {notes}
              {lines}
            </>
          ) : (
            <>
              {failed}
              {!tapUnavailable && barsIntro}
              {!tapUnavailable && barsList}
            </>
          )}
        </div>
      </BwSheet>
    </>
  );
};

/** A screen under 520 pt tall: a phone, or the closed Duo, in landscape. */
function useShortScreen(): boolean {
  const query = '(max-height: 520px)';
  const read = () => typeof window !== 'undefined' && !!window.matchMedia?.(query)?.matches;
  const [short, setShort] = React.useState(read);
  React.useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setShort(m.matches);
    on();
    m.addEventListener?.('change', on);
    return () => m.removeEventListener?.('change', on);
  }, []);
  return short;
}

/** The nearest ancestor that scrolls (the sheet's body, the Duo's Display). */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if ((y === 'auto' || y === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
