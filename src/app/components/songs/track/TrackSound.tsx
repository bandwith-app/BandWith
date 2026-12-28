/** Track, when it is wanted: what comes out and where, how loud, in which key. */
import React from 'react';
import { PillButton, SegmentedTabs } from '@/app/components/bw';
import { KeyField } from '@/app/components/songs/KeyField';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { DB_MIN, dbOf, levelOf } from '@/lib/track/plan';
import { transposeKey } from '@/lib/transpose';
import { CARD, Label, Small } from './parts';
import { Sides } from './TrackTempo';
import type { Track } from './useTrack';

/** Further than this a changed key is heard. */
const FAR = 3;

export const TrackSound: React.FC<{ track: Track }> = ({ track }) => {
  const t = useT();
  const { plan, draft, out, shift } = track;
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
  const semitones = `${shift > 0 ? '+' : '−'}${Math.abs(shift)}`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label>{t('Your output')}</Label>
        <SegmentedTabs label={t('Your output')} value={out} onChange={(v) => track.chooseOutput(v)} tabs={[{ value: 'stereo', label: t('Stereo') }, { value: 'split', label: t('Track L, click R') }]} />
        {out === 'split' ? <Sides song={draft.title} off={!plan.ok.grid} /> : <Small>{track.paid ? t('The track in stereo, with no click.') : t('The track in stereo. The click comes with Pro.')}</Small>}
        <Small>{t('Only for you, on this device.')}</Small>
      </div>
      {out === 'split' && !plan.ok.grid && <PillButton variant="outline" onClick={() => track.setTab('tempo')}>{t('Check the tempo')}</PillButton>}
      <div className={cn(CARD, 'px-4 py-3 flex flex-col gap-3')}>
        {level('track', t('Track'))}
        {level('click', t('Click'))}
      </div>
      <div className="flex items-end gap-3">
        <KeyField label={t('The track’s key')} value={plan.key} onChange={(key) => track.put({ key })} className="w-32" />
        <p className="flex-1 min-w-0 pb-3 bw-body-md" data-shift>
          {!plan.key || !draft.key
            ? t('Set both keys and the track follows the song.')
            : !shift
              ? t('Same as the song, {key}.', { key: draft.key })
              : Math.abs(shift) === 1
                ? t('The song is in {key}: the track plays {n} semitone. The click stays as it is.', { key: draft.key, n: semitones })
                : t('The song is in {key}: the track plays {n} semitones. The click stays as it is.', { key: draft.key, n: semitones })}
        </p>
      </div>
      {Math.abs(shift) > FAR && <Small>{t('That far, voices and drums start to sound artificial. A file recorded in {key} sounds better.', { key: transposeKey(plan.key, shift) })}</Small>}
    </>
  );
};
