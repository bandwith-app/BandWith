/**
 * The Live demo's rules, kept apart from the DOM so they can be tested
 * (stageModel.test.ts). They follow the new Live (band flag live_v2, on in
 * production; src/app/components/dashboard/StageV2.tsx, the Academy's
 * live-v2-* articles) and useStageLive.ts / useStageBle.ts:
 * - the leader (admin) moves the song for everyone who follows;
 * - Play counts the band in, then the song starts for everyone; Stop ends
 *   either one for the whole band;
 * - a member who steps to another song is looking: the screen goes back to
 *   the leader's song by itself after 8 seconds, or at once with Back now.
 *   Stay here (or a tap on Following) puts them on their own, until Follow;
 * - songs struck off tonight are skipped by Prev / Next;
 * - without internet the phone apps keep following over Bluetooth, the web
 *   app can't (no Bluetooth there) and catches up when the internet is back;
 * - the band's click (Options › For rehearsals) and the count-in travel over
 *   Bluetooth too (PR #274, #311): without internet they reach the phone
 *   apps, not the web app. The count-in never starts the click by itself;
 * - while a song counts or plays, or the leader's beat light runs, Prev and
 *   Next are held (StageStep.tsx); once the song is over they are a tap again;
 * - a member has a beat light within reach (StageClick.tsx): one of their own,
 *   on that screen alone, or a way to hide the leader's there.
 */

export type Song = { title: string; key: string; dur: string; bpm: number };
export type Platform = 'iphone' | 'android' | 'web';
/** Following the leader, looking at another song for a moment, or on their own. */
export type Mode = 'following' | 'peeking' | 'own';
export type Member = { id: string; name: string; part: string; platform: Platform; mode: Mode; song: number; /** A beat light of their own, on this screen only. */ light?: boolean; /** The leader's beat light, hidden on this screen. */ dark?: boolean };
export type StageState = {
  online: boolean;
  leaderSong: number;
  struck: number[];
  click: boolean;
  /** A count-in is running (the leader tapped Play). */
  count: boolean;
  /** The song is playing (the count-in ran to its end). */
  playing: boolean;
  /** The song played to its end: Play starts it from the top. */
  over: boolean;
  members: Member[];
};

/** A look at another song lasts this long, then the screen goes back to the leader's song (PEEK_MS in the app). */
export const PEEK_MS = 8000;

/** Demo setlist (titles, keys and lengths as in the Academy capture). */
export const SETLIST: Song[] = [
  { title: 'Superstition', key: 'Ebm', dur: '4:05', bpm: 100 },
  { title: 'September', key: 'Ab', dur: '3:35', bpm: 126 },
  { title: 'Valerie', key: 'Eb', dur: '3:53', bpm: 106 },
  { title: 'Uptown Funk', key: 'Dm', dur: '4:30', bpm: 115 },
  { title: 'Signed, Sealed, Delivered', key: 'F', dur: '2:40', bpm: 108 },
  { title: 'Ain’t No Mountain High Enough', key: 'Eb', dur: '2:32', bpm: 130 },
  { title: 'Get Lucky', key: 'Bm', dur: '4:08', bpm: 116 },
];

export function initialState(): StageState {
  return {
    online: true,
    leaderSong: 0,
    struck: [],
    click: false,
    count: false,
    playing: false,
    over: false,
    members: [
      { id: 'sara', name: 'Sara', part: 'Vocals', platform: 'iphone', mode: 'following', song: 0 },
      { id: 'nico', name: 'Nico', part: 'Drums', platform: 'android', mode: 'following', song: 0 },
      { id: 'tom', name: 'Tom', part: 'Guitar', platform: 'web', mode: 'following', song: 0 },
    ],
  };
}

/** Next playable song from `from` in direction `dir`, skipping struck ones; stays put at the ends. */
export function stepSong(from: number, dir: 1 | -1, struck: number[], n = SETLIST.length): number {
  for (let i = from + dir; i >= 0 && i < n; i += dir) if (!struck.includes(i)) return i;
  return from;
}

