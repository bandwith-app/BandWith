import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ActionError } from '../SaveStatus';

/**
 * 270 on the open Duo and the tablet (Dec 21): the error opens above its
 * button and grew past the bottom of the screen, with Try again half cut.
 */
describe('ActionError', () => {
  const scroll = vi.fn();
  const had = Element.prototype.scrollIntoView;
  afterEach(() => {
    cleanup();
    Element.prototype.scrollIntoView = had;
    scroll.mockClear();
  });

  it('scrolls itself on screen when it appears and when it says something else, not on every render', () => {
    Element.prototype.scrollIntoView = scroll;
    const { rerender } = render(<ActionError message="Name not saved" onRetry={() => {}} />);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    rerender(<ActionError message="Name not saved" onRetry={() => {}} />);
    expect(scroll).toHaveBeenCalledTimes(1);
    rerender(<ActionError message="Not saved. Check your connection and try again." onRetry={() => {}} />);
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});
