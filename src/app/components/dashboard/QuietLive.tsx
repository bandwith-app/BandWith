import React from 'react';
import { BellOff, Check, ChevronRight, X } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { IconTile, PRESSABLE, ROW, RowText } from '@/app/components/settings/rows';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import {
  closeQuietRow,
  intoMixer,
  openQuietSettings,
  quietDevice,
  quietFocusSet,
  quietRowStarted,
  useQuietFocusSet,
  useQuietKnown,
  useQuietRow,
} from '@/lib/quietLive';
import type { AudioOutput } from '@/lib/audioOutput';

/**
 * Quiet Live, the step for the person (lib/quietLive.ts says what each system allows).
 *
 * One row, in Live before the first song and in the stage manager's panel. Android: one tap to the
 * settings, then it says so. iPhone and iPad: the steps to set the Focus once. A computer: one line.
 * It says that this device is quiet only where the system told us (Android).
 */
const useAsk = () => {
  const t = useT();
  const device = quietDevice();
  if (device === 'android') return t('Silence calls and notifications during Live');
  if (device === 'computer') return t('Turn on Do Not Disturb on this computer');
  if (device === 'device') return t('Turn on Do Not Disturb on this device');
  return t('Silence calls during Live');
};
const isApple = () => ['iphone', 'ipad'].includes(quietDevice());

export function QuietLiveRow({ regia, started, className }: { regia?: { on: boolean; output: AudioOutput | null } | null; started: boolean; className?: string }) {
  const t = useT();
  const ask = useAsk();
  const row = useQuietRow({ mixer: !!regia?.on && intoMixer(regia.output), started });
  const [steps, setSteps] = React.useState(false);
  React.useEffect(() => {
    if (started) quietRowStarted();
  }, [started]);
  // A song starts with the steps open: they close with the row, and don't come back open with it.
  React.useEffect(() => {
    if (!row) setSteps(false);
  }, [row]);
  if (!row) return null;
  const android = quietDevice() === 'android';
  const button = isApple() ? t('How') : android ? (row === 'off' ? t('Settings') : t('Allow')) : null;
  return (
    <div data-quiet-live={row} className={cn('flex items-center gap-2 min-w-0 shrink-0', className)}>
      {row === 'quiet' ? <Check aria-hidden className="w-5 h-5 text-white/80 shrink-0" /> : <BellOff aria-hidden className="w-5 h-5 text-white/80 shrink-0" />}
      <p role="status" className="flex-1 min-w-0 text-[15px] leading-[1.3] text-white/80">
        {row === 'quiet'
          ? `${t('This device goes quiet in Live.')} ${t('Alarms still ring.')}`
          : row === 'off'
            ? t('Do Not Disturb didn’t turn on: check BandWith in the settings.')
            : ask}
      </p>
      {row !== 'quiet' && button && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            if (isApple()) setSteps(true);
            else void openQuietSettings();
          }}
          className="flex items-center min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap shrink-0"
        >
          {button}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          closeQuietRow();
        }}
        aria-label={t('Close')}
        className="size-11 flex items-center justify-center rounded-full text-white/80 shrink-0"
      >
        <X aria-hidden className="w-5 h-5" />
      </button>
      <QuietSteps open={steps} onClose={() => setSteps(false)} />
    </div>
  );
}

/** iPhone and iPad: Do Not Disturb with BandWith, set once. */
function QuietSteps({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const lines = [
    t('Open Settings, then Focus, then Do Not Disturb.'),
    t('Tap Add Schedule, then App, and choose BandWith.'),
    t('In the same page, under People, allow calls from nobody and turn off repeated calls.'),
    quietDevice() === 'ipad'
      ? t('In Settings, Apps, FaceTime (or Phone), Incoming Calls, choose Banner, not Full Screen.')
      : t('In Settings, Apps, Phone, Incoming Calls, choose Banner, not Full Screen.'),
    ...(quietDevice() === 'ipad' ? [t('If your iPhone’s calls ring here: on the iPhone, Settings, Apps, Phone, Calls on Other Devices, and turn off this iPad.')] : []),
  ];
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={t('Silence calls during Live')}
      footer={
        <PillButton
          onClick={() => {
            haptic.confirm();
            quietFocusSet(true);
            onClose();
          }}
        >
          {t('Done, it’s set')}
        </PillButton>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md">{t('Do Not Disturb turns on by itself whenever BandWith is open. You set it once.')}</p>
        <ol className="flex flex-col gap-3">
          {lines.map((line, i) => (
            <li key={i} className="flex items-baseline gap-3">
              <span aria-hidden className="bw-num text-[15px] font-medium w-5 shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>
                {i + 1}
              </span>
              <span className="bw-body-md min-w-0">{line}</span>
            </li>
          ))}
        </ol>
        <p className="bw-body-sm text-muted-foreground">{t('BandWith can’t see this setting. Before the show, open BandWith and have someone call you twice.')}</p>
      </div>
    </BwSheet>
  );
}

/** The stage manager's old reminder stays only where nothing better is said: no row, nothing known, nothing set. */
export function useQuietReminder(regia: { on: boolean; output: AudioOutput | null }, started: boolean): boolean {
  const row = useQuietRow({ mixer: regia.on && intoMixer(regia.output), started });
  const known = useQuietKnown();
  const set = useQuietFocusSet();
  return !row && known !== 'yes' && !set && !started;
}

/** Settings › Notifications: always there, also once the row in Live was closed. */
export function QuietLiveSetting() {
  const t = useT();
  const ask = useAsk();
  const known = useQuietKnown();
  const set = useQuietFocusSet();
  const [steps, setSteps] = React.useState(false);
  const device = quietDevice();
  const own = t('During Live, BandWith’s own notifications wait in the inbox.');
  if (device === 'computer' || device === 'device')
    return (
      <div className={ROW}>
        <IconTile>
          <BellOff />
        </IconTile>
        <RowText title={t('Quiet during Live')} hint={`${own} ${t('For everything else: {step}.', { step: ask })}`} />
      </div>
    );
  const hint =
    device === 'android'
      ? known === 'yes'
        ? `${t('Do Not Disturb turns on with Live and off after it.')} ${t('Alarms still ring.')}`
        : known === 'off'
          ? t('Do Not Disturb didn’t turn on: check BandWith in the settings.')
          : own
      : set
        ? t('You set Do Not Disturb with BandWith. Tap for the steps.')
        : own;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          if (device === 'android') void openQuietSettings();
          else setSteps(true);
        }}
        className={cn(ROW, PRESSABLE)}
      >
        <IconTile>
          <BellOff />
        </IconTile>
        <RowText title={device === 'android' && known === 'yes' ? t('This device goes quiet in Live.') : ask} hint={hint} />
        <ChevronRight aria-hidden className="w-[18px] h-[18px] text-foreground shrink-0" />
      </button>
      <QuietSteps open={steps} onClose={() => setSteps(false)} />
    </>
  );
}
