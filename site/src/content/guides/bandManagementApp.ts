/** /band-management-app/: what the thing is, the six jobs it does, one week with it, what BandWith leaves to others. */
import { FIGURES as F } from '../pricing';
import { byIos } from '../store';
import { bySlug } from '../features';
import { esc, hero, nextPage, questions, screen, sheet } from './parts';

type Job = [title: string, text: string, slug: string, shot: string, part: [number, number], alt: string];
const JOBS: Job[] = [
  ['Keep one calendar', 'Gigs, rehearsals and quotes sit on the same calendar. Each player marks the days they can’t make, so you know who’s free before you answer a client. It also feeds Apple, Google or Outlook calendars.',
    'calendar-gigs', 'calendar-month', [0.105, 0.775], 'A band’s week in BandWith, with the dates coming up: a gig, a rehearsal and a personal day in different colors'],
  ['Get everyone in the room', 'Send a poll with a few dates. See who can make each one and lock in the best. The rehearsal lands on everyone’s calendar, with the songs to practice and the room’s cost split between you.',
    'rehearsals-polls', 'shot-poll-card', [0.14, 0.72], 'A rehearsal poll in BandWith: three dates, who can make each one, and a button to lock one in'],
  ['Play from the same songs', 'Lyrics, chords, keys and tempos live in one repertoire. Drag songs into sets and see how long each set runs. On stage, Live keeps every phone on the song you’re playing.',
    'songs', 'music-setlist-editor', [0.155, 0.755], 'A setlist in BandWith: the second set, with six songs and its length in minutes'],
  ['Cover a missing player', 'Someone can’t make it? Ask a sub from your own list. They answer from a link, with no app to install. The street address shows up only after they say yes.',
    'people', 'people-find-deputy', [0.32, 0.88], 'Find a sub in BandWith: the fee offered and the first players to ask'],
  ['Pay everyone what you agreed', 'Write down what each player gets. Mark a member’s pay as sent, and they confirm it arrived. Members see their own fee and nobody else’s.',
    'money', 'payouts-fee-sheet', [0.226, 0.8], 'A gig’s payouts in BandWith: each player, their fee, and who has been paid'],
  ['Look professional to the client', 'Send the quote as a link. The client reads it, asks a question, says yes or no, with no account to create. The contract, the balance and the receipt start from the same quote.',
    'quotes-contracts', 'quote-client-confirmation', [0.009, 0.73], 'A quote in BandWith: under discussion, with the client’s question and when they opened it'],
];
const jobs = `<ol class="gj">${JOBS.map(([t, x, slug, shot, part, alt]) =>
  `<li><div class="gj-t"><h3>${t}</h3><p>${x}</p><a class="allq" href="/features/${slug}/">${esc(bySlug(slug)!.name)}<i data-i="right"></i></a></div>${screen(shot, part, alt)}</li>`).join('')}</ol>`;

const WEEK: [string, string][] = [
  ['Monday', 'Emma Parker writes about a wedding in Rhinebeck. Leo checks who’s free and sends her a quote from the subway.'],
  ['Tuesday', 'Emma asks if the band can learn her first dance. Leo answers right on the quote. She says yes.'],
  ['Wednesday', 'Three dates go out for the next rehearsal. By dinner all five have voted, and Friday wins.'],
  ['Thursday', 'Everyone practices at home. The app lists the six songs Leo picked, each with its key and tempo.'],
  ['Friday', 'Two hours in a room in Gowanus. It costs $80, so it’s $16 each, already split.'],
  ['Saturday', 'Lena wakes up with a fever. Ivo gets the request by link and says yes to the keys before lunch. That night, at Aurora Rooftop in Brooklyn, Live keeps the band on the same song.'],
  ['Sunday', 'The client has paid. Leo pays Ivo, then marks the members’ payouts as sent. Each of them confirms when the money is in.'],
];
const week = `<ol class="gw">${WEEK.map(([d, x]) => `<li><h3>${d}</h3><p>${x}</p></li>`).join('')}</ol>`;

