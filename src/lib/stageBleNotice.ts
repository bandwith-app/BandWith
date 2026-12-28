/**
 * Stage mode's Bluetooth link in plain words (no "BLE", no "peripheral").
 *
 * Musicians shouldn't have to think about Bluetooth: it takes over when the
 * internet drops. So while the internet works nothing is shown, except a
 * missing permission (worth fixing before the internet drops, one button).
 * Texts come translated (src/lib/i18n), in the app's language.
 */
import { t } from '@/lib/i18n';

/**
 * - off: not running (web, demo, closed, no key);
 * - leading: the admin's phone is serving the band;
 * - searching / connected: a member's phone looking for / linked to the leader;
 * - denied: Bluetooth not allowed for the app;
 * - bt-off: Bluetooth turned off on the phone;
 * - unsupported: this phone can't do it;
 * - outdated: linked, but the leader's setlist has other songs than the one
 *   on this phone (songs added or removed while it was offline);
 * - old-leader: linked and following, but the leader's app is from before
 *   signed states (audit #1): it works, the leader should update.
 * - stale-key: the server says the gig's key pair changed (an admin stopped
 *   being one, migration 190: "pending") and the new one isn't on this phone
 *   yet: one trip online. Never from a leader's claim alone.
 * - unverified: linked and following, but this phone has no key to check the
 *   leader's signature yet (it wasn't online since the pair was made).
 * - leader-unverified: linked and following an admin on this app who has no
 *   key pair yet (offline since before one was made): it can't sign.
 * - not-admin: this phone leads, but the server says its account is no
 *   longer an admin of the band: phones on this app won't follow it.
 * - clock-off: linked, but the leader's band-key state is far ahead of this
 *   phone's time, with no clock measured to explain it: not followed.
 */
export type StageBleStatus =
  | 'off'
  | 'leading'
  | 'not-admin'
  | 'searching'
  | 'connected'
  | 'old-leader'
  | 'stale-key'
  | 'unverified'
  | 'leader-unverified'
  | 'denied'
  | 'bt-off'
  | 'unsupported'
  | 'outdated'
  | 'clock-off';

/** A member's phone linked to the leader's (and following it). */
export const bleLinked = (status: StageBleStatus | undefined) =>
  status === 'connected' || status === 'old-leader' || status === 'unverified' || status === 'leader-unverified';

/**
 * The leader's phone is in Bluetooth reach of this member's: linked and
 * following it, or linked to a leader whose setlist this phone lacks
 * ('outdated'). That phone can't follow the leader's songs (its line says
 * so), but the link is up and checked like any other, and what keeps time
 * (the click, the count-in, the playhead of Follow the tempo) doesn't depend
 * on the setlist: it is not dropped as if the leader had left.
 */
export const bleInReach = (status: StageBleStatus | undefined) => bleLinked(status) || status === 'outdated';

export interface StageBleNoticeInput {
  /** At a rehearsal nothing is called Live (lib/atRehearsal). */
  rehearsal?: boolean;
  status: StageBleStatus;
  /** The live channel (internet) is connected. */
  online: boolean;
  isLeader: boolean;
  /** Leader: phones linked to it. */
  followers: number;
  /** Leader: leading with no key pair (offline before one was made, or none could be made): only older apps can check it. */
  unsigned?: boolean;
  platform: string;
}

export interface StageBleNotice {
  tone: 'ok' | 'warn';
  text: string;
  /** One button: allow Bluetooth, or turn it on (Android only). */
  action?: 'allow' | 'turn-on';
}

