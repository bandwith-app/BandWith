import type { BarReading, PageReading, PartReading } from '../format';

export const bar = (notes: string, more: Partial<BarReading> = {}): BarReading => ({
  notes: notes.split(' ').filter(Boolean),
  voice2: [],
  chords: [],
  lyrics: [],
  marks: [],
  sure: true,
  ...more,
});

export const part = (bars: BarReading[], more: Partial<PartReading> = {}): PartReading => ({
  name: 'Trumpet',
  clef: 'treble',
  key: 0,
  time: '4/4',
  tempo: null,
  bars,
  ...more,
});

export const page = (parts: PartReading[], more: Partial<PageReading> = {}): PageReading => ({
  isMusic: true,
  handwritten: false,
  title: null,
  systems: [],
  parts,
  ...more,
});

export const plain = (bars: BarReading[], more: Partial<PartReading> = {}) => page([part(bars, more)]);
