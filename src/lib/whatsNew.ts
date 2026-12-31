/**
 * What's new (plan live-v2 §6e, Part N): what changed in this release, for
 * people who already used the app before it. Three levels, one list:
 *
 * 1. Cards the first time they open the new version (WhatsNewCards),
 *    skippable: Skip or Done and they don't come back.
 * 2. The Academy page `whats-new` with the full list (academy/content/basics.ts;
 *    a test keeps it in step with this file).
 * 3. A small "New" badge on the places that changed (NewBadge), gone once
 *    that place has been opened.
 *
 * New accounts get the guided tour instead (src/lib/guidedTour.ts): for them
 * everything is new, so neither the cards nor the badges show.
 *
 * Pure parts and this device's memory only. Text in English, translated with
 * t() (src/lib/i18n/locales/whatsNew.ts).
 */

import type { FlagKey } from './flags';

/** What can keep a card back: a band flag, or My songs, which is the person's (its app flag). */
export type CardFlag = FlagKey | 'my_songs';

/** Places that can carry a "New" badge (each badge names one). */
export type NewPlace = 'to-practise' | 'add-song' | 'tour';

/** The features this release's What's new talks about. */
export type WhatsNewFeature =
  | 'live-v2'
  | 'your-turn'
  | 'practice'
  | 'song-page'
  | 'undo'
  | 'to-practise-page'
  | 'song-suggestions'
  | 'event-chat-colours'
  | 'answer-in-reach'
  | 'event-button-by-day'
  | 'answer-from-push'
  | 'wide-list-detail'
  | 'tempo-map-tracks'
  | 'chordpro-import'
  | 'guided-tour';

/**
 * Which of them are on main. A card (or a line of the "smaller things"
 * card) shows only when its feature is here: the PR that merges a feature
 * flips its line to true, gives its card the Academy article, and adds it to
 * the Academy page `whats-new` (a test checks all three).
 */
export const SHIPPED: Record<WhatsNewFeature, boolean> = {
  // Part L + D: one Play with count-in, Follow that holds, chord in time,
  // full screen with the setlist. Only L1 (follow with peek, #336) is in.
  'live-v2': true,
  'your-turn': true, // #346
  practice: false, // Part P
  'song-page': true, // #376
  undo: true, // #359
  'to-practise-page': true, // #341
  'song-suggestions': true, // #340
  'event-chat-colours': true, // #338
  'answer-in-reach': true, // #337
  'event-button-by-day': true, // #358
  'answer-from-push': false, // Part U · U2.6
  'wide-list-detail': true, // #354 #362 #369 #373
  'tempo-map-tracks': false, // Part T
  'chordpro-import': false, // Part S
  'guided-tour': true, // this PR
};

/** One line of a card that groups small changes. */
export interface WhatsNewLine {
  /** Shown only once this feature is on main (SHIPPED). */
  feature?: WhatsNewFeature;
  /** …and only where this band flag is on. */
  flag?: FlagKey;
  title: string;
  text: string;
  place?: NewPlace;
  bandOnly?: boolean;
}

export interface WhatsNewItem {
  id: string;
  title: string;
  /** The card's text; a grouping card may have only lines. */
  body?: string;
  /** A card that groups small changes: one line each, only the shipped ones. */
  lines?: WhatsNewLine[];
  /** Set by itemsFor: more shipped lines than MAX_LINES (the Academy lists them all). */
  more?: boolean;
  /** Shown only once this feature is on main (SHIPPED). */
  feature?: WhatsNewFeature;
  /** …and only where this flag is on (e.g. live_v2). */
  flag?: CardFlag;
  /** Academy article behind "Learn more". */
  article?: string;
  /** The place that changed: it carries a "New" badge until opened. */
  place?: NewPlace;
  /** Only for accounts in a band, or for everyone. */
  bandOnly?: boolean;
}