export function stageBleNotice({ status, online, isLeader, followers, unsigned, platform, rehearsal }: StageBleNoticeInput): StageBleNotice | null {
  if (status === 'off') return null;
  if (status === 'denied') {
    return {
      tone: 'warn',
      text: isLeader
        ? t('Allow Bluetooth so the band can follow you when the internet drops.')
        : t('Allow Bluetooth to stay with the band when the internet drops.'),
      action: 'allow',
    };
  }
  // Worth fixing before the internet drops, so shown with it up too.
  if (status === 'old-leader') return { tone: 'warn', text: t("The leader's app is out of date: ask them to update") };
  // Online or not: the band won't follow this phone.
  if (status === 'not-admin') return { tone: 'warn', text: t("You're no longer an admin for this band: another admin needs to lead.") };
  // With the internet up, the band is in sync anyway: nothing to say.
  if (online) return null;
  switch (status) {
    case 'connected':
      return { tone: 'ok', text: t("Connected to the leader's phone") };
    case 'searching':
      return { tone: 'warn', text: rehearsal ? t('Not connected: ask the leader to open the rehearsal') : t('Not connected: ask the leader to open Live') };
    case 'leading':
      if (unsigned) return { tone: 'warn', text: rehearsal ? t("Phones on the latest app can't check you yet: connect to the internet once with the rehearsal open.") : t("Phones on the latest app can't check you yet: connect to the internet once with Live open.") };
      if (followers <= 0) return { tone: 'warn', text: rehearsal ? t('No phones connected yet: ask the band to open the rehearsal') : t('No phones connected yet: ask the band to open Live') };
      return {
        tone: 'ok',
        text: followers === 1 ? t('1 phone connected to you') : t('{count} phones connected to you', { count: followers }),
      };
    case 'bt-off':
      return platform === 'android'
        ? { tone: 'warn', text: t('Bluetooth is off: turn it on to stay in sync without internet.'), action: 'turn-on' }
        : { tone: 'warn', text: t('Bluetooth is off: turn it on in Control Center to stay in sync without internet.') };
    case 'outdated':
      return { tone: 'warn', text: t('This device and the leader have different setlists: connect to the internet once to follow the leader.') };
    case 'stale-key':
      return { tone: 'warn', text: t('The band changed who can lead: connect to the internet once to follow the leader.') };
    case 'unverified':
      return { tone: 'warn', text: t('Leader not verified yet: connect to the internet once to check it.') };
    case 'leader-unverified':
      return { tone: 'warn', text: t('Leader not verified yet: ask the leader to connect to the internet once.') };
    case 'clock-off':
      return { tone: 'warn', text: t("This device's time and the leader's are far apart: set both to automatic date and time.") };
    case 'unsupported':
      return {
        tone: 'warn',
        text: isLeader ? t("This device can't lead the band without internet.") : t("This device can't follow the leader without internet."),
      };
    default:
      return null;
  }
}

/** A failed Bluetooth start: no permission (the usual case) or no Bluetooth LE on this phone. */
export const bleProblem = (error: unknown): 'denied' | 'unsupported' => {
  const msg = String((error as { message?: unknown })?.message ?? error);
  return /unsupported|not available|not supported/i.test(msg) ? 'unsupported' : 'denied';
};

export interface FollowLabelInput {
  /** At a rehearsal nothing is called Live (lib/atRehearsal). */
  rehearsal?: boolean;
  following: boolean;
  /** A leader's state (a song) has arrived. */
  leaderSeen: boolean;
  /** The leader's phone is in Stage mode and reachable, song picked or not. */
  leaderHere?: boolean;
  /** The live channel (internet) is connected. */
  connected: boolean;
  bluetooth?: StageBleStatus;
  /** The followed leader's first name, when known (C-4). */
  leaderName?: string | null;
}

/**
 * A member's follow button, one state at a time and never against the status
 * line: linked to the leader's phone before it picked a song is "hasn't
 * started yet", not "waiting".
 */
export function followLabel({ following, leaderSeen, leaderHere, connected, bluetooth, leaderName, rehearsal }: FollowLabelInput): string {
  // The leader's first name when known (audit 12-15 C-4: "Following leader" didn't say who).
  const who = leaderName?.trim() || null;
  if (!following) return who ? t('Follow {name}', { name: who }) : t('Follow leader');
  if (!leaderSeen) return leaderHere ? t("Leader hasn't started yet") : t('Waiting for the leader');
  // Linked to the leader's phone in any of its states (signed, an older app's, not checkable yet: #288).
  if (!connected && !bleLinked(bluetooth)) return t('Offline');
  // Online, and the leader's phone no longer on the channel nor linked: they
  // closed Live or their phone died (audit 12-15 C-6).
  if (leaderHere === false) {
    if (rehearsal) return who ? t('{name} left the rehearsal', { name: who }) : t('Leader left the rehearsal');
    return who ? t('{name} left Live', { name: who }) : t('Leader left Live');
  }
  return who ? t('Following {name}', { name: who }) : t('Following leader');
}
