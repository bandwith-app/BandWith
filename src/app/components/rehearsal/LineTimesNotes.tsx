import React from 'react';
import { TimesBpm, type Recording } from '@/app/components/songs/TimesBpm';
import { otherLength, type LineTimes } from '@/lib/lrc';
import { useT } from '@/lib/i18n';

/** What the song has already, for a file's line times (.lrc). */
export interface TimesFor {
  bpm: string;
  /** Its words now: the times may fit them as they are. */
  lyrics: string;
  durationSeconds?: number | null;
  /** Its recording: the tempo is worked out from it when the song has no BPM. */
  recording?: Recording;
  /** Its lines are timed already (tapped, or bars per line). */
  timed?: boolean;
  /** Its track plays only some of its sections: times along the whole of it can't be placed. */
  cut?: boolean;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export const otherLengthText = (other: { file: number; song: number }, t: ReturnType<typeof useT>) =>
  t('The file is for a {file} recording, yours is {song}: the lines may light at the wrong moment.', { file: clock(other.file), song: clock(other.song) });

/**
 * A .lrc's times in the import preview: what they do, and what to know before
 * using them (another recording's length, lines timed by hand already, no BPM).
 */
export const LineTimesNotes: React.FC<{ times: LineTimes; song: TimesFor; fits: boolean; bpm: string; onBpm: (bpm: string) => void; /** 'light': on the page's own colors. */ tone?: 'sheet' | 'light' }> = ({
  times,
  song,
  fits,
  bpm,
  onBpm,
  tone = 'sheet',
}) => {
  const t = useT();
  const light = tone === 'light';
  const ink = light ? 'text-foreground' : 'text-sheet-foreground';
  const soft = light ? 'text-foreground' : 'text-sheet-foreground/85';
  const other = otherLength(times, song.durationSeconds);
  if (song.cut) return <p className={`bw-body-md ${ink}`}>{t('This song’s recording plays only some sections: the file’s times can’t be used.')}</p>;
  const notes = [
    fits ? t('The song has these words already: add only the times, and your words and chords stay as they are.') : null,
    song.timed ? t('This song’s lines are timed already: the file’s times replace those.') : null,
    other ? otherLengthText(other, t) : null,
  ].filter(Boolean);
  return (
    <div className={`flex flex-col gap-3 rounded-[16px] px-4 py-3 ${light ? 'bg-card' : 'bg-sheet-foreground/[0.08]'}`} data-line-times>
      <p className={`bw-label-md ${ink}`}>{times.ms.length === 1 ? t('{n} line with its time: it lights up by itself.', { n: 1 }) : t('{n} lines with their times: they light up by themselves.', { n: times.ms.length })}</p>
      {notes.map((n) => (
        <p key={n} className={`bw-body-md ${soft}`}>
          {n}
        </p>
      ))}
      {!song.bpm.trim() && (
        <div className="flex flex-col gap-2">
          <p className={`bw-body-md ${soft}`}>{t('The times are counted in beats: write the song’s BPM to use them.')}</p>
          <TimesBpm value={bpm} onChange={onBpm} recording={song.recording} tone={light ? 'default' : 'sheet'} className="max-w-[260px]" />
        </div>
      )}
    </div>
  );
};
