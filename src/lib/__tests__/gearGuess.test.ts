import { describe, expect, it } from 'vitest';
import { asTyped, guessCategory, parseGearLine, parseGearList } from '../gearGuess';

describe('a line of gear (owner, Dec 22)', () => {
  it.each([
    ['XLR cable x12', 'XLR cable', 12],
    ['XLR cable ×12', 'XLR cable', 12],
    ['12x XLR cable', 'XLR cable', 12],
    ['12× XLR cable', 'XLR cable', 12],
    ['SM58 x4', 'SM58', 4],
    ['Boss RC-5 x2', 'Boss RC-5', 2],
    ['Shure Beta 58 x2', 'Shure Beta 58', 2],
    ['Line 6 x2', 'Line 6', 2],
    ['Behringer B212D x4', 'Behringer B212D', 4],
    ['Allen & Heath case x2', 'Allen & Heath case', 2],
    ['2x 12 inch speaker', '12 inch speaker', 2],
    ['  Mic   stand  x6 ', 'Mic stand', 6],
  ])('%s is %s, %i of them, and says how it was typed', (line, name, quantity) => {
    expect(parseGearLine(line)).toMatchObject({ name, quantity, typed: line.replace(/\s+/g, ' ').trim() });
  });

  it.each([
    'Boss RC-5', 'Triton 6x9', '2x12 cabinet', 'SM58', 'Marshall 4x12', '4 x 10 cab', 'Cab 2 x12', 'Traktor Kontrol X1', 'Behringer X32', 'behringer x32', 'Behringer X Air x18', 'X Air x18',
    'Roland TD-17KVX', 'x12', '12x', 'Kontrol x1', '4 x12', 'Cable x0', 'Case x1000', 'Fender Deluxe x 12', 'Matrix12',
  ])('%s keeps its name, one of them', (line) => {
    expect(parseGearLine(line)).toEqual({ name: line, quantity: 1, category: guessCategory(line) });
  });

  it('kept as typed, the whole line is the name', () => {
    expect(asTyped(parseGearLine('SM58 x4')!.typed!)).toEqual({ name: 'SM58 x4', quantity: 1, category: 'Microphones' });
  });

  it('nothing typed is nothing', () => {
    expect(parseGearLine('   ')).toBeNull();
    expect(parseGearLine(' - ')).toBeNull();
  });
});

describe('a pasted list', () => {
  it('bullets, numbers, boxes and empty lines are not names', () => {
    const text = '• Snare\r\n- XLR cable x12\n\n   \n* Bass amp\n1. SM58 x4\n2) 2x12 cabinet\n– Nord Stage 4\n[ ] DI box\n- [x] Power strip\n12x Clip\n';
    expect(parseGearList(text).map((g) => [g.name, g.quantity])).toEqual([
      ['Snare', 1], ['XLR cable', 12], ['Bass amp', 1], ['SM58', 4], ['2x12 cabinet', 1], ['Nord Stage 4', 1], ['DI box', 1], ['Power strip', 1], ['Clip', 12],
    ]);
  });
  it('a name that starts with a number is not a list number', () => {
    expect(parseGearList('57 Custom\n808 sub').map((g) => g.name)).toEqual(['57 Custom', '808 sub']);
  });
});

describe('the category', () => {
  it.each([
    ['Guitar case', 'Cases'], ['Mic stand', 'Stands'], ['Mic cable', 'Cables'], ['Shure SM58', 'Microphones'], ['Bass amp', 'Instruments'],
    ['PA speakers', 'Speakers'], ['LED par', 'Lighting'], ['Merch table', 'Other'], ['Parrot', 'Other'], ['Dirt pedal', 'Other'],
    ['Asta microfono', 'Stands'], ['Mikrofonständer', 'Stands'], ['XLR-Kabel', 'Cables'], ['Câble jack', 'Cables'], ['Batería', 'Instruments'],
    ['Microfono di scorta', 'Microphones'], ['Rullante di scorta', 'Instruments'], ['Pedale di volume', 'Other'], ['DI', 'Cables'], ['Passive di', 'Cables'], ['Radial DI JDI', 'Cables'], ['di box', 'Cables'],
    ['Verstärker', 'Instruments'], ['Altavoz', 'Speakers'], ['Projecteur', 'Lighting'], ['Microfone', 'Microphones'], ['Estojo', 'Cases'],
  ])('%s → %s', (name, category) => expect(guessCategory(name)).toBe(category));
});
