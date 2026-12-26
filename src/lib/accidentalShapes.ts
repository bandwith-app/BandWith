/**
 * The app's ♭ and ♯ as path data: no font of ours has them, so every system
 * would put its own. Drawn on screen (ui/Accidentals.tsx), on what is printed
 * (services/pdfDocument.ts) and on the pages without React (deputy.ts).
 * Pure: no React, no DOM.
 */
export type AccidentalChar = '♭' | '♯';

export const ACCIDENTALS: Record<AccidentalChar, { name: 'flat' | 'sharp'; /** Its box is `w` by ACC_H. */ w: number; d: string }> = {
  '♭': { name: 'flat', w: 10, d: 'M2.5 1v15.5c2.6-1.4 5.5-3.2 5.5-5.9 0-2.4-2.6-3.1-5.5-1.1' },
  '♯': { name: 'sharp', w: 12, d: 'M4 2v15M8 1v15M1.5 7.5l9-2M1.5 12.5l9-2' },
};
export const ACC_H = 18;
export const ACC_SPLIT = /([♭♯])/;
/** As in styles/accidentals.css, in em: how tall it is, how far under the line, the room at its sides. */
export const ACC_EM = { height: 0.8, below: 0.04, margin: 0.02 };
/** Stroke in the box's units; bold for bold text. */
export const accStroke = (bold: boolean) => (bold ? 2.6 : 2.1);

/** The pitch inside a name, to read: "Trumpet in Bb", "Eb Alto Sax". */
export const drawnPitches = (name: string) => name.replace(/(^|[^\p{L}\d])([A-G])([b#])(?![\p{L}\d])/gu, (_, before: string, note: string, acc: string) => `${before}${note}${acc === 'b' ? '♭' : '♯'}`);

/** "Ebm" → "E♭m", "F#" → "F♯": a key (not a title) to read. */
export const drawnKey = (key: string) => key.replace(/^([A-G])b/, '$1♭').replace(/^([A-G])#/, '$1♯');
