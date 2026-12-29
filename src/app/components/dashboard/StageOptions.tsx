import React from 'react';
import { BwSheet } from '@/app/components/bw';
import { ChevronRight, Timer } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useFlag } from '@/lib/appFlags';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { Toggle, useSideways } from './StageV2';
import { useAtRehearsal } from '@/lib/atRehearsal';

/**
 * Live's Options with the setlist on screen (2.0; with a song open live v2 has
 * its own, StageV2Options): what is set once and not touched while playing.
 * The count-in, "Play audio here" and, on a phone, full screen.
 */
export const StageOptionsSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** This phone's count-in and the band's direction. */
  onCountIn?: () => void;
  /** The leader's count on a song that has none by itself: why, and the start. */
  countAnyway?: { reason: string; start: () => void } | null;
  /** The beat light, when the bar at the bottom is the song's (it has no room for it there). */
  beat?: { on: boolean; bpm?: number; press: () => void } | null;
  /** The stage manager's "Play audio here", while it is off. */
  regia?: React.ReactNode;
  full?: { on: boolean; toggle: () => void } | null;
  onExit: () => void;
  accent: string;
}> = ({ open, onClose, onCountIn, countAnyway, beat, regia, full, onExit, accent }) => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const countOn = useFlag('count_in');
  const row = 'w-full flex items-center justify-between gap-3 min-h-14 border-b border-white/10 text-left';
  // As in the song's Options: on its side it is the last row, not pinned over them.
  const sideways = useSideways();
  const exit = (
    <button type="button" onClick={onExit} className="w-full min-h-14 rounded-[20px] border border-white/40 text-white bw-button-sm">
      {atRehearsal ? t('Exit rehearsal') : t('Exit Live')}
    </button>
  );
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={t('Options')}
      tone="dark"
      zIndex={140}
      footer={sideways ? undefined : exit}
    >
      <div data-stage-options className="flex flex-col gap-1 text-white">
        {countOn && onCountIn && (
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onCountIn();
            }}
            aria-label={t('Count-in options')}
            className={row}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Timer className="w-5 h-5 shrink-0" aria-hidden />
              <span className="flex flex-col gap-1 min-w-0">
                <span className="bw-body-lg">{t('Count-in')}</span>
                <span className="bw-body-sm text-white/60">{t('Vibration, sound and how the band counts')}</span>
              </span>
            </span>
            <ChevronRight className="w-5 h-5 shrink-0 text-white/60" aria-hidden />
          </button>
        )}
        {countOn && countAnyway && (
          <div className={cn(row, 'py-3')}>
            <span className="bw-body-sm text-white/70 min-w-0">{countAnyway.reason}</span>
            <button type="button" onClick={countAnyway.start} className="shrink-0 min-h-11 px-4 rounded-full bg-white text-black bw-label-sm">
              {t('Count in anyway')}
            </button>
          </div>
        )}
        {beat && (
          <button type="button" role="switch" aria-checked={beat.on} disabled={!beat.bpm && !beat.on} onClick={beat.press} className={cn(row, 'disabled:opacity-40')}>
            <span className="flex flex-col gap-1 min-w-0">
              <span className="bw-body-lg">{t('Beat light')}</span>
              <span className="bw-body-sm text-white/60">{beat.bpm ? `${beat.bpm} BPM` : t('No BPM for this song')}</span>
            </span>
            <Toggle on={beat.on} accent={accent} />
          </button>
        )}
        {regia && <div className="py-3 border-b border-white/10">{regia}</div>}
        {full && (
          <button type="button" role="switch" aria-checked={full.on} onClick={full.toggle} className={row}>
            <span className="bw-body-lg">{t('Full screen')}</span>
            <Toggle on={full.on} accent={accent} />
          </button>
        )}
        {sideways && <div className="pt-3">{exit}</div>}
      </div>
    </BwSheet>
  );
};