export interface WhatsNewRelease {
  /** Stays the same for the whole release; a new release, a new id. */
  id: string;
  /**
   * When it reached everyone (ISO date), set on release day. An account made
   * after it never had the old version: no cards, no badges. Until set, an
   * account counts as existing once it is older than NEW_ACCOUNT_DAYS.
   */
  shippedAt: string | null;
  items: WhatsNewItem[];
}

/** Accounts younger than this get the tour, not What's new (while `shippedAt` is unset). */
export const NEW_ACCOUNT_DAYS = 3;

/** At most this many cards in a release (owner, 29 Nov). */
export const MAX_CARDS = 7;
/** At most this many lines on a grouping card; "See all in the Academy" covers the rest. */
export const MAX_LINES = 6;

/**
 * The current release first. Order (owner, 29 Nov): the big features, then
 * one card for the smaller things, then the tour.
 */
export const RELEASES: WhatsNewRelease[] = [
  {
    // 2.2. `shippedAt` gets its day when it is out for everyone, as 2.1's did.
    id: '2027-01-app-2-2',
    shippedAt: '2027-01-01',
    items: [
      {
        id: 'band-page',
        title: 'A new Band page',
        body: 'The last tab is the band: songs, to-dos, riders, gear, members and files, each with a line that says how it stands. Your own things and the settings are beside it, in You & settings.',
        article: 'account-menu',
        bandOnly: true,
      },
      {
        id: 'ask-practice',
        title: 'Ask to practice',
        body: 'It’s in a song’s Options. Admins send the song to the whole band or to some, and see who practiced it. Members keep it for themselves, or suggest it to the band.',
        article: 'stage-mode',
        bandOnly: true,
      },
      {
        id: 'band-marks',
        title: 'Write on a song for everyone',
        body: 'For admins: open My pencil and choose For the band. What you mark shows on everyone’s song. With Only me, it stays yours.',
        article: 'my-pencil',
        bandOnly: true,
      },
      {
        id: 'one-link',
        title: 'One link for the whole band',
        body: 'For admins: share it in the band’s chat. Each person asks to join, and you let them in. It works for 30 days, and you can turn it off or make a new one.',
        article: 'invite-members',
        bandOnly: true,
      },
      {
        id: 'live-lock',
        title: 'A lock for the music stand',
        body: 'On a phone or tablet, after a minute without a touch while you play, only the music stays open: the song, the setlist and the repertoire. The rest asks for your device’s own unlock.',
        article: 'live-lock',
        bandOnly: true,
      },
      {
        id: 'hold-next',
        title: 'Hold to change song',
        body: 'While a song plays, hold Next or Prev to change it: a stray touch does nothing. When a song is over, the screen says End of the song.',
        article: 'stage-mode',
        flag: 'live_v2',
        bandOnly: true,
      },
      {
        id: 'also-2-2',
        title: 'Smaller things',
        body: 'Also in this version:',
        lines: [
          {
            title: 'Names for your sets, and Spares',
            text: 'For admins: name a set, and keep a few Spares. They don’t count in the songs or the time.',
            bandOnly: true,
          },
          {
            title: 'The beat light, in the bar',
            text: 'For members: it’s at the bottom of the song screen, for your screen only.',
            flag: 'live_v2',
            bandOnly: true,
          },
          {
            title: 'Money keeps its list too',
            text: 'For admins: on a wide screen, the year, the clients who owe and the exports open beside the list.',
            bandOnly: true,
          },
          {
            title: 'A new song, from + or from Home',
            text: 'For admins: write it down as soon as you have it, without opening the Repertoire.',
            bandOnly: true,
          },
          {
            title: 'How far the gig is, for admins too',
            text: 'If you play it, its page also says when to leave.',
            bandOnly: true,
          },
          {
            title: 'Enter sends the message',
            text: 'With a keyboard connected, no tap is needed in the chat.',
            bandOnly: true,
          },
        ],
        article: 'whats-new',
        bandOnly: true,
      },
    ],
  },
  {
    // 2.1.
    id: '2027-01-app-2-1',
    shippedAt: '2026-12-30',
    items: [
      {
        id: 'words-follow',
        title: 'Words that follow the track',
        body: 'For admins: add a backing track and tap Make the words follow. Say which key the file is in, and the track changes key with the song. With Pro, you can have the click apart, on one side.',
        article: 'song-live-settings',
        bandOnly: true,
      },
      {
        id: 'count-1234',
        title: 'A count-in like a drummer’s',
        body: 'The count is now 1 2 3 4. You come in after 4. The admin who leads picks who counts in: the app, or someone in the band.',
        article: 'count-in',
        flag: 'live_v2',
        bandOnly: true,
      },
      {
        id: 'stage-inputs',
        title: 'Your stage plot and input list',
        body: 'For admins: draw where everyone stands, or tap Suggest positions. Each musician answers How do you plug in?, and the input list writes itself.',
        article: 'input-list-for-the-engineer',
        bandOnly: true,
      },
      {
        id: 'rider-ready',
        title: 'One band rider, ready to share',
        body: 'For admins: keep your usual stage as the band rider and share it. A new gig asks for a rider and a contract by its kind, and remembers what you change.',
        article: 'band-rider',
        bandOnly: true,
      },
      {
        id: 'gig-day',
        title: 'Your part of the gig, at a glance',
        body: 'For members: once you say yes to a gig, its page says what you play, your fee and what to bring, how far it is and when to leave. Doors and curfew show for everyone when the gig has them.',
        article: 'gig-workspace',
        bandOnly: true,
      },
      {
        id: 'whos-free',
        title: 'Who’s free, on the Calendar',
        body: 'The Calendar opens on the month, with Who’s free and your next dates. Away for several days? Mark them all at once.',
        article: 'calendar-overview',
        bandOnly: true,
      },
      {
        id: 'one-night',
        title: 'One date you can’t make',
        body: 'You can say no to one date of a weekly rehearsal and stay in for the others.',
        article: 'answer-a-rehearsal-invite',
        bandOnly: true,
      },
    ],
  },
  {
    // App 2.0: everything people on 1.1.0 haven't seen (1.2.0 never came out alone).
    id: '2027-01-app-2',
    shippedAt: '2026-12-28',
    items: [
      {
        id: 'new-look',
        title: 'A new look, and your next step first',
        body: 'The whole app is redrawn, with the next thing to do in plain sight. Home starts with what waits on you, then shows your next date.',
        article: 'home-screen',
      },
      {
        id: 'my-songs',
        title: 'My songs, a repertoire of your own',
        body: 'Your own songs and setlists: only you see them, and they stay the same when you switch band. Bring songs from your bands, and suggest yours to a band when they’re ready.',
        article: 'my-songs',
        flag: 'my_songs',
      },
      {
        id: 'song-ready',
        title: 'Open a song and play',
        body: 'The words, the chart or the score, at your size and in your key. Play counts you in and the page follows the song. What you write with My pencil, only you see.',
        article: 'read-a-song',
        bandOnly: true,
      },
      {
        id: 'song-writing',
        title: 'Write a song the way you play it',
        body: 'For admins: signs such as Stop or Build, rhythms and short phrases over the bars, and colors on a bigger screen. A score can be PDF pages and photos, in the order you choose.',
        article: 'chord-editor',
        bandOnly: true,
      },
      {
        id: 'one-play',
        title: 'One Play, and everybody follows',
        body: 'In Live, the admin taps Play: every screen counts in and follows the song. A setlist can have its own key for a song, and Play setlist runs through it before the gig.',
        article: 'stage-mode',
        flag: 'live_v2',
        bandOnly: true,
      },
      {
        id: 'works-offline',
        title: 'Your band, with no signal',
        body: 'Gigs, songs, setlists and the pages you’ve already seen still open. What you change waits on your device until you’re back online. Offline & live shows if your next 7 days are ready.',
        article: 'offline-mode',
        bandOnly: true,
      },
      {
        id: 'also-2-0',
        title: 'Smaller things',
        body: 'Also in this version:',
        lines: [
          // Only where the band has digital scores. Turn the Academy's switch `scores` on with the flag.
          {
            title: 'Sheet music, a part for every player',
            text: 'Each player reads their own part of a MusicXML score, and in Live it can follow the song.',
            flag: 'digital_scores',
            bandOnly: true,
          },
          {
            title: 'Who owes what, in one line each',
            text: 'For admins: Money lists the clients who owe you and the musicians you owe. A payout reads Received only when the musician says so.',
            bandOnly: true,
          },
          {
            title: 'Quotes, by whose turn it is',
            text: 'For admins: yours, the client’s or done, each with the button of its next step.',
            bandOnly: true,
          },
          {
            title: 'Find a sub from the gig',
            text: 'For admins: when someone can’t make it, the band’s subs are one tap from their name, the same instrument first.',
            bandOnly: true,
          },
          {
            title: 'Bring your setlist from our website',
            text: 'Made one with the free setlist maker on bandwith.fun? Tap Bring it to BandWith there: its songs and setlist can go straight into your band.',
            bandOnly: true,
          },
          {
            title: 'Joining is quicker',
            text: 'New bandmates confirm their email with a 6-digit code, and Paste code puts it in with one tap.',
            bandOnly: true,
          },
        ],
        article: 'whats-new',
        bandOnly: true,
      },
    ],
  },
  {
    id: '2026-12-todos-gear',
    shippedAt: '2026-12-23',
    items: [
      {
        id: 'todos',
        title: 'To-dos, made simple',
        body: 'Each gig and rehearsal says what has to be done, who does it and by when. Everyone finds their own on Home.',
        article: 'event-tasks',
        bandOnly: true,
      },
      {
        id: 'gear-list',
        title: 'Add gear in one go',
        body: 'Paste or type your list and each line becomes an item. With a kit on the gig, tick what’s packed.',
        article: 'add-gear',
        bandOnly: true,
      },
      {
        id: 'contract-ready',
        title: 'A contract in a few taps',
        body: 'For admins: pick the gig and the contract is filled in, from the accepted quote if there is one. Read it, then send it.',
        article: 'create-a-contract',
        bandOnly: true,
      },
      {
        id: 'not-needed',
        title: 'Only what a gig needs',
        body: 'For admins: no rider or contract for this gig? Skip it on the gig’s page, and nothing asks for it again. You can bring it back later.',
        article: 'show-readiness',
        bandOnly: true,
      },
      {
        id: 'timed-lyrics',
        title: 'Lyrics that follow the song',
        body: 'For admins: a .lrc file brings in the lyrics with their times, and two voices can light up together.',
        article: 'import-chords-and-lyrics',
        place: 'add-song',
        bandOnly: true,
      },
      {
        id: 'pause',
        title: 'Pause, and pick up from there',
        body: 'In Practice and at a rehearsal, Pause keeps your place. Resume goes on from there.',
        article: 'read-a-song',
        bandOnly: true,
      },
      {
        id: 'home-wide',
        title: 'The next date, beside Home',
        body: 'On a computer, a tablet on its side or an open dual-screen phone, Home’s right side shows the next date in detail and what changed.',
        article: 'home-screen',
        bandOnly: true,
      },
    ],
  },
  {
    id: '2026-12-no-signal',
    shippedAt: null,
    items: [
      {
        id: 'no-signal',
        title: 'Songs and setlists with no signal',
        body: 'Add a song or create a setlist with no signal: it stays on your device as “Waiting to send” and reaches the band when you’re back online.',
        article: 'offline-mode',
        place: 'add-song',
        bandOnly: true,
      },
      {
        id: 'song-editor',
        title: 'One editor for each song',
        body: 'For admins: lyrics, chords and recording in one place, with one Save. Easy has the essentials, Expert has every field.',
        article: 'edit-or-delete-a-song',
        bandOnly: true,
      },
      {
        id: 'one-tap-answer',
        title: 'Answer a gig with one tap',
        body: 'Tap Going and you’ve answered. The invitation stays open with your answer, so you can add a note or change it later.',
        article: 'answer-a-gig-invitation',
        bandOnly: true,
      },
      {
        id: 'cancel-undo',
        title: 'Cancel a gig, and undo it',
        body: 'An admin can cancel a gig and keep its money and notes. Changed your mind? Tap Undo, or Put the gig back later.',
        article: 'delete-a-gig',
        bandOnly: true,
      },
      {
        id: 'subs-rehearsals',
        title: 'Subs join the rehearsals',
        body: 'A sub booked for a gig sees that gig’s rehearsals and answers them, in the app or from their link.',
        article: 'deputy-in-the-app',
        bandOnly: true,
      },
      {
        id: 'in-front',
        title: 'Notifications open in front',
        body: 'Tap a notification and its page opens in front of what you were doing; Back returns you there. Forms ask before losing what you typed.',
        article: 'notifications-inbox',
      },
    ],
  },
  {
    id: '2026-12-live-v2',
    shippedAt: null,
    items: [
      {
        id: 'live',
        title: 'The new Live',
        body: 'One Play starts the song for the whole band, with a count-in. Follow keeps up even without signal (over Bluetooth), chords change right on the beat, and on iPad and Duo the full screen keeps the setlist next to the song.',
        feature: 'live-v2',
        flag: 'live_v2',
        article: 'stage-mode',
        bandOnly: true,
      },
      {
        id: 'your-turn',
        title: 'Your turn, at the top of Home',
        body: 'Home opens with one list of what needs you: gigs to confirm, payouts, polls, songs to practice, invites. Each line has its own button. When it’s empty, you’re all caught up.',
        feature: 'your-turn',
        article: 'home-screen',
        bandOnly: true,
      },
      {
        id: 'practice',
        title: 'Practice at home',
        body: 'Run a song or a whole set on your own, with the same chords, lyrics and click as on stage. Your tempo and notes stay private. You don’t need a band for it.',
        feature: 'practice',
      },
      {
        id: 'song-page',
        title: 'Every song has its page',
        body: 'Tap a song to open it: lyrics and chords, chart, audio, band notes, your notes and Practice. Edit and Delete are under Options.',
        feature: 'song-page',
        article: 'song-menu-actions',
      },
      {
        id: 'undo',
        title: 'Undo instead of “Are you sure?”',
        body: 'Delete a song, a setlist or a piece of gear and Undo stays on screen for 10 seconds. Anything an upcoming gig uses still asks first.',
        feature: 'undo',
        article: 'edit-or-delete-a-song',
        bandOnly: true,
      },
      {
        id: 'smaller',
        title: 'Smaller things',
        body: 'Also in this version:',
        lines: [
          {
            feature: 'to-practise-page',
            title: 'To practice, tidier',
            text: 'One line per song on Home; a hidden song keeps its notes on the To practice page.',
            place: 'to-practise',
            bandOnly: true,
          },
          {
            feature: 'song-suggestions',
            title: 'Add songs faster',
            text: 'Start typing a title and BandWith fills in the artist, genre and length.',
            place: 'add-song',
          },
          {
            feature: 'event-chat-colours',
            title: 'Event chats in their colours',
            text: 'Each chat has its event’s colour; past ones are greyed.',
            bandOnly: true,
          },
          {
            feature: 'answer-in-reach',
            title: 'Yes and No always in reach',
            text: 'On a gig or rehearsal you haven’t answered, on every phone.',
            bandOnly: true,
          },
          {
            feature: 'event-button-by-day',
            title: 'The event button follows the day',
            text: 'Before the gig it names what’s still missing, on the day it opens Live, after it says Mark paid.',
            bandOnly: true,
          },
          {
            feature: 'answer-from-push',
            title: 'Answer from the notification',
            text: 'I’m in / I’m out and poll votes right from the push.',
            bandOnly: true,
          },
          {
            feature: 'wide-list-detail',
            title: 'iPad and Duo side by side',
            text: 'Repertoire, Members, Contracts and Gear show the list and the detail together.',
          },
          {
            feature: 'tempo-map-tracks',
            title: 'Backing tracks with tempo changes',
            text: 'Ritardandos and tempo changes stay in time with lyrics and chords.',
          },
          {
            feature: 'chordpro-import',
            title: 'Import ChordPro',
            text: 'Bring your songs from SongSheet or OnSong in minutes.',
          },
        ],
        article: 'whats-new',
      },
      {
        id: 'tour',
        title: 'A short tour of the app',
        body: 'Help & support › Show the tour again: a few steps that point at the main controls.',
        feature: 'guided-tour',
        article: 'welcome-tour',
        place: 'tour',
      },
    ],
  },
];

