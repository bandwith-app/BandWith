/** Eleventh walk: after an iPad window went back to full screen, the band's name stayed at the small window's size. */
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FIT, FitText } from '../FitText';

describe('FitText in a window that grows', () => {
  it('takes its full size again, though its own width did not change', () => {
    let room = 60;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return parseFloat(this.style.fontSize) * 4 > room * 2 ? 500 : 100;
    });
    render(<FitText as="h1" text="Velvet Static" sizes={FIT.header} maxLines={1} />);
    expect(screen.getByRole('heading').style.fontSize).not.toBe('36px');
    room = 200;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(screen.getByRole('heading').style.fontSize).toBe('36px');
    vi.restoreAllMocks();
  });
});
