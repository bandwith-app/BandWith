/** /guides/transpose-a-song/: the rule, a calculator, the chords of the twelve keys and the semitones between them. */
import { MAJORS, MINORS, prefersFlats, pretty, transposeChord, transposeKey, transposeText } from '../keys';
import { esc, hero, nextPage, questions, sheet } from './parts';
import { more, steps } from './templateParts';

/** What the calculator opens on: the sum of the first lines. */
export const START = { from: 'G', to: 'A', chords: 'G  D  Em  C' };

const options = (keys: string[], on: string) => keys.map((k) => `<option value="${k}"${k === on ? ' selected' : ''}>${pretty(k)}</option>`).join('');
const calc = `<form class="gcalc gkc" id="key-calc" data-keys novalidate><div class="gcalc-in">
  <div class="gf"><label for="k-from">The song is in</label><select id="k-from" name="from"><optgroup label="Major">${options(MAJORS, START.from)}</optgroup><optgroup label="Minor">${options(MINORS, START.from)}</optgroup></select></div>
  <div class="gf"><label for="k-to">You want it in</label><select id="k-to" name="to">${options(MAJORS, START.to)}</select></div>
  <div class="gf gf-t"><label for="k-chords">Its chords</label><textarea id="k-chords" name="chords" rows="3" maxlength="2000" autocomplete="off" autocapitalize="off" spellcheck="false" data-i18n-skip>${START.chords}</textarea></div></div>
  <div class="gcalc-out" aria-live="polite"><p>Play these</p><output data-out="chords" class="gkc-o" data-i18n-skip>${transposeText(START.chords, START.from, 2)}</output><div class="gkc-n" data-row="unread" hidden><p>Not read as chords, so they stay as you typed them:</p><p data-out="unread" data-i18n-skip></p></div><dl><div><dt>Semitones up</dt><dd data-out="up">2</dd></div><div><dt>Or down</dt><dd data-out="down">10</dd></div><div data-row="capo"><dt>Same shapes, capo on fret</dt><dd data-out="capo">2</dd></div></dl></div></form>`;

const RULE: [string, string][] = [
  ['Find the key you’re in', 'It’s usually the chord the song ends on. If it ends on G and sounds finished, it’s in G.'],
  ['Count to the new key', 'One semitone is one key on the piano, black ones included, or one fret on the guitar. From G to A there are two.'],
  ['Move every chord by the same number', 'G becomes A, D becomes E, C becomes D. In a chord like D/F♯, move the bass note too.'],
  ['Leave the rest alone', 'What comes after the letter stays: Em becomes F♯m, D7 becomes E7. The melody moves by the same two semitones.'],
];

/** I ii iii IV V vi in C, moved to each key. */
const DEGREES = ['C', 'Dm', 'Em', 'F', 'G', 'Am'];
const rowOf = (n: number) => DEGREES.map((c) => pretty(transposeChord(c, n, prefersFlats('C', n))));
const grid = (caption: string, head: string[], rows: string[][], cls: string) => `<table class="gkt ${cls}"><caption class="vh">${esc(caption)}</caption><thead><tr>${head.map((h) => `<th scope="col"${/^\d/.test(h) ? ' data-i18n-skip' : ''}>${h}</th>`).join('')}</tr></thead><tbody data-i18n-skip>${rows.map(([h, ...c]) => `<tr><th scope="row">${h}</th>${c.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const chords = grid('The six main chords of the twelve major keys', ['Key', '2m', '3m', '4', '5', '6m'], MAJORS.map((_, n) => rowOf(n)), 'gkt-6');

const INTERVALS = ['Minor second', 'Major second', 'Minor third', 'Major third', 'Perfect fourth', 'Tritone', 'Perfect fifth', 'Minor sixth', 'Major sixth', 'Minor seventh', 'Major seventh'];
const apart = grid('Semitones between two keys', ['Up', 'Or down', 'From C', 'From G'], INTERVALS.map((_, i) => [String(i + 1), String(11 - i), pretty(transposeKey('C', i + 1)), pretty(transposeKey('G', i + 1))]), 'gkt-n');

const WHICH: [string, string][] = [
  ['Start from the highest note', 'Find it in the chorus and sing it three times, loud, at the end of a rehearsal. If the third one hurts, go down.'],
  ['Move a little', 'Try one semitone, then two. A big jump down can leave the verse too low to hear.'],
  ['Think about the hands', 'Guitars like the open strings of G, D, A and E. Horns are happier in F, B♭ and E♭.'],
  ['Write it down for everybody', 'The new key goes in the setlist before the rehearsal, not in a message on the way to the gig.'],
];

const app = `<div class="gtx"><p class="big">In BandWith you tap the key, and the chords over the words move.</p>
<p>My key moves them on your screen only, for a capo, a horn or a day with no voice. An admin can move the song for the whole band, or for one setlist: the singer you have on Saturday gets her key, and next week’s set stays as it was. The song says how far you are from the usual key, such as D +2.</p>
<p>A PDF or a photo stays as it’s printed. To change its key, you need its chords as text.</p>
<p>${more('/features/songs/', 'How songs work')} ${more('/sheet-music-app/', 'PDFs and sheet music')}</p></div>`;

const QA: [string, string][] = [
  ['How many semitones are there between C and G?', 'Seven going up, five going down. It’s the same distance from G to D, from D to A and from A to E.'],
  ['How do I transpose a song in a minor key?', 'The same way: from Em to Gm there are three semitones, so every chord goes up three. In the chart of the twelve keys, a minor key shares the row of the major key whose last chord it is: E minor is in the row of G.'],
  ['Is it F♯ or G♭?', 'They’re the same key on the piano. In a song that has sharps in its key, such as D or A, write F♯. With flats, such as D♭, write G♭.'],
  ['What does a trumpet or a sax read?', 'A B♭ trumpet and a tenor sax read two semitones above the band: if you’re in F, they read G. An alto sax reads nine up, or three down: if you’re in F, it reads D.'],
  ['Does a capo change the key?', 'For whoever is listening, yes. With a capo on fret 2 you play the shapes of G and the song sounds in A. The rest of the band plays in A.'],
  ['What is C in Do, Re, Mi?', 'C is Do, D is Re, E is Mi, F is Fa, G is Sol, A is La and B is Si.'],
];

export const transposeASong = () => hero({
  lines: ['How to transpose', 'a song'],
  lead: 'Count the semitones between the two keys, then move every chord by that number. From G to A it’s two: G becomes A, Em becomes F♯m, C becomes D.',
  to: ['#calculator', 'Move your chords'],
}) +
  sheet('k', 'calculator', 'Move your chords', 'Type them as you’d write them, with spaces. Nothing you type is sent or saved.', calc) +
  sheet('b', 'how', 'By hand, in four steps', '', steps(RULE)) +
  sheet('c', 'chart', 'The chords of the twelve keys', 'Find your chord in the row of the old key. In the row of the new one, the chord in the same column is yours.', chords) +
  sheet('b', 'semitones', 'Semitones between two keys', 'Up or down you land on the same key: choose the one the voice likes.', apart) +
  sheet('c', 'which', 'Which key should you choose?', 'The singer decides. These four things help.', steps(WHICH)) +
  sheet('l', 'app', 'Or tap once', '', app) +
  questions(QA) +
  nextPage('/sheet-music-app/', 'Sheet music app', 'PDFs and photos on the song, and a pencil to write on them.');