export const CURRENT: WhatsNewRelease = RELEASES[0];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Did this account use the app before this release? */
export function isExistingAccount(createdAt: string | null | undefined, release: WhatsNewRelease, now = Date.now()): boolean {
  const created = createdAt ? Date.parse(createdAt) : NaN;
  if (!Number.isFinite(created)) return false;
  if (release.shippedAt) {
    const shipped = Date.parse(release.shippedAt);
    if (Number.isFinite(shipped)) return created < shipped;
  }
  return now - created > NEW_ACCOUNT_DAYS * DAY_MS;
}

/** What decides which cards an account sees. */
export interface WhatsNewContext {
  hasBand: boolean;
  /** Flags that are on for this account and its band (e.g. live_v2). */
  flags?: Partial<Record<CardFlag, boolean>>;
  /** Defaults to SHIPPED; tests pass their own. */
  shipped?: Partial<Record<WhatsNewFeature, boolean>>;
}

const isShipped = (f: WhatsNewFeature | undefined, ctx: WhatsNewContext) =>
  !f || !!(ctx.shipped ?? SHIPPED)[f];

/**
 * The cards this account sees: features on main, their flag on, band-only
 * ones only in a band; a grouping card keeps only its shipped lines (and
 * goes when none is left).
 */
export function itemsFor(release: WhatsNewRelease, ctx: WhatsNewContext): WhatsNewItem[] {
  const out: WhatsNewItem[] = [];
  for (const i of release.items) {
    if (i.bandOnly && !ctx.hasBand) continue;
    if (!isShipped(i.feature, ctx)) continue;
    if (i.flag && !ctx.flags?.[i.flag]) continue;
    if (i.lines) {
      const lines = i.lines.filter((l) => isShipped(l.feature, ctx) && (!l.flag || !!ctx.flags?.[l.flag]) && (ctx.hasBand || !l.bandOnly));
      if (!lines.length) continue;
      out.push({ ...i, lines: lines.slice(0, MAX_LINES), more: lines.length > MAX_LINES });
    } else out.push(i);
  }
  return out;
}

