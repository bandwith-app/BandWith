/** /guides/how-many-songs-in-a-setlist/: the table first, then the sum behind it, three real nights and a calculator. */
import { playing, songsIn } from './math';
import { esc, field, hero, nextPage, questions, sheet, table } from './parts';

/** Minutes for a song and for the gap after it. */
const SHORT = [3.5, 0.5], USUAL = [4, 0.75], LONG = [5, 1];
/** [what you were booked for, minutes, breaks of 15 minutes]. */
const NIGHTS: [string, number, number][] = [
  ['30 minutes', 30, 0], ['45 minutes', 45, 0], ['1 hour', 60, 0], ['90 minutes', 90, 0], ['2 hours, one break', 120, 1], ['3 hours, two breaks', 180, 2], ['4 hours, three breaks', 240, 3],
];
const n = (min: number, [s, g]: number[]) => songsIn(min, s, g);
const answer = table('How many songs fit in a set', ['You play for', 'Music', 'Most bands', 'Short songs', 'Long songs'], NIGHTS.map(([label, total, breaks]) => {
  const m = playing(total, breaks, 15);
  return { cells: [label, `${m} min`, `<strong>${n(m, USUAL)}</strong>`, String(n(m, SHORT)), String(n(m, LONG))] };
}), 'gt-n');

const sum = `<div class="gsumx"><p><span>One hour</span><b>60</b><i>min</i></p><u>÷</u><div class="par"><u>(</u><p><span>A song</span><b>4:00</b></p><u>+</u><p><span>The gap after it</span><b>0:45</b></p><u>)</u></div><u>=</u><p class="tot"><span>Songs</span><b>12</b></p></div>
<div class="gtx"><p>Four minutes is a common length for a cover played live. The 45 seconds are for the applause, a word to the crowd and a guitar change. Time your own band once: record a rehearsal, count the songs, divide.</p><p>Breaks don’t count as music. A three-hour bar gig with two 15-minute breaks is two and a half hours of playing.</p></div>`;

/** A night drawn as blocks: sets as wide as their minutes, breaks between them. */
type Block = [name: string, min: number, songs: number] | [name: string, min: number];
const NIGHT: [title: string, where: string, blocks: Block[], text: string][] = [
  ['The bar', 'Three hours in the East Village', [['Set 1', 50, 10], ['Break', 15], ['Set 2', 50, 10], ['Break', 15], ['Set 3', 50, 10]], 'Thirty songs, ten a set, and three to spare. Open each set with one everybody knows. Keep your best three for the last 15 minutes.'],
  ['The wedding', 'Dinner and dancing in the Hudson Valley', [['Dinner', 60, 12], ['Break', 30], ['Dance 1', 60, 13], ['Break', 15], ['Dance 2', 60, 13]], 'Slow and quiet at dinner. In the dance sets the songs run into each other, so at least one more fits in each hour. Ask about the first dance early: it’s often a song you don’t know yet.'],
  ['The opener', '30 minutes in Williamsburg', [['Your set', 30, 6]], 'Six songs, seven if you don’t talk. Leave the slow one at home. End two minutes early and the sound engineer will remember you.'],
];
const nights = `<ol class="gnt">${NIGHT.map(([t, where, blocks, text]) => `<li><h3>${t}</h3><p class="gnt-w">${esc(where)}</p><ul class="gbl">${blocks.map(([name, min, songs]) => `<li style="flex-grow:${min}"${songs ? '' : ' class="br"'}><span>${name}</span>${songs ? `<b>${songs}</b>` : ''}<small>${min} min</small></li>`).join('')}</ul><p>${esc(text)}</p></li>`).join('')}</ol>`;

const SPARE: [string, string][] = [
  ['Two more than you need', 'For a short set. For a long night, one more for every ten songs.'],
  ['One slow, one fast', 'You don’t know yet which way the room will go.'],
  ['One the whole band can play now', 'For when a string breaks and somebody has to fill three minutes.'],
  ['Know what to cut', 'Mark two songs you can skip. When the venue runs late, nobody has to discuss it on stage.'],
];
const spare = `<ol class="gst">${SPARE.map(([t, x]) => `<li><h3>${t}</h3><p>${esc(x)}</p></li>`).join('')}</ol>`;

const calc = `<form class="gcalc" id="set-calc" data-calc="songs" novalidate><div class="gcalc-in">
  ${field('total', 'You’re booked for', 'minutes', 180, 5, 600, 5)}${field('breaks', 'Breaks', 'breaks', 2, 0, 8, 1)}${field('each', 'Each break', 'minutes', 15, 0, 60, 5)}
  ${field('song', 'Average song', 'minutes', 4, 1, 20, 0.25)}${field('gap', 'Gap after a song', 'seconds', 45, 0, 300, 5)}</div>
  <div class="gcalc-out" aria-live="polite"><p>Songs to play</p><output data-out="songs" class="xl"></output><dl><div><dt>To keep spare</dt><dd data-out="spare"></dd></div><div><dt>Songs per set</dt><dd data-out="perset"></dd></div><div><dt>Minutes of music</dt><dd data-out="minutes"></dd></div></dl></div></form>`;

const QA: [string, string][] = [
  ['How many songs are in a 1-hour setlist?', 'About 12. With short songs and no talking you can fit 15. With long songs and solos, 10 is enough. Bring two spare.'],
  ['How many songs do you need for 3 hours?', 'About 31, with two 15-minute breaks. That’s two and a half hours of music, in three sets of ten or so. Have three or four more ready.'],
  ['How many songs are in a 45-minute set?', 'Nine for most bands, 11 if the songs are short, seven if they’re long.'],
  ['How long should a set be?', 'In a bar, 45 to 60 minutes and then a break is a good rhythm for you and for the bar. At a wedding, follow dinner and the speeches. Openers usually get half an hour.'],
  ['Can you repeat a song?', 'In a long bar night, yes: the crowd at 11 isn’t the crowd at 8. At a wedding or a concert, no, unless someone asks for it.'],
];

export const songsInASetlist = () => hero({
  lines: ['How many songs', 'in a setlist?'],
  lead: 'About 12 for an hour, 9 for 45 minutes, 18 for 90 minutes and 31 for a three-hour gig with two breaks. Then a couple more, just in case.',
  to: ['#calculator', 'Do the math'],
}) +
  sheet('b', 'table', 'The short answer', 'Breaks are 15 minutes and they’re already taken out.', answer) +
  sheet('l', 'sum', 'How we count', '', sum) +
  sheet('k', 'calculator', 'Count yours', '', `${calc}<p class="gmore"><a class="allq" href="/setlist-maker/">Now write it: free setlist maker<i data-i="right"></i></a></p>`) +
  sheet('c', 'nights', 'Three nights in New York', 'Sets drawn to scale, with the songs in each one.', nights) +
  sheet('b', 'spare', 'Songs to keep spare', 'The set you wrote is never quite the set you play.', spare) +
  sheet('c', 'app', 'Let the setlist do the adding', '', `<div class="gtx"><p class="big">In BandWith every song has its length, so each set shows its total while you build it.</p><p>Drag a song in or out and the minutes change. On the night, Live keeps every phone on the same song.</p><p><a class="allq" href="/features/songs/">How setlists work<i data-i="right"></i></a> <a class="allq" href="/features/stage/">How Live works<i data-i="right"></i></a> <a class="allq" href="/bring-your-band/">Send us your list and we’ll type it, free<i data-i="right"></i></a></p></div>`) +
  questions(QA) +
  nextPage('/guides/split-band-pay/', 'How to split band pay', 'Four fair ways, one example worked out and a calculator.');
