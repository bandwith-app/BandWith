/** 335's trigger, for the demo's songs: the recording and the backing track kept in order, their timings with them. */
import { isTrackFile } from '../songAudio';

type Row = Record<string, any>;
const TIMING = ['tempo_map', 'first_downbeat_ms', 'track_arrangement', 'line_timing'] as const;
const timingOf = (s: Row): Row | null => {
  const own = Object.fromEntries(TIMING.filter((k) => s[k] != null).map((k) => [k, s[k]]));
  return Object.keys(own).length ? own : null;
};
const is = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

/** Before a song is written: `s` as it would be, `old` as it was (null: a new one). Changes `s`. */
export function demoTwoFiles(s: Row, old: Row | null): void {
  s.audio_url = s.audio_url || null;
  s.other_audio_url = s.other_audio_url || null;
  s.other_audio_timing = s.other_audio_timing ?? null;
  const sent = s.audio_url;
  let turn = false;
  if (old && is(s.other_audio_url, old.other_audio_url) && is(s.audio_url, old.audio_url) && !!s.backing_track !== !!old.backing_track) turn = !!(s.audio_url && s.other_audio_url);
  else if (s.audio_url && s.other_audio_url === s.audio_url) s.other_audio_url = old && !is(old.audio_url, s.audio_url) ? (old.audio_url ?? null) : null;
  if (s.audio_url && s.other_audio_url && isTrackFile(s.audio_url) !== isTrackFile(s.other_audio_url)) turn = isTrackFile(s.audio_url) !== !!s.backing_track;
  let took: Row | null = null;
  if (turn) [s.audio_url, s.other_audio_url] = [s.other_audio_url, s.audio_url];
  else if (!s.audio_url && s.other_audio_url) {
    turn = true;
    s.audio_url = s.other_audio_url;
    s.other_audio_url = null;
    if (old) s.backing_track = false;
  }
  if (turn && !old) {
    took = s.other_audio_timing ?? {};
    s.other_audio_timing = timingOf(s);
  }
  if (old) {
    const had = timingOf(old);
    if (!is(s.audio_url, old.audio_url)) {
      if (s.audio_url && s.audio_url === old.other_audio_url) took = old.other_audio_timing ?? {};
      else if (s.other_audio_url && s.other_audio_url === old.audio_url) took = {};
    } else if (!is(sent, s.audio_url)) took = had ?? {};
    if (!is(s.other_audio_url, old.other_audio_url)) {
      if (s.other_audio_url && s.other_audio_url === old.audio_url) s.other_audio_timing = had;
      else if (JSON.stringify(s.other_audio_timing) === JSON.stringify(old.other_audio_timing ?? null)) s.other_audio_timing = null;
    }
  }
  if (!took) return;
  s.tempo_map = took.tempo_map ?? null;
  s.first_downbeat_ms = took.first_downbeat_ms ?? null;
  s.track_arrangement = took.track_arrangement ?? null;
  if (took.line_timing && (!s.line_timing || took.line_timing.hash === s.line_timing.hash)) s.line_timing = took.line_timing;
}