/** The places this release changed that are on main (they can carry a badge). */
function placesOf(release: WhatsNewRelease, shipped?: WhatsNewContext['shipped']): Set<NewPlace> {
  const ctx: WhatsNewContext = { hasBand: true, shipped };
  const set = new Set<NewPlace>();
  for (const i of release.items) {
    if (!isShipped(i.feature, ctx)) continue;
    if (i.place) set.add(i.place);
    for (const l of i.lines ?? []) if (l.place && isShipped(l.feature, ctx)) set.add(l.place);
  }
  return set;
}

// ---- This device's memory, per account ------------------------------------

const SEEN_KEY = (userId: string) => `bw:whats-new:${userId}`;
const BADGES_KEY = (userId: string) => `bw:whats-new-badges:${userId}`;
export const BADGES_CHANGED = 'bw:whats-new-badges';
/**
 * On the demo backend (development builds only) What's new stays off, so the
 * e2e suite, the screen crawl and the Academy captures are never covered by
 * it; this key set to '1' turns it on there (its own e2e spec, screenshots).
 */
export const DEMO_ON_KEY = 'bw-whats-new-demo';
const quietOnDemo = (demo: boolean | undefined) => !!demo && !['1', 'all'].includes(read(DEMO_ON_KEY) ?? '');

