/**
 * A bandmate saved the song meanwhile: mine or theirs, field by field. The
 * one question, asked by the song's editor and by the add sheet's Save of a
 * song sent while it was open (walk 6-F1).
 */
import * as React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw';
import { chartSummary } from '@/app/components/ui/ChordChart';
import { useMemberNames } from '@/app/components/ui/VoiceParts';
import { useT } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';
import { safeDecode } from '@/lib/safeDecode';
import { songSides } from '@/lib/songSides';
import { notShownText, savedAgo } from '@/lib/notShown';
import { meterFor } from '@/lib/track/plan';
import { useOnlyMine } from '@/lib/songBand';
import { clockText, type DraftClock } from '@/lib/songClock';
import { draftFieldLabel as labelOf, type DraftField, type FileSlot } from '@/lib/songDraft';
import type { DraftSaveConflict } from '@/lib/songDraftSave';
import type { BandMarks } from '@/lib/songPage/bandMarks';
import { marksText } from '@/lib/songPage/signWords';

/** A stored file's name: its last path part, without the upload's id. */
export const fileNameOf = (ref: string): string => {
  const last = safeDecode(ref.split('?')[0].split('/').pop() || '');
  return last.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, '') || last;
};

export const SongConflictSheet: React.FC<{
  /** null: closed. */
  conflict: DraftSaveConflict | null;
  onClose: () => void;
  onResolve: (how: 'mine' | 'theirs' | 'both') => void;
  zIndex?: number;
}> = ({ conflict, onClose, onResolve, zIndex = 175 }) => {
  const t = useT();
  const names = useMemberNames();
  const mine = useOnlyMine();
  const by = conflict?.by ? names.get(conflict.by) ?? null : null;
  const onlyNotes = !!conflict && conflict.conflicts.every((c) => c.field === 'bandNotes');
  const shown = (k: DraftField, v: unknown): string => {
    if (k === 'audio' || k === 'track' || k === 'score') {
      const s = v as FileSlot;
      return s.file?.name ?? (s.link.trim() || (s.ref ? fileNameOf(s.ref) : '')) ?? '';
    }
    if (k === 'chart') {
      const c = v as SongChart | null;
      return c ? [t('Chord chart'), chartSummary(c), c.sections.length === 1 ? t('{n} section', { n: 1 }) : t('{n} sections', { n: c.sections.length })].filter(Boolean).join(' · ') : t('None', { context: 'chart' });
    }
    if (k === 'marks') return marksText(v as BandMarks | null, t) || t('None');
    if (k === 'status') return v === 'ready' ? t('Ready') : v === 'learning' ? t('Learning') : t('Suggested');
    if (k === 'genres') return (v as string[]).join(', ');
    if (k === 'backingTrack') return v ? t('Yes') : t('No');
    if (k === 'pages' || k === 'digital') return '';
    if (k === 'clock') return v ? clockText(v as DraftClock, t) : t('Set in the app');
    if (k === 'lines') return v ? t('Set here') : t('Set in the app');
    if (k === 'parts') return v ? t('Set here') : t('Set in the app');
    if (k === 'lineTimes') return v ? t('Times from a .lrc file') : t('Lines timed in the app');
    return String(v ?? '');
  };
  return (
    <BwSheet
      open={!!conflict}
      onClose={onClose}
      title={mine ? t('You changed this song on another device') : by ? (onlyNotes ? t('{name} changed these notes', { name: by }) : t('{name} changed this song', { name: by })) : onlyNotes ? t('Someone changed these notes') : t('Someone changed this song')}
      tone="light"
      zIndex={zIndex}
    >
      {conflict && (
        <div className="flex flex-col gap-4">
          <p className="bw-body-md">{mine ? t('It was saved there while you were editing here. Nothing is lost: choose what to keep.') : t('They saved while you were editing. Nothing is lost: choose what to keep.')}</p>
          {conflict.conflicts.map((c) => {
            const said = songSides(c.field, c.mine, c.theirs, shown(c.field, c.mine), shown(c.field, c.theirs), {
              t,
              meter: meterFor({ timeSignature: conflict.draft.timeSignature, chart: conflict.draft.chart }),
              song: conflict.theirs,
              by: by ?? '',
              ago: savedAgo(conflict.theirs.updated_at, t),
            });
            return (
            <div key={c.field} className="flex flex-col gap-2">
              <span className="bw-label-sm opacity-70">{mine && c.field === 'bandNotes' ? t('Song note') : labelOf(c.field, t)}</span>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[16px] bg-card px-3 py-2 flex flex-col gap-1 min-w-0">
                  <span className="bw-label-xs opacity-70">{mine ? t('This device') : t('Yours')}</span>
                  <span className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere] line-clamp-6">{said.mine}</span>
                </div>
                <div className="rounded-[16px] bg-card px-3 py-2 flex flex-col gap-1 min-w-0">
                  <span className="bw-label-xs opacity-70">{mine ? t('The other device') : by ? t('{name}’s', { name: by }) : t('Theirs')}</span>
                  <span className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere] line-clamp-6">{said.theirs}</span>
                </div>
              </div>
              {said.same && <span className="bw-body-sm opacity-70">{notShownText(by, conflict.theirs.updated_at, t, mine ? 'device' : undefined)}</span>}
            </div>
            );
          })}
          {/* Mine and theirs side by side where there is room: all three fit the Duo's lower half. */}
          <div className="@container"><div className="grid grid-cols-1 @min-[460px]:grid-cols-2 gap-2">
            {conflict.conflicts.some((c) => c.field === 'bandNotes') && (
              <PillButton className="col-span-full" onClick={() => onResolve('both')}>
                {t('Keep both')}
              </PillButton>
            )}
            <PillButton
              {...(conflict.conflicts.some((c) => c.field === 'bandNotes') ? { variant: 'outline' as const, className: 'border-current text-current' } : {})}
              onClick={() => onResolve('mine')}
            >
              {mine ? t('Use this one') : t('Use mine', { context: 'version' })}
            </PillButton>
            {/* A long name is cut with …, never past the button. */}
            <PillButton variant="outline" className="border-current text-current min-w-0 [&>span]:min-w-0" onClick={() => onResolve('theirs')}>
              <span className="truncate leading-normal">{mine ? t('Use the other one') : by ? t('Use {name}’s', { name: by }) : t('Use theirs')}</span>
            </PillButton>
          </div></div>
        </div>
      )}
    </BwSheet>
  );
};
