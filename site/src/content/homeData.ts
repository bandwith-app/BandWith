/**
 * Home's words and facts, shared by the build (content/home.ts writes them
 * into the page) and the scripts (look3d/main.ts, home-more.ts change the
 * lines that react to a button). Light on purpose: the browser loads it.
 * Examples are in the New York area, in dollars and miles.
 */
// Demo year: 2027 (the wedding is next spring: Sat, May 15, 2027; the Saturdays below are 2027's).
import { FIGURES } from './pricing';
import { signupUrl } from './site';

/* hero: "Band with ___" */
/** [word, the sentence's first line, the rest, the button, where it goes, the eight pad faces] */
export type Word = [string, string, string, string, string, string[][]];
export const WORDS: Word[] = [
  ['a plan', 'The free app for gigging bands.', 'Book gigs, send quotes, plan rehearsals, share the setlist and pay the players, in one place for the bandleader and every musician.', 'Start free', signupUrl('site-hero'),
    [['Load-in', '4:30'], ['Songs', '18'], ['Lineup', '5 of 5'], ['Second set', 'September', 'Superstition', 'Valerie', '~My Girl', '~Sir Duke'], ['Quote', '$5,200'], ['Deposit', 'Paid'], ['Keys', 'Dre W.'], ['MAY', '15']]],
  ['a page', 'Soon: your band’s own page, made by the app.', 'Clients will see if you’re free and write to you. The message will land in your band’s chat.', 'See what’s coming', '#page',
    [['Songs', '18'], ['Clips', '3'], ['On stage', '5'], ['Your page', 'Velvet', 'Static', '~Soul,', '~Motown', '~and pop'], ['Travels', '50 mi'], ['May 29', 'Free'], ['Answers', '1 day'], ['', '@link']]],
  ['a sub', 'Someone can’t make it?', 'Soon you’ll see who’s free nearby. Players, bands and clients will find each other here, starting in New York.', 'See what’s coming', '#sub',
    [['Bass', 'Leo'], ['Drums', 'Nico'], ['Guitar', 'Tom'], ['Keys', 'Dre W.', 'Free', '~5 miles', '~away'], ['Vocals', 'Sara'], ['Nearby', '3 free'], ['Asked', 'Dre W.'], ['', '@keys']]],
  ['an agency', 'One roster, one calendar.', 'We’re designing it with people who book bands. Tell us about your roster and we’ll write to you.', 'Talk to us', '#agency',
    [['Velvet Static', 'Free'], ['Gold Street', 'Free'], ['Night Shift', 'Hold'], ['Who’s free?', 'Sat', 'May 15'], ['Late Trains', 'Busy'], ['Uptown', 'Free'], ['Harbor Trio', 'Free'], ['', '@grid']]],
];

/* one wedding, six questions: [when, who asks, the question, the answer] (the phone screens: look3d/app-ui.ts).
 * Every one is asked by a player in the band's own group chat, never by the client: the role says so (BetaBloom review 12-17). */
export const SIX: [string, string, string, string][] = [
  ['March', 'Nico', 'Are we free on May 15?', 'All five are. The date goes on hold while you send the quote.'],
  ['March', 'Sara', 'Did Grace confirm or not?', 'She said yes from a link. The deposit is in.'],
  ['April', 'Lena', 'I can’t make it. Who covers keys?', 'Dre is free and said yes. Dre gets this date, and nothing else.'],
  ['That week', 'Tom', 'Valerie in Eb or F?', 'Eb, Sara’s key. Same key and same order on every phone.'],
  ['Saturday', 'Leo', 'What time is load-in? Where do we park?', '4:30 PM at the service gate. Two spots for the van.'],
  ['Sunday', 'Nico', 'Has everyone been paid?', 'Everyone. Each player sees only their own fee.'],
];

/* the film: [second, chapter, tool page, the tool's name] */
/** Who plays what in Velvet Static (the same five as the band page and the sub pads). */
export const ROLE: Record<string, string> = { Nico: 'Drums', Sara: 'Vocals', Lena: 'Keys', Tom: 'Guitar', Leo: 'Bass' };

export const CHAPTERS: [number, string, string, string][] = [
  [17, 'Book the gig', 'quotes-contracts', 'Quotes & contracts'],
  [50, 'The band', 'people', 'People'],
  [74, 'Rehearse', 'rehearsals-polls', 'Rehearsals & polls'],
  [93, 'Songs', 'songs', 'Songs & setlists'],
  [130, 'Showtime', 'stage', 'Live'],
  [158, 'Payday', 'money', 'Fees & payouts'],
];
export const FILM_END = 176;
/** The film on YouTube (the same cut), for readers without JavaScript and for search engines. */
export const FILM_YT = '0qUmNSsRBAQ';
export const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/* the tools as pads: [tool page, the pad's name, icon], in the order of a band's week */
export const PADS: [string, string, string][] = [
  ['calendar-gigs', 'Calendar', 'cal'], ['quotes-contracts', 'Quotes', 'doc'], ['money', 'Money', 'cash'], ['rehearsals-polls', 'Rehearsals', 'poll'],
  ['stage', 'Live', 'play'], ['people', 'People', 'people'], ['chat', 'Chat', 'chat'], ['songs', 'Songs', 'note'],
  ['stage-plot-rider', 'Stage plot', 'pin'], ['privacy', 'Privacy', 'lock'], ['devices', 'Devices', 'phone'],
];
/** The Academy capture each pad opens. */
export const PAD_SHOT: Record<string, string> = {
  'calendar-gigs': 'calendar-month', 'quotes-contracts': 'quote-client-confirmation', money: 'money-overview', 'rehearsals-polls': 'shot-poll-card',
  people: 'people-band-members', chat: 'shot-event-chat', songs: 'music-setlist-editor', stage: 'live-v2-screen', 'stage-plot-rider': 'band-rider',
  privacy: 'my-money', devices: 'basics-home-admin',
};
export const allAbout = (pad: string) => `All about ${pad.toLowerCase()}`;
export type Tool = { s: string; n: string; l: string; d: string };

