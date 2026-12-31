/**
 * /sheet-music-app/: PDFs and photos of a score on the band's song. The parts of a MusicXML score are said only
 * with SCORES_LIVE (content/site.ts): test/sheet-music.test.ts keeps the page true in both states.
 */
import { SCORES_LIVE } from '../site';
import { esc, hero, nextPage, questions, sheet, table } from './parts';
import { more, steps } from './templateParts';
import { byIos } from '../store';
import { FIGURES } from '../pricing';

/** forScore's own page, read on READ_ON. */
const FORSCORE = 'https://forscore.co/kb/minimum-requirements/', READ_ON = 'December 26, 2026';

const STEPS: [string, string][] = [
  ['Add the pages', 'A PDF or photos, up to 40 pages a song and 20 MB a file. Turn a page, move it or take it out until the order is right.'],
  ['Show where each part starts', 'The parts come from the song’s words or chart in BandWith. Tap the place where the verse begins, then the chorus. You do it once: a part that comes back is read in the same place.'],
  ['Write on it', 'My pencil has a marker in three colors, circles, signs and text, and draws with a finger. You write for yourself, and an admin can also write for the whole band.'],
  ['Press Play', 'The part being played lights up and the page moves to it, at home and while you play. A PDF on its own, on a song with no words and no chart, stays still: you scroll it.'],
];

/** One page as the app shows it: staves, the part being played lit, a player's marks. Drawn, no real music on it. */
const NOTES: [bar: number, step: number, long?: boolean][][] = [
  [[0, 3], [1, 4], [2, 5], [3, 6, true], [4, 5], [5, 4], [6, 2], [7, 3, true]],
  [[0, 5], [1, 6], [2, 7], [3, 5, true], [4, 4], [5, 5], [6, 3], [7, 1, true]],
  [[0, 2], [1, 3], [2, 2], [3, 4, true], [4, 6], [5, 5], [6, 4], [7, 3, true]],
  [[0, 6], [1, 5], [2, 4], [3, 3, true], [4, 2], [5, 4], [6, 5], [7, 6, true]],
  [[0, 1], [1, 3], [2, 5], [3, 4, true], [4, 3], [5, 2], [6, 1], [7, 2, true]],
];
const stave = (notes: (typeof NOTES)[number], n: number) => {
  const y = 118 + n * 96;
  const lines = [0, 1, 2, 3, 4].map((k) => `<path d="M34 ${y + k * 10}H406"/>`).join('');
  const bars = [34, 220, 406].map((x) => `<path d="M${x} ${y}v40"/>`).join('');
  const heads = notes.map(([b, s, long]) => { const x = 62 + b * 44 + (b > 3 ? 10 : 0), cy = y + 40 - s * 5; return `<ellipse cx="${x}" cy="${cy}" rx="6.500" ry="4.600" transform="rotate(-18 ${x} ${cy})"${long ? ' fill="none" stroke-width="2.400"' : ' fill="currentColor"'}/><path d="M${s > 4 ? x - 6 : x + 6} ${cy}v${s > 4 ? 28 : -28}" stroke-width="1.800"/>`; }).join('');
  return `<g fill="none" stroke="currentColor" stroke-width="1.200">${lines}${bars}${heads}</g>`;
};
const page = `<svg class="gsm" viewBox="0 0 440 600" role="img" aria-label="A page of sheet music on a dark screen: the second line lights up while it plays, with a circle and a marker drawn by hand">
<rect width="440" height="600" rx="26" fill="#101010"/><rect x="16" y="194" width="408" height="80" rx="14" fill="#d5fb46" opacity=".2"/><rect x="16" y="194" width="6" height="80" rx="3" fill="#d5fb46"/>
<g color="#efece6"><path d="M130 52h180M176 74h88" stroke="currentColor" stroke-width="9" stroke-linecap="round" opacity=".85"/>${NOTES.map(stave).join('')}</g>
<path d="M238 330h84" stroke="#a78bfa" stroke-width="26" stroke-linecap="round" opacity=".45"/><path d="M318 404c26-16 78-10 82 14 3 24-60 34-88 18-16-10-10-26 12-36" fill="none" stroke="#ffd23f" stroke-width="4" stroke-linecap="round"/><path d="M52 520c18 22 34-16 54 4s30-14 44 2" fill="none" stroke="#6cc4ff" stroke-width="4" stroke-linecap="round"/></svg>`;
const list = (items: string[]) => `<ul class="gy gy-k">${items.map((x) => `<li><i data-i="ck"></i><span>${esc(x)}</span></li>`).join('')}</ul>`;
const stand = `<div class="gsd">${page}<div>${list([
  'Turn on Dark pages and the light of the screen stays off your face.',
  'Two fingers, or Page size, make the pages up to three times larger while they’re open.',
  'Everyone reads what they play from: the words, the chart or the score.',
  'What you wrote is in your account. You find it on your other devices.',
  'In the phone and tablet apps, say yes once and the scores of your next seven days’ setlists stay on the device. The venue’s Wi-Fi can fail.',
])}<p class="gmore">${more('/features/stage/', 'How Live works')}</p></div></div>`;

