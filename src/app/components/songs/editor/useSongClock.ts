import React from 'react';
import { asSongChart } from '@/lib/ireal';
import { songMeter, type Meter } from '@/lib/meter';
import { asLineTiming, tappedElsewhere, type LineTiming } from '@/lib/lineTiming';
import { audioKey, type TempoSegment } from '@/lib/tempoMap';
import { isStoredSongFile } from '@/lib/services/songFiles';
import { linesPlacedAgain } from '@/lib/lrc';
import { loadPracticeTiming } from '@/lib/services/practiceTiming';
import { clockOn, countedWith, draftOf, frontFile, linesOn, partsOn, type SongDraft } from '@/lib/songDraft';
import { countedOtherwise, linesKey, NO_TIME, partsKey, sameBpm, sameTime, scaledTime, startsAsSaid, tempoLines, timeKey, timeOf, type DraftParts, type RecordingTime, type TempoLine } from '@/lib/songClock';
import { scaleBpm } from '@/lib/songFields';
import type { SongBeats } from '@/lib/songSound';
import { trackArrangementFor } from '@/lib/arrangement';
import type { SongEdit } from '../useSongEdit';

interface StoredTimes {
  tempo_map?: unknown;
  first_downbeat_ms?: number | null;
  line_timing?: unknown;
  track_arrangement?: unknown;
}

export interface SongClock {
  /** The file the song is played with: picked, stored, or a link. */
  source: File | string | null;
  /** The app can listen to it. */
  hearable: boolean;
  /** What the song has is read (nothing to read: true). */
  ready: boolean;
  /** It didn't come: what the song has of its times isn't known. */
  unread: boolean;
  reread: () => void;
  /** The times the song has stored, as read. */
  row: StoredTimes;
  time: RecordingTime;
  setTime: (time: RecordingTime) => void;
  /** The two together: found, read from a file, or the first line changed. */
  use: (bpm: number, time: RecordingTime) => void;
  /** The tempo in a few lines. */
  lines: TempoLine[];
  bpm: number | null;
  /** Typed or tapped: the recording's own tempo follows it when it is the same one counted another way. */
  setBpm: (bpm: string) => void;
  /** Half (0.5), Double (2): the two together, or neither. */
  scale: (by: number) => void;
  /** Why the last Half or Double did nothing: the recording's tempo that can't be counted that way. */
  cant: (TempoSegment & { by: number }) | null;
  /** The recording goes at another tempo than the song says. */
  recordingBpm: number | null;
  meter: Meter;
  beats: SongBeats;
  /** Where its beats fall in the recording is known: there is something true to click along. */
  placed: boolean;
  timing: LineTiming | null;
  /** The words the lines set here were timed with; null: as the song has them. */
  timedWords: string | null;
  /** Tapped on the recording there was before this one: they may not fall on its words. */
  tappedBefore: boolean;
  setTiming: (timing: LineTiming | null) => void;
  parts: { v: 1; audio: string; order: NonNullable<DraftParts['order']> } | null;
  setParts: (order: DraftParts['order']) => void;
}

/** The same tempo counted double or half: by how much. */
const counted = (bpm: number, was: number) => [0.5, 2].find((f) => Math.abs(bpm / was / f - 1) < 0.02) ?? null;

/**
 * How the song's file is counted: what it has, and what is changed here. It is one field of the draft, so it is saved
 * by the song's own Save with everything else, and leaving asks (lib/songClock.ts).
 */
