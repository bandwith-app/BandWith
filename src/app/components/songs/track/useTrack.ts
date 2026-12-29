/** What the Track page's steps share: the plan and its undo, the player, and the bar it is on. */
import React from 'react';
import type { SongEdit } from '@/app/components/songs/useSongEdit';
import { onTrialStarted, showPlanLimit } from '@/lib/planLimit';
import { haptic } from '@/lib/haptics';
import { msOfTicks, ticksOfMs } from '@/lib/syncLines';
import { Deck } from '@/lib/track/deck';
import { barLength, type FoundGrid } from '@/lib/track/grid';
import { clickTrack, LONGEST_MS, pitched } from '@/lib/track/mix';
import { barsIn, barsOf, clockOf, lineTicks, meterFor, shiftFor, startsOf, ticksPerBeat, type TrackPlan } from '@/lib/track/plan';
import { outputAsked, outputNow, setOutput, setOutputAsked, type Output } from '@/lib/track/playing';
import { trackLines } from '@/lib/track/sections';
import { musicSide, silentSound, type TrackSound } from '@/lib/track/sound';
import { useClickTrack } from './useClickTrack';

export type TrackTab = 'tempo' | 'sections' | 'lyrics' | 'sound';
/** Marked by tapping while it plays: every section, or the lines of one. */
export interface Ear {
  kind: 'sections' | 'lyrics';
  /** The section whose lines are marked. */
  k: number;
  /** Bars, or ticks from the section's start. */
  at: number[];
  /** Sections: the part named at each tap. */
  names?: string[];
  /** Lyrics: every section one after the other. */
  all?: boolean;
}

const UNDO = 50;
const CLICK_RATE = 22050;

export interface TrackArgs {
  edit: SongEdit;
  /** The file; null: the song has none, only its bars. */
  file: TrackSound | null;
  plan: TrackPlan;
  onPlan: (p: TrackPlan) => void;
}

