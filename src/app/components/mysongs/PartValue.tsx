import React from 'react';
import { ArrowRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { keyText } from '@/lib/ireal';
import { formatDuration } from '@/lib/songFields';
import { normalizeLyrics } from '@/lib/songFormat';
import { diffLines } from '@/lib/songSuggestions';
import { stripVoiceMarkers } from '@/lib/voiceParts';
import { chartChanges } from '@/lib/mySongs/chartChanges';
import type { SongFields, SongPart } from '@/lib/mySongs/versions';

type T = ReturnType<typeof useT>;
const NONE = '–';

export const partLabel = (part: SongPart, t: T): string =>
  ({ name: t('Title'), words: t('Lyrics & chords'), chart: t('Chord chart'), key: t('Key'), tempo: t('Tempo'), length: t('Duration'), note: t('Note') })[part];

/** A part in a few characters, for the ones that fit on a line. */
export const shortValue = (s: SongFields, part: SongPart): string => {
  if (part === 'key') return keyText(s.key ?? undefined) || NONE;
  if (part === 'tempo') return [s.bpm ? `${s.bpm} BPM` : null, s.time_signature].filter(Boolean).join(' · ') || NONE;
  if (part === 'length') return s.duration_seconds ? formatDuration(s.duration_seconds) : NONE;
  if (part === 'name') return [s.title, s.artist].filter(Boolean).join(' · ') || NONE;
  return s.notes?.trim() || NONE;
};
export const isLong = (part: SongPart) => part === 'words' || part === 'chart' || part === 'note' || part === 'name';

/** "2 lines changed", "1 bar changed", "New", "Removed". */
export const longSummary = (from: SongFields, to: SongFields, part: SongPart, t: T): string => {
  const pick = (s: SongFields) => (part === 'words' ? stripVoiceMarkers(s.lyrics ?? '') : part === 'chart' ? (s.chord_chart ? 'x' : '') : shortValue(s, part).replace(NONE, ''));
  const [a, b] = [pick(from).trim(), pick(to).trim()];
  if (!a) return t('New');
  if (!b) return t('Removed');
  if (part === 'chart') {
    const { bars } = chartChanges(from.chord_chart, to.chord_chart);
    if (bars) return bars === 1 ? t('1 bar changed') : t('{count} bars changed', { count: bars });
  }
  if (part !== 'words') return t('Changed');
  // Counted as they are read: an older song's chords stand on lines of their own, and the first edit puts them on the words.
  const d = diffLines(normalizeLyrics(a), normalizeLyrics(b));
  const n = Math.max(d.filter((x) => x.op === 'add').length, d.filter((x) => x.op === 'del').length);
  if (!n) return t('Changed');
  return n === 1 ? t('1 line changed') : t('{count} lines changed', { count: n });
};

/** "96 BPM → 104 BPM", or how much of a long part changed. */
export const PartValue: React.FC<{ part: SongPart; from: SongFields; to: SongFields }> = ({ part, from, to }) => {
  const t = useT();
  if (isLong(part)) return <span className="bw-body-md text-muted-foreground">{longSummary(from, to, part, t)}</span>;
  return (
    <span className="flex items-center gap-2 bw-body-md">
      <span className="text-muted-foreground">{shortValue(from, part)}</span>
      <ArrowRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-label={t('to')} />
      <span className="font-semibold">{shortValue(to, part)}</span>
    </span>
  );
};