/** Can the leader's moves reach this member right now? */
export const reachable = (s: StageState, m: Member) => s.online || m.platform !== 'web';

/** On a song. Another one hides the beat light of the song before. */
const onSong = (m: Member, song: number): Member => (song === m.song ? m : { ...m, song, light: false, dark: false });

const sync = (s: StageState): StageState => ({
  ...s,
  members: s.members.map((m) => (m.mode === 'following' && reachable(s, m) ? onSong(m, s.leaderSong) : m)),
});

export function leaderGo(s: StageState, song: number): StageState {
  if (song < 0 || song >= SETLIST.length || song === s.leaderSong) return s;
  // Moving to another song hides the click for the song before, and ends its count-in and the song.
  return sync({ ...s, leaderSong: song, click: false, count: false, playing: false, over: false });
}

export const leaderStep = (s: StageState, dir: 1 | -1) => leaderGo(s, stepSong(s.leaderSong, dir, s.struck));

export function toggleStrike(s: StageState, song: number): StageState {
  if (song === s.leaderSong) return s; // the song on stage can't be struck off
  const struck = s.struck.includes(song) ? s.struck.filter((x) => x !== song) : [...s.struck, song].sort((a, b) => a - b);
  return { ...s, struck };
}

export function setOnline(s: StageState, online: boolean): StageState {
  // The click and a count-in under way keep running (Bluetooth carries them to the phone apps);
  // back online, everyone following catches up.
  return sync({ ...s, online });
}

/** The leader's beat light, on or off for everyone. Turned on, it takes the place of a member's own and shows again where it was hidden. */
export const toggleClick = (s: StageState): StageState => {
  const on = { ...s, click: !s.click };
  return on.click ? { ...on, members: on.members.map((m) => (bandLightHere(on, m) ? { ...m, light: false, dark: false } : m)) } : on;
};

/** The leader taps Play: the band is counted in. */
export const play = (s: StageState): StageState => (s.count || s.playing ? s : { ...s, count: true, over: false });
/** The leader taps Stop: the count-in or the song ends for the whole band. */
export const stop = (s: StageState): StageState => (s.count || s.playing ? { ...s, count: false, playing: false } : s);
/** The one button in the middle: Play, then Stop. */
export const togglePlay = (s: StageState): StageState => (s.count || s.playing ? stop(s) : play(s));
/** The count-in ran to its end: the song starts on bar 1 for everyone. */
export const endCountIn = (s: StageState): StageState => (s.count ? { ...s, count: false, playing: true } : s);
/** The song played out. */
export const endSong = (s: StageState): StageState => (s.playing ? { ...s, playing: false, over: true } : s);

const patch = (s: StageState, id: string, f: (m: Member) => Member): StageState => ({
  ...s,
  members: s.members.map((m) => (m.id === id ? f(m) : m)),
});

const pick = ({ song, light, dark }: Member) => ({ song, light, dark });

/** A member steps to another song: a look that goes back by itself (on their own already: they stay so). */
export const memberStep = (s: StageState, id: string, dir: 1 | -1) =>
  patch(s, id, (m) => ({ ...m, mode: m.mode === 'own' ? 'own' : 'peeking', ...pick(onSong(m, stepSong(m.song, dir, s.struck))) }));

/** Back now, Follow, or the 8 seconds ran out: with the band again, on the leader's song when it can be reached. */
export const memberFollow = (s: StageState, id: string) =>
  patch(s, id, (m) => ({ ...m, mode: 'following', ...pick(reachable(s, m) ? onSong(m, s.leaderSong) : m) }));

/** Stay here while looking, or a tap on Following: on their own, nothing moves the screen. */
export const memberOwn = (s: StageState, id: string) => patch(s, id, (m) => ({ ...m, mode: 'own' }));

