/** Track, when it is wanted: what comes out and where, how loud, in which key. */
import React from 'react';
import { ChevronDown } from '@/app/components/icons';
import { PillButton, SegmentedTabs } from '@/app/components/bw';
import { KeyField } from '@/app/components/songs/KeyField';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { DB_MIN, dbOf, levelOf } from '@/lib/track/plan';
import { LONGEST_MS } from '@/lib/track/mix';
import { transposeKey } from '@/lib/transpose';
import { CARD, Label, Small } from './parts';
import { Sides } from './TrackTempo';
import type { Track } from './useTrack';

/** Further than this a changed key is heard. */
const FAR = 3;

export const TrackSound: React.FC<{ track: Track }> = ({ track }) => {
  const t = useT();
  const { plan, draft, out, shift, sound } = track;
  const [volumes, setVolumes] = React.useState(false);
  const level = (what: 'track' | 'click', name: string) => {
    const db = dbOf(plan[what]);
    const said = db <= DB_MIN ? t('Off', { context: 'level' }) : `${db < 0 ? '−' : ''}${Math.abs(db)} dB`;
    return (
      <label className="flex items-center gap-3 min-h-11">
        <span className="w-16 bw-body-lg">{name}</span>
        <input
          type="range"
          min={DB_MIN}
          max={0}
          step={1}
          value={db}
          aria-valuetext={said}
          onChange={(e) => track.set({ ...plan, [what]: levelOf(Number(e.target.value)) })}
          style={{ ['--at' as string]: `${((db - DB_MIN) / -DB_MIN) * 100}%` }}
        />
        <span className="w-14 text-right bw-label-md tabular-nums">{said}</span>
      </label>
    );
  };
  /** Too long to change its key: nothing says it plays higher or lower. */
  const long = !!shift && sound.ms > LONGEST_MS;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label>{t('What you hear')}</Label>
        <SegmentedTabs label={t('What you hear')} value={out} onChange={(v) => track.chooseOutput(v)} tabs={[{ value: 'stereo', label: t('As it is'), name: true }, { value: 'split', label: t('Click on the right'), name: true }]} />
        {out === 'split' ? <Sides song={draft.title} off={!sound.click && !plan.ok.grid} /> : <Small>{sound.click ? (sound.click.side === 'left' ? t('This file has its own click, on the left. You hear it as it is.') : t('This file has its own click, on the right. You hear it as it is.')) : track.paid ? t('The backing track, with no click.') : t('The backing track. The click comes with Pro.')}</Small>}
        <Small>{t('Only for you, on this device.')}</Small>
      </div>
      {out === 'split' && !sound.click && !plan.ok.grid && <PillButton variant="outline" onClick={() => track.setTab('tempo')}>{t('Check the tempo')}</PillButton>}
      <div className={cn(CARD, 'px-4 py-1 flex flex-col')}>
        <button type="button" aria-expanded={volumes} onClick={() => setVolumes(!volumes)} className="min-h-12 flex items-center gap-3 text-left">
          <span className="flex-1 bw-body-lg">{t('Volume')}</span>
          <ChevronDown aria-hidden className={cn('w-4 h-4 transition-transform', volumes && 'rotate-180')} />
        </button>
        {volumes && (
          <div className="flex flex-col gap-3 pb-3">
            {level('track', t('Track'))}
            {level('click', t('Click'))}
          </div>
        )}
      </div>
      {/* The words go under the field where a column beside it would be a word wide. */}
      <div className="flex flex-wrap items-end gap-x-3">
        <KeyField label={t('This file is in')} value={plan.key} onChange={(key) => track.put({ key })} className="w-32" />
        {!long && <p className="flex-1 min-w-[min(16ch,100%)] py-3 bw-body-md" data-shift>
          {!plan.key || !draft.key
            ? t('Say the key of the song and of this file: a key change then moves the backing track.')
            : !shift
              ? t('Same as the song, {key}. The backing track plays as it is.', { key: draft.key })
              : Math.abs(shift) === 1
                ? (shift > 0 ? t('The song is in {key}: the backing track plays {n} semitone higher. The click and the recording stay as they are.', { key: draft.key, n: Math.abs(shift) }) : t('The song is in {key}: the backing track plays {n} semitone lower. The click and the recording stay as they are.', { key: draft.key, n: Math.abs(shift) }))
                : (shift > 0 ? t('The song is in {key}: the backing track plays {n} semitones higher. The click and the recording stay as they are.', { key: draft.key, n: Math.abs(shift) }) : t('The song is in {key}: the backing track plays {n} semitones lower. The click and the recording stay as they are.', { key: draft.key, n: Math.abs(shift) }))}
        </p>}
      </div>
      {long && !track.keyFailed && <Small>{t('Longer than 7 minutes: its key can’t be changed. Use a file already in the key you play.')}</Small>}
      {!long && Math.abs(shift) > FAR && <Small>{t('That far, voices and drums start to sound artificial. A file recorded in {key} sounds better.', { key: transposeKey(plan.key, shift) })}</Small>}
    </>
  );
};
