import { describe, expect, it } from 'vitest';
import { musicXmlText } from '../../musicxml';
import { engraverChordNames, engraverRenames } from '../labels';
import { zipScore } from '../mxl';
import { readScoreFile } from '../../services/songScores';

const SCORE = `<?xml version="1.0"?><score-partwise><!-- ♭ “é” --><part id="P1">${'<measure number="1"/>'.repeat(400)}</part></score-partwise>`;

describe('a score as .mxl', () => {
  it('reads back as it was, much smaller', async () => {
    const zip = (await zipScore(SCORE))!;
    expect(zip.length).toBeLessThan(SCORE.length / 5);
    expect(await musicXmlText(zip)).toBe(SCORE);
  });
  it('reads UTF-16, as some notation programs write it', async () => {
    const bytes = new Uint8Array(2 + SCORE.length * 2);
    bytes.set([0xff, 0xfe]);
    [...SCORE].forEach((c, i) => bytes.set([c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8], 2 + i * 2));
    expect(await musicXmlText(bytes)).toBe(SCORE);
  });
  it('is not a PDF, nor a notation app’s own file (.mscz: a zip with something else)', async () => {
    const pdf = new File(['%PDF-1.7 pages'], 'tune.pdf');
    expect((await readScoreFile(pdf)).problem).toBe('not-musicxml');
    const mscz = (await zipScore('<?xml version="1.0"?><museScore version="4.20"/>'))!;
    expect((await readScoreFile(new File([mscz as BlobPart], 'tune.mscz'))).problem).toBe('not-musicxml');
  });
});

it('the engraver spells chords as the charts do', () => {
  expect(engraverChordNames()).toMatchObject({ minorseventh: 'm7', majorseventh: 'maj7', dominant: '7' });
  expect(engraverRenames()['7sus4']).toBe('7sus');
});