/* change it once: the three switches [what you do, the detail]; the booking is on at first */
export const SRC: [string, string][] = [['Book May 15', 'Grace’s wedding, Nyack'], ['Lena can’t make it', 'Keys needed on May 15'], ['Add “My Girl”', 'In C, 3 minutes']];
export const SRC_ON = [1, 0, 0];
/** Who finds out, as the switches stand. */
export const patchRows = (E: number[]): [string, string][] => [
  ['The band’s calendar, May 15', E[0] ? 'Gig, confirmed' : 'Possible gig'],
  ['Grace, the client', E[0] ? 'Your quote is confirmed' : 'Waiting for your answer'],
  ['Dre, who plays keys', E[1] ? (E[0] ? 'Can you play May 15?' : 'Can you keep May 15 free?') : 'Nothing. Dre isn’t needed'],
  ['The band’s phones', `${E[0] ? 'Load-in 4:30, ' : ''}${E[2] ? '19 songs' : '18 songs'}`],
  ['The gig’s setlist', E[2] ? '19, with “My Girl”' : '18'],
];

/* a page for the band */
export const PAGE_FEEDS = ['Your repertoire', 'Your calendar', 'Your lineup', 'Your chat'];
export const PAGE_SONGS = ['September', 'Superstition', 'Valerie', 'My Girl', 'Sir Duke'];
export const PAGE_MSG = 'Hi! We’re getting married on May 29. Can you play “Valerie” for our first dance?';

/* a sub: [tab, the sentence (lime words at odd places), pins: [name, line, x, y on the floor of pads]] */
export type Ask = [string, string[], [string, string, number, number][]];
export const ASK: Ask[] = [
  ['Find a player', ['We need a ', 'bass player', ' on ', 'Sat, May 15', ' near ', 'Jersey City'], [['Kim R.', 'Bass, 3 miles', -3, -1], ['Andre P.', 'Bass, 6 miles', 3, -3], ['Lou V.', 'Bass, 9 miles', 7, -1]]],
  ['Find a gig', ['I play ', 'sax', ' near ', 'Queens', ' and I’m looking for ', 'a gig'], [['The Night Shift', 'May 22, Astoria', -5, -2], ['Gold Street Social', 'June 5, Brooklyn', 5, -1]]],
  ['Find a band', ['We’re planning ', 'a wedding', ' in ', 'Nyack', ' on ', 'Sat, May 15'], [['Velvet Static', 'Soul and Motown', -5, -1], ['Gold Street Social', 'Soul and funk', 1, -3], ['The Night Shift', 'Soul and jazz', 7, -2]]],
];

/* an agency (design preview): ten Saturdays, eight bands; f free, b busy, h on hold */
export const SAT = ['Apr 24', 'May 1', 'May 8', 'May 15', 'May 22', 'May 29', 'Jun 5', 'Jun 12', 'Jun 19', 'Jun 26'];
export const BANDS = ['Velvet Static', 'Gold Street Social', 'The Night Shift', 'The Late Trains', 'Uptown Parade', 'Harbor Trio', 'Second Avenue', 'The Paper Kings'];
export const ST = ['bfffbfbbff', 'fbfhfbfbfb', 'bfbhfbhfbf', 'fbfbbfbfhb', 'bhffbbfbff', 'ffbfhfbfbf', 'fbhbfbffbh', 'bfbffhbfbf'];
export const AGENCY_DAY = 3;
export const freeOn = (d: number) => `${ST.filter((s) => s[d] === 'f').length} bands free on Sat, ${SAT[d]}`;

/* pricing: [name, card class, monthly, yearly, unit, what it gives]; the amounts come from content/pricing.ts */
export const PLANS_HOME: [string, string, string, string, string, string][] = [
  ['Free', 'li', FIGURES.free.price, FIGURES.free.price, 'for the whole band', 'Songs, setlists, rehearsals, Live, the whole band and its pay. One new client event a month.'],
  ['Pro', '', FIGURES.pro.month, FIGURES.pro.year, 'per band', 'Every client event, your logo on quotes and contracts, up to 3 admins.'],
  ['Bandleader', 'bo', FIGURES.bandleader.month, FIGURES.bandleader.year, `for up to ${FIGURES.bandleader.bands} bands`, 'Pro on all your bands, for the person who runs them.'],
];
/**
 * An amount as the page writes it ("$14.99", or "14,99 $" on /it/) → its characters as spans, so the switch
 * can roll them; the currency sign and the cents sit raised.
 */
export const priceSpans = (s: string) => {
  const m = /^(\D*?)(\d[\d.,]*?)(?:([.,])(\d{2}))?(\D*)$/.exec(s.trim());
  if (!m) return s;
  const [, pre, whole, sep, cents, post] = m;
  const sup = (x: string) => (x.trim() ? `<span><sup>${x.trim()}</sup></span>` : '');
  return sup(pre) + [...whole].map((c) => `<span>${c}</span>`).join('') + (cents ? sup(sep + cents) : '') + sup(post);
};
export const planUnit = (k: number, yearly: boolean) => (k ? `${yearly ? 'a year' : 'a month'}, ${PLANS_HOME[k][4]}` : PLANS_HOME[k][4]);
