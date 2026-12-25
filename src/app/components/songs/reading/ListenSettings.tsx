import React from 'react';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { Toggle } from '@/app/components/bw/Toggle';
import { useT } from '@/lib/i18n';
import { unlockAudio } from '@/lib/liveAudio';
import { setPracticeCountIn, usePracticeCountIn } from '@/lib/practiceCountIn';
import { isFile, isOutside } from '@/lib/songPage/sources';
import { Setting } from './SongSetupSheet';
import { useSourceName } from './SongPlayParts';
import type { SongPlay } from './useSongPlay';

export const useBarsName = () => {
  const t = useT();
  return (n: 0 | 1 | 2) => (n === 0 ? t('Off', { context: 'count-in' }) : n === 1 ? t('1 bar') : t('2 bars'));
};

/** My setup, the other half: what this person hears, and what moves while it plays. */
export const ListenSettings: React.FC<{ play: SongPlay; isAdmin: boolean; hasBpm: boolean }> = ({ play, isAdmin, hasBpm }) => {
  const t = useT();
  const nameOf = useSourceName();
  const barsName = useBarsName();
  const prefs = usePracticeCountIn();
  const { source, sources, follow } = play;
  const outside = isOutside(source);
  const all = [...sources, 'none' as const];
  const hint =
    source === 'none'
      ? t('Only the count-in is heard. The highlight follows the BPM.')
      : outside
        ? !play.online
          ? t('Needs the internet')
          : sources.some(isFile)
            ? t('The highlight doesn’t follow it. Next time the song opens on the recording.')
            : t('The highlight doesn’t follow it.')
        : !hasBpm
          ? isAdmin
            ? t('Add a BPM to follow this song')
            : t('No BPM yet: ask an admin to add it')
          : source === 'track'
            ? t('What the band plays over. The highlight follows it.')
            : t('The band’s file. The highlight follows it.');
  return (
    <div data-listen className="flex flex-col pt-4 mt-5 border-t border-border">
      <h3 className="bw-label-sm text-muted-foreground">{t('Listen', { context: 'song' })}</h3>
      {sources.length > 0 && (
        <div className="flex flex-col gap-2 pt-3 pb-1">
          <span className="bw-body-lg">{t('Source', { context: 'song' })}</span>
          <SegmentedTabs label={t('Source', { context: 'song' })} variant={all.length > 2 ? 'chips' : 'segmented'} value={source} onChange={play.pick} tabs={all.map((value) => ({ value, label: nameOf(value) }))} />
          <p className="bw-body-sm text-muted-foreground">{hint}</p>
        </div>
      )}
      {!outside && follow.canFollow && (
        <Setting label={t('Moving highlight')}>
          <Toggle aria-label={t('Moving highlight')} checked={follow.on} onCheckedChange={follow.setOn} />
        </Setting>
      )}
      {play.canCount && (
        <>
          <div className="flex flex-col gap-2 pt-3 pb-1">
            <span className="bw-body-lg">{t('Count-in')}</span>
            <SegmentedTabs label={t('Count-in')} value={String(play.bars) as '0' | '1' | '2'} onChange={(v) => play.setBars(Number(v) as 0 | 1 | 2)} tabs={([0, 1, 2] as const).map((n) => ({ value: String(n) as '0' | '1' | '2', label: barsName(n) }))} />
          </div>
          {play.bars > 0 && (
            <>
              <Setting label={t('Count-in sound')}>
                <Toggle
                  aria-label={t('Count-in sound')}
                  checked={prefs.sound}
                  onCheckedChange={(sound) => {
                    unlockAudio();
                    setPracticeCountIn({ sound });
                  }}
                />
              </Setting>
              <Setting label={t('Count-in vibration')}>
                <Toggle aria-label={t('Count-in vibration')} checked={prefs.vibrate} onCheckedChange={(vibrate) => setPracticeCountIn({ vibrate })} />
              </Setting>
            </>
          )}
        </>
      )}
    </div>
  );
};
