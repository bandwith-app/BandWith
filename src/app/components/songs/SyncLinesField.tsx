/**
 * Song form, under Tempo map (docs/plans/live-ready-songs.md §5, part 3):
 * the "Sync lines" row for an admin, live v2, on a saved song with lyrics.
 * It says whether the lines are synced or estimated and opens the screen
 * (SyncLinesSheet), which saves songs.line_timing straight away (not with
 * the form). The sync works from the song as saved: words or tempo changed
 * in this edit are saved first. A cut track with its sections marked (D4)
 * can't be tapped along: bars per line only.
 */
import React from 'react';
import { ChevronRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useLiveV2 } from '@/lib/liveV2';
import { lyricsHash, validLineTiming, type LineTiming } from '@/lib/lineTiming';
import type { Meter } from '@/lib/meter';
import { tempoMapFor } from '@/lib/tempoMap';
import { bar1For } from '@/lib/trackBar1';
import { trackArrangementFor } from '@/lib/arrangement';
import { tapLines } from '@/lib/syncLines';
import { retapLabel, retapLineNumbers } from '@/lib/lineTimingCarry';
import { loadLineSync, saveLineTiming, type LineSyncSource } from '@/lib/services/lineTimings';
import { playableUrl } from '@/lib/tempoFinder/listen';
import { recordingKey } from '@/lib/syncLinesDraft';
import { SyncLinesSheet } from './SyncLinesSheet';

export const SyncLinesField: React.FC<{
  bandId: string;
  isAdmin: boolean;
  /** The song being edited (none: a new song, no row yet). */
  songId: string | undefined;
  songTitle?: string;
  /** The form's lyrics, BPM and time signature (maybe not saved yet). */
  lyrics: string;
  bpm: number | null;
  timeSignature: string | null;
  meter: Meter;
  /** songs.audio_url as stored. */
  audio: string | undefined;
  /** A new track picked in this edit, not saved yet. */
  pendingAudio: boolean;
  /** Times from a .lrc file wait for the song's Save. */
  pendingTimes?: boolean;
  /** Goes up when the track's sections, its bar 1 or its tempo map are saved in this form: the song is read again. */
  trackSectionsRev?: number;
  /** The timing was saved (null: back to the estimate): the page shows the step done at once (case 39). */
  onSaved?: (lineTiming: LineTiming | null) => void;
}> = ({ bandId, isAdmin, songId, songTitle, lyrics, bpm, timeSignature, meter, audio, pendingAudio, pendingTimes, trackSectionsRev = 0, onSaved }) => {
  const t = useT();
  const v2 = useLiveV2(bandId);
  const hasLines = React.useMemo(() => tapLines(lyrics).length > 0, [lyrics]);
  const shown = v2 && isAdmin && !!songId && hasLines;
  const [stored, setStored] = React.useState<LineSyncSource | null>(null);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!shown || !songId) return;
    let live = true;
    void loadLineSync(songId).then((r) => {
      if (live && r.source) setStored(r.source);
    });
    return () => {
      live = false;
    };
  }, [shown, songId, trackSectionsRev]);
  const trackUrl = React.useCallback(async () => (audio ? playableUrl(audio) : null), [audio]);
  if (!shown || !songId) return null;

  const savedLyrics = stored?.lyrics ?? '';
  const wordsChanged = !!stored && lyricsHash(lyrics) !== lyricsHash(savedLyrics);
  const tempoChanged = !!stored && ((bpm ?? null) !== (stored.bpm ?? null) || (timeSignature || '4/4') !== (stored.timeSignature || '4/4'));
  const timing = stored ? validLineTiming(stored.lineTiming, savedLyrics) : null;
  // D4: the track plays some sections only: taps along it can't be placed (bars per line can).
  const cut = !!stored && !!audio && !!trackArrangementFor(stored.trackArrangement, audio);
  const blocked = !stored || pendingTimes || wordsChanged || tempoChanged || !stored.bpm;
  const status = !stored
    ? '…'
    : pendingTimes
      ? t('Times from the file: save the song to use them.')
    : wordsChanged
      ? t('Save the song with its new words first.')
      : tempoChanged
        ? t('Save the song with its new tempo first.')
        : !stored.bpm
          ? t('Set the tempo first.')
          : timing
            ? retapLineNumbers(savedLyrics, timing.retap).length
              ? retapLabel(retapLineNumbers(savedLyrics, timing.retap), t)
              : timing.mode === 'bars'
              ? t('Synced: bars per line')
              : timing.from === 'lrc'
                ? t('Synced: times from a .lrc file')
              : cut
                ? t('Tapped along the whole track: it now plays only some sections.')
                : t('Synced: tapped along with the track')
            : stored.lineTiming
              ? t('Lines need a new sync: the words changed.')
              : t('Estimated from the song’s length.');

  return (
    <>
      <button
        type="button"
        data-sync-lines-row
        disabled={blocked}
        onClick={() => setOpen(true)}
        className="flex items-center gap-3 min-h-14 w-full text-left border-b border-border disabled:opacity-60"
      >
        <span className="flex flex-col flex-1 min-w-0">
          <span className="bw-label-sm">{t('Lyrics timing')}</span>
          <span className="bw-body-sm text-muted-foreground truncate">{status}</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {open && stored && stored.bpm && (
        <SyncLinesSheet
          songId={songId}
          recording={recordingKey(audio)}
          songTitle={songTitle}
          lyrics={savedLyrics}
          meter={meter}
          timeSignature={stored.timeSignature}
          bpm={stored.bpm}
          durationSeconds={stored.durationSeconds}
          chart={stored.chart}
          trackUrl={audio && !pendingAudio && !cut ? trackUrl : null}
          firstDownbeatMs={bar1For(stored.tempoMap, stored.firstDownbeatMs, audio)}
          tempo={audio ? tempoMapFor(stored.tempoMap, audio) : null}
          stored={cut && timing?.mode === 'tap' ? null : timing}
          onClose={() => setOpen(false)}
          onSave={async (lineTiming: LineTiming | null) => {
            const { error } = await saveLineTiming({ songId, audio, lineTiming });
            if (!error) {
              setStored((s) => (s ? { ...s, lineTiming } : s));
              onSaved?.(lineTiming);
            }
            return error;
          }}
        />
      )}
    </>
  );
};
