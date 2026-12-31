/**
 * Arrangement (plan S3): the order the band plays a song's sections in,
 * for tonight (setlist_songs.arrangement) or every time (songs.arrangement).
 * Opened from the live Options by an admin.
 *
 * The list shows the order played; each row moves up / down or goes; the
 * chips under it are the sections as written, a tap adds one at the end.
 * "As written" goes back to the chart's own order: for tonight that is
 * stored as `full` only when the song has an arrangement of its own to beat
 * (or its track sections of its own, D4: then for every time too).
 *
 * mode 'track' (docs/plans/live-ready-songs.md §6, D4): the same list marks
 * the sections a cut track plays, from the song form ("Mark the sections on
 * this track"); saved on the song, "As written" clears it.
 */
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { arrangementOf, type Arrangement } from '@/lib/arrangement';
import { sectionLabel } from '@/lib/songFormat';
import type { Timeline } from '@/lib/playhead';

export type ArrangementScope = 'gig' | 'song';

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };

export const ArrangementSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  songTitle: string;
  /** The song's played-out sections as written (buildTimeline with no arrangement). */
  sections: Timeline['sections'];
  /** The order played now, on those sections; null: as written. */
  order: number[] | null;
  /** The song has an arrangement of its own / this gig has one. */
  songHas: boolean;
  gigHas: boolean;
  backingTrack?: boolean;
  /** "Tonight only" is offered (a gig's setlist row); off: the song only (a rehearsal). */
  gigScope?: boolean;
  /** D4: the song's track has sections of its own (the band's "As written" must beat them). */
  trackHas?: boolean;
  /** 'track': the sections a cut track plays (song form, D4); 'band' (default): the band's order. */
  mode?: 'band' | 'track';
  /** Said otherwise than "Song parts on the recording". */
  title?: string;
  /** 'dark' (default): on stage. 'light': from the song's editor, as light or dark as the app. */
  tone?: 'dark' | 'light';
  /** Instead of "Save": it is kept with the song, whose own Save writes it. */
  doneLabel?: string;
  onSave: (scope: ArrangementScope, value: Arrangement | null) => Promise<{ error: unknown }>;
}> = ({ open, onClose, songTitle, sections, order, songHas, gigHas, backingTrack: lockedByTrack, gigScope: gigScopeIn = true, trackHas, mode = 'band', title, tone = 'dark', doneLabel, onSave }) => {
  const t = useT();
  const onTrack = mode === 'track';
  const backingTrack = !onTrack && lockedByTrack;
  const gigScope = !onTrack && gigScopeIn;
  const written = sections.map((_, i) => i);
  const [list, setList] = useState<number[]>(order ?? written);
  const [scope, setScope] = useState<ArrangementScope>(gigScope ? 'gig' : 'song');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Each time it opens: the order played now.
  useEffect(() => {
    if (!open) return;
    setList(order ?? sections.map((_, i) => i));
    setScope(gigScope ? 'gig' : 'song');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const label = (k: number) => (sections[k]?.label ? sectionLabel(sections[k].label!, t) : t('Section {n}', { n: k + 1 }));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    haptic.tap();
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
  };
  const remove = (i: number) => {
    haptic.tap();
    setList(list.filter((_, k) => k !== i));
  };
  const add = (k: number) => {
    haptic.tap();
    setList([...list, k]);
  };
  const asWritten = list.length === written.length && list.every((k, i) => k === i);

  const save = async () => {
    if (!list.length || busy) return;
    // As written: tonight beats the song's own arrangement with "full", else nothing is stored;
    // a track with sections of its own (D4) is beaten with "full" every time. On the track: nothing marked.
    const beat = !onTrack && ((scope === 'gig' && songHas) || !!trackHas);
    const value: Arrangement | null = asWritten ? (beat ? { v: 1, full: true } : null) : arrangementOf(list, sections);
    setBusy(true);
    setError(null);
    const { error: err } = await onSave(scope, value);
    setBusy(false);
    if (err) {
      setError(t('Couldn’t save the arrangement. Try again.'));
      return;
    }
    haptic.confirm();
    onClose();
  };

  const dark = tone === 'dark';
  const quiet = dark ? 'text-white/60' : 'text-muted-foreground';
  const round = cn('w-12 h-12 flex items-center justify-center rounded-full disabled:opacity-30 shrink-0', dark ? 'bg-white/10 text-white' : 'border border-border text-foreground');
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={title ?? (onTrack ? t('Song parts on the recording') : t('Arrangement'))}
      overline={songTitle}
      tone={tone}
      zIndex={150}
      footer={
        backingTrack ? null : (
          <div className="flex gap-2">
            <PillButton variant="outline" className="flex-1 min-w-0" onClick={() => setList(written)} disabled={asWritten}>
              {t('As written')}
            </PillButton>
            <PillButton className="flex-1 min-w-0" onClick={save} disabled={!list.length || busy}>
              {busy ? t('Saving…') : doneLabel ?? t('Save')}
            </PillButton>
          </div>
        )
      }
    >
      <div data-arrangement-sheet className={cn('flex flex-col gap-4', dark && 'text-white')}>
        {backingTrack ? (
          <p className={cn('bw-body', dark ? 'text-white/80' : 'text-muted-foreground')}>{t('Played with a backing track: the band follows the recording’s order.')}</p>
        ) : (
          <>
            {onTrack ? (
              <p className={cn('bw-body-sm', quiet)}>{t('The sections this track plays, in its order. The screens follow them and the track still plays.')}</p>
            ) : (
              (songHas || gigHas || trackHas) && (
                <p className={cn('bw-body-sm', quiet)}>
                  {gigHas ? t('Tonight has its own order.') : songHas ? t('The song has its own order.') : t('The track plays its own sections: the screens follow them.')}
                </p>
              )
            )}
            <ol aria-label={t('Order')} className="flex flex-col gap-1">
              {list.map((k, i) => (
                <li key={`${i}:${k}`} data-arr-label={sections[k]?.label ?? ''} className={cn('flex items-center gap-2 min-h-14 border-b', dark ? 'border-white/10' : 'border-border')}>
                  <span className={cn('bw-num w-7 shrink-0', dark ? 'text-white/50' : 'text-muted-foreground')} style={MONO}>
                    {i + 1}
                  </span>
                  <span className="bw-body flex-1 min-w-0 truncate">{label(k)}</span>
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('Move {name} up', { name: label(k) })} className={round}>
                    <ChevronUp className="w-5 h-5" />
                  </button>
                  <button type="button" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={t('Move {name} down', { name: label(k) })} className={round}>
                    <ChevronDown className="w-5 h-5" />
                  </button>
                  <button type="button" onClick={() => remove(i)} aria-label={t('Remove {name}', { name: label(k) })} className={round}>
                    <X className="w-5 h-5" />
                  </button>
                </li>
              ))}
            </ol>
            {!list.length && <p className={cn('bw-body-sm', quiet)}>{t('Add at least one section.')}</p>}
            <div role="group" aria-label={t('Add a section')} className="flex flex-col gap-2">
              <span className={cn('bw-label-xs', quiet)} style={MONO}>
                {t('Add a section')}
              </span>
              <div className="flex flex-wrap gap-2">
                {written.map((k) => (
                  <button key={k} type="button" onClick={() => add(k)} className={cn('min-h-11 px-4 rounded-full border bw-label-sm', dark ? 'border-white/30 text-white' : 'border-border text-foreground')}>
                    {label(k)}
                  </button>
                ))}
              </div>
            </div>
            {gigScope && (
            <div role="radiogroup" aria-label={t('Save for')} className={cn('grid grid-cols-2 gap-1 p-1 rounded-[20px]', dark ? 'bg-white/5' : 'bg-card')}>
              {(['gig', 'song'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={scope === s}
                  onClick={() => setScope(s)}
                  className={cn('min-h-14 rounded-[16px] bw-label-xs px-2', scope === s ? (dark ? 'bg-white text-black' : 'bg-surface-inverse text-surface-inverse-foreground') : dark ? 'text-white/70' : 'text-muted-foreground')}
                  style={MONO}
                >
                  {s === 'gig' ? t('Tonight only') : t('Every time')}
                </button>
              ))}
            </div>
            )}
            {error && (
              <p role="alert" className={cn('bw-body-sm', dark && 'text-white')}>
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </BwSheet>
  );
};
