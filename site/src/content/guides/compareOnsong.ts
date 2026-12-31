/** /compare/onsong/: BandWith next to OnSong, for people looking for an alternative. OnSong's facts: its own site, the pages linked next to READ_ON. */
import { FIGURES as F } from '../pricing';
import { byIos } from '../store';
import { hero, nextPage, questions, sheet, table } from './parts';

/** The day OnSong's pages were read, and where. The group plan is per person ($5 a month, $48 a year from two to five): its page adds it up. */
const READ_ON = 'December 26, 2026';
const src = (page: string, name: string) => `<a href="https://onsongapp.com/${page}" rel="noopener">${name}</a>`;

const ROWS: [string, string, string][] = [
  ['Made for', 'Running the band: dates, people, songs, clients and pay', 'The songs: charts, sets and what you play along to'],
  ['For free', 'Free plan with no time limit: as many songs as you want, one new client event a month', 'Up to 30 songs'],
  ['Price for one person', `$0, or Pro at ${F.pro.month} a month (${F.pro.year} a year) from January 1, 2027. The plan is for the whole band`, '$3.99 a month or $29.99 a year for Essentials. $5.99 or $59.99 for Premium'],
  ['Price for a band of five', `$0, or Pro at ${F.pro.month} a month (${F.pro.year} a year) from January 1, 2027`, '$25 a month or $240 a year, with what’s in Premium'],
  ['Chords and lyrics', 'Yes. Each player changes the key on their own screen, and a setlist can have its own key for a song', 'Yes, with transpose and capo'],
  ['PDF charts', 'PDF pages or photos, in the order you choose. The chords in them can’t be transposed', 'Yes, and it can transpose the chords in them'],
  ['Notes on a chart', 'A marker, circles, signs, text and freehand drawing, on the words, the chart and the PDF pages. Only you see yours; an admin can also write for the whole band', 'Drawings, sticky notes and clips, on Premium'],
  ['Same song on every screen', 'Yes, over the internet, or Bluetooth in the phone app', 'Yes, over local Wi-Fi or Bluetooth, on Premium'],
  ['Page-turner pedals', 'Yes, from song to song, and from section to section while the band plays', 'Yes'],
  ['MIDI and lights', 'No', 'Yes, on Premium'],
  ['Backing tracks and click', 'One device plays the songs’ audio. With Pro, the click goes on the right', 'Multitracks, click tracks and vocal cues, on Premium'],
  ['Lyrics on a big screen', 'No', 'Yes, on Premium'],
  ['Dates and availability', 'One calendar for the band, with polls to pick a date', 'Sets have a date and a place. Availability isn’t on its list of features'],
  ['Quotes, contracts, invoices', 'Yes, without online payments', 'Not on its list of features'],
  ['Each player’s pay', 'Yes. Each one sees only their own', 'Not on its list of features'],
  ['Runs on', byIos('Android, web. Apple app on its way', 'Apple, Android, web'), 'Apple, Mac, Android, Kindle. With Premium, a computer’s browser can edit the songs too'],
];

const list = (items: string[]) => `<ul class="gy">${items.map((x) => `<li><i data-i="check"></i><span>${x}</span></li>`).join('')}</ul>`;

const STEPS: [string, string][] = [
  ['Export from OnSong', `With Essentials or Premium, ${src('docs/interface/menubar/share-menu/export/', 'export your songs as ChordPro or as text')}. Both keep the chords next to the words.`],
  ['Make the list first', 'Write the titles in a spreadsheet, one per row, and save it as CSV. In BandWith, open Repertoire, tap Options and choose Import song list.'],
  ['Add the charts one by one', 'Edit a song and import its ChordPro file, or add its PDF as pages. There’s no way to bring them all in at once, so start with the next gig’s set.'],
  ['Leave the drawings where they are', 'Drawings and sticky notes don’t come along. Mark the ones you need again with My pencil, or add the marked PDF as pages.'],
];

const QA: [string, string][] = [
  ['What is a good OnSong alternative for a whole band?', 'BandWith, if the band’s trouble is more than the charts. It keeps lyrics, chords and setlists, puts the same song on everyone’s screen, and adds the calendar, subs, quotes and pay, on Android and Apple phones and tablets and in the browser. For MIDI, multitracks or lyrics on a big screen, OnSong is the better choice.'],
  ['Which one costs less?', `For one person who needs a paid plan, OnSong costs less: Essentials is $3.99 a month, and our Pro is ${F.pro.month}. For a band of five, OnSong’s group plan is $25 a month, and our Pro is the same ${F.pro.month} for everyone. Five separate Essentials subscriptions would be $19.95 a month, or $149.95 a year: less than the group plan, but without its shared storage or the same song on every screen.`],
  ['Is there a free alternative to OnSong?', 'BandWith’s Free plan doesn’t expire and has no limit on songs. It isn’t a copy of OnSong, though: there’s no MIDI, no lyrics on a big screen and no multitracks.'],
  ['Can BandWith open my OnSong files?', 'It reads ChordPro, MusicXML and text files, one song at a time. An OnSong library or backup file can’t be opened as it is: export the songs first.'],
  ['Which one is better for a church team?', 'If your team uses Planning Center, SongSelect or PraiseCharts and shows the words on a screen, OnSong is made for that. BandWith doesn’t connect to any of them.'],
  ['Can we use both?', 'Yes. Some players will want their charts in OnSong and the band’s dates, clients and pay in BandWith. Choose one place for the setlist, so nobody plays last week’s.'],
];

export const compareOnsong = () => hero({
  lines: ['An alternative', 'to OnSong?'],
  lead: 'It depends on what you need. For charts, tracks, MIDI and lyrics on a screen, stay with OnSong. If your trouble is dates, subs, clients and pay, try BandWith.',
  to: ['#table', 'See the table'],
}) +
  sheet('c', 'table', 'Line by line', `We make BandWith. OnSong’s side comes from its own site, read on ${READ_ON}: ${src('pricing/', 'the prices')}, ${src('pricing/group/', 'the group plan')}, ${src('features/comparison', 'the features of each plan')} and ${src('docs/features/unlimited/', 'the limit of 30 songs')}. Prices are in US dollars, before tax.`,
    table('BandWith and OnSong compared', ['What', 'BandWith', 'OnSong'], ROWS.map((cells) => ({ cells })), 'gt-3')) +
  `<section class="gs gs-b gvs" id="choose"><div class="in"><article><h2 data-split>Stay with OnSong if</h2>${list([
    'Your library is all PDFs, and you want the chords in them transposed.', 'Your show runs on MIDI, lights or multitracks.', 'You put lyrics on a screen for the room.', 'Your team works with Planning Center or SongSelect.', 'You play alone and want the songs, nothing else. It costs less than our Pro.'])}</article><article><h2 data-split>Try BandWith if</h2>${list([
    'You spend more time finding a date than playing.', 'You send quotes and need a yes from the client.', 'You often look for a sub, and want them to answer from a link.', 'You want each player to see their own fee, and only theirs.', 'You want the whole band in one app without paying per person.'])}</article></div></section>` +
  sheet('l', 'move', 'Bring your songs over', 'It takes an evening for a set, not for a whole library.', `<ol class="gst">${STEPS.map(([t, x]) => `<li><h3>${t}</h3><p>${x}</p></li>`).join('')}</ol><p class="gmore"><a href="/features/songs/">How songs work in BandWith</a></p>`) +
  questions(QA) +
  nextPage('/compare/', 'Compare apps', 'Ten band apps, what each is good at and what it costs.');
