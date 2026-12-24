import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { faces } from '../src/look3d/print';

// "@name" on a pad is an icon to draw. The dark pads once printed the name itself ("@cal" on /compare/).
describe('the icons on the 3D pads', () => {
  beforeAll(() => { vi.stubGlobal('Path2D', class {}); });
  afterAll(() => { vi.unstubAllGlobals(); });

  const pad = (face: string[], lime: boolean) => {
    const words: string[] = []; let strokes = 0;
    const box = { actualBoundingBoxLeft: 0, actualBoundingBoxRight: 40, actualBoundingBoxAscent: 40 };
    const x = { font: '', measureText: () => box, fillText: (t: string) => words.push(t), stroke: () => { strokes += 1; }, save() {}, restore() {}, translate() {}, scale() {} };
    faces(x, face, 512, 512, lime);
    return { words, strokes };
  };

  it('draws the icon on a dark pad and on the lime one, and never prints its name', () => {
    for (const lime of [false, true]) for (const name of ['@cal', '@note', '@cash', '@people', '@doc', '@chat', '@mic', '@ck']) {
      const { words, strokes } = pad(['', name], lime);
      expect(words, `${name} lime=${lime}`).toEqual([]);
      expect(strokes).toBe(1);
    }
  });

  it('still prints the words of the other pads', () => {
    expect(pad(['Tempo', '104'], false).words).toEqual(['Tempo', '104']);
  });
});
