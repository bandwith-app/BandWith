import React from 'react';
import { createIcon } from '@/app/components/icons';

/**
 * Notes and signs for the correction keys, drawn like the rest of the app's
 * icons: round-capped strokes and discs, no music font and no glyphs.
 */
const STEM = 'M15 16V4';
const head = (open: boolean) => (sw: number | string) =>
  open ? (
    <ellipse cx="11" cy="17" rx="4.2" ry="3.1" transform="rotate(-18 11 17)" fill="none" strokeWidth={sw} />
  ) : (
    <ellipse cx="11" cy="17" rx="4.4" ry="3.3" transform="rotate(-18 11 17)" fill="currentColor" stroke="none" />
  );
const flags = (n: number) => Array.from({ length: n }, (_, i) => `M15 ${4 + i * 4}C15.5 ${7 + i * 4} 19 ${7 + i * 4} 19 ${10.5 + i * 4}`).join('');

const note = (name: string, open: boolean, stem: boolean, n = 0) =>
  createIcon(name, (sw) => (
    <>
      {head(open)(sw)}
      {stem && <path d={`${STEM}${flags(n)}`} fill="none" />}
    </>
  ));

export const WholeNote = createIcon('WholeNote', (sw) => <ellipse cx="12" cy="12" rx="6" ry="4" fill="none" strokeWidth={Number(sw) * 1.3} />);
export const HalfNote = note('HalfNote', true, true);
export const QuarterNote = note('QuarterNote', false, true);
export const EighthNote = note('EighthNote', false, true, 1);
export const SixteenthNote = note('SixteenthNote', false, true, 2);
/** Three and four flags sit closer, as on paper. */
const many = (name: string, n: number) =>
  createIcon(name, (sw) => (
    <>
      {head(false)(sw)}
      <path d={`M15 16V2${Array.from({ length: n }, (_, i) => `M15 ${2 + i * 3}C15.5 ${4 + i * 3} 19 ${4 + i * 3} 19 ${6.5 + i * 3}`).join('')}`} fill="none" />
    </>
  ));
export const ThirtySecondNote = many('ThirtySecondNote', 3);
export const SixtyFourthNote = many('SixtyFourthNote', 4);
/** One more note on the same stem. */
export const StackedNotes = createIcon('StackedNotes', () => (
  <>
    <ellipse cx="9" cy="18.5" rx="3.9" ry="2.9" transform="rotate(-18 9 18.5)" fill="currentColor" stroke="none" />
    <ellipse cx="9" cy="12" rx="3.9" ry="2.9" transform="rotate(-18 9 12)" fill="currentColor" stroke="none" />
    <path d="M12.6 17.5V3M16.5 7.5H21.5M19 5V10" fill="none" />
  </>
));
export const DottedNote = createIcon('DottedNote', () => (
  <>
    <ellipse cx="8" cy="17" rx="4.4" ry="3.3" transform="rotate(-18 8 17)" fill="currentColor" stroke="none" />
    <path d="M12 16V4" fill="none" />
    <circle cx="18.5" cy="17" r="1.9" fill="currentColor" stroke="none" />
  </>
));
export const RestSign = createIcon('RestSign', () => <path d="M9.5 3.5L14 9L10.5 12.5L14.5 17C11.5 15.8 9.5 17.5 11.5 20.5" fill="none" />);
export const TieSign = createIcon('TieSign', () => (
  <>
    <ellipse cx="5" cy="13.5" rx="3" ry="2.3" transform="rotate(-18 5 13.5)" fill="currentColor" stroke="none" />
    <ellipse cx="17" cy="13.5" rx="3" ry="2.3" transform="rotate(-18 17 13.5)" fill="currentColor" stroke="none" />
    <path d="M7.8 12.8V3.5M19.8 12.8V3.5M5.5 18.5C8 21.3 14.5 21.3 17 18.5" fill="none" />
  </>
));
export const FlatSign = createIcon('FlatSign', () => <path d="M9 3V20C13 17.5 15.5 15.5 15.5 13C15.5 10.5 12 10 9 13" fill="none" />);
export const SharpSign = createIcon('SharpSign', () => <path d="M9.5 4.5V20.5M14.5 3.5V19.5M6.5 10L17.5 7.5M6.5 16.5L17.5 14" fill="none" />);
export const NaturalSign = createIcon('NaturalSign', () => <path d="M9 3V16L15 14M15 21V8L9 10" fill="none" />);