export function useSongClock(edit: Pick<SongEdit, 'draft' | 'setDraft' | 'loaded'>, isNew: boolean): SongClock {
  const { draft, setDraft, loaded } = edit;
  const front = React.useMemo(() => frontFile(draft), [draft.audio, draft.track, draft.backingTrack]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = front?.id ?? null;
  const storedOn = on && typeof front?.source === 'string' && isStoredSongFile(on) ? on : null;
  // Bars per line are kept also by a song with no file.
  const reads = !isNew && (!!storedOn || !on);
  const [read, setRead] = React.useState<{ key: string; row: StoredTimes; unread: boolean } | null>(null);
  const [again, setAgain] = React.useState(0);
  const key = `${loaded.id}:${loaded.updated_at ?? ''}:${storedOn ?? ''}`;
  React.useEffect(() => {
    if (!reads) return;
    let live = true;
    let unread = false;
    void loadPracticeTiming({ songId: loaded.id, audio: storedOn, userId: null, onUnread: () => (unread = true) }).then((r) => {
      if (live) setRead({ key, unread, row: r ? { tempo_map: r.tempoMap, first_downbeat_ms: r.firstDownbeatMs ?? null, line_timing: r.lineTiming, track_arrangement: r.trackArrangement } : {} });
    });
    return () => {
      live = false;
    };
  }, [key, reads, again]); // eslint-disable-line react-hooks/exhaustive-deps
  const row = React.useMemo<StoredTimes>(() => (reads && read?.key === key ? read.row : {}), [reads, read, key]);
  /** Someone else's change to it meanwhile is asked about; another file's is not this one's. */
  const mine = !isNew && storedOn === (loaded.audio_url || null);

  const stored = React.useMemo(() => timeOf(row, storedOn), [row, storedOn]);
  const set = clockOn(draft);
  const time: RecordingTime = set ?? stored;
  const put = (d: SongDraft, next: RecordingTime): SongDraft => {
    if (!on) return d;
    const time = startsAsSaid(next);
    return { ...d, clock: sameTime(next, stored) || sameTime(time, stored) ? null : { ...time, on, ...(mine ? { was: timeKey(row) } : {}) } };
  };
  const setTime = (next: RecordingTime) => setDraft((d) => put(d, next));

  const use = (value: number, next: RecordingTime) => setDraft((d) => put({ ...d, bpm: String(value) }, next));

  const lines = React.useMemo(() => tempoLines(time.segments, time.bar1 ?? 0), [time]);
  const bpm = Number(draft.bpm) > 0 ? Number(draft.bpm) : null;
  const first = lines[0]?.bpm ?? null;
  const setBpm = (value: string) =>
    setDraft((d) => {
      const by = first && Number(value) > 0 ? counted(Number(value), first) : null;
      const scaled = by ? scaledTime(clockOn(d) ?? stored, by) : null;
      return { ...(scaled ? put(d, { segments: scaled.segments, source: scaled.source, bar1: scaled.bar1 }) : d), bpm: value };
    });

  const [no, setNo] = React.useState<{ cant: TempoSegment & { by: number }; bpm: string; time: RecordingTime } | null>(null);
  const scale = (by: number) => {
    const next = scaleBpm(draft.bpm, by);
    if (next === draft.bpm) return;
    const out = countedOtherwise(Number(draft.bpm), time, by);
    if ('cant' in out) return setNo({ cant: { ...out.cant, by }, bpm: draft.bpm, time });
    setDraft((d) => ({ ...(out.time === time ? d : put(d, { segments: out.time.segments, source: out.time.source, bar1: out.time.bar1 })), bpm: String(out.bpm) }));
  };

  const meter = React.useMemo(() => songMeter({ timeSignature: draft.timeSignature || null, chart: asSongChart(draft.chart) }), [draft.timeSignature, draft.chart]);
  const beats = React.useMemo<SongBeats>(() => ({ segments: time.segments, bpm, meter, bar1: time.bar1 }), [time, bpm, meter]);

  const lineSet = linesOn(draft);
  /** A file the song never had: its lines are those of the one before, until they are checked. */
  const newFile = !isNew && !!on && on !== loaded.audio_url && on !== loaded.other_audio_url;
  /** As they fall with what is on the screen now: bar 1 moved, their moments stay. */
  const timing = React.useMemo(() => {
    const was = lineSet ? lineSet.counted : { ...countedWith(draftOf(loaded), stored), audio_url: storedOn };
    const lt = lineSet ? lineSet.timing : asLineTiming(newFile ? loaded.line_timing : row.line_timing);
    return (lt && was && !(newFile && !lineSet) && linesPlacedAgain(lt, was, countedWith(draft, stored))) || lt;
  }, [lineSet, row, draft, loaded, stored, storedOn, newFile]);
  const tappedBefore = !lineSet && (newFile ? timing?.mode === 'tap' && !timing.from : tappedElsewhere(timing, storedOn && audioKey(storedOn)));
  const partSet = partsOn(draft);
  const storedParts = React.useMemo(() => (storedOn ? trackArrangementFor(row.track_arrangement, storedOn) : null), [row, storedOn]);

  return {
    source: front?.source ?? null,
    hearable: !!front && (typeof front.source !== 'string' || !!storedOn),
    ready: !reads || read?.key === key,
    unread: reads && read?.key === key && read.unread,
    reread: () => {
      setRead(null);
      setAgain((n) => n + 1);
    },
    row,
    time,
    setTime,
    use,
    lines,
    bpm,
    setBpm,
    scale,
    // Until something changes.
    cant: no && no.bpm === draft.bpm && sameTime(no.time, time) ? no.cant : null,
    recordingBpm: bpm && first && !sameBpm(bpm, first) ? first : null,
    meter,
    beats,
    placed: time.segments.length > 0 || time.bar1 != null,
    timing,
    timedWords: lineSet?.lyrics ?? null,
    tappedBefore,
    setTiming: (next) =>
      setDraft((d) => ({
        ...d,
        // Times read from a file before are not wanted any more.
        lineTimes: null,
        lines: { on, lyrics: d.lyrics, timing: next, counted: countedWith(d, stored), ...(mine ? { was: linesKey(row.line_timing) } : {}) },
      })),
    parts: partSet ? (partSet.order ? { v: 1, audio: '', order: partSet.order } : null) : (storedParts as SongClock['parts']),
    setParts: (order) => on && setDraft((d) => ({ ...d, parts: { on, order, ...(mine ? { was: partsKey(row.track_arrangement) } : {}) } })),
  };
}
