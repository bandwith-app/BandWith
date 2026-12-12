/**
 * Account with deputy gigs and no band (the deputy page is its home): in the
 * Duo's Laptop pose the whole page scrolled through the fold, and that scroll
 * carried into "What brings you here?" (Set up your band), whose cards opened
 * on the fold (12-11 Duo pass). The page scrolls on its own now, and its title
 * block has a background so the cards scrolling under it stay hidden.
 */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listMyDeputyGigs: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/lib/deputyClaim', () => ({ useDeputyClaim: () => ({ message: null, dismiss: vi.fn() }) }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

import { DeputyGigsScreen } from '../DeputyGigsScreen';

describe('DeputyGigsScreen as the home screen', () => {
  it('scrolls inside itself (a fold-form scroller), not the page', () => {
    const { container } = render(<DeputyGigsScreen standalone />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.classList.contains('bw-fold-form')).toBe(true);
    // `.bw-fold-form.overflow-y-auto` keeps its title block sticky on the Display (index.css).
    expect(root.classList.contains('overflow-y-auto')).toBe(true);
    expect(root.classList.contains('min-h-screen')).toBe(false);
    expect((root.firstElementChild as HTMLElement).classList.contains('bg-background')).toBe(true);
  });
});
