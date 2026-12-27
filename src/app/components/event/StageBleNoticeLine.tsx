import React from 'react';
import { Capacitor } from '@capacitor/core';
import { useT } from '@/lib/i18n';
import { cn } from '@/app/components/ui/utils';
import { stageBleNotice, type StageBleStatus } from '@/lib/stageBleNotice';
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
  const cameWithSong = useHeldForSong(!!notice);
  // Bluetooth not allowed is known as Live opens, not when the signal drops: asked at once.
  const now = notice && (!hold || cameWithSong || notice.action === 'allow') ? notice : null;
  // The words that come and go during a song: the longer ones keep their lines.
  const usual = isLeader ? t('No phones connected yet: ask the band to open Live') : t('Not connected: ask the leader to open Live');
  if (!now) {
    if (!hold || !cameWithSong) return null;
    return (
      <div aria-hidden data-ble-notice-place className={cn('invisible flex items-center gap-3 min-w-0', className)}>
        <span className="w-2 h-2 shrink-0" />
        <span className="flex-1 min-w-0 bw-body-sm">{usual}</span>
      </div>
    );
  }
  const label = now.action === 'turn-on' ? t('Turn on') : platform === 'ios' ? t('Open Settings') : t('Allow');
  return (
    <div className={cn('flex items-center gap-3 min-w-0', className)} role="status" data-testid="stage-ble-notice">
      <span
        aria-hidden
        className={cn('w-2 h-2 rounded-full shrink-0', now.tone === 'ok' ? '' : 'border border-white/70')}
        style={now.tone === 'ok' ? { backgroundColor: accentColor ?? 'var(--accent-gig, #D5FB46)' } : undefined}
      />
      <span className="flex-1 min-w-0 grid items-center bw-body-sm text-white/80">
        <span className="[grid-area:1/1] min-w-0">{now.text}</span>
        {hold && !now.action && <span aria-hidden data-room={usual} className="[grid-area:1/1] min-w-0 invisible after:content-[attr(data-room)]" />}
      </span>
      {now.action && onFix && (
        <button
          type="button"
          onClick={() => void onFix()}
          className="shrink-0 min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap"
        >
          {label}
        </button>
      )}
    </div>
  );
};
