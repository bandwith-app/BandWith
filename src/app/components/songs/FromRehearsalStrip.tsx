import React, { useState } from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useSongBand } from '@/lib/songBand';
import { useBandFlag } from '@/lib/flags';
import { songChangeFromNote, songNotes, type SongChange } from '@/lib/toPractise';
import type { RehearsalNote } from '@/lib/rehearsalNotes';
import { useBandNotes } from '@/app/components/event/useBandNotes';
import { PractiseNoteRow, shortDay } from '@/app/components/dashboard/ToPractiseCard';
import { noteHeadline } from '@/app/components/dashboard/RehearsalNotes';
import { openSuggestChange } from '@/lib/services/songSuggestions';
import { AccText } from '@/app/components/ui/Accidentals';
import { drawnKey } from '@/lib/accidentalShapes';
import { updateSong } from '@/lib/services/songs';
import { lrcTimesFor, SONG_SAVED } from '@/lib/songEdit';
import type { LineTiming } from '@/lib/lineTiming';
import { closeLyrics } from '@/lib/lyrics';
import { useAskedBy } from '@/app/components/songs/useAskedBy';
import { openToPractise } from '@/lib/toPractisePage';
import { ChevronDown, ChevronRight } from '@/app/components/icons';

const changeLabel = (c: SongChange, t: ReturnType<typeof useT>) =>
  c.kind === 'tempo' ? t('{bpm} BPM', { bpm: c.bpm }) : t('Key: {key}', { key: drawnKey(c.key) });

/**
 * The song page (plan A3): "From rehearsals", the band's open notes on this
 * song (above My notes; 109 stays private and untouched). Practised for the
 * ones for me. A Tempo or Key note naming the value becomes a song change:
 * members suggest it (108), admins set it on the song.
 */
export const FromRehearsalStrip: React.FC<{
  songId: string;
  bandId: string;
  title: string;
  lyrics?: string | null;
  className?: string;
  /** The song page that opens on the music: one line until it is opened. */
  compact?: boolean;
  /** …already opened: what is in it is why they came (To practice). */
  startOpen?: boolean;
  /** An admin set a value on the song: the open song shows it at once (case 64). */
  onSaved?: (patch: { bpm?: number; key?: string; line_timing?: LineTiming }) => void;
}> = ({ songId, bandId, title, lyrics, className, compact, startOpen, onSaved }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const band = useSongBand();
  const isAdmin = !!band?.isAdmin && band?.selectedBand?.id === bandId;
  const on = useBandFlag(bandId, 'rehearsal_notes');
  const { notes, practised } = useBandNotes(bandId, userId, on);
  const [applied, setApplied] = useState<Record<string, 'saving' | 'done' | 'error'>>({});
  const list = songNotes(notes, songId, userId);
  const askedBy = useAskedBy();
  const asked = askedBy(list.find((n) => !n.eventId && n.assignees.some((a) => a.userId === userId)));
  if (!on || list.length === 0) return null;

  const change = (n: RehearsalNote, c: SongChange) => {
    haptic.tap();
    if (!isAdmin) {
      const what = `${changeLabel(c, t)} · ${t('From the rehearsal of {date}', { date: shortDay(n.date) })}`;
      openSuggestChange({ id: songId, band_id: bandId, title, lyrics, start: 'note', note: n.body ? `${what}\n${n.body}` : what });
      return;
    }
    setApplied((s) => ({ ...s, [n.id]: 'saving' }));
    void (async () => {
      const value = c.kind === 'tempo' ? { bpm: c.bpm } : { key: c.key };
      let patch: typeof value & { line_timing?: LineTiming } = value;
      let ok = false;
      try {
        // Lines timed by a .lrc file keep their moment of the recording with the new tempo.
        const lines = 'bpm' in value ? await lrcTimesFor(songId, value) : null;
        if (lines) patch = { ...value, line_timing: lines };
        const { data, error } = await updateSong(songId, patch);
        // Written only when the row came back (a quiet refusal writes nothing).
        ok = !error && !!data;
      } catch {
        /* the timing couldn't be read: nothing written, Try again */
      }
      setApplied((s) => ({ ...s, [n.id]: ok ? 'done' : 'error' }));
      if (!ok) return;
      // The open song and every list show the new value now, so a later save there starts from it.
      onSaved?.(patch);
      try {
        window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: songId, patch } }));
      } catch {
        /* no window */
      }
    })();
  };

  return (
    <details open={!compact || startOpen || !!asked} className={cn('group', className ?? (compact ? 'rounded-[20px] bg-card text-card-foreground px-4' : 'mb-4 rounded-[20px] bg-card text-card-foreground px-4 py-3'))} aria-label={t('From rehearsals')}>
      {/* The app's own arrow: the browser's is a filled triangle, which reads as Play. */}
      <summary className="min-h-11 flex items-center justify-between gap-2 bw-label-sm text-muted-foreground cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
        {asked ? t('{name} asks you to practice it', { name: asked }) : t('From rehearsals · {count}', { count: list.length })}
        <ChevronDown aria-hidden className="w-5 h-5 shrink-0 transition-transform motion-reduce:transition-none group-open:rotate-180" />
      </summary>
      <ul className="flex flex-col pt-1 [&>li]:border-border [&>li+li:not([data-note-change])]:border-t">
        {list.map((n) => {
          const c = songChangeFromNote(n);
          const state = applied[n.id];
          return (
            <React.Fragment key={n.id}>
              <PractiseNoteRow askerSaid={!!asked} note={n} userId={userId} onPractised={practised} lyrics={lyrics} />
              {c && (
                <li data-note-change className="flex items-center gap-2 pb-2">
                  <button
                    type="button"
                    disabled={state === 'saving' || state === 'done'}
                    onClick={() => change(n, c)}
                    className="min-h-11 px-3 rounded-full bw-label-sm normal-case border border-border disabled:opacity-60"
                  >
                    <AccText
                      text={state === 'done'
                        ? t('Saved: {what}', { what: changeLabel(c, t) })
                        : isAdmin
                          ? t('Set on the song: {what}', { what: changeLabel(c, t) })
                          : t('Suggest to the band: {what}', { what: changeLabel(c, t) })}
                    />
                  </button>
                  {state === 'error' && <span className="bw-body-sm text-destructive">{t('Not saved')}</span>}
                  <span className="sr-only">{noteHeadline(n, t, lyrics)}</span>
                </li>
              )}
            </React.Fragment>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => {
          closeLyrics();
          openToPractise('home', bandId);
        }}
        className="flex items-center justify-between gap-2 w-full min-h-11 bw-label-sm text-muted-foreground hover:text-foreground border-t border-border"
      >
        <span>{t('All notes to practice')}</span>
        <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
      </button>
    </details>
  );
};
