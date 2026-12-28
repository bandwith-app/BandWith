// The people walk on the input list (12-28): a band with phones in two languages,
// and two people with the same first name. Made-up people.
import { describe, expect, it } from 'vitest';
import { afterPick, listOf, partsOf, wordsOf } from '../plugIn';
import { withStageSize } from '../bandRider';
import { asStageData } from '../stagePlot';

const id = (n: number) => `00000000-0000-4000-8000-${String(n + 1).padStart(12, '0')}`;
const IT: Record<string, string> = { Kick: 'Cassa', Snare: 'Rullante', Overhead: 'Overhead', 'Guitar amp': 'Ampli chitarra', 'Guitar L': 'Chitarra L', 'Guitar R': 'Chitarra R', 'Lead vocal': 'Voce principale', Vocals: 'Voce' };
const it_ = (s: string) => IT[s] ?? s;
const en = (s: string) => s;

describe('the list keeps the language it is written in', () => {
  const band = [
    { id: id(0), name: 'Leo', instrument: 'Drums' },
    { id: id(1), name: 'Ana', instrument: 'Guitar' },
  ];
  const start = listOf(partsOf(band), [], undefined, it_);

  it('a pick from an English phone writes into an Italian list in Italian', () => {
    const t = wordsOf(start.inputs, en, [en, it_]);
    const ana = partsOf(band).find((p) => p.key === 'guitar')!;
    const next = afterPick({ inputs: start.inputs, inputDetails: start.details }, band, ana, ['stereo'], t)!;
    expect(next.inputs.map((c) => c.source)).toEqual(expect.arrayContaining(['Cassa', 'Chitarra L', 'Chitarra R']));
    expect(next.inputs.map((c) => c.source)).not.toContain('Guitar L');
  });

  it('a list with nothing made yet is in the picker’s language', () => {
    expect(wordsOf([], en, [en, it_])).toBe(en);
  });
});

describe('two with the same first name', () => {
  it('are told apart in the rows and on the channels', () => {
    const l = listOf(partsOf([
      { id: id(0), name: 'Sam Lee', instrument: 'Vocals' },
      { id: id(1), name: 'Sam Ray', instrument: 'Vocals' },
    ])).inputs;
    expect(l.map((c) => c.who)).toEqual(['Sam L.', 'Sam R.']);
    expect(new Set(l.map((c) => c.source)).size).toBe(2);
  });
});

// db239048: "Venue provides" says the plot's size. Only the line that is the stage's size.
describe('the stage size in "Venue provides"', () => {
  const stage = (line: string) => ({ ...asStageData({ plots: [{ id: 'p', name: 'Full band', width_m: 7.3152, depth_m: 4.8768, items: [] }] }), venueProvides: [line] });
  const said = (line: string) => withStageSize(stage(line), 'imperial').venueProvides[0];

  it.each(['Stage 20 × 13 ft', 'Stage 20 x 13 ft, 3 ft high', 'Bühne: 6 × 4 m', 'Palco 6 × 4 m'])('%s follows the plot', (line) => {
    expect(said(line)).toContain('24 × 16 ft');
  });

  it.each(['Drum riser 8 × 8 ft on stage', 'Lights on the stage, truss 20 × 13 ft', 'Stage at least 20 × 13 ft'])('%s stays as the band wrote it', (line) => {
    expect(said(line)).toBe(line);
  });
});
