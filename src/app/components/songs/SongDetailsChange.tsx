import React from 'react';
import { ArrowRight } from '@/app/components/icons';
import { AccText } from '@/app/components/ui/Accidentals';
import { drawnKey } from '@/lib/accidentalShapes';
import { useT } from '@/lib/i18n';
import { formatDuration } from '@/lib/songFields';
import type { SongDetails } from '@/lib/songDetailsSuggestion';

/**
 * A key / tempo / length suggestion (src/lib/songDetailsSuggestion.ts), shown
 * as "Key  B♭ → C" rows: the arrow is the app's own icon, never a glyph.
 */
type Translate = ReturnType<typeof useT>;
type SongNow = { key?: string | null; bpm?: number | null; duration_seconds?: number | null };

const DASH = '–';

function rowsOf(t: Translate, song: SongNow, proposed: SongDetails) {
  const rows: { label: string; from: string; to: string }[] = [];
  if ('key' in proposed) rows.push({ label: t('Key'), from: drawnKey(song.key || DASH), to: drawnKey(proposed.key || DASH) });
  if ('bpm' in proposed) rows.push({ label: 'BPM', from: song.bpm ? String(song.bpm) : DASH, to: proposed.bpm ? String(proposed.bpm) : DASH });
  if ('duration_seconds' in proposed)
    rows.push({
      label: t('Duration'),
      from: song.duration_seconds ? formatDuration(song.duration_seconds) : DASH,
      to: proposed.duration_seconds ? formatDuration(proposed.duration_seconds) : DASH,
    });
  return rows;
}

/** The readable lines that open the note ("Key: B♭ to C"), in the member's language. */
export function detailsLines(t: Translate, song: SongNow, proposed: SongDetails): string {
  return rowsOf(t, song, proposed)
    .map((r) => t('{field}: {from} to {to}', { field: r.label, from: r.from, to: r.to }))
    .join('\n');
}

export const SongDetailsChange: React.FC<{ song: SongNow; proposed: SongDetails }> = ({ song, proposed }) => {
  const t = useT();
  return (
    <ul className="flex flex-col gap-2" aria-label={t('Key, tempo or length')} data-details-change>
      {rowsOf(t, song, proposed).map((r) => (
        <li key={r.label} className="flex items-center gap-2 bw-body-md">
          <span className="bw-label-sm text-muted-foreground min-w-[5.5rem]">{r.label}</span>
          <span className="normal-case"><AccText text={r.from} /></span>
          <ArrowRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-label={t('to')} />
          <span className="normal-case font-semibold"><AccText text={r.to} /></span>
        </li>
      ))}
    </ul>
  );
};
