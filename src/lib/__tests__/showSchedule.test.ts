/**
 * Plan R3: the one-page tech pack says who to call on the day, when things
 * happen, how many monitors and how much power, in the venue's language.
 */
import { describe, it, expect } from 'vitest';
import { clockFor, contactLine, monitorsLine, powerLine, scheduleCells, versionLabel } from '../showSchedule';
import { translate } from '../i18n';
import type { PlotItem } from '../stagePlot';

const en = (s: string, v?: Record<string, string | number>) => translate('en', s, v);

describe('day-of-show schedule', () => {
  it('reads times in the clock of the document’s language', () => {
    expect(clockFor('17:30:00', 'en')).toBe('5:30 PM');
    expect(clockFor('19:00', 'en')).toBe('7 PM');
    expect(clockFor('00:30', 'en')).toBe('12:30 AM');
    expect(clockFor('17:30:00', 'it')).toBe('17:30');
    expect(clockFor('', 'en')).toBe('');
  });

  it('lists load-in, soundcheck, doors, show and curfew in order, only those set', () => {
    const cells = scheduleCells(
      { loadIn: '15:00:00', soundcheck: '16:30:00', show: '19:00:00', end: '23:00:00' },
      { doors: '17:30', curfew: '00:30' },
      'en',
      en,
    );
    expect(cells).toEqual([
      ['Load-in', '3 PM'],
      ['Soundcheck', '4:30 PM'],
      ['Doors', '5:30 PM'],
      ['Show', '7 PM–11 PM'],
      ['Curfew', '12:30 AM'],
    ]);
    expect(scheduleCells({}, undefined, 'en', en)).toEqual([]);
  });

  it('puts the contact on one line: name, role, phone', () => {
    expect(contactLine({ contactName: 'Leo M.', contactRole: 'Band leader', contactPhone: '+1 (914) 555-0142' })).toBe(
      'Leo M. · Band leader · +1 (914) 555-0142',
    );
    expect(contactLine({ contactPhone: '+1 555' })).toBe('+1 555');
    expect(contactLine(undefined)).toBe('');
  });

  it('says which version this is and which one it replaces', () => {
    expect(versionLabel(4, en)).toBe('v4 · replaces v3');
    expect(versionLabel(1, en)).toBe('v1');
    expect(versionLabel(undefined, en)).toBe('');
  });
});

describe('monitors and power from the plot', () => {
  const items: PlotItem[] = [
    { id: 'w1', kind: 'wedge', x: 0.2, y: 0.9 },
    { id: 'w2', kind: 'wedge', x: 0.5, y: 0.9 },
    { id: 'i1', kind: 'iem', x: 0.4, y: 0.8, label: 'Leo' },
    { id: 'p1', kind: 'power', x: 0.1, y: 0.1, count: 2, amps: 20, label: 'Back wall' },
    { id: 'p2', kind: 'power', x: 0.9, y: 0.1, count: 4, amps: 20 },
    { id: 'd', kind: 'player', x: 0.5, y: 0.3, code: 'DR' },
  ];
  it('counts wedges and IEM packs', () => {
    expect(monitorsLine(items, en)).toBe('2 wedges · 1 IEM pack');
    expect(monitorsLine([items[0]], en)).toBe('1 wedge');
    expect(monitorsLine([], en)).toBe('');
  });
  it('counts drops and outlets, with each drop’s place', () => {
    expect(powerLine(items, en)).toBe('2 drops · 6 outlets, 20 A (Back wall: 2 × 20 A)');
    expect(powerLine([{ id: 'p', kind: 'power', x: 0, y: 0, count: 1 }], en)).toBe('1 drop · 1 outlet');
    expect(powerLine([], en)).toBe('');
  });
});
