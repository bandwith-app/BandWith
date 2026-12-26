import { expect, it } from 'vitest';
import { drawnChords } from './drawnChords';

const bar = (n: number, harmony: string) =>
  `<measure number="${n}">${n === 1 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}<harmony><root><root-step>G</root-step></root>${harmony}</harmony><note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure>`;
const file = (...harmonies: string[]) =>
  `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${harmonies.map((h, i) => bar(i + 1, h)).join('')}</part></score-partwise>`;

// A notation program writes a chord MusicXML has no kind for as "other", with its name beside it. The engraver
// drew the root alone: a G in the place of a G7♭9, on Live's score and on the song's page alike.
const OTHER = file(
  '<kind text="7b9#11">other</kind>',
  "<kind text='add9' use-symbols=\"no\">other</kind><bass><bass-step>B</bass-step></bass>",
  '<kind text="m7(add11)">other</kind><degree><degree-value>11</degree-value><degree-alter>0</degree-alter><degree-type>add</degree-type></degree>',
  '<kind text="maj7">major-seventh</kind>',
  '<kind>other</kind>',
);

it('is a different chord when the engraver is left alone', async () => {
  expect((await drawnChords(OTHER, (x) => x)).slice(0, 2)).toEqual(['G', 'G/B']);
});
it('is written whole: the name the file gives it', async () => {
  expect(await drawnChords(OTHER)).toEqual(['G7♭9♯11', 'Gadd9/B', 'Gm7(add11)', 'Gmaj7', 'G']);
});
