import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { SeriesUpcomingDates } from '../SeriesUpcomingDates';

afterEach(cleanup);

describe('the dates of a repeating rehearsal', () => {
  it('the open date says its whole time, beside "Open now" (walk B8)', () => {
    render(
      <SeriesUpcomingDates dates={['2026-12-01', '2026-12-08']} currentDate="2026-12-01" timeLabel="6:30 PM–9:30 PM" canManage onOpenDate={vi.fn()} onMoveDate={vi.fn()} />,
    );
    const open = screen.getByRole('button', { name: /open now/ });
    expect(within(open).getByText(/open now/i)).toBeTruthy();
    for (const time of screen.getAllByText('6:30 PM–9:30 PM')) {
      // Never cut with dots: it goes under the date when the row is full, in one piece.
      expect(time.className).not.toMatch(/truncate|text-ellipsis|line-clamp/);
      expect(time.className).toContain('whitespace-nowrap');
      expect(time.parentElement!.className).toContain('flex-wrap');
    }
  });
  it('a date I can\'t make says so, the others don\'t (355)', () => {
    render(<SeriesUpcomingDates dates={['2026-12-01', '2026-12-08', '2026-12-15']} currentDate="2026-12-01" cant={['2026-12-08', '2026-12-15']} own={{ '2026-12-15': { eventId: 'own' } }} canManage={false} onOpenDate={vi.fn()} onOpenOwn={vi.fn()} />);
    expect(screen.getAllByText("You can't make it")).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Dec 8/ }).getAttribute('aria-label')).toMatch(/You can't make it$/);
  });
});
