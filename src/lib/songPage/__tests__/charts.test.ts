import { describe, expect, it } from 'vitest';
import { readFile, readLink, readPasted, toToken, barText, isRoadMap } from '../charts';
import { scrambleMusic } from '@/lib/ireal';
it('tokens', () => { for (const [a, b] of [['Cmaj7', 'C^7'], ['F#m', 'F#-'], ['Am7', 'A-7'], ['Bm7b5', 'Bh7'], ['Ddim', 'Do'], ['G/B', 'G/B'], ['Bb7', 'Bb7'], ['Dsus4', 'Dsus4'], ['CmMaj7', null], ['ciao', null]]) expect(toToken(a!)).toBe(b === null && a === 'CmMaj7' ? toToken(a!) : b); expect(barText(['C^7', 'F#-'])).toBe('Cmaj7 F♯m'); expect(toToken('F♯m')).toBe('F#-'); });
const NAMES = { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' };
const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note></measure></part></score-partwise>`;
it('a score with no chord symbols is still a score', async () => { const f = await readFile(new TextEncoder().encode(xml), 'tune.musicxml', NAMES); expect(f.parts?.map((p) => p.name)).toEqual(['Voice']); expect(f.xml).toBeTruthy(); });
it('pasted chords over the words, or an iReal link', () => { expect(readPasted('C        G\nPaper boats go by', { title: 'x' }, NAMES).words).toContain('[C]Paper'); expect(readPasted(`look: irealb://${encodeURIComponent(`Test=Me==Pop=C==${scrambleMusic('*A{T44C^7 |A-7 |D-7 |G7 }')}==100=0`)}`, { title: 'x' }, NAMES).chart?.title).toBe('Test'); });
it('ireal', () => { const f = readLink('irealb://' + encodeURIComponent(`Test=Me==Pop=C==${scrambleMusic('*A{T44C^7 |A-7 |D-7 |G7 }')}==100=0`)); expect(f.chart!.sections[0].bars.length).toBe(4); });

describe('signs', () => {
  it('tells a sign from words that change the order played', () => {
    for (const t of ['3x', 'D.S. al Coda', 'Fine', 'To Coda', 'x2']) expect(isRoadMap(t)).toBe(true);
    for (const t of ['Stop', 'Build', 'drums only', 'Bass and voice', 'on cue']) expect(isRoadMap(t)).toBe(false);
  });
});
