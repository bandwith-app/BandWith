import { describe, expect, it } from 'vitest';
import { asInputDetails, defaultStand, detailOf, inputListCsv, needsPhantom, withInputDetail } from '../inputDetails';
import { asStageData, toStageRow, type InputChannel } from '../stagePlot';

const ch = (id: string, source: string, mic: string, who = ''): InputChannel => ({ id, source, mic, kind: /^di\b/i.test(mic) ? 'di' : 'mic', who });
const list = [
  ch('ch-0', 'Kick', 'Beta 52', 'Marta'),
  ch('ch-1', 'Snare', 'SM57', 'Marta'),
  ch('ch-2', 'OH L', 'C414', 'Marta'),
  ch('ch-3', 'Bass', 'DI', 'Jonah'),
  ch('ch-4', 'Guitar', 'SM57', 'Sam'),
  ch('ch-5', 'Lead vox', 'Beta 58', 'Leo'),
  ch('ch-6', 'Keys L', 'DI · Radial J48', 'Lena'),
];

describe('pro input list (plan R2)', () => {
  it('a sensible stand for each channel until the band says otherwise', () => {
    expect(list.map(defaultStand)).toEqual(['short', 'clip', 'tall', 'none', 'short', 'tall', 'none']);
  });

  it('48 V for condensers and active DIs', () => {
    expect(list.map(needsPhantom)).toEqual([false, false, true, false, false, false, true]);
  });

  it('what the band set wins over the defaults', () => {
    const details = { 'ch-5': { stand: 'short' as const, notes: 'Boom, low' } };
    expect(detailOf(list[5], details)).toEqual({ stand: 'short', phantom: false, notes: 'Boom, low' });
    expect(detailOf(list[2], details)).toEqual({ stand: 'tall', phantom: true, notes: '' });
  });

  it('reads only sane details for channels that exist', () => {
    const raw = {
      'ch-0': { stand: 'short', phantom: false, notes: '  Inside the kick  ' },
      'ch-1': { stand: 'ladder', phantom: 'yes', notes: 42 },
      gone: { stand: 'tall' },
      'ch-2': 'nope',
    };
    expect(asInputDetails(raw, list.map((c) => c.id))).toEqual({
      'ch-0': { stand: 'short', phantom: false, notes: 'Inside the kick' },
    });
    expect(asInputDetails(null)).toEqual({});
    expect(asInputDetails([1, 2])).toEqual({});
  });

  it('a change back to the default is not stored', () => {
    let d = withInputDetail({}, list[5], { stand: 'short' });
    expect(d).toEqual({ 'ch-5': { stand: 'short' } });
    d = withInputDetail(d, list[5], { stand: 'tall' });
    expect(d).toEqual({});
    d = withInputDetail(d, list[2], { notes: 'Spaced pair' });
    expect(d).toEqual({ 'ch-2': { notes: 'Spaced pair' } });
  });

  it('the stage row keeps details in their own column, and only when there are some', () => {
    const base = asStageData({ inputs: list });
    expect(toStageRow(base)).not.toHaveProperty('input_details');
    const row = toStageRow({ ...base, inputDetails: { 'ch-0': { notes: 'Port side' }, gone: { notes: 'x' } } });
    expect(row.input_details).toEqual({ 'ch-0': { notes: 'Port side' } });
    // Inputs themselves never get new keys (older apps would drop them).
    expect(Object.keys((row.inputs as Record<string, unknown>[])[0]).sort()).toEqual(['id', 'kind', 'mic', 'source', 'who']);
    expect(asStageData(row as any).inputDetails).toEqual({ 'ch-0': { notes: 'Port side' } });
  });

  it('CSV for the console: one row per channel, quoted where needed, with a BOM for spreadsheets', () => {
    const csv = inputListCsv(list.slice(0, 3), { 'ch-0': { notes: 'Inside, "port" side' } });
    const lines = csv.replace(/^﻿/, '').split('\r\n');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(lines[0]).toBe('Ch,Source,Mic / DI,Stand,48V,Who,Notes');
    expect(lines[1]).toBe('1,Kick,Beta 52,Short,,Marta,"Inside, ""port"" side"');
    expect(lines[3]).toBe('3,OH L,C414,Tall,Yes,Marta,');
    // A cell a spreadsheet would run as a formula is defused.
    expect(inputListCsv([ch('x', '=SUM(A1)', 'SM58')], {}).split('\r\n')[1]).toBe("1,'=SUM(A1),SM58,Tall,,,");
  });
});
