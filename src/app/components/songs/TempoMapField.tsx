/**
 * Song form, under the live fields (plan part T, live v2): the "Tempo map"
 * row for an admin, when the song has its track stored. It says what the
 * song has and opens the review screen (TempoMapSheet), which saves the map
 * on the song straight away (not with the form).
 */
import React from 'react';
import { ChevronRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useLiveV2 } from '@/lib/liveV2';
import type { Meter } from '@/lib/meter';
import { tempoMapFor, type TempoMap } from '@/lib/tempoMap';
import { loadTempoMap, saveTempoMap } from '@/lib/services/tempoMaps';
import { isStoredSongFile, resolveSongFileUrl } from '@/lib/services/songFiles';
import { clockMs, TempoMapSheet } from './TempoMapSheet';

export const TempoMapField: React.FC<{
  bandId: string;
  isAdmin: boolean;
  /** The song being edited (none: a new song, no row yet). */
  songId: string | undefined;
  songTitle?: string;
  /** songs.audio_url as stored. */
  audio: string | undefined;
  /** A new track picked in this edit, not saved yet. */
  pendingAudio: boolean;
  bpm: number | null;
  meter: Meter;
  onBpm: (bpm: number) => void;
  /** Saved: the page shows the step done at once (case 39). */
  onSaved?: (saved: { tempoMap: TempoMap | null; firstDownbeatMs: number | null }) => void;
}> = ({ bandId, isAdmin, songId, songTitle, audio, pendingAudio, bpm, meter, onBpm, onSaved }) => {
  const t = useT();
  const v2 = useLiveV2(bandId);
  const shown = v2 && isAdmin && !!songId && isStoredSongFile(audio);
  const [stored, setStored] = React.useState<{ tempoMap: unknown; firstDownbeatMs: number | null } | null>(null);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!shown || !songId) return;
    let live = true;
    void loadTempoMap(songId).then((r) => {
      if (live && !r.error) setStored({ tempoMap: r.tempoMap, firstDownbeatMs: r.firstDownbeatMs });
    });
    return () => {
      live = false;
    };
  }, [shown, songId]);
  const loadTrack = React.useCallback(async () => {
    const url = audio ? await resolveSongFileUrl(audio) : null;
    if (!url) return null;
    const res = await fetch(url);
    return res.ok ? res.arrayBuffer() : null;
  }, [audio]);
  if (!shown || !songId || !audio) return null;

  const own = stored ? tempoMapFor(stored.tempoMap, audio) : null;
  const status = pendingAudio
    ? t('Save the song with its new track first.')
    : !stored
      ? '…'
      : own
        ? own.segments.length > 2
          ? t('{n} tempo changes', { n: own.segments.length - 1 })
          : own.segments.length === 2
            ? t('1 tempo change')
            : t('One tempo all through')
        : stored.tempoMap
          ? t('Made for another track')
          : stored.firstDownbeatMs != null
            ? t('Bar 1 at {time}', { time: clockMs(stored.firstDownbeatMs) })
            : t('None');

  return (
    <>
      <button
        type="button"
        data-tempo-map-row
        disabled={pendingAudio || !stored}
        onClick={() => setOpen(true)}
        className="flex items-center gap-3 min-h-14 w-full text-left border-b border-border disabled:opacity-60"
      >
        <span className="flex flex-col flex-1 min-w-0">
          <span className="bw-label-sm">{t('Tempo changes')}</span>
          <span className="bw-body-sm text-muted-foreground truncate">{status}</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {open && stored && (
        <TempoMapSheet
          songTitle={songTitle}
          audio={audio}
          loadTrack={loadTrack}
          songBpm={bpm}
          meter={meter}
          stored={stored}
          onBpm={onBpm}
          onClose={() => setOpen(false)}
          onSave={async (map, firstDownbeatMs) => {
            const { error } = await saveTempoMap({ songId, tempoMap: map, firstDownbeatMs });
            if (!error) {
              const saved = { tempoMap: map, firstDownbeatMs: typeof firstDownbeatMs === 'number' && firstDownbeatMs >= 0 ? Math.round(firstDownbeatMs) : null };
              setStored(saved);
              onSaved?.(saved);
            }
            return error;
          }}
        />
      )}
    </>
  );
};
