/**
 * BandWith 2.0, said once: the version, the day it came out and what it brought.
 * The schema (softwareVersion, datePublished, featureList), llms.txt, the sitemap's dates and /whats-new/ all read this.
 * On the evening of the release: write the real day in V2.day if it isn't this one. Nothing else to change.
 * The site goes out with the web app, before the stores have 2.0: until then every page says where 2.0 already is, and
 * that a phone gets it as an update. Those words stay true afterwards too, so the switches below can wait.
 */
import { SCORES_LIVE, SETLIST_HANDOFF_LIVE } from './site';

export const V2 = { version: '2.0.0', day: '2026-12-27' };

/**
 * Does the store give 2.0 to who installs today? Turn each one on when its page says 2.0, then publish the site again.
 * With both on, "it arrives as an update" becomes "in the App Store, on Google Play and on the web", the strip under the
 * titles goes away and the schema gives the mobile app its version (test/release.test.ts reads every state).
 */
export type StoreHas = { ios: boolean; android: boolean };
export const STORE_HAS_V2: StoreHas = { ios: false, android: false };
export const inBothStores = (has: StoreHas = STORE_HAS_V2) => has.ios && has.android;

/** Where 2.0 is, in one breath. */
export const whereV2 = (has: StoreHas = STORE_HAS_V2): string =>
  inBothStores(has) ? 'BandWith 2.0 is out in the App Store, on Google Play and on the web.'
    : has.ios ? 'BandWith 2.0 is out on the web and in the App Store. On Android it arrives as an update from Google Play.'
      : has.android ? 'BandWith 2.0 is out on the web and on Google Play. On Apple phones and tablets it arrives as an update from the App Store.'
        : 'BandWith 2.0 is out on the web. On a phone or a tablet it arrives as an update from the App Store or Google Play.';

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
  'Stage manager for the songs’ audio', 'Setlists that open with no signal', 'Quotes the client accepts from a link', 'Contracts, numbered invoices and receipts',
  'Fees, payouts and expenses', 'Subs who answer with no account', 'Stage plot and tech rider', 'Shared gear and kits', 'Band chat and gig chats', 'Privacy by role',
];

/** What the app does wherever you get it: all of it once both stores have 2.0. */
export const featuresEverywhere = (has: StoreHas = STORE_HAS_V2) => (inBothStores(has) ? V2_FEATURES : V2_FEATURES.filter((x) => !NEW_IN_V2.includes(x)));

/** What 2.0 changed, one line each (llms.txt). */
export const v2News = (): string[] => [
  'Home starts with what waits for you, then your next date with its times, place and lineup.',
  'A gig is one page: times, setlist, lineup, gear, rider and money.',
  'On a computer, or a tablet held sideways, the list stays beside what you opened.',
  'My songs: a repertoire of your own, private, the same in every band.',
  'My pencil: write and draw on a song. Only you see it.',
  ...(SCORES_LIVE ? ['Digital scores: each player reads their own part of a MusicXML file.'] : []),
  'A setlist can have its own key for a song.',
  'In Live the leader taps Play: every screen counts in and follows the song. Hold Stop to end it for everyone.',
  'The stage manager is redrawn: the setlist, the song playing and the next one on one screen.',
  ...(SETLIST_HANDOFF_LIVE ? ['A setlist made with the free setlist maker on bandwith.fun can be brought into the band.'] : []),
  'What you change with no signal waits on your device and is sent when you’re back online.',
  'Money lists the clients who owe you and the musicians you owe. Quotes are sorted by whose turn it is.',
];
