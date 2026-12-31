/**
 * BandWith 2.0 and what came after, said once: the version, the day it came out and what it brought.
 * The schema (softwareVersion, datePublished, featureList), llms.txt, the sitemap's dates and /whats-new/ all read this.
 * On the evening of the release: write the real day in V2.day if it isn't this one. Nothing else to change.
 * The site goes out with the web app, before the stores have 2.0: until then every page says where 2.0 already is, and
 * that a phone gets it as an update. Those words stay true afterwards too, so the switches below can wait.
 */
import { SCORES_LIVE, SETLIST_HANDOFF_LIVE } from './site';

export const V2 = { version: '2.0.0', day: '2026-12-27' };

/**
 * BandWith 2.1, on top of 2.0: the version and the day. On release day: write the real day if it isn't this one.
 * Turn a store on in STORE_HAS_V21 when its page says 2.1, then publish the site again: until then the words say
 * it arrives there as an update, which stays true afterwards.
 */
export const V21 = { version: '2.1.0', day: '2026-12-30' };

/**
 * BandWith 2.2, on top of 2.1: the version and the day. On release day: write the real day if it isn't this one.
 * Turn a store on in STORE_HAS_V22 when its page says 2.2, then publish the site again. Until both are on, the schema
 * keeps giving the mobile app 2.1, and the words say 2.2 arrives there as an update.
 */
export const V22 = { version: '2.2.0', day: '2027-01-02' };

/**
 * Does the store give 2.0 to who installs today? Turn each one on when its page says 2.0, then publish the site again.
 * With both on, "it arrives as an update" becomes "in the App Store, on Google Play and on the web", the strip under the
 * titles goes away and the schema gives the mobile app its version (test/release.test.ts reads every state).
 */
export type StoreHas = { ios: boolean; android: boolean };
export const STORE_HAS_V2: StoreHas = { ios: true, android: true };
export const inBothStores = (has: StoreHas = STORE_HAS_V2) => has.ios && has.android;

export const STORE_HAS_V21: StoreHas = { ios: true, android: true };
export const STORE_HAS_V22: StoreHas = { ios: false, android: false };

/** Where a version is, in one breath. */
const where = (v: '2.0' | '2.1' | '2.2', has: StoreHas): string =>
  inBothStores(has) ? `BandWith ${v} is out in the App Store, on Google Play and on the web.`
    : has.ios ? `BandWith ${v} is out on the web and in the App Store. On Android it arrives as an update from Google Play.`
      : has.android ? `BandWith ${v} is out on the web and on Google Play. On Apple phones and tablets it arrives as an update from the App Store.`
        : `BandWith ${v} is out on the web. On a phone or a tablet it arrives as an update from the App Store or Google Play.`;
export const whereV2 = (has: StoreHas = STORE_HAS_V2): string => where('2.0', has);
export const whereV21 = (has: StoreHas = STORE_HAS_V21): string => where('2.1', has);
export const whereV22 = (has: StoreHas = STORE_HAS_V22): string => where('2.2', has);

/** "How do I update?", on /whats-new/. */
export const updateV2 = (has: StoreHas = STORE_HAS_V2): string => (inBothStores(has)
  ? 'On a phone or a tablet the update comes from the App Store or Google Play, like any other app: open the store and tap Update if it hasn’t arrived by itself. In a browser there’s nothing to do.'
  : 'In a browser there’s nothing to do: you already have it. On a phone or a tablet it arrives as an update from the App Store or Google Play, which can take a few days to offer it. When it’s there, tap Update or let it install by itself.')
  + ' Your bands, gigs, songs and account stay as they were, and nobody has to sign up again.';

/** The app's name in the two stores. */
export const STORE_NAME = 'BandWith: Band Manager';

/** A day as each language writes it: "December 28, 2026", "28 dicembre 2026", "28 de diciembre de 2026". */
export const dayIn = (day: string, lang: 'en' | 'it' | 'es') =>
  new Intl.DateTimeFormat({ en: 'en-US', it: 'it-IT', es: 'es-ES' }[lang], { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));

