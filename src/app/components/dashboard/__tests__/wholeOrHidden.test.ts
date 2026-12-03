import { describe, expect, it } from 'vitest';
import { fitWhole, wholeParts } from '../wholeOrHidden';

const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

describe('whole or hidden (release gate 2: no line cut in half under the Regia card)', () => {
  it('a part the bottom edge crosses does not fit; whole ones do', () => {
    // The Duo Laptop deck, 744–851: the section labels at 846–859 were shown halved.
    expect(wholeParts({ top: 744, bottom: 851 }, [rect(751, 825), rect(830, 845), rect(846, 859), rect(870, 890)])).toEqual([true, true, false, false]);
  });

  it('half a pixel of give for sub-pixel layouts', () => {
    expect(wholeParts({ top: 0, bottom: 100 }, [rect(-0.4, 100.4)])).toEqual([true]);
    expect(wholeParts({ top: 0, bottom: 100 }, [rect(0, 101)])).toEqual([false]);
  });

  it('hides the cut parts in the DOM, and shows them again once they fit', () => {
    const box = document.createElement('div');
    const a = document.createElement('p');
    const b = document.createElement('p');
    a.setAttribute('data-whole', '');
    b.setAttribute('data-whole', '');
    box.append(a, b);
    let boxBottom = 851;
    box.getBoundingClientRect = () => rect(744, boxBottom);
    a.getBoundingClientRect = () => rect(800, 825);
    b.getBoundingClientRect = () => rect(846, 859);
    fitWhole(box);
    expect(a.style.visibility).toBe('');
    expect(b.style.visibility).toBe('hidden');
    expect(b.hasAttribute('data-cut')).toBe(true);
    boxBottom = 900;
    fitWhole(box);
    expect(b.style.visibility).toBe('');
    expect(b.hasAttribute('data-cut')).toBe(false);
  });
});
