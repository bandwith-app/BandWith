/**
 * Home's words and facts, shared by the build (content/home.ts writes them
 * into the page) and the scripts (look3d/main.ts, home-more.ts change the
 * lines that react to a button). Light on purpose: the browser loads it.
 * Examples are in the New York area, in dollars and miles.
 */
// Demo year: 2027 (the wedding is next spring: Sat, May 15, 2027).
import { FIGURES } from './pricing';

/** The words on the eight pads of the hero, "Band with a plan" (~ = a quieter line). */
export const HERO_FACES: string[][] = [['Load-in', '4:30'], ['Songs', '18'], ['Lineup', '5 of 5'], ['Second set', 'September', 'Superstition', 'Valerie', '~My Girl', '~Sir Duke'], ['Quote', '$5,200'], ['Deposit', 'Paid'], ['Keys', 'Dre W.'], ['MAY', '15']];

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

/** Who plays what in Velvet Static (the same five on every page). */
export const ROLE: Record<string, string> = { Nico: 'Drums', Sara: 'Vocals', Lena: 'Keys', Tom: 'Guitar', Leo: 'Bass' };

/* the tools as pads: [tool page, the pad's name, icon], in the order of a band's week */
export const PADS: [string, string, string][] = [
  ['calendar-gigs', 'Calendar', 'cal'], ['quotes-contracts', 'Quotes', 'doc'], ['money', 'Money', 'cash'], ['rehearsals-polls', 'Rehearsals', 'poll'],
  ['stage', 'Live', 'play'], ['people', 'People', 'people'], ['chat', 'Chat', 'chat'], ['songs', 'Songs', 'note'],
  ['stage-plot-rider', 'Stage plot', 'pin'], ['privacy', 'Privacy', 'lock'], ['devices', 'Devices', 'phone'],
];
/**
 * The screen each pad opens: the Academy's own recipe, taken in the app's light look into site/public/shots/pads
 * (site/tools/home-shots.sh).
 */
export const PAD_SHOT: Record<string, string> = {
  'calendar-gigs': 'calendar-month', 'quotes-contracts': 'quote-client-confirmation', money: 'money-overview', 'rehearsals-polls': 'shot-poll-card',
  people: 'people-band-members', chat: 'shot-event-chat', songs: 'music-setlist-editor', stage: 'live-v2-screen', 'stage-plot-rider': 'band-rider',
  privacy: 'my-money', devices: 'basics-home-admin',
};
export const padShot = (tool: string, device: string) => `/shots/pads/${PAD_SHOT[tool]}@${device}.webp`;
/** The color behind the top of its screen: Live is black, a quote has its own gray, a sheet dims what is behind it. */
export const PAD_TOP: Record<string, string> = { stage: '#000', 'quotes-contracts': '#858e9b', 'rehearsals-polls': '#5c5a59' };
export const PAD_LIGHT = '#e5e3df';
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