/** What came with 2.0: the app of the stores can't do it before they have 2.0. */
const NEW_IN_V2 = ['Setlists with a key for each song', 'Sheet music from PDFs and photos', 'Digital scores with a part for each player', 'My songs: your own private versions', 'Private notes and drawings on a song'];
/** Schema.org featureList: what 2.0 does, in the words of the pages. Only what everybody has today (test/search-words.test.ts). */
export const V2_FEATURES: string[] = [
  'Band calendar and gig pages', 'Rehearsal polls and scheduling', 'Setlists with a key for each song', 'Lyrics, chords and chord charts',
  'Sheet music from PDFs and photos', ...(SCORES_LIVE ? ['Digital scores with a part for each player'] : []),
  'My songs: your own private versions', 'Private notes and drawings on a song', 'Live: every phone on the same song',
  'Playback for the songs’ audio', 'Setlists that open with no signal', 'Quotes the client accepts from a link', 'Contracts, numbered invoices and receipts',
  'Fees, payouts and expenses', 'Subs who answer with no account', 'Stage plot and tech rider', 'Shared gear and kits', 'Band chat and gig chats', 'Privacy by role',
];

/** What the app does wherever you get it: all of it once both stores have 2.0. */
export const featuresEverywhere = (has: StoreHas = STORE_HAS_V2) => (inBothStores(has) ? V2_FEATURES : V2_FEATURES.filter((x) => !NEW_IN_V2.includes(x)));

/** What 2.2 added, one line each (llms.txt): the news of the stores. */
export const v22News = (): string[] => [
  'The Band page has the whole band in one place: songs, to-dos, riders, gear, members and files, each with a line that says how it stands.',
  'On a computer, or a tablet held sideways, the Band page and Money keep the list on the left and open what you tap on the right.',
  'Ask to practice: an admin asks the whole band, or only some, to work on a song and sees who has practiced it. A member keeps a song for themselves or suggests it.',
  'With My pencil an admin can write on a song for the whole band. What you write for yourself is still only yours.',
  'Sets can have a name, and a setlist can keep spares that are not in the count or the time.',
  'On phones and tablets, Live left untouched for a minute locks everything but the music, with the device’s own unlock. Computers don’t lock.',
  'One link invites the whole band: it works for 30 days, and an admin lets each person in.',
  'In Live, Next and Prev are held while a song plays, and a song that is over says so.',
  'A member has the beat light in the bar of Live. An admin who plays sees how far the gig is and when to leave.',
];

/** What 2.1 added, one line each (llms.txt). */
export const v21News = (): string[] => [
  'The count-in is 1 2 3 4, and you come in after 4. The app counts, or someone in the band.',
  'The Calendar opens on the month, with who’s free. Away for days? Mark them all at once.',
  'Say no to one date of a weekly rehearsal and stay in for the others.',
  'A member who says yes to a gig sees what they play, their fee, what to bring and when to leave.',
  'An admin adds a backing track and the words follow it. Once the key of the file is said, it changes key with the song. With Pro, the click plays apart, on one side.',
  'An admin draws the stage plot or lets the app suggest it. Everyone says how they plug in, and the input list writes itself.',
  'One band rider to share, and doors and curfew on a gig that has them.',
];

/** What 2.0 changed, one line each (llms.txt). */
export const v2News = (): string[] => [
  'Home starts with what waits for you, then your next date with its times, place and lineup.',
  'A gig is one page: times, setlist, lineup, gear, rider and money.',
  'On a computer, or a tablet held sideways, the list stays beside what you opened.',
  'My songs: a repertoire of your own, private, the same in every band.',
  'My pencil: write and draw on a song. Only you see your marks.',
  ...(SCORES_LIVE ? ['Digital scores: each player reads their own part of a MusicXML file.'] : []),
  'A setlist can have its own key for a song.',
  'In Live the leader taps Play: every screen counts in and follows the song. Hold Stop to end it for everyone.',
  'Playback is redrawn: the setlist, the song playing and the next one on one screen.',
  ...(SETLIST_HANDOFF_LIVE ? ['A setlist made with the free setlist maker on bandwith.fun can be brought into the band.'] : []),
  'What you change with no signal waits on your device and is sent when you’re back online.',
  'Money lists the clients who owe you and the musicians you owe. Quotes are sorted by whose turn it is.',
];
