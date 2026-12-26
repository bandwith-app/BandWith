/**
 * The tempo of a song read from a file made with it: its click track, or a MIDI file of its tempo. More exact than
 * what is heard in the recording. Read on the device, never uploaded.
 */
import type { TranslateVars } from '@/lib/i18n';
import { decodeWithin } from './audioLength';
import { PICKED_MAX_BYTES } from './pickedMax';
import type { Meter } from './meter';
import type { RecordingTime } from './songClock';
import { clickBeats, clickSegments, guessDownbeat, midiBar1, midiSegments, parseMidiTempo } from './tempoSources';

/** none: no clicks in it. notMidi: not a MIDI file. unreadable: this device can't open it. tooLarge: over 50 MB. tooLong: over 15 minutes. */
export type ClockFileProblem = 'none' | 'notMidi' | 'unreadable' | 'tooLarge' | 'tooLong';
export type ClockFile = { time: RecordingTime; clicks: number } | { problem: ClockFileProblem };

/** A picked file's bytes (FileReader where a File has no arrayBuffer: older WebViews). */
export function fileBytes(f: File): Promise<ArrayBuffer> {
  if (typeof f.arrayBuffer === 'function') return f.arrayBuffer();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(f);
  });
}

export async function clockFromClick(file: File, songBpm: number | null): Promise<ClockFile> {
  if (file.size > PICKED_MAX_BYTES) return { problem: 'tooLarge' };
  try {
    const { sound: dec, long } = await decodeWithin(await fileBytes(file), 22050, { whole: true });
    if (!dec) return { problem: long ? 'tooLong' : 'unreadable' };
    const clicks = clickBeats(dec.samples, dec.sampleRate);
    const segments = clickSegments(clicks, songBpm);
    if (!segments.length) return { problem: 'none' };
    return { time: { segments, source: 'click', bar1: Math.round(guessDownbeat(clicks) ?? segments[0].at) }, clicks: clicks.length };
  } catch {
    return { problem: 'unreadable' };
  }
}

export async function clockFromMidi(file: File, meter: Meter): Promise<ClockFile> {
  if (file.size > PICKED_MAX_BYTES) return { problem: 'tooLarge' };
  try {
    const midi = parseMidiTempo(new Uint8Array(await fileBytes(file)));
    if (!midi) return { problem: 'notMidi' };
    return { time: { segments: midiSegments(midi, meter), source: 'midi', bar1: midiBar1(midi) }, clicks: 0 };
  } catch {
    return { problem: 'unreadable' };
  }
}

export const clockFileText = (problem: ClockFileProblem, t: (key: string, vars?: TranslateVars) => string): string =>
  ({
    none: t('No clicks found in that file. Pick the click track on its own.'),
    notMidi: t('That is not a MIDI file we can read. Export it as a standard MIDI file.'),
    unreadable: t('That file can’t be read here.'),
    tooLarge: t('This file is too large.'),
    tooLong: t('That file is longer than 15 minutes. Export the click of this song on its own.'),
  })[problem];
