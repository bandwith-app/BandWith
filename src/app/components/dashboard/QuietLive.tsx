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
  useAppleSystem,
  useQuietFocusSet,
  useQuietKnown,
  useQuietRow,
} from '@/lib/quietLive';
import { useStageSong } from '@/lib/stageSong';
import type { AudioOutput } from '@/lib/audioOutput';
import { useAtRehearsal } from '@/lib/atRehearsal';

/**
 * Quiet Live, the step for the person (lib/quietLive.ts says what each system allows).
 *
 * One row, in Live before the first song and in the stage manager's panel. Android: one tap to the
 * settings, then it says so. iPhone and iPad: the steps to set the Focus once. A computer: one line.
 * It says that this device is quiet only where the system told us (Android).
 */
const useAsk = () => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const device = quietDevice();
  if (device === 'android') return atRehearsal ? t('Silence calls and notifications during the rehearsal') : t('Silence calls and notifications during Live');
  if (device === 'computer') return t('Turn on Do Not Disturb on this computer');
  if (device === 'device') return t('Turn on Do Not Disturb on this device');
  return atRehearsal ? t('Silence calls during the rehearsal') : t('Silence calls during Live');
};
/** Android 7 to 9: one Do Not Disturb for everybody, and the person's own stays. */
const useOwnOn = () => useT()('Your own Do Not Disturb is on. The calls it allows still ring.');
const isApple = () => ['iphone', 'ipad'].includes(quietDevice());

export function QuietLiveRow({ regia, started, over = false, overList = false, className }: {
  regia?: { on: boolean; output: AudioOutput | null } | null;
  started: boolean;
  /** The stage manager's full screen covers this one, with a row of its own. */
  over?: boolean;
  /** Over a list with little room (the Duo like a laptop): closed by hand, the list has its room at once. */
  overList?: boolean;
  className?: string;
}) {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const ask = useAsk();
  const ownOn = useOwnOn();
  const row = useQuietRow({ mixer: !!regia?.on && intoMixer(regia.output), started });
  const [steps, setSteps] = React.useState(false);
  React.useEffect(() => {
    if (started) quietRowStarted();
  }, [started]);
  // A song starts with the steps open: they close with the row, and don't come back open with it.
  React.useEffect(() => {
    if (!row) setSteps(false);
  }, [row]);
  // It goes (a count or a song starts, closed by hand, set): its room stays until the next song. Nothing moves under who reads.
  const song = useStageSong();
  const el = React.useRef<HTMLDivElement>(null);
  const room = React.useRef<{ song: string | null; px: number } | null>(null);
  React.useLayoutEffect(() => {
    if (row && el.current) room.current = { song, px: Math.max(room.current?.song === song ? room.current.px : 0, el.current.offsetHeight) };
    else if (over || room.current?.song !== song) room.current = null;
  });
  if (over) return null;
  if (!row) return room.current && room.current.song === song ? <div aria-hidden data-quiet-room className="shrink-0" style={{ height: room.current.px }} /> : null;
  const android = quietDevice() === 'android';
  const button = isApple() ? t('How') : android ? (row === 'ask' ? t('Allow') : t('Settings')) : null;
  const goesQuiet = atRehearsal ? t('This device goes quiet during the rehearsal.') : t('This device goes quiet in Live.');
  const quiet = `${goesQuiet} ${t('Alarms still ring.')}`;
  const off = t('Do Not Disturb didn’t turn on: check BandWith in the settings.');
  // Back from Android's settings it says something else: every one of its words has room from the start.
  const kept = android ? { words: [ask, off, ownOn, quiet], buttons: [t('Allow'), t('Settings')] } : null;
  return (
    <div ref={el} data-quiet-live={row} className={cn('flex items-center gap-2 min-w-0 shrink-0', className)}>
      {row === 'quiet' ? <Check aria-hidden className="w-5 h-5 text-white/95 shrink-0" /> : <BellOff aria-hidden className="w-5 h-5 text-white/95 shrink-0" />}
      <div className="flex-1 min-w-0 grid items-center text-[15px] font-normal leading-[1.3] text-white/95">
        <p aria-live="polite" className="[grid-area:1/1] min-w-0">
          {row === 'quiet' ? quiet : row === 'off' ? off : row === 'own' ? ownOn : ask}
        </p>
        {kept?.words.map((w) => (
          <span key={w} aria-hidden data-room={w} className="[grid-area:1/1] min-w-0 invisible after:content-[attr(data-room)]" />
        ))}
      </div>
      {row !== 'quiet' && button && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            if (isApple()) setSteps(true);
            else void openQuietSettings();
          }}
          className="grid items-center justify-items-center min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap shrink-0"
        >
          <span className="[grid-area:1/1]">{button}</span>
          {kept?.buttons.map((w) => (
            <span key={w} aria-hidden data-room={w} className="[grid-area:1/1] invisible h-0 overflow-hidden after:content-[attr(data-room)]" />
          ))}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          if (overList) room.current = null;
          closeQuietRow();
        }}
        aria-label={t('Close')}
        className="size-11 flex items-center justify-center rounded-full text-white/95 shrink-0"
      >
        <X aria-hidden className="w-5 h-5" />
      </button>
      <QuietSteps open={steps} onClose={() => setSteps(false)} />
    </div>
  );
}