export function useTrack({ edit, file, plan, onPlan }: TrackArgs) {
  const { draft } = edit;
  const meter = meterFor(draft);
  const { num } = meter;
  const clock = clockOf(plan, meter);
  const lines = React.useMemo(() => trackLines(draft.lyrics), [draft.lyrics]);
  const starts = startsOf(plan.sections);
  const total = barsOf(plan.sections);
  // With no file, a few bars more than the sections: room to add one.
  const silentMs = (total + 8) * barLength(plan.bpm, meter);
  const silence = React.useMemo(() => (file ? null : silentSound(silentMs)), [file, silentMs]);
  const sound = file ?? silence!;
  const len = file ? barsIn(plan, sound.ms, meter) : total;
  const msAt = (tick: number) => msOfTicks(tick, clock);

  const [tab, setTab] = React.useState<TrackTab>(() => (!plan.ok.grid ? 'tempo' : !plan.ok.sections ? 'sections' : !plan.ok.lyrics && lines.length ? 'lyrics' : 'sections'));
  const [sel, setSel] = React.useState(0);
  const [loop, setLoop] = React.useState(false);
  const [clickOn, setClickOn] = React.useState(true);
  const [ear, setEar] = React.useState<Ear | null>(null);
  /** How the timeline moves the 1 (the Tempo step says it); null: it doesn't. */
  const bar1Ref = React.useRef<((ms: number) => void) | null>(null);

  // ── The plan, and the way back ──
  const past = React.useRef<TrackPlan[]>([]);
  const cur = React.useRef(plan);
  cur.current = plan;
  const put = (p: Partial<TrackPlan>) => {
    past.current = [...past.current.slice(1 - UNDO), cur.current];
    cur.current = { ...cur.current, ...p };
    onPlan(cur.current);
  };
  const undo = () => {
    const p = past.current.pop();
    if (!p) return;
    onPlan(p);
    setSel((k) => Math.min(k, p.sections.length - 1));
  };

  // ── Its click: paid plans; without one the track stays in stereo and the choice waits ──
  const paid = useClickTrack(edit.loaded.band_id);
  const [picked, setPicked] = React.useState<Output>(outputNow);
  const out: Output = paid ? picked : 'stereo';
  const write = (o: Output) => {
    setOutputAsked();
    setOutput(o);
    setPicked(o);
  };
  /** False: the plan has no click, and that is being said. */
  const chooseOutput = (o: Output): boolean => {
    if (o === 'split' && !paid) {
      showPlanLimit({ key: 'click_track', bandId: edit.loaded.band_id });
      return false;
    }
    write(o);
    return true;
  };
  // The trial was started from here: the click is what was asked for.
  React.useEffect(() => onTrialStarted((d) => d.key === 'click_track' && write('split')), []);

  // ── Playing ──
  const deck = React.useMemo(() => new Deck(), []);
  const [busy, setBusy] = React.useState(true);
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(0);
  /** Another tempo being listened to: nothing is changed. */
  const [preview, setPreview] = React.useState<FoundGrid | null>(null);
  const shift = shiftFor(plan.key, draft.key);
  React.useEffect(() => {
    deck.onend = () => {
      setPlaying(false);
      setNow(0);
    };
    return () => deck.close();
  }, [deck]);
  /** The other key couldn't be made: said, and the file's own key plays only when asked. */
  const [keyFailed, setKeyFailed] = React.useState<'unsupported' | 'failed' | 'long' | null>(null);
  const [asItIsAsked, setAsItIsAsked] = React.useState(false);
  const semitones = file && !asItIsAsked ? shift : 0;
  React.useEffect(() => {
    setAsItIsAsked(false);
  }, [shift, sound]);
  React.useEffect(() => {
    // Given up on when the song, the file or the key changes.
    const run = new AbortController();
    setBusy(true);
    setKeyFailed(null);
    // More than a phone holds: said, never tried.
    if (semitones && sound.ms > LONGEST_MS) return setKeyFailed('long');
    void pitched(sound.buffer, semitones, musicSide(sound), { signal: run.signal }).then(
      (channels) => {
        if (run.signal.aborted) return;
        deck.setTrack(channels, sound.buffer.sampleRate);
        setBusy(false);
      },
      (e) => {
        if (!run.signal.aborted) setKeyFailed((e as { reason?: string })?.reason === 'unsupported' ? 'unsupported' : 'failed');
      },
    );
    return () => run.abort();
  }, [deck, sound, semitones]);
  const sounds = preview ?? plan;
  const clickKey = JSON.stringify([sounds.bpm, sounds.bar1, sounds.segments, meter.time, sound.ms]);
  React.useEffect(() => {
    const id = window.setTimeout(() => deck.setClick(clickTrack(sounds, meter, sound.ms, CLICK_RATE), CLICK_RATE), 120);
    return () => window.clearTimeout(id);
  }, [deck, clickKey]); // eslint-disable-line react-hooks/exhaustive-deps -- the key says which click
  React.useEffect(() => {
    // Listening to a tempo is listening to its click.
    deck.levels(plan.track, clickOn || preview ? plan.click : 0);
    deck.split(out === 'split');
  }, [deck, plan.track, plan.click, clickOn, preview, out]);
  const from = msAt((starts[sel] ?? 0) * num);
  const to = Math.min(sound.ms, msAt(((starts[sel] ?? 0) + (plan.sections[sel]?.bars ?? 1)) * num));
  React.useEffect(() => {
    deck.setLoop(loop && !ear && to - from > 200 ? [from, to] : null);
  }, [deck, loop, from, to, ear]);
  React.useEffect(() => {
    if (!playing) return;
    let id = 0;
    const frame = () => {
      setNow(deck.now());
      id = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(id);
  }, [playing, deck]);
  const go = (ms?: number) => {
    deck.play(ms);
    setPlaying(true);
  };
  const stop = () => {
    deck.pause();
    setPlaying(false);
    setPreview(null);
    setNow(deck.now());
  };
  const seek = (ms: number) => {
    deck.seek(ms);
    setNow(ms);
  };

  const tick = ticksOfMs(now, clock);
  const here = Math.max(0, starts.findIndex((s, k) => tick < (s + plan.sections[k].bars) * num));

  return {
    edit,
    draft,
    hasFile: !!file,
    sound,
    lines,
    plan,
    /** The newest one, also before it is drawn. */
    cur,
    meter,
    num,
    perBeat: ticksPerBeat(meter),
    starts,
    /** Bars in the sections, and in the file. */
    total,
    len,
    all: lineTicks(plan, meter),
    msAt,
    tab,
    setTab,
    sel,
    setSel,
    loop,
    setLoop,
    clickOn,
    setClickOn,
    ear,
    setEar,
    bar1Ref,
    put,
    /** Not undone one by one: a level being moved. */
    set: onPlan,
    undo,
    canUndo: past.current.length > 0,
    paid,
    out,
    chooseOutput,
    asked: outputAsked(),
    busy,
    playing,
    now,
    go,
    stop,
    seek,
    deckNow: () => deck.now(),
    preview,
    setPreview,
    shift,
    keyFailed,
    playAsItIs: () => setAsItIsAsked(true),
    /** Where it is, in ticks from bar 1, and its section (null: after the last one). */
    tick,
    section: tick >= total * num ? null : plan.sections[here],
    pick: (k: number, play = false) => {
      setSel(k);
      const ms = Math.max(0, msAt(starts[k] * num));
      if (play) go(ms);
      else seek(ms);
    },
    done: () => haptic.confirm(),
  };
}
export type Track = ReturnType<typeof useTrack>;
