/** Which drawing (./instrumentDrawings) shows an instrument. */
import { INSTRUMENT_GLYPHS, type InstrumentIconKey } from './instrumentDrawings';
import { mainInstrument } from '@/lib/instruments';

export { INSTRUMENT_GLYPHS, type InstrumentIconKey };

/** Canonical instrument (src/lib/instruments.ts) → the icon that draws it. */
const ICON_FOR: Record<string, InstrumentIconKey> = {
  guitar: 'guitar',
  bass: 'bass',
  'double-bass': 'cello',
  drums: 'drums',
  percussion: 'percussion',
  vocals: 'vocals',
  keys: 'keys',
  sax: 'sax',
  // The same bent shape, the closest one there is.
  'bass-clarinet': 'sax',
  trumpet: 'trumpet',
  trombone: 'trombone',
  violin: 'violin',
  cello: 'cello',
  dj: 'dj',
  // Older generic ids.
  brass: 'trumpet',
  horns: 'trumpet',
  strings: 'violin',
  turntable: 'dj',
  turntables: 'dj',
};

/**
 * The icon for an instrument id or free-text field ("saxophone",
 * "Bass · Band leader", "Contrabbasso"): its main instrument, or 'other'.
 */
export const instrumentIconKey = (text: string | null | undefined): InstrumentIconKey => {
  const key = mainInstrument(text);
  return (key && ICON_FOR[key]) || 'other';
};