const NOT: [string, string][] = [
  ['It doesn’t move your money', 'Clients pay you directly: bank transfer, your own Stripe link or cash. BandWith keeps the record and takes no cut.'],
  ['It doesn’t run your stage rig', 'No MIDI and no lights. One device can play your backing tracks into the mixer. With Pro, the click goes on the right and the track on the left.'],
  ['It isn’t an e-signature service', 'The contract is a PDF with two signature lines. You mark it as signed once it is.'],
  ['It doesn’t find you gigs', 'It helps you answer fast and look sharp when someone asks. The asking is still up to them.'],
];
const not = `<ul class="gn">${NOT.map(([t, x]) => `<li><i data-i="x"></i><h3>${t}</h3><p>${x}</p></li>`).join('')}</ul><p class="gmore">Need one of these? <a href="/compare/">Ten band apps compared</a> says who does it well.</p>`;

const price = `<div class="gp">
  <article><h3>Free</h3><p class="gp-n">$0</p><p>Everything you need to play, for the whole band, with no time limit. One new client event a month.</p></article>
  <article><h3>Pro</h3><p class="gp-n">${F.pro.month}</p><p>A month per band, or ${F.pro.year} a year. Unlimited client events, up to three admins, and the click apart from the backing track.</p></article>
  <article><h3>Bandleader</h3><p class="gp-n">${F.bandleader.month}</p><p>A month, or ${F.bandleader.year} a year. Pro on up to five bands you run.</p></article>
</div><p class="gmore">Members and subs never pay. <a href="/pricing/">Every plan, side by side</a></p>
<div class="gd"><h3>Phone, tablet or computer</h3>${byIos(
  'On Android, BandWith is on Google Play. Everywhere else, Apple phones and tablets included, it runs in the browser with the same account. The Apple app is on its way to the App Store.',
  'BandWith is on Google Play for Android and in the App Store for Apple phones and tablets. The same account also works in any web browser.', 'p')}<a class="btn k" href="/get/"><span>Get the app</span><i data-i="up"></i></a></div>`;

const QA: [string, string][] = [
  ['What’s the best app to manage a band?', 'The one that fixes your worst week. If that’s dates, clients and pay, a band management app such as BandWith keeps gigs, rehearsals, setlists, quotes and fees in one place, and is free to start. If it’s MIDI and lights, look at BandHelper. If it’s only setlists, a songbook app is enough.'],
  ['Is there a free band management app?', 'Yes. BandWith’s Free plan costs nothing, has everything you need to play and doesn’t expire. The limit is one new client event a month. BandRoadie, BandMGT, Bandloop and BandCalendar have free plans too, each with its own limits: they’re side by side in <a href="/compare/">our comparison</a>.'],
  ['Does everyone in the band need an account?', 'Members do, so each one sees their own gigs and their own fee. Subs and clients don’t: they answer from a link in the browser.'],
  ['Can I run more than one band?', 'Yes. One account holds all your bands, and each keeps its own songs, people and money. On the Free plan you can be the admin of two.'],
  ['Does it work where there’s no signal?', 'In the phone apps, say yes once and the setlists of your next 7 days download by themselves, lyrics included. In the browser, a gig you’ve already opened stays readable offline.'],
];

export const bandManagementApp = () => hero({
  lines: ['Your band', 'management', 'app.'],
  lead: 'One shared place for dates, rehearsals, songs, subs, clients and pay. BandWith is made for bands that play out, and it’s free to start.',
  to: ['#jobs', 'What it does'],
}) +
  sheet('b', 'what', 'What is a band management app?', '',
    `<div class="gtx"><p class="big">It’s one shared place for everything a band has to agree on: when you play, what you play, who’s on stage and who gets paid.</p><p>Most bands start with a group chat, a spreadsheet and a folder of PDFs. That works until a date changes and only half the band sees the message. A band management app keeps one version of the plan, and everyone looks at the same one.</p><p><a class="allq" href="/whats-new/">What’s new in BandWith 2.0<i data-i="right"></i></a></p></div>`) +
  sheet('c', 'jobs', 'Six jobs, one app', 'These are real screens from BandWith.', jobs) +
  sheet('l', 'week', 'One week, five players', 'Velvet Static is a made-up New York band. You’ll know the week.', week) +
  sheet('k', 'not', 'What BandWith doesn’t do', 'Better to know now than after the first gig.', not) +
  sheet('b', 'price', 'What it costs', 'The Free plan stays free. Paid plans from January 1, 2027.', price) +
  questions(QA) +
  nextPage('/compare/', 'Compare apps', 'Ten band apps, what each is good at and what it costs.');
