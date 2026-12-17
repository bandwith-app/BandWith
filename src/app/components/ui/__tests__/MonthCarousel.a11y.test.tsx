import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MonthCarousel } from '../MonthCarousel';

// Audit 12-17 (05 #4): the carousel renders the months before and after the
// one on screen, off to the side. Their days only lost pointer events, so Tab
// reached the previous month's (invisible) days before the month on screen,
// and Enter picked a date nobody could see.
afterEach(cleanup);

const month = (o: number) => ['November', 'December', 'January'][o + 1];

describe('MonthCarousel: only the month on screen can be reached', () => {
  it('the months off screen are out of the tab order and hidden from screen readers', () => {
    render(
      <MonthCarousel
        offset={0}
        onOffsetChange={() => {}}
        renderMonth={(o) => (
          <button type="button">
            {month(o)} 1
          </button>
        )}
      />,
    );
    // The accessibility tree has the month on screen only.
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['December 1']);
    for (const name of ['November 1', 'January 1']) {
      const day = screen.getByText(name);
      // inert: no focus, no Tab stop, no Enter, out of the accessibility tree.
      expect(day.closest('[inert]')).not.toBeNull();
    }
    expect(screen.getByText('December 1').closest('[inert]')).toBeNull();
  });
});
