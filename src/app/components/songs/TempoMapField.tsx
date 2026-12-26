/**
 * Song form, under the live fields (plan part T, live v2): the "Tempo map"
 * row for an admin, when the song has its track stored. It says what the
 * song has and opens the review screen (TempoMapSheet), which saves the map
 * on the song straight away (not with the form).
 */
import React from 'react';
import type { LineTiming } from '@/lib/lineTiming';
import { ChevronRight, Play } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { safeDecode } from '@/lib/safeDecode';
import { useT } from '@/lib/i18n';
import { useLiveV2 } from '@/lib/liveV2';
import type { Meter } from '@/lib/meter';
import { audioKey, tempoMapFor, type TempoMap } from '@/lib/tempoMap';
import { bar1Marker } from '@/lib/trackBar1';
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
  onSaved?: (saved: { tempoMap: TempoMap | null; firstDownbeatMs: number | null; lines?: LineTiming }) => void;
}> = ({ bandId, isAdmin, songId, songTitle, audio, pendingAudio, bpm, meter, onBpm, onSaved }) => {
  const t = useT();
  const v2 = useLiveV2(bandId);
  const shown = v2 && isAdmin && !!songId && isStoredSongFile(audio);
  const [stored, setStored] = React.useState<{ tempoMap: unknown; firstDownbeatMs: number | null; bar1On?: string | null } | null>(null);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!shown || !songId) return;
    let live = true;
    void loadTempoMap(songId).then((r) => {
      if (live && !r.error) setStored({ tempoMap: r.tempoMap, firstDownbeatMs: r.firstDownbeatMs, bar1On: r.bar1On });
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
  // Bar 1 was set on the recording before this one (case 67): it is tapped again, not kept.
  // Bar 1 saved before files were marked (no marker) is kept, the same answer as trackBar1.bar1For gives
  // readiness, Live and line timing; the editor's Save marks the old file when the recording changes.
  const bar1Stale = !!stored && !!audio && stored.firstDownbeatMs != null && !!stored.bar1On && stored.bar1On !== audioKey(audio);
  const bar1 = bar1Stale ? null : (stored?.firstDownbeatMs ?? null);
  const fileName = safeDecode(audio.split(/[?#]/)[0].split('/').pop() || '');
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
          : bar1 != null
            ? t('Bar 1 at {time}', { time: clockMs(bar1) })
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
      {bar1Stale && !pendingAudio && (
        <div role="group" aria-label={t('Bar 1')} className="flex flex-col gap-2 py-3 border-b border-border" data-bar1-again>
          <span className="bw-body-sm text-muted-foreground truncate">{fileName}</span>
          <span className="flex items-center gap-3">
            <span className="flex flex-col flex-1 min-w-0">
              <span className="bw-label-sm">{t('Bar 1')}</span>
              <span className="bw-body-sm text-muted-foreground">{t('Tap it again for this file')}</span>
            </span>
            <PillButton size="sm" fullWidth={false} icon={<Play className="w-4 h-4" />} onClick={() => setOpen(true)}>
              {t('Play and tap')}
            </PillButton>
          </span>
        </div>
      )}
      {open && stored && (
        <TempoMapSheet
          songTitle={songTitle}
          audio={audio}
          loadTrack={loadTrack}
          songBpm={bpm}
          meter={meter}
          stored={bar1Stale ? { tempoMap: stored.tempoMap, firstDownbeatMs: null } : stored}
          onBpm={onBpm}
          onClose={() => setOpen(false)}
          onSave={async (map, firstDownbeatMs) => {
            const set = typeof firstDownbeatMs === 'number' && firstDownbeatMs >= 0 ? Math.round(firstDownbeatMs) : null;
            // Bar 1 alone keeps which file it was tapped on (case 67).
            const { error, lines } = await saveTempoMap({ songId, audio, tempoMap: map ?? (set != null ? bar1Marker(audio) : null), firstDownbeatMs });
            if (!error) {
              const saved = { tempoMap: map, firstDownbeatMs: set };
              setStored({ ...saved, bar1On: map || set != null ? audioKey(audio) : null });
              onSaved?.(lines ? { ...saved, lines } : saved);
            }
            return error;
          }}
        />
      )}
    </>
  );
};
