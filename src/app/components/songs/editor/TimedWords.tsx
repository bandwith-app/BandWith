import React from 'react';
import { ArrangementSheet } from '@/app/components/dashboard/ArrangementSheet';
import { arrangementOrder, arrangementWords } from '@/lib/arrangement';
import { asSongChart } from '@/lib/ireal';
import { useT } from '@/lib/i18n';
import { carryLineTiming, retapLabel, retapLineNumbers } from '@/lib/lineTimingCarry';
import { validLineTiming } from '@/lib/lineTiming';
import { buildTimeline } from '@/lib/playhead';
import { tapLines } from '@/lib/syncLines';
import { recordingKey } from '@/lib/syncLinesDraft';
import { playableUrl } from '@/lib/tempoFinder/listen';
import { SyncLinesSheet } from '../SyncLinesSheet';
import type { SongEdit } from '../useSongEdit';
import { OpenRow } from './parts';
import type { SongClock } from './useSongClock';

interface Props {
  edit: SongEdit;
  clock: SongClock;
}

/** The parts the file plays, when it is a cut of the song: Live follows them. Saved with the song. */
export const TrackParts: React.FC<Props & { onTrack: boolean }> = ({ edit: { draft }, clock, onTrack }) => {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const chart = asSongChart(draft.chart);
  const written = React.useMemo(() => buildTimeline({ chart, lyrics: draft.lyrics, timeSignature: draft.timeSignature || null })?.sections ?? [], [chart, draft.lyrics, draft.timeSignature]);
  if (!clock.hearable || written.length < 2) return null;
  const order = clock.parts ? arrangementOrder(clock.parts, written) : null;
  const title = onTrack ? t('Song parts on the track') : t('Song parts on the recording');
  return (
    <div data-editor-step="parts">
      <OpenRow label={title} hint={!clock.ready ? '…' : order ? arrangementWords(order, written) : t('As written')} disabled={!clock.ready} onClick={() => setOpen(true)} />
      <ArrangementSheet
        open={open}
        onClose={() => setOpen(false)}
        mode="track"
        tone="light"
        title={title}
        doneLabel={t('Done')}
        songTitle={draft.title}
        sections={written}
        order={order}
        songHas={false}
        gigHas={false}
        gigScope={false}
        onSave={async (_scope, value) => {
          clock.setParts(value && 'order' in value ? value.order : null);
          return { error: null };
        }}
      />
    </div>
  );
};

/** When each line is sung: tapped along with the recording, or in bars. Saved with the song. */
export const LinesTiming: React.FC<Props> = ({ edit, clock }) => {
  const t = useT();
  const { draft, loaded } = edit;
  const [open, setOpen] = React.useState(false);
  const { source, hearable } = clock;
  const id = typeof source === 'string' ? source : source ? `${source.name}:${source.size}` : null;
  const made = React.useRef<string | null>(null);
  const trackUrl = React.useCallback(async () => {
    const url = source ? await playableUrl(source) : null;
    if (url?.startsWith('blob:')) made.current = url;
    return url;
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    setOpen(false);
    if (made.current) URL.revokeObjectURL(made.current);
    made.current = null;
  };
  const hasLines = React.useMemo(() => tapLines(draft.lyrics).length > 0, [draft.lyrics]);
  /** On the words as they are now: a word corrected in this edit keeps the times. */
  const timing = React.useMemo(() => {
    const was = clock.timing;
    if (!was) return null;
    return validLineTiming(was, draft.lyrics) ?? [clock.timedWords, loaded.lyrics, edit.storedLyrics].map((words) => (words && validLineTiming(was, words) ? carryLineTiming(words, draft.lyrics, was)?.timing : null)).find(Boolean) ?? null;
  }, [clock.timing, clock.timedWords, draft.lyrics, loaded.lyrics, edit.storedLyrics]);
  const cut = !!clock.parts;
  const again = timing ? retapLineNumbers(draft.lyrics, timing.retap) : [];
  const status = !hasLines
    ? t('Write the lyrics first.')
    : !clock.ready
      ? '…'
      : draft.lineTimes
        ? t('Times from the file: save the song to use them.')
        : !clock.bpm
          ? t('Set the tempo first.')
          : clock.tappedBefore
            ? t('Timed on the recording there was before: check the lines on this one.')
            : timing
              ? again.length
                ? retapLabel(again, t)
                : timing.mode === 'bars'
                  ? t('Synced: bars per line')
                  : timing.from === 'lrc'
                    ? t('Synced: times from a .lrc file')
                    : cut
                      ? t('Tapped along the whole track: it now plays only some sections.')
                      : t('Synced: tapped along with the track')
              : clock.timing
                ? t('Lines need a new sync: the words changed.')
                : t('Estimated from the song’s length.');
  return (
    <div data-editor-step="timing">
      <OpenRow label={t('Lyrics timing')} hint={status} disabled={!hasLines || !clock.ready || !!draft.lineTimes || !clock.bpm} onClick={() => setOpen(true)} />
      {open && clock.bpm && (
        <SyncLinesSheet
          songId={loaded.id || undefined}
          recording={recordingKey(source)}
          picked={!!source && typeof source !== 'string'}
          songTitle={draft.title}
          doneLabel={t('Done')}
          lyrics={draft.lyrics}
          meter={clock.meter}
          timeSignature={draft.timeSignature || null}
          bpm={clock.bpm}
          durationSeconds={draft.durationSeconds || null}
          chart={asSongChart(draft.chart)}
          trackUrl={hearable && !cut ? trackUrl : null}
          firstDownbeatMs={clock.time.bar1}
          tempo={clock.time.segments.length ? clock.time : null}
          stored={cut && timing?.mode === 'tap' ? null : timing}
          onClose={close}
          onSave={async (next) => clock.setTiming(next)}
        />
      )}
    </div>
  );
};
