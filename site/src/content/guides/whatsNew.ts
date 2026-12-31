/**
 * /whats-new/: BandWith 2.2, then 2.1 and 2.0, what changed and where to read more. The versions, the days and the switches come from
 * content/release.ts and content/site.ts: nothing here is one step ahead of the app (test/search-words.test.ts).
 * The pictures are the home's (public/shots/app): a new set of those is a new set here.
 */
import { STORE_HAS_V22, V2, V21, V22, updateV2, whereV22 } from '../release';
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
    'gig', [0.14, 0.98], 'A gig in the app: the date, the venue, the times, the setlist and the lineup', '/features/calendar-gigs/', 'Calendar and gigs'],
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
  ['My pencil', 'Write on a song, circle a bar, mark a breath. Only you see your marks.'],
  ['A key for one setlist', 'Tonight’s singer needs it lower? Change the key in that setlist only, and see how many semitones it moved.'],
  ...(scores ? [['A part for each player', 'Add a MusicXML score. Each player reads their own part, and in Live it can follow the song.'] as [string, string]] : []),
  ['PDFs and photos as the score', 'Keep the pages on the song, in the order you choose, and write on them.'],
  ['Playback, redrawn', 'The setlist, the song that’s playing and the next one on one screen. You can open another song while the band plays.'],
  ['Quiet while you play', 'BandWith’s own notifications wait while you play. Allow it once on Android, or make a Focus on Apple phones and tablets, and calls wait too.'],
  ...(handoff ? [['Bring a setlist from this site', 'Made one with the free setlist maker? It goes straight into your band.'] as [string, string]] : []),
];
const LATEST: [string, string][] = [
  ['The Band page', 'The last tab has the whole band in one place: songs, to-dos, riders, gear, members and files, each with a line that says how it stands. Your profile and settings are beside it.'],
  ['The list stays beside the page', 'On a computer, or a tablet held sideways, the Band page and Money keep the list on the left and open what you tap on the right.'],
  ['Ask to practice', 'An admin asks the whole band, or only some, to work on a song, and sees who has practiced it. A member keeps a song for themselves or suggests it to the band.'],
  ['Marks for the whole band', 'With My pencil an admin can write on a song for everyone, in blue. What you write for yourself is still only yours.'],
  ['Sets with a name, and spares', 'Call a set Dinner or Dancing. Keep a few spares ready: they’re not in the count or the time, and the setlist stops before them.'],
  ['A lock for the music stand', 'After a minute with no touch, Live, the setlist and the repertoire stay open. The rest asks for the code, the face or the fingerprint of your phone or tablet. A computer doesn’t lock.'],
  ['One link for the whole band', 'An admin shares it in the band’s chat, people ask to join, and an admin lets them in. It works for 30 days, and you can turn it off or make a new one. A new admin is still invited by email.'],
  ['No song changed by mistake', 'While a song plays in Live, you hold Next or Prev to change it. When a song is over, the screen says so.'],
  ['The beat light, one tap away', 'A member has it in the bar at the bottom of Live, on a song with a tempo. It lights only their own screen.'],
  ['When to leave, for admins too', 'An admin who plays the gig now sees how far it is and when to leave.'],
  ['A new song from anywhere', 'Start it from + or from Home. When you edit a song, it opens on the part you used last.'],
  ['Enter sends', 'With a keyboard connected to a phone or a tablet, Enter sends the chat message and Shift+Enter starts a new line.'],
];
const IN_21: [string, string][] = [
  ['One date you can’t make', 'You can say no to one date of a weekly rehearsal and stay in for the others.'],
  ['Words that follow the track', 'An admin adds a backing track to a song and can make the words follow it. Once an admin has said which key the file is in, the track changes key with the song.'],
  ['The click, apart', 'With Pro, an admin can have the click on one side, apart from the track. The track as it is stays free.'],
  ['Count-in: 1 2 3 4', 'The count is now 1 2 3 4. You come in after 4.'],
  ['A stage plot you can draw', 'An admin puts everyone where they stand, or lets the app suggest the places.'],
  ['The input list writes itself', 'Each musician answers “How do you plug in?” and the channels follow.'],
  ['One band rider', 'An admin keeps the usual stage and shares it. A new gig asks for a rider and a contract by its kind.'],
  ['How far, and when to leave', 'A member who says yes to a gig sees the distance, the time by car without traffic and when to leave. Doors and curfew show for everyone when it has them.'],
  ['Who’s free', 'On the Calendar, with the month: who can play on which day.'],
];
const outOn = (day: string) => `<span>Out on</span> <time datetime="${day}" data-day data-i18n-skip>${day}</time>`;
const SIGNAL = `<div class="gtx"><p class="big">Gigs, songs, setlists and the pages you’ve already seen still open.</p><p>What you change waits on your device and is sent when you’re back online. If something can’t be saved, you decide what to keep. Before you leave home, Offline & sync tells you if your next 7 days are ready. Payments, invites and sending quotes or contracts still need internet.</p></div>`;

const qa = (): [string, string][] => [
  ['What is new in BandWith 2.2?', 'BandWith 2.2 has a new Band page, with the whole band in one place. Admins ask for songs to practice, write on a song for everyone and invite the band with one link. Sets have names. On phones and tablets, Live left untouched locks everything but the music. The update is free.'],
  ['How do I update to BandWith 2.2?', updateV2(STORE_HAS_V22)],
  ['What is new in BandWith 2.1?', 'BandWith 2.1 counts in 1 2 3 4 and opens the Calendar on the month with who’s free. A member who says yes to a gig sees their part, fee and when to leave. An admin can add a backing track the words follow, draw a stage plot and share one band rider. The update is free.'],
  ['Does the update cost anything?', 'No. The update is free, on every plan. Pro and Bandleader, for bands that work with clients or want the click apart from the backing track, start on January 1, 2027: <a href="/pricing/">the plans are here</a>.'],
  ['What is new in BandWith 2.0?', 'BandWith 2.0 redraws the whole app around the next thing to do. Home starts with what waits for you, a gig is one page, songs open ready to play, Live has four clear buttons and Money says who owes whom. Gigs and setlists also open with no signal. The update is free.'],
  ['Which languages is it in?', 'The app and its guide, the Academy, are in English, Italian, Spanish, French, German and Portuguese.'],
];

export const whatsNew = (scores: boolean = SCORES_LIVE, handoff: boolean = SETLIST_HANDOFF_LIVE) => hero({
  lines: ['What’s new in', 'BandWith 2.2'],
  lead: `One page for the band, songs to practice, a lock for the music stand. ${whereV22()}`,
  to: ['#latest', 'See what changed'],
}) +
  sheet('k', 'latest', 'New in 2.2', outOn(V22.day), tiles(LATEST)) +
  sheet('k', 'in-2-1', 'New in 2.1', outOn(V21.day), tiles(IN_21)) +
  sheet('b', 'big', 'The big changes in 2.0', outOn(V2.day), big) +
  sheet('k', 'songs', 'Songs, setlists and the stage', '', tiles(SONGS(scores, handoff))) +
  sheet('l', 'signal', 'It works with no signal', '', SIGNAL.replace('&', '&amp;')) +
  sheet('b', 'more', 'On a bigger screen', '', `<div class="gtx"><p class="big">On a computer, or a tablet held sideways, the list stays beside what you opened: songs, members, contracts, gear.</p><p>${more('/features/devices/', 'Phone, tablet and computer')} ${more('/get/', 'Get the app')}</p></div>`) +
  questions(qa()) +
  nextPage('/app/', 'The whole app', 'Every tool, one by one, with real screens.');
