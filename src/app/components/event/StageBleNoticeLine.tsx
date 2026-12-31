import React from 'react';
import { Capacitor } from '@capacitor/core';
import { useT } from '@/lib/i18n';
import { lockGate } from '@/lib/liveLock';
import { cn } from '@/app/components/ui/utils';
import { stageBleNotice, type StageBleNotice, type StageBleStatus } from '@/lib/stageBleNotice';
import { useHeldForSong } from '@/lib/stageSong';

interface Props {
  status?: StageBleStatus;
  /** The live channel (internet) is connected. */
  online: boolean;
  isLeader: boolean;
  followers?: number;
  /** Leader: leading with no key pair (useStageBle().unsigned). */
  unsigned?: boolean;
  /** Allow Bluetooth / turn it on (useStageBle().fix). */
  onFix?: () => void | Promise<void>;
  accentColor?: string;
  /** A song is being read under it: the line comes with the next one, and until then what goes away keeps its place. */
  hold?: boolean;
  className?: string;
}

/**
 * Stage mode's one line about the offline link to the leader, in plain words,
 * with at most one button. Nothing at all while the internet works (except a
 * missing Bluetooth permission, worth granting before the internet drops).
 */
export const StageBleNoticeLine: React.FC<Props> = ({ status, online, isLeader, followers, unsigned, onFix, accentColor, hold, className }) => {
  const t = useT();
  const platform = Capacitor.getPlatform();
  const notice = stageBleNotice({ status: status ?? 'off', online, isLeader, followers: followers ?? 0, unsigned, platform });
  // As it was when this song came on screen: its place, until the next one.
  const came = useHeldForSong(notice ? JSON.stringify(notice) : '');
  const start = hold && came ? (JSON.parse(came) as StageBleNotice) : null;
  const label = (n: StageBleNotice) => (n.action === 'turn-on' ? t('Turn on') : platform === 'ios' ? t('Open Settings') : t('Allow'));
  // The words that come and go during a song: the longer ones keep their lines.
  const usual = isLeader ? t('No phones connected yet: ask the band to join') : t('Not connected: ask the leader to join');
  // A longer sentence, or a button, would push the song down: it comes with the next one (Live's own line and its Options say it meanwhile).
  const fits = (n: StageBleNotice) => !!start && n.text.length <= Math.max(usual.length, start.text.length) && (!n.action || !!start.action);
  // Bluetooth not allowed is known as Live opens, not when the signal drops: asked at once.
  const now = notice && (!hold || notice.action === 'allow' || fits(notice)) ? notice : null;
  if (!now && !start) return null;
  const button = 'shrink-0 min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap';
  const place = (n: Pick<StageBleNotice, 'text' | 'action'>) => (
    <div aria-hidden data-ble-notice-place className="invisible [grid-area:1/1] flex items-center gap-3 min-w-0">
      <span className="w-2 h-2 shrink-0" />
      <span className="flex-1 min-w-0 bw-body-sm">{n.text}</span>
      {n.action && onFix && <span className={cn(button, 'inline-flex items-center')}>{label(n as StageBleNotice)}</span>}
    </div>
  );
  return (
    <div className={cn('grid items-center', className)}>
      {start && place(start)}
      {start && start.text !== usual && place({ text: usual })}
      {now && (
        <div className="[grid-area:1/1] flex items-center gap-3 min-w-0" role="status" data-testid="stage-ble-notice">
          <span
            aria-hidden
            className={cn('w-2 h-2 rounded-full shrink-0', now.tone === 'ok' ? '' : 'border border-white/70')}
            style={now.tone === 'ok' ? { backgroundColor: accentColor ?? 'var(--accent-gig, #D5FB46)' } : undefined}
          />
          <span className="flex-1 min-w-0 bw-body-sm text-white/80">{now.text}</span>
          {now.action && onFix && (
            <button type="button" onClick={() => {
              // It opens the device's settings: beyond Live.
              if (!lockGate(() => void onFix())) void onFix();
            }} className={button}>
              {label(now)}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
