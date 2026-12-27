/**
 * /whats-new/: BandWith 2.0, what changed and where to read more. The version, the day and the switches come from
 * content/release.ts and content/site.ts: nothing here is one step ahead of the app (test/search-words.test.ts).
 * The pictures are the home's (public/shots/app): a new set of those is a new set here.
 */
import { V2 } from '../release';
import { SCORES_LIVE, SETLIST_HANDOFF_LIVE } from '../site';
import { esc, hero, nextPage, questions, sheet } from './parts';
import { more } from './templateParts';

/** The top part of one of the app's pictures: [top, bottom] as fractions of the screen. */
const [W, H] = [780, 1696];
const shot = (name: string, [t, b]: [number, number], alt: string) =>
  `<div class="crop" style="aspect-ratio:${W}/${Math.round((b - t) * H)};background:#101010"><div style="width:100%;left:0;top:${(-t / (b - t) * 100).toFixed(2)}%"><img src="/shots/app/${name}.en.webp" alt="${esc(alt)}" width="${W}" height="${H}" loading="lazy" decoding="async"></div></div>`;

type Big = [title: string, text: string, shot: string, part: [number, number], alt: string, href: string, link: string];
const BIG: Big[] = [
  ['Home starts with what waits for you', 'An answer to give, a payment to confirm, a quote to chase. Then your next date, with its times, its place and who’s coming.',
    'home', [0, 0.62], 'The app’s new Home: what waits for you, then the next gig with its times and address', '/app/', 'See the whole app'],
  ['A gig is one page', 'Times, setlist, lineup, gear, rider and money, with what’s still open before the show.',
    'gig', [0, 0.62], 'A gig in the app: the date, the venue, the times, the setlist and the lineup', '/features/calendar-gigs/', 'Calendar and gigs'],
  ['Open a song and play', 'The words, the chart or the score, at your size and in your key. Tap Play: it counts you in, and the page follows the song.',
    'song', [0, 0.62], 'A song in the app with its lyrics and chords, in the player’s own key', '/features/songs/', 'Songs and setlists'],
  ['Live has four clear buttons', 'Prev, Play, Stop and Next. The leader taps Play and every screen counts in. Hold Stop to end the song for everyone.',
    'live', [0, 0.62], 'Live in the app: the line being sung is lit, the next song is named at the top', '/features/stage/', 'How Live works'],
  ['Money says who owes whom', 'The clients who still have to pay you, and the musicians you still have to pay. Each musician sees only their own.',
    'money', [0, 0.62], 'The money of a gig in the app: the client has paid, three of five players have received their pay', '/features/money/', 'Fees and payouts'],
  ['Quotes, by whose turn it is', 'Yours or the client’s, each with its next step. The client answers from a link, with no account.',
    'quote', [0, 0.62], 'An accepted quote in the app, with the deposit received', '/features/quotes-contracts/', 'Quotes and contracts'],
];
const big = `<ol class="gj">${BIG.map(([t, x, s, part, alt, href, link]) =>
  `<li><div class="gj-t"><h3>${esc(t)}</h3><p>${esc(x)}</p><a class="allq" href="${href}">${esc(link)}<i data-i="right"></i></a></div>${shot(s, part, alt)}</li>`).join('')}</ol>`;

const tiles = (list: [string, string][]) => `<ul class="gn">${list.map(([t, x]) => `<li><i data-i="ck"></i><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ul>`;
const SONGS = (scores: boolean, handoff: boolean): [string, string][] => [
  ['My songs', 'A repertoire of your own. Only you see it, it stays the same when you switch band, and you can suggest a song to a band when it’s ready.'],
  ['My pencil', 'Write on a song, circle a bar, mark a breath. Only you see it.'],
  ['A key for one setlist', 'Tonight’s singer needs it lower? Change the key in that setlist only, and see how many semitones it moved.'],
  ...(scores ? [['A part for each player', 'Add a MusicXML score. Each player reads their own part, and in Live it can follow the song.'] as [string, string]] : []),
  ['PDFs and photos as the score', 'Keep the pages on the song, in the order you choose, and write on them.'],
  ['Stage manager, redrawn', 'The setlist, the song that’s playing and the next one on one screen. You can open another song while the band plays.'],
  ['Quiet while you play', 'BandWith’s own notifications wait while Live is on the screen, and the screen stays on.'],
  ...(handoff ? [['Bring a setlist from this site', 'Made one with the free setlist maker? It goes straight into your band.'] as [string, string]] : []),
];
const SIGNAL = `<div class="gtx"><p class="big">Gigs, songs, setlists and the pages you’ve already seen still open.</p><p>What you change waits on your device and is sent when you’re back online. If something can’t be saved, you decide what to keep. Before you leave home, Offline & live tells you if your next 7 days are ready. Payments, invites and sending quotes or contracts still need internet.</p></div>`;

const QA: [string, string][] = [
  ['What is new in BandWith 2.0?', 'BandWith 2.0 redraws the whole app around the next thing to do. Home starts with what waits for you, a gig is one page, songs open ready to play, Live has four clear buttons and Money says who owes whom. Gigs and setlists also open with no signal. It’s free to use on phones, tablets and computers.'],
  ['How do I update to BandWith 2.0?', 'On a phone or a tablet the update comes from the App Store or Google Play, like any other app: open the store and tap Update if it hasn’t arrived by itself. In a browser there’s nothing to do. Your bands, gigs, songs and account stay as they were, and nobody has to sign up again.'],
  ['Does 2.0 cost anything?', 'No. The update is free and the Free plan keeps every tool. Pro and Bandleader, for bands that work with clients every month, start on January 1, 2027: <a href="/pricing/">the plans are here</a>.'],
  ['Which languages is it in?', 'The app and its guide, the Academy, are in English, Italian, Spanish, French, German and Portuguese.'],
];

export const whatsNew = (scores: boolean = SCORES_LIVE, handoff: boolean = SETLIST_HANDOFF_LIVE) => hero({
  lines: ['What’s new in', 'BandWith 2.0'],
  lead: 'The whole app is redrawn, with the next thing to do in plain sight. It’s out in the App Store, on Google Play and on the web.',
  to: ['#big', 'See what changed'],
}) +
  sheet('b', 'big', 'The big changes', `<span>Out on</span> <time datetime="${V2.day}" data-day data-i18n-skip>${V2.day}</time>`, big) +
  sheet('k', 'songs', 'Songs, setlists and the stage', '', tiles(SONGS(scores, handoff))) +
  sheet('l', 'signal', 'It works with no signal', '', SIGNAL.replace('&', '&amp;')) +
  sheet('b', 'more', 'On a bigger screen', '', `<div class="gtx"><p class="big">On a tablet or a computer the list stays beside what you opened: songs, members, contracts, gear.</p><p>${more('/features/devices/', 'Phone, tablet and computer')} ${more('/get/', 'Get the app')}</p></div>`) +
  questions(QA) +
  nextPage('/app/', 'The whole app', 'Every tool, one by one, with real screens.');
