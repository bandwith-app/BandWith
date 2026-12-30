import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

vi.mock('@/lib/deviceRegions', async (orig) => ({
  ...(await orig<typeof import('@/lib/deviceRegions')>()),
  useRailLayout: () => ({ rail: false, twoPane: false, wide: false, railEdge: 'right', navDock: 'bottom' }),
}));

import { StartPage } from '../StartPage';

afterEach(cleanup);

describe('a start page with a head (a gig’s dotted date)', () => {
  it('a date stands as on the other pages: the one head, the day beside the name', () => {
    const { container } = render(<StartPage column date="2026-11-10" title="Rooftop Session" line="Your latest past date." />);
    const head = container.querySelector('[data-pane-head]')!;
    expect(head.querySelector('h1')!.textContent).toBe('Rooftop Session');
    expect(head.textContent).toContain('Your latest past date.');
    expect(head.textContent).toContain('Tue');
    expect(head.textContent).toContain('Nov');
    expect(container.querySelector('h2')).toBeNull();
  });

  it('keeps the name: the date first, then the title, then the line, under the same top space as every other', () => {
    render(<StartPage column head={<span data-testid="date">Nov 14</span>} title="Rooftop Session" line="Your latest past date." />);
    const title = screen.getByRole('heading', { name: 'Rooftop Session' });
    const block = title.parentElement!;
    expect(Array.from(block.children).map((c) => c.textContent)).toEqual(['Nov 14', 'Rooftop Session', 'Your latest past date.']);
    expect(block.style.paddingTop).toContain('20px');
  });
});