/** The words of the app (src/lib/i18n): the strip's tag and the middle button. */
export type Status = { label: string; tone: 'live' | 'bt' | 'off' | 'peek' };

export function leaderStatus(s: StageState): Status {
  return s.online ? { label: 'Leading', tone: 'live' } : { label: 'Offline · Bluetooth', tone: 'bt' };
}

export function memberStatus(s: StageState, m: Member): Status {
  if (!reachable(s, m)) return { label: 'Offline', tone: 'off' };
  if (m.mode === 'own') return { label: 'On your own', tone: 'off' };
  if (m.mode === 'peeking') return { label: 'Looking', tone: 'peek' };
  return s.online ? { label: 'Following', tone: 'live' } : { label: 'Offline · Bluetooth', tone: 'bt' };
}

/** A member's middle button: Following (a tap: on your own), Back now while looking, Follow when on their own. */
export const memberButton = (m: Member): 'Following' | 'Back now' | 'Follow' =>
  m.mode === 'following' ? 'Following' : m.mode === 'peeking' ? 'Back now' : 'Follow';

/** The band's click runs: it shows on the leader's phone and on every phone the leader reaches. */
export const clickOn = (s: StageState) => s.click;
/** The click on a member's phone: over the internet, or over Bluetooth in the phone apps. */
export const clickReaches = (s: StageState, m: Member) => s.click && reachable(s, m);

/** …and on the song it runs for: a member looking at another one doesn't have it. */
const bandLightHere = (s: StageState, m: Member) => clickReaches(s, m) && m.song === s.leaderSong;
/** A member's beat light: the band's (shown or hidden on this screen), their own, or none. */
export type Light = 'off' | 'own' | 'band' | 'hidden';
export const memberLight = (s: StageState, m: Member): Light => (bandLightHere(s, m) ? (m.dark ? 'hidden' : 'band') : m.light ? 'own' : 'off');
/** The member's beat light button: the band's is hidden or shown on this screen, their own starts or stops. */
export const toggleLight = (s: StageState, id: string): StageState =>
  patch(s, id, (m) => (bandLightHere(s, m) ? { ...m, dark: !m.dark } : { ...m, light: !m.light }));
/** What that button does, as a screen reader says it (the app's words). */
export const LIGHT_SAYS: Record<Light, string> = {
  off: 'Start the beat light', own: 'Stop the beat light', band: 'Hide the beat light on this device', hidden: 'Show the beat light',
};

/** The count-in on a member's phone: over the internet, or over Bluetooth in the phone apps (like the click). */
export const countInReaches = (s: StageState, m: Member) => s.count && reachable(s, m);
/** How many of the band's phones show the count-in. */
export const countInSeen = (s: StageState) => s.members.filter((m) => countInReaches(s, m)).length;

export const inSync = (s: StageState) => s.members.filter((m) => m.song === s.leaderSong).length;

/** The song plays on a member's phone: they follow, on the leader's song, and the leader reaches them. */
export const playingReaches = (s: StageState, m: Member) => s.playing && m.mode === 'following' && reachable(s, m) && m.song === s.leaderSong;

/** Prev and Next are held this long while a song plays (STEP_HOLD_MS in the app). */
export const STEP_HOLD_MS = 500;
/** A song plays on the leader's phone: Prev and Next are held. Its beat light counts too, until the song is over. */
export const leaderHeld = (s: StageState) => s.count || s.playing || (s.click && !s.over);
/** …and on a member's: the band's count-in, song or beat light. (Their own beat light holds nothing.) */
export const memberHeld = (s: StageState, m: Member) =>
  countInReaches(s, m) || (reachable(s, m) && m.song === s.leaderSong && (s.playing || (s.click && !s.over)));
/** The song is over, with no light still beating for it: the bar says "End of the song". */
export const leaderOver = (s: StageState) => s.over && !s.click;
export const memberOver = (s: StageState, m: Member) => leaderOver(s) && reachable(s, m) && m.song === s.leaderSong;
