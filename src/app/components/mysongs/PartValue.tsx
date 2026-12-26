import React from 'react';
import { ArrowRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { keyText } from '@/lib/ireal';
import { formatDuration } from '@/lib/songFields';
import { normalizeLyrics } from '@/lib/songFormat';
import { diffLines } from '@/lib/songSuggestions';
import { stripVoiceMarkers } from '@/lib/voiceParts';
import { chartChanges } from '@/lib/mySongs/chartChanges';
import { inKeyOf } from '@/lib/mySongs/bandAsk';
import { changedParts, type SongFields, type SongPart } from '@/lib/mySongs/versions';

type T = ReturnType<typeof useT>;
const NONE = '–';

export const partLabel = (part: SongPart, t: T): string =>
  ({ name: t('Title'), words: t('Lyrics & chords'), chart: t('Chord chart'), key: t('Key'), tempo: t('Tempo'), length: t('Duration'), note: t('Note') })[part];

/** "You both changed the words: see what changed": why mine can't go there yet. */
export const bothChanged = (parts: readonly SongPart[], t: T): string =>
  parts.length === 1 && parts[0] === 'words' ? t('You both changed the words: see what changed') : t('You both changed “{part}”: see what changed', { part: parts.map((p) => partLabel(p, t)).join(', ') });

/** A part in a few characters, for the ones that fit on a line. */
export const shortValue = (s: SongFields, part: SongPart): string => {
  if (part === 'key') return keyText(s.key ?? undefined) || NONE;
  if (part === 'tempo') return [s.bpm ? `${s.bpm} BPM` : null, s.time_signature].filter(Boolean).join(' · ') || NONE;
  if (part === 'length') return s.duration_seconds ? formatDuration(s.duration_seconds) : NONE;
  if (part === 'name') return [s.title, s.artist].filter(Boolean).join(' · ') || NONE;
  return s.notes?.trim() || NONE;
};
export const isLong = (part: SongPart) => part === 'words' || part === 'chart' || part === 'note' || part === 'name';

/** Counted as they are read: an older song's chords stand on lines of their own, and the first edit puts them on the words. */
const linesApart = (a: string, b: string): number => {
  const d = diffLines(normalizeLyrics(a), normalizeLyrics(b));
  return Math.max(d.filter((x) => x.op === 'add').length, d.filter((x) => x.op === 'del').length);
};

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
  const n = linesApart(a, b);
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

/**
 * How `one` differs from `other`, in plain words: "3 lines different · Key: A instead of G". Empty: the same.
 * `parts`: only these. In another key the chords all differ: that is said once, by the key.
 */
export const versionWords = (one: SongFields, other: SongFields, t: T, parts?: readonly SongPart[]): string => {
  const read = inKeyOf(one, other);
  return changedParts(other, read)
    .filter((p) => !parts || parts.includes(p))
    .flatMap((part): string[] => {
      const name = partLabel(part, t);
      if (part === 'name')
        return ([['title', t('Title')], ['artist', t('Artist')]] as const).flatMap(([f, label]) => (one[f]?.trim() === other[f]?.trim() ? [] : [instead(label, one[f]?.trim() || NONE, other[f]?.trim() || NONE, t)]));
      if (part === 'tempo' && one.bpm && other.bpm && one.time_signature === other.time_signature) return [instead(name, String(one.bpm), `${other.bpm} BPM`, t)];
      if (!isLong(part)) return [instead(name, shortValue(one, part), shortValue(other, part), t)];
      const [a, b] = part === 'words' ? [read.lyrics, other.lyrics] : part === 'chart' ? [read.chord_chart, other.chord_chart] : [one.notes, other.notes];
      if (!a) return [t('{part}: not here', { part: name })];
      if (!b) return [t('{part}: only here', { part: name })];
      if (part === 'words') {
        const n = linesApart(stripVoiceMarkers(String(b)), stripVoiceMarkers(String(a)));
        if (n) return [n === 1 ? t('1 line different') : t('{count} lines different', { count: n })];
      }
      if (part === 'chart') {
        const { bars } = chartChanges(other.chord_chart, read.chord_chart);
        if (bars) return [bars === 1 ? t('1 bar different') : t('{count} bars different', { count: bars })];
      }
      return [t('{part}: different', { part: name })];
    })
    .join(' · ');
};
const instead = (part: string, value: string, other: string, t: T) => (other === NONE ? `${part}: ${value}` : value === NONE ? t('{part}: not here', { part }) : t('{part}: {value} instead of {other}', { part, value, other }));
