/**
 * What each band app says about itself, read on its own site on CHECKED. Prices
 * we couldn't read there are left out. Sources and quotes: the notes next to the
 * Google plan (BandWith-strategy/2026-12-23-google-visibility/fonti-confronto.md).
 * Read the pages again before changing a line, and move CHECKED.
 */
import { LIMITS } from '../limits';
import { FIGURES as F, PAID_SOON } from '../pricing';
import { byIos } from '../store';

export const CHECKED = 'December 26, 2026';

/** `prices`: the page its price is on. `says`: its own page about what it leaves out. */
export type App = { name: string; url?: string; prices?: string; says?: string; best: string; price: string; free: string; runs: string; good: string; limit: string; ours?: boolean };

const mine: App = {
  name: 'BandWith', ours: true, best: 'Gigging bands that quote clients, plan dates and track what each player is owed',
  price: `$0, or Pro at ${F.pro.month} a month per band from January 1, 2027`, free: `Yes: every tool, no limit on members. ${PAID_SOON.button}: ${LIMITS.free.clientEvents} new client event a month, ${LIMITS.free.admins} admin, ${LIMITS.free.storage} per band`,
  runs: byIos('Android, web. Apple app on its way', 'Apple, Android, web'),
  good: 'The quote, the lineup, the setlist and the pay belong to the same gig. Clients and subs answer from a link, and members see only their own fee.',
  limit: 'It’s new, out in 2026. No MIDI, no lights, no click to hear while you play, no online payments and no e-signature.',
};

/** Alphabetical, ours included. */
export const APPS: App[] = [
  { name: 'Back On Stage', url: 'https://backonstageapp.com/', prices: 'https://backonstageapp.com/#pricing', best: 'Wedding and event bands run as a company', price: 'From $19 a month, billed yearly', free: 'No. 30-day trial', runs: 'Web',
    good: 'The whole sale in one place: lead forms, contracts with e-signature, invoices and online payments. Musicians and crew use it free.', limit: 'No free plan. It’s made for weddings and events.' },
  { name: 'BandCalendar', url: 'https://bandcalendar.app/', prices: 'https://bandcalendar.app/pricing', best: 'Small bands that want quotes and contracts in the browser', price: 'Free, then from EUR 5.90 a month', free: 'Yes: 18 events a year, two team members', runs: 'Web',
    good: 'Dates, quotes, contracts, lineups and even the van, in English and Italian.', limit: 'You add it to the home screen: it isn’t in the app stores. Fees and song sharing need a paid plan.' },
  { name: 'Band Central', url: 'https://bandcentral.com/', prices: 'https://bandcentral.com/home/pricing', says: 'https://www.bandcentral.com/band-management-app', best: 'Bands that only need shared songs and setlists', price: '$14.99 to $99.99 a year, by band size', free: 'Yes: one member, 50 songs, five setlists', runs: 'Apple, Android, web',
    good: 'One shared library of songs, charts and sets, for little money. Every member can have their own lyrics.', limit: 'It says so itself: no shared calendar, no polls, no payments.' },
  { name: 'BandHelper', url: 'https://www.bandhelper.com/', prices: 'https://www.bandhelper.com/main/pricing.html', best: 'Bands with a serious stage rig', price: 'From $2.25 a month alone, $4 to $8 for two to five people', free: 'No. 30-day trial with everything in it', runs: 'Apple, Android, web, Mac',
    good: 'Very complete stage tools: MIDI, lights, backing tracks, automation and layouts you design. Around since 2013, with a low price.', limit: 'All those options take time to set up. Scheduling starts with the Plus plan, finances with Pro.' },
  { name: 'Bandloop', url: 'https://bandloop.net/', prices: 'https://www.bandloop.net/vs/bandmgt', says: 'https://www.bandloop.net/best-band-management-apps', best: 'Bands that pitch venues and need a press kit', price: 'Free, then $7 a month per band', free: 'Yes: the whole band, four setlists', runs: 'Apple, Android, web',
    good: 'Songs, setlists and a teleprompter, plus booking pitches, a press kit and a public calendar of your gigs.', limit: 'No contracts, invoices or client records, as its own site says. Splitting the pay needs Pro.' },
  { name: 'BandMGT', url: 'https://bandmgt.com/', prices: 'https://bandmgt.com/pricing', best: 'Bands of four that want a lot for free', price: 'Free, then $8 a month per band', free: 'Yes: up to four members', runs: 'Apple, Android, web',
    good: 'Calendar, availability, tasks, songs and setlists on the free plan, with songs brought in from Spotify.', limit: 'Pro stops at eight members and ten subs. Finances and the deeper venue tools are in Pro.' },
  { name: 'Band Mule', url: 'https://bandmule.com/', best: 'Musicians who play in several bands', price: 'A monthly subscription. Its site doesn’t show the price', free: 'No. The first 30 days are free', runs: 'Apple, Android, web',
    good: 'A shared calendar, chat, setlists and a simple website. Only the owner pays, and that covers all their bands.', limit: 'Its public site doesn’t say what you’ll pay after the first month.' },
  { name: 'Band Pencil', url: 'https://bandpencil.com/', prices: 'https://bandpencil.com/pricing', best: 'Agencies and bands with many bookings', price: 'From $24 a month, billed yearly', free: 'No. 14-day trial', runs: 'Web',
    good: 'Unlimited bookings, performers and clients, with quotes, contracts, invoices and online payments. Performers get a free portal.', limit: 'It’s built around the booking office. The first plan has one admin.' },
  { name: 'BandRoadie', url: 'https://bandroadie.com/', prices: 'https://bandroadie.com/pro', best: 'Bands that want dates and setlists for free', price: 'Free. Pro at $25 a year isn’t on sale yet', free: 'Yes: unlimited gigs and songs, five setlists', runs: 'Apple, Android, web',
    good: 'A clean calendar, days off, lyrics on stage and offline reading, with no ads.', limit: 'Who’s-in answers, finances and stage plots wait for Pro.' },
  mine,
];
