import React from 'react';
import { Music2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { keyLabel, type SongChart } from '@/lib/ireal';
import { chartChords, keyMove } from '@/lib/keyMove';
import { songChords } from '@/lib/songFormat';
import type { SongDraft } from '@/lib/songDraft';
import { drawnKey } from '@/lib/accidentalShapes';
import { shiftFor } from '@/lib/track/plan';
import { parseKey, prefersFlats, transposeChart, transposeLyrics } from '@/lib/transpose';
import { EditorNote } from './parts';

/**
 * Key changed where the song has chords (walk 2-D2): one question for words and chart together, until it is
 * answered. Only the key, the words and the chart move here: never the backing track or a link.
 */
export function useKeyQuestion(loaded: { id?: string | null; updated_at?: string | null; key?: string | null; lyrics?: string | null; chord_chart?: unknown }, draft: SongDraft) {
  const sigOf = (lyrics: string, chart: SongChart | null | undefined) => JSON.stringify([songChords(lyrics), chartChords(chart)]);
  // The key each set of chords is in: the loaded song's, then whatever the song said when they changed (an Undo goes back).
  const known = React.useRef<{ song: string; keys: Map<string, string> }>({ song: '', keys: new Map() });
  const song = JSON.stringify([loaded.id, loaded.updated_at, loaded.key, loaded.lyrics, loaded.chord_chart]);
  if (known.current.song !== song) {
    const chart = loaded.chord_chart as SongChart | null | undefined;
    known.current = { song, keys: new Map([[sigOf(loaded.lyrics ?? '', chart), loaded.key || keyLabel(chart?.key) || '']]) };
  }
  const [named, again] = React.useReducer((n: number) => n + 1, 0);
  const sig = sigOf(draft.lyrics, draft.chart);
  if (!known.current.keys.has(sig)) known.current.keys.set(sig, draft.key);
  const was = known.current.keys.get(sig);
  const move = React.useMemo(() => keyMove(draft.key, was, draft.lyrics, draft.chart), [draft.key, was, sig, named]); // eslint-disable-line react-hooks/exhaustive-deps
  /** "Only the name was wrong": these chords are in the key now written. */
  const keep = () => {
    known.current.keys.set(sig, draft.key);
    again();
  };
  /** Words and chart to the new key, in one step. */
  const patch = (): Partial<SongDraft> => {
    if (!move) return {};
    const flats = prefersFlats(draft.key, 0);
    const to: Partial<SongDraft> = {
      ...(move.words ? { lyrics: transposeLyrics(draft.lyrics, move.words, flats) } : {}),
      // The chart's own key label goes with the song's.
      ...(move.chart && draft.chart ? { chart: transposeChart(draft.chart, move.chart) } : {}),
    };
    known.current.keys.set(sigOf(to.lyrics ?? draft.lyrics, to.chart ?? draft.chart), draft.key);
    return to;
  };
  return { move: parseKey(draft.key) ? move : null, keep, patch };
}

export const KeyQuestion: React.FC<{ from: string; to: string; onMove: () => void; onKeep: () => void }> = ({ from, to, onMove, onKeep }) => {
  const t = useT();
  return (
    <div data-key-question>
      <EditorNote
        icon={<Music2 aria-hidden />}
        action={
          <span className="flex flex-wrap gap-2">
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={onMove}>
              {t('Move the chords')}
            </PillButton>
            <PillButton size="sm" variant="ghost" fullWidth={false} onClick={onKeep}>
              {t('Only the name was wrong')}
            </PillButton>
          </span>
        }
      >
        {t('The chords are still in {from}. Move them to {to}?', { from, to })}
      </EditorNote>
    </div>
  );
};

const held = (f: SongDraft['track']) => !!f.file || !!f.ref || !!f.link.trim();

/** The key changed and the song is played over a file whose own key nobody said: it stays, as in a setlist's key. */
export const TrackStays: React.FC<{ was: string | null | undefined; draft: SongDraft; onBack: (key: string) => void }> = ({ was, draft, onBack }) => {
  const t = useT();
  const track = held(draft.track) || (draft.backingTrack && held(draft.audio));
  if (!was || !track || draft.plan?.key || !shiftFor(was, draft.key)) return null;
  return (
    <div data-track-stays>
      <EditorNote
        icon={<Music2 aria-hidden />}
        action={
          <PillButton size="sm" variant="outline" fullWidth={false} className="normal-case" onClick={() => onBack(was)}>
            {t('Back to {key}', { key: drawnKey(was) })}
          </PillButton>
        }
      >
        {t('The backing track stays in {key}.', { key: drawnKey(was) })}
      </EditorNote>
    </div>
  );
};
