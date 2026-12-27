/**
 * A printed key reads as in the app: E♭, F♯, drawn at the letters' size (no
 * font of ours has them), never "Eb". The text of the page says them too.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { generateSetlistPdf } from '../setlistPdf';
import { recordCanvasText } from '../pdfDocument';
import { setLocalePref } from '@/lib/i18n';

const calls: { text: string; x: number; y: number }[] = [];
const strokes: string[] = [];
/** jsdom has no canvas: 10 px a letter, and what is written or drawn is kept. */
const fakeCtx = () => {
  const ctx: Record<string, unknown> = {
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText: (s: string) => ({ width: String(s).length * 10 }),
    fillText: (text: string, x: number, y: number) => calls.push({ text, x, y }),
    stroke: (p?: { d?: string }) => strokes.push(p?.d ?? 'path'),
  };
  return new Proxy(ctx, {
    get: (o, k) => (k in o ? o[k as string] : () => undefined),
    set: (o, k, v) => ((o[k as string] = v), true),
  }) as unknown as CanvasRenderingContext2D;
};
let restore: () => void;
beforeAll(() => {
  vi.stubGlobal('Path2D', class { constructor(public d: string) {} });
  setLocalePref('en');
  const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  const was = { getContext: proto.getContext, toDataURL: proto.toDataURL };
  proto.getContext = fakeCtx;
  proto.toDataURL = () => 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  restore = () => Object.assign(proto, was);
});
afterAll(() => {
  restore();
  vi.unstubAllGlobals();
});

const text = async (blob: Blob) => {
  const buf = await new Promise<ArrayBuffer>((yes) => {
    const r = new FileReader();
    r.onload = () => yes(r.result as ArrayBuffer);
    r.readAsArrayBuffer(blob);
  });
  return Array.from(new Uint8Array(buf), (b) => String.fromCharCode(b)).join('');
};
const utf16 = (s: string) => 'FEFF' + Array.from(s, (c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('');

describe('the setlist PDF', () => {
  it('draws the flat and the sharp of a key, and says them', async () => {
    calls.length = strokes.length = 0;
    const { blob } = generateSetlistPdf({
      name: 'Friday',
      songs: [
        { title: 'Harbor Lights', key: 'Ebm', moved: 1, bpm: 92, setNumber: 1 },
        { title: 'Last Ferry', key: 'F#', setNumber: 1 },
      ],
    });
    // No system font is asked for a flat, and no "Eb" is left.
    expect(calls.some((c) => /[♭♯]/.test(c.text))).toBe(false);
    expect(calls.some((c) => /Eb|F#/.test(c.text))).toBe(false);
    expect(strokes).toHaveLength(2);
    const pdf = await text(blob);
    expect(pdf).toContain(`/ActualText <${utf16('E♭m +1  ·  92 BPM')}>`);
    expect(pdf).toContain(`/ActualText <${utf16('F♯')}>`);
    // A search for Eb or F# in a viewer that reads the letters finds them, never "E?".
    expect(pdf).toContain('<45626D');
    expect(pdf).toContain('<4623>');
  });

  it('a title is as the band wrote it', () => {
    calls.length = 0;
    generateSetlistPdf({ name: 'Friday', songs: [{ title: 'Abby in Eb', artist: 'Bb & Co', setNumber: 1 }] });
    expect(calls.map((c) => c.text)).toEqual(expect.arrayContaining(['Abby in Eb', 'Bb & Co']));
  });

  it('from a gig: the gig and its date under the name', () => {
    calls.length = 0;
    generateSetlistPdf({ name: 'Rooftop set', subtitle: 'Rooftop session', songs: [{ title: 'Last Ferry', setNumber: 1 }] });
    const at = (s: string) => calls.find((c) => c.text.toLowerCase() === s.toLowerCase())!;
    expect(at('Rooftop session').y).toBeGreaterThan(at('Rooftop set').y);
    expect(at('Rooftop session').y).toBeLessThan(at('Last Ferry').y);
  });
});

describe('an accidental on the canvas', () => {
  // The quote's lines are given by their top: its flats stood on the line above.
  it('stands with its letters wherever the text is measured from', () => {
    const at: number[] = [];
    const ctx = fakeCtx();
    recordCanvasText(ctx);
    (ctx as unknown as { translate: (x: number, y: number) => void }).translate = (_x, y) => at.push(y);
    ctx.fillText('E♭', 0, 50);
    ctx.textBaseline = 'top';
    ctx.fillText('E♭', 0, 50);
    expect(at[1] - at[0]).toBeCloseTo(8);
  });

  it('the letters after it follow it, and the text ends where it was asked to', () => {
    calls.length = 0;
    const ctx = fakeCtx();
    const runs = recordCanvasText(ctx);
    ctx.textAlign = 'right';
    ctx.fillText('E♭m', 100, 50);
    const { width } = ctx.measureText('E♭m');
    // Two letters and a flat narrower than one.
    expect(width).toBeGreaterThan(20);
    expect(width).toBeLessThan(30);
    expect(calls).toEqual([
      { text: 'E', x: 100 - width, y: 50 },
      { text: 'm', x: 90, y: 50 },
    ]);
    expect(runs).toEqual([{ text: 'E♭m', x: 100 - width, y: 50, size: 10, width }]);
    // The next text is aligned as before.
    expect(ctx.textAlign).toBe('right');
  });
});
