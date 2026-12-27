/** /compare/bandhelper/: BandWith and BandHelper line by line. BandHelper's facts: its own site, the pages linked next to READ_ON. */
import { FIGURES as F } from '../pricing';
import { byIos } from '../store';
import { hero, nextPage, questions, sheet, table } from './parts';

/** The day BandHelper's pages were read, and where: the prices, the features (the 15 other devices), the trial. */
const READ_ON = 'December 26, 2026';
const SITE = 'https://www.bandhelper.com/main';
const src = (page: string, name: string) => `<a href="${SITE}/${page}.html" rel="noopener">${name}</a>`;

const ROWS: [string, string, string][] = [
  ['Free plan', 'Yes, with no time limit', 'No. A 30-day trial with everything in it'],
  ['Price for a band of five', `$0, or Pro at ${F.pro.month} a month (${F.pro.year} a year) from January 1, 2027`, '$4, $6 or $8 a month ($40, $60 or $80 a year)'],
  ['Songs, lyrics, setlists', 'Yes, on the Free plan', 'Yes, on every plan'],
  ['Same song on every phone', 'Yes, over the internet, or Bluetooth in the phone app', 'Yes, on up to 15 other devices'],
  ['MIDI and lights', 'No', 'Yes, with automation'],
  ['Backing tracks', 'One device plays the songs’ audio into the mixer', 'Yes'],
  ['A click you can hear', 'Only in the count-in', 'Yes'],
  ['Stage layouts you design', 'No', 'Yes'],
  ['Dates and availability', 'Yes, with polls to pick a date', 'Yes, from Plus, with email and text reminders'],
  ['Quote the client accepts from a link', 'Yes', 'Not on its list of features'],
  ['Contracts', 'A PDF made from the quote', 'You can share your own as documents'],
  ['Invoices', 'Yes', 'Yes, on Pro'],
  ['Sharing out the pay', 'Each player’s fee. Members confirm the money arrived', 'A pay-share calculator and a settling-up report, on Pro'],
  ['Subs', 'They answer from a link, no account. After a yes they see the gig’s setlist', 'They can get the charts and recordings for a gig'],
  ['Runs on', byIos('Android, web. Apple app on its way', 'Apple, Android, web'), 'Apple, Android, web, Mac'],
  ['Out since', '2026', '2013'],
];

const list = (items: string[]) => `<ul class="gy">${items.map((x) => `<li><i data-i="check"></i><span>${x}</span></li>`).join('')}</ul>`;

const STEPS: [string, string][] = [
  ['Put your list in a spreadsheet', 'Use one row per song and a first row with the column names: title, artist, key, bpm, duration. Only the title is needed.'],
  ['Save it as CSV and import it', 'In BandWith, open Repertoire, tap Options and choose Import song list. One file can hold up to 2,000 songs.'],
  ['Add the words and chords', 'Edit a song and paste the lyrics, or import a ChordPro, MusicXML, PDF or text file. Start with next Saturday’s set and do the rest later.'],
];

const QA: [string, string][] = [
  ['What is a good alternative to BandHelper?', 'It depends on why you’re leaving. If the setup takes too long, or you need dates, clients and pay next to the songs, BandWith does that and has a Free plan that doesn’t expire. If you run MIDI, lights or a click through the whole song, stay with BandHelper: BandWith does none of those.'],
  ['Is there a free alternative to BandHelper?', 'Yes. BandWith has a Free plan that doesn’t expire. BandRoadie, BandMGT and Bandloop have one too. They’re all in <a href="/compare/">our comparison of ten band apps</a>.'],
  ['Is BandHelper cheaper than BandWith?', `On paid plans, yes. For a band of five, BandHelper Pro is $8 a month and BandWith Pro is ${F.pro.month}. BandWith’s Free plan is $0, and many bands won’t need more.`],
  ['Can I use both?', 'Yes, and it can make sense: BandHelper to run the stage, BandWith for dates, clients and pay. You’d keep the songs in one of the two, so nobody reads an old version.'],
];

export const compareBandhelper = () => hero({
  lines: ['BandWith vs', 'BandHelper.'],
  lead: 'Looking for a BandHelper alternative? Choose BandWith if your headaches are dates, clients and pay, or if you want a free plan. Stay with BandHelper if your show runs on MIDI, lights and click tracks.',
  to: ['#table', 'See the table'],
}) +
  sheet('c', 'table', 'Line by line', `We make BandWith. BandHelper’s side comes from its own site, read on ${READ_ON}: ${src('pricing', 'the prices')}, ${src('features', 'the features')} and ${src('comparison', 'the free trial')}.`,
    table('BandWith and BandHelper compared', ['What', 'BandWith', 'BandHelper'], ROWS.map((cells) => ({ cells })), 'gt-3')) +
  `<section class="gs gs-b gvs" id="choose"><div class="in"><article><h2 data-split>Choose BandHelper if</h2>${list([
    'Your set needs MIDI, lights or a click through the whole song.', 'You want to design your own stage screen.', 'You like to set up every detail and have the time to do it.', 'You want an app with more than ten years behind it.', 'You need an app made for Mac.'])}</article><article><h2 data-split>Choose BandWith if</h2>${list([
    'You send quotes and want a yes from a link.', 'You often look for a sub at the last minute.', 'You want each player to see their own fee, and only theirs.', 'You’d rather start free and stay free.', 'You want the band using it this week.'])}</article></div></section>` +
  sheet('l', 'move', 'Bring your songs over', 'You don’t have to type them again.', `<ol class="gst">${STEPS.map(([t, x]) => `<li><h3>${t}</h3><p>${x}</p></li>`).join('')}</ol><p class="gmore"><a href="/features/songs/">How songs work in BandWith</a></p>`) +
  questions(QA) +
  nextPage('/compare/', 'Compare apps', 'Ten band apps, what each is good at and what it costs.');