/** The formats, and what each can do. */
const formats = (scores: boolean) => table('What a song can hold', ['Format', 'Good for', 'Follows the song', 'Can change key'], [
  { cells: ['Words with chords', 'Singers and guitarists', 'Yes, line by line', 'Yes'] },
  { cells: ['Chord chart', 'Rhythm sections', 'Yes, bar by bar', 'Yes'] },
  { cells: ['PDF or photos', 'Printed scores, handwritten charts, horn parts', 'Part by part, if the song’s words or chart are in BandWith too. On its own, you scroll it', 'No, it stays as printed'] },
  ...(scores ? [{ cells: ['MusicXML score', 'Arrangements with a part for each player', 'Yes, bar by bar', 'Yes'] }] : []),
], 'gt-5');

const PARTS: [string, string][] = [
  ['Bring the file', 'Export MusicXML (.musicxml or .mxl) from MuseScore, Sibelius, Finale or Dorico, and add it to the song. Up to 20 MB.'],
  ['Say who plays what', 'BandWith suggests it from each member’s instrument. Two people can share a part.'],
  ['Share the parts', 'Each player opens the song on their own part. The full score is one tap away.'],
  ['Meet at the same bar', 'While you play, the bar being played lights up. Whoever leads can take everyone to a letter or a bar number.'],
];

const NOT: [string, string][] = [
  ['It doesn’t read a photo into notes', 'A photo stays a photo. BandWith shows it and lets you write on it. It’s the song’s words or chart that move the pages, not the notes on them.'],
  ['It doesn’t write music', 'There’s no staff to put notes on. Write in the program you know and bring the file.'],
  ['It doesn’t change a PDF’s key', 'The chords inside a PDF or a photo stay as they are. Add them as text and they can move.'],
  ['It doesn’t sell sheet music', 'There’s no store in it. You add the files you already have the right to use.'],
];

const QA = (scores: boolean): [string, string][] => [
  ['Is there a sheet music app for Android tablets?', byIos(
    'Yes. BandWith is on Google Play for Android phones and tablets. On Apple phones and tablets and on a computer it runs in the browser, with the same songs and the same account.',
    'Yes. BandWith is on Google Play for Android phones and tablets, and in the App Store for Apple ones. On a computer it runs in the browser, with the same songs and the same account. Pages on a song came with version 2.0.', 'p')],
  ['Is there a forScore for Android?', `No. forScore’s makers say they <a href="${FORSCORE}" rel="noopener">don’t make apps for Windows or Android</a> (read on ${READ_ON}). BandWith runs on both kinds of tablet, but it isn’t a copy of forScore: it’s an app for a whole band, where the score sits next to the words, the setlist and the gig.`],
  ['Do the pages turn by themselves?', 'They move with Play when the song’s words or chart are in BandWith and somebody has shown where each part starts. A PDF on its own stays still, and you scroll it. A page-turner pedal turns its pages too.'],
  ['Can two players write on the same score?', 'Yes. Everyone has their own pencil on the same pages, and only you see your marks: not even the admins do. Since version 2.2 an admin can also write for the whole band, in blue.'],
  scores
    ? ['Can it open MusicXML files?', 'Yes. Add a .musicxml or .mxl file to a song and every player gets their own part. The files of the programs themselves, such as .mscz and .sib, don’t open: export MusicXML first.']
    : ['Can it open MusicXML files?', 'It reads the chords in a MusicXML file and writes them on the song as text. To see the notes, add the score as a PDF.'],
  ['Is it free?', `Yes. Scores, songs and setlists are in the Free plan, which doesn’t expire. It has ${FIGURES.free.storage} of storage per band and one new client event a month: <a href="/pricing/">the plans are here</a>.`],
];

export const sheetMusicApp = (scores: boolean = SCORES_LIVE) => hero({
  lines: ['A sheet music app', 'for the whole band'],
  lead: 'Put a PDF or photos of your charts on a song, write on them, and find them on stage. With the song’s words or chart in BandWith too, the pages move with the music. On phone, tablet and computer.',
  to: ['#how', 'See how it works'],
}) +
  sheet('b', 'how', 'From paper to the stand', '', steps(STEPS)) +
  sheet('k', 'stand', 'On the stand', 'It’s dark, your hands are busy and the drummer has counted in.', stand) +
  (scores ? sheet('l', 'parts', 'A part for every player', 'One file for the arrangement, and nobody gets the wrong page.', steps(PARTS)) : '') +
  sheet('c', 'formats', 'Which one should you use?', 'A song can hold all of them. Each player opens the one they read.', formats(scores)) +
  sheet('k', 'not', 'What it doesn’t do', '', `<ul class="gn">${NOT.map(([t, x]) => `<li><h3>${esc(t)}</h3><p>${esc(x)}</p></li>`).join('')}</ul>`) +
  sheet('b', 'whose', 'Whose page is it?', '', `<div class="gtx"><p class="big">The band’s score is on the band’s song: an admin adds it once and everybody reads the same pages.</p><p>Do you have your own part, or an old copy full of pencil? Put it on your version of the song in My songs. Nobody else sees it, admins included, and it stays yours if you leave the band.</p><p>${more('/features/songs/', 'How songs work')} ${more('/setlist-maker/', 'Free setlist maker')}</p></div>`) +
  questions(QA(scores)) +
  nextPage('/guides/transpose-a-song/', 'How to transpose a song', 'A chart of the twelve keys and a calculator for your chords.');