/**
 * Demo backend only: DEMO_ON_KEY = 'all' shows every card of the release as
 * if its feature were on main and its flag on (owner previews, the
 * small-screen e2e). Null anywhere else.
 */
export function demoPreview(demo: boolean | undefined): Pick<WhatsNewContext, 'shipped' | 'flags'> | null {
  if (!demo || read(DEMO_ON_KEY) !== 'all') return null;
  return {
    shipped: Object.fromEntries(Object.keys(SHIPPED).map((k) => [k, true])) as Record<WhatsNewFeature, boolean>,
    flags: { live_v2: true, digital_scores: true, my_songs: true },
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: shown again next time, never an error */
  }
}

/** The cards were seen (Done, Skip or closed) for this release. */
export function cardsSeen(userId: string, release: WhatsNewRelease = CURRENT): boolean {
  return read(SEEN_KEY(userId)) === release.id;
}
export function markCardsSeen(userId: string, release: WhatsNewRelease = CURRENT) {
  write(SEEN_KEY(userId), release.id);
}

/**
 * Show the cards now? Only to an existing account, once per release, and
 * never while the guided tour runs (the tour comes first; a new account
 * gets the tour and this release is counted as seen).
 */
export function shouldShowCards(a: {
  userId: string | null | undefined;
  createdAt: string | null | undefined;
  hasBand: boolean;
  tourRunning: boolean;
  flags?: WhatsNewContext['flags'];
  shipped?: WhatsNewContext['shipped'];
  release?: WhatsNewRelease;
  now?: number;
  /** Running on the demo backend (see DEMO_ON_KEY). */
  demo?: boolean;
}): boolean {
  const release = a.release ?? CURRENT;
  if (!a.userId || a.tourRunning || quietOnDemo(a.demo)) return false;
  if (cardsSeen(a.userId, release)) return false;
  if (!isExistingAccount(a.createdAt, release, a.now)) return false;
  return itemsFor(release, { hasBand: a.hasBand, flags: a.flags, shipped: a.shipped }).length > 0;
}

