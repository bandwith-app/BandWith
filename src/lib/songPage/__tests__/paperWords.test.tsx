import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { anchorOn, PaperInk, sheetOf } from '@/lib/songPage/paperMarks';

const sheet = sheetOf({ id: 'a', n: 1, w: 100, h: 140 }, 'sb://song-files/band/chart/1f-ferry.pdf');
const mark = { a: anchorOn(sheet, { x: 0.2, y: 0.2 }), k: 'text' as const, t: 'softly', f: sheet.f, band: true as const };
const proto = SVGElement.prototype as unknown as { getComputedTextLength?: () => number };

describe('words written on paper', () => {
  const fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
  afterEach(() => {
    delete proto.getComputedTextLength;
    if (fonts) Object.defineProperty(document, 'fonts', fonts);
    else delete (document as unknown as { fonts?: unknown }).fonts;
  });

  it('are measured again when their font arrives', () => {
    const arrives = new EventTarget();
    Object.defineProperty(document, 'fonts', { configurable: true, value: arrives });
    let wide = 10;
    proto.getComputedTextLength = () => wide;
    const { container } = render(<PaperInk marks={[mark]} sheet={sheet} />);
    const words = () => container.querySelector('[data-mark="text"]');
    expect(words()).not.toBeNull();
    expect(words()!.getAttribute('transform')).toBeNull();
    wide = 5000;
    act(() => void arrives.dispatchEvent(new Event('loadingdone')));
    expect(words()!.getAttribute('transform')).toContain('scale(');
  });
});