/**
 * iPhone and iPad: a Focus of its own that turns on with BandWith, made once. Never the person's Do Not
 * Disturb: what it lets through is for their nights too. The names are Apple's, as each version writes them.
 */
function QuietSteps({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const ios = useAppleSystem();
  const ipad = quietDevice() === 'ipad';
  // iOS 27 renamed some of them in Italian and Portuguese.
  const names = ios >= 27 ? { context: 'ios27' } : undefined;
  const calls =
    ios >= 18
      ? ipad
        ? t('In Settings, Apps, FaceTime (or Phone), Incoming Calls, choose Banner, not Full Screen.', names)
        : t('In Settings, Apps, Phone, Incoming Calls, choose Banner, not Full Screen.', names)
      : ipad
        ? t('In Settings, FaceTime (or Phone), Incoming Calls, choose Banner, not Full Screen.')
        : t('In Settings, Phone, Incoming Calls, choose Banner, not Full Screen.');
  const lines =
    ios >= 16
      ? [
          t('Open Settings, then Focus. Tap +, then Custom. Name it BandWith Live, tap Next, then Customize Focus.'),
          t('Tap People, then Allow Notifications From, and add no one. Set Allow Calls From to Allowed People Only and turn off Allow Repeated Calls.', names),
          t('Go back. In Apps, choose Allow Notifications From, add none, and keep Time Sensitive Notifications off. Then tap Add Schedule, then App, and choose BandWith.', names),
          calls,
        ]
      : [
          t('Open Settings, then Focus. Tap +, then Custom. Name it BandWith Live, allow no person and no app, and keep Time Sensitive off.'),
          t('Open BandWith Live, tap People, then Calls From. Choose No One and turn off Allow Repeated Calls.'),
          t('Go back. Tap Add Schedule or Automation, then App, and choose BandWith.'),
          calls,
        ];
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={t('Silence calls during Live')}
      footer={
        <PillButton spoken={t('Done, it’s set')}
          onClick={() => {
            haptic.confirm();
            quietFocusSet(true);
            onClose();
          }}
        >
          {t('Done')}
        </PillButton>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md">{t('A Focus just for BandWith, made once: it turns on by itself while BandWith is open. Your Do Not Disturb stays as it is.')}</p>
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
        <p className="bw-body-sm text-muted-foreground">{t('If Share Across Devices is on, your other devices go quiet too while BandWith is open here.')}</p>
        <p className="bw-body-sm text-muted-foreground">{t('BandWith can’t see this setting. Before the show, open BandWith and have someone call you twice.')}</p>
      </div>
    </BwSheet>
  );
}

/** The row's words, for the stage manager's card on a small screen: there it is one of its messages, the row behind it. */
export function useQuietSays(o: { mixer: boolean; started: boolean }): { short: string; full: string } | null {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const ask = useAsk();
  const ownOn = useOwnOn();
  const row = useQuietRow(o);
  if (!row) return null;
  if (row === 'quiet') {
    const short = atRehearsal ? t('This device goes quiet during the rehearsal.') : t('This device goes quiet in Live.');
    return { short, full: `${short} ${t('Alarms still ring.')}` };
  }
  const full = row === 'off' ? t('Do Not Disturb didn’t turn on: check BandWith in the settings.') : row === 'own' ? ownOn : ask;
  return { short: full, full };
}

/** The stage manager's old reminder stays only where nothing better is said: no row, nothing known, nothing set. */
export function useQuietReminder(regia: { on: boolean; output: AudioOutput | null }, started: boolean): boolean {
  const row = useQuietRow({ mixer: regia.on && intoMixer(regia.output), started });
  const known = useQuietKnown();
  const set = useQuietFocusSet();
  return !row && known !== 'yes' && known !== 'own' && !set && !started;
}

/** Settings › Notifications: always there, also once the row in Live was closed. */
export function QuietLiveSetting() {
  const t = useT();
  const ask = useAsk();
  const ownOn = useOwnOn();
  const known = useQuietKnown();
  const set = useQuietFocusSet();
  const [steps, setSteps] = React.useState(false);
  const device = quietDevice();
  const own = t('While Live is on the screen, BandWith’s own notifications wait in the inbox.');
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
          : known === 'own'
            ? ownOn
            : own
      : set
        ? t('You made a Focus for BandWith. Tap for the steps.')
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
