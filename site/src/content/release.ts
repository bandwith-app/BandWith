/**
 * BandWith 2.0, said once: the version, the day it came out and what it brought.
 * The schema (softwareVersion, datePublished, featureList), llms.txt, the sitemap's dates and /whats-new/ all read this.
 * On the evening of the release: write the real day in V2.day if it isn't this one. Nothing else to change.
 */
import { SCORES_LIVE, SETLIST_HANDOFF_LIVE } from './site';

export const V2 = { version: '2.0.0', day: '2026-12-28' };

/** The app's name in the two stores. */
export const STORE_NAME = 'BandWith: Band Manager';

/** A day as each language writes it: "December 28, 2026", "28 dicembre 2026", "28 de diciembre de 2026". */
export const dayIn = (day: string, lang: 'en' | 'it' | 'es') =>
  new Intl.DateTimeFormat({ en: 'en-US', it: 'it-IT', es: 'es-ES' }[lang], { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));

/** Schema.org featureList: what 2.0 does, in the words of the pages. Only what everybody has today (test/search-words.test.ts). */
export const V2_FEATURES: string[] = [
  'Band calendar and gig pages', 'Rehearsal polls and scheduling', 'Setlists with a key for each song', 'Lyrics, chords and chord charts',
  'Sheet music from PDFs and photos', ...(SCORES_LIVE ? ['Digital scores with a part for each player'] : []),
  'My songs: your own private versions', 'Private notes and drawings on a song', 'Live: every phone on the same song',
  'Stage manager for the songs’ audio', 'Setlists that open with no signal', 'Quotes the client accepts from a link', 'Contracts, numbered invoices and receipts',
  'Fees, payouts and expenses', 'Subs who answer with no account', 'Stage plot and tech rider', 'Shared gear and kits', 'Band chat and gig chats', 'Privacy by role',
];

/** What 2.0 changed, one line each (llms.txt). */
export const v2News = (): string[] => [
  'Home starts with what waits for you, then your next date with its times, place and lineup.',
  'A gig is one page: times, setlist, lineup, gear, rider and money.',
  'On a tablet or a computer the list stays beside what you opened.',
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