function readBadges(userId: string, release: WhatsNewRelease): Set<string> {
  try {
    const v = JSON.parse(read(BADGES_KEY(userId)) || '{}') as { release?: string; seen?: unknown };
    if (v.release !== release.id || !Array.isArray(v.seen)) return new Set();
    return new Set(v.seen.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

/** Does this place carry a "New" badge for this account? */
export function badgeShown(
  place: NewPlace,
  a: {
    userId: string | null | undefined;
    createdAt: string | null | undefined;
    release?: WhatsNewRelease;
    now?: number;
    demo?: boolean;
    shipped?: WhatsNewContext['shipped'];
  },
): boolean {
  const release = a.release ?? CURRENT;
  if (!a.userId || quietOnDemo(a.demo) || !placesOf(release, a.shipped).has(place)) return false;
  if (!isExistingAccount(a.createdAt, release, a.now)) return false;
  return !readBadges(a.userId, release).has(place);
}

/** The place was opened: its badge goes, here and on every other screen showing it. */
export function markPlaceSeen(userId: string | null | undefined, place: NewPlace, release: WhatsNewRelease = CURRENT) {
  if (!userId) return;
  const seen = readBadges(userId, release);
  if (seen.has(place)) return;
  seen.add(place);
  write(BADGES_KEY(userId), JSON.stringify({ release: release.id, seen: [...seen] }));
  try {
    window.dispatchEvent(new CustomEvent(BADGES_CHANGED, { detail: { place } }));
  } catch {
    /* no window (tests without DOM) */
  }
}
