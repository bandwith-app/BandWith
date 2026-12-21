/**
 * Cases 53 and 54 (12-20 feedback, PT12): every singer has a color and a
 * name, more voices than the five fixed parts, and each line says who sings
 * it. Stored in the same songs.vocal_parts json (172), additively: what an
 * older app saved still reads, and the part lists older apps read stay.
 */
import { describe, expect, it } from 'vitest';
import { lineKey, parseVocalParts, singersOf, whoSingsLine, withSingers } from '../voiceParts';

const LEO = '11111111-1111-4111-8111-111111111111';
const MARTA = '22222222-2222-4222-8222-222222222222';
const SAM = '33333333-3333-4333-8333-333333333333';

describe('review M1: the part lists are authoritative when an older app edited them', () => {
  it('a singer an older app moved or removed follows the lists; a new one is added', () => {
    const parts = parseVocalParts({
      lead: [MARTA],
      bv: [SAM],
      singers: [
        { id: LEO, parts: ['lead'] },
        { id: MARTA, parts: ['v2'] },
        { id: SAM, parts: [], label: 'Harmony above' },
      ],
    })!;
    expect(singersOf(parts)).toEqual([
      { id: MARTA, parts: ['lead'] },
      { id: SAM, parts: ['bv'], label: 'Harmony above' },
    ]);
  });
});

describe('53 singers: a color and a name each, more than five voices', () => {
  it('old data (parts → people) reads as singers in part order, a person once with all their parts', () => {
    const parts = parseVocalParts({ lead: [LEO], v2: [MARTA], bv: [SAM, LEO] })!;
    expect(singersOf(parts)).toEqual([
      { id: LEO, parts: ['lead', 'bv'] },
      { id: MARTA, parts: ['v2'] },
      { id: SAM, parts: ['bv'] },
    ]);
  });

  it('keeps the singers, their own part names and the lines given to them; drops what is not valid', () => {
    const parts = parseVocalParts({
      lead: [LEO],
      singers: [
        { id: LEO, parts: ['lead'] },
        { id: MARTA, parts: ['v2', 'nope'], label: 'Harmony above' },
        { id: SAM, parts: [], label: 'Backing' },
        { id: 'not-a-uuid', parts: ['bv'] },
        { id: SAM, parts: ['bv'] },
      ],
      lines: { 'all the way back home': SAM, 'hold the rail and sing it': 'all', bad: 'nobody' },
    })!;
    expect(singersOf(parts)).toEqual([
      { id: LEO, parts: ['lead'] },
      { id: MARTA, parts: ['v2'], label: 'Harmony above' },
      { id: SAM, parts: [], label: 'Backing' },
    ]);
    expect(parts.lines).toEqual({ 'all the way back home': SAM, 'hold the rail and sing it': 'all' });
  });

  it('saving singers keeps the part lists an older app reads', () => {
    const next = withSingers(null, [
      { id: LEO, parts: ['lead'] },
      { id: MARTA, parts: ['v2'], label: 'Harmony above' },
      { id: SAM, parts: ['bv'] },
    ]);
    expect(next.lead).toEqual([LEO]);
    expect(next.v2).toEqual([MARTA]);
    expect(next.bv).toEqual([SAM]);
    expect(next.singers).toHaveLength(3);
    // Still a json the check of 172 takes (an object, small).
    expect(JSON.stringify(next).length).toBeLessThan(16_000);
  });

  it('a line is found by its words, not its chords or part markers', () => {
    expect(lineKey('[C]Hold the [G]rail, and sing it!')).toBe('hold the rail and sing it');
    expect(lineKey('{bv}All the way back home{/bv}')).toBe('all the way back home');
  });
});

describe('54 who sings each line', () => {
  const parts = withSingers(null, [
    { id: LEO, parts: ['lead'] },
    { id: MARTA, parts: ['v2'], label: 'Harmony above' },
    { id: SAM, parts: ['bv'] },
  ]);

  it('from the line’s part: its singers', () => {
    expect(whoSingsLine(parts, 'Hold the rail and sing it').ids).toEqual([LEO]);
    expect(whoSingsLine(parts, '{v2}Hold the rail and sing it home{/v2}').ids).toEqual([MARTA]);
    expect(whoSingsLine(parts, '{bv}All the way back home{/bv}').ids).toEqual([SAM]);
    expect(whoSingsLine(parts, '{all}Everybody now{/all}').everyone).toBe(true);
  });

  it('a line given to a singer by name wins over its part', () => {
    const given = { ...parts, lines: { [lineKey('Hold the rail and sing it')]: SAM } };
    expect(whoSingsLine(given, '[C]Hold the rail and sing it').ids).toEqual([SAM]);
  });

  it('nobody assigned: nobody named', () => {
    expect(whoSingsLine(null, 'Hold the rail and sing it').ids).toEqual([]);
  });
});
