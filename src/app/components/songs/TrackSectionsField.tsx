/**
 * Song form, under Tempo map (docs/plans/live-ready-songs.md §6, part 4,
 * decision D4): "Sections on this track", for an admin, live v2, on a saved
 * song with its track stored and two sections or more. When the track is a
 * cut (a short version, a medley piece), the admin marks the sections it
 * plays, in its order (the Arrangement sheet's list, mode 'track'); Live
 * then follows them and the Regia still plays the file. Saved straight away
 * on the song (songs.track_arrangement, 215), tied to this file.
 */
import React from 'react';
import { ChevronRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useLiveV2 } from '@/lib/liveV2';
import { arrangementOrder, arrangementWords, trackArrangementFor, type Arrangement, type TrackArrangement } from '@/lib/arrangement';
import type { SongChart } from '@/lib/ireal';
import { buildTimeline } from '@/lib/playhead';
import { audioKey } from '@/lib/tempoMap';
import { loadTrackArrangement, saveTrackArrangement } from '@/lib/services/arrangements';
import { isStoredSongFile } from '@/lib/services/songFiles';
import { ArrangementSheet } from '../dashboard/ArrangementSheet';

export const TrackSectionsField: React.FC<{
  bandId: string;
  isAdmin: boolean;
  /** The song being edited (none: a new song, no row yet). */
  songId: string | undefined;
  songTitle?: string;
  /** songs.audio_url as stored. */
  audio: string | undefined;
  /** A new track picked in this edit, not saved yet. */
  pendingAudio: boolean;
  /** The song is played with its backing track, not the recording (335). */
  onTrack?: boolean;
  /** The form's lyrics, chord chart and time signature: the sections as written. */
  lyrics: string;
  chart: SongChart | null;
  timeSignature: string | null;
  /** After a save: the form's Sync lines row reads the song again. */
  onSaved?: (value: TrackArrangement | null) => void;
}> = ({ bandId, isAdmin, songId, songTitle, audio, pendingAudio, onTrack, lyrics, chart, timeSignature, onSaved }) => {
  const t = useT();
  const v2 = useLiveV2(bandId);
  const written = React.useMemo(() => buildTimeline({ chart, lyrics, timeSignature })?.sections ?? [], [chart, lyrics, timeSignature]);
  const shown = v2 && isAdmin && !!songId && isStoredSongFile(audio) && written.length >= 2;
  const [stored, setStored] = React.useState<{ value: unknown } | null>(null);
  /** It can't be read (215 not on this database yet, offline): no row. */
  const [unread, setUnread] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!shown || !songId) return;
    let live = true;
    void loadTrackArrangement(songId).then((r) => {
      if (!live) return;
      if (r.error) setUnread(true);
      else setStored({ value: r.value });
    });
    return () => {
      live = false;
    };
  }, [shown, songId]);
  if (!shown || !songId || !audio || unread) return null;

  const own = stored ? trackArrangementFor(stored.value, audio) : null;
  const order = own ? arrangementOrder(own, written) : null;
  const status = pendingAudio
    ? t('Save the song with its new track first.')
    : !stored
      ? '…'
      : order
        ? arrangementWords(order, written, t)
        : stored.value && !own
          ? t('Marked on another track')
          : t('As written');

  return (
    <>
      <button
        type="button"
        data-track-sections-row
        disabled={pendingAudio || !stored}
        onClick={() => setOpen(true)}
        className="flex items-center gap-3 min-h-14 w-full text-left border-b border-border disabled:opacity-60"
      >
        <span className="flex flex-col flex-1 min-w-0">
          <span className="bw-label-sm">{onTrack ? t('Song parts on the track') : t('Song parts on the recording')}</span>
          <span className="bw-body-sm text-muted-foreground truncate">{status}</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {stored && (
        <ArrangementSheet
          open={open}
          onClose={() => setOpen(false)}
          mode="track"
          tone="light"
          title={onTrack ? t('Song parts on the track') : undefined}
          songTitle={songTitle ?? ''}
          sections={written}
          order={order}
          songHas={false}
          gigHas={false}
          gigScope={false}
          onSave={async (_scope, value: Arrangement | null) => {
            const next: TrackArrangement | null = value && 'order' in value ? { v: 1, audio: audioKey(audio), order: value.order } : null;
            const { error } = await saveTrackArrangement({ songId, audio, value: next });
            if (!error) {
              setStored({ value: next });
              onSaved?.(next);
            }
            return { error };
          }}
        />
      )}
    </>
  );
};
