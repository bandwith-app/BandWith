/**
 * The deputy tour's last step points at the first open request and focuses
 * its first answer. Part U (#349) made the answers block `display: contents`
 * (the answer bar sticks within the whole card); a `contents` box has no size,
 * so the tour (GuidedTour findAnchor) would skip it. The anchor is the card.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DeputyGigsList } from '../DeputyGigsList';
import { focusFirstRequest } from '../focusFirstRequest';
import type { DeputyGig } from '@/lib/services/deputies';

vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  answerDeputyGig: vi.fn(),
}));

const gig = (over: Partial<DeputyGig> = {}): DeputyGig => ({
  id: 'g1',
  token: 't1',
  status: 'pending',
  deputy_name: 'Sam Rivera',
  role: 'Bass',
  fee: 250,
  currency: 'USD',
  reply_note: null,
  responded_at: null,
  band_name: 'The Hudson Line',
  event_title: 'Wedding in Hoboken',
  event_type: 'gig',
  event_date: '2026-12-12',
  start_time: '19:00',
  end_time: '23:00',
  load_in_time: null,
  soundcheck_time: null,
  venue_name: 'Pier 13',
  venue_city: 'Hoboken',
  venue_address: null,
  event_cancelled: false,
  changes: [],
  before: {},
  closed: false,
  ...over,
});

describe('deputy tour anchor', () => {
  it('is the first open request card (a box with a size), not the answers block', () => {
    render(<DeputyGigsList gigs={[gig(), gig({ id: 'g2', token: 't2', event_title: 'Brunch in Jersey City' })]} onChanged={() => {}} />);
    const anchors = document.querySelectorAll<HTMLElement>('[data-tour="deputy-requests"]');
    expect(anchors.length).toBeGreaterThan(0);
    const first = anchors[0];
    expect(first.tagName).toBe('ARTICLE');
    expect(first.className).not.toMatch(/(^|\s)contents(\s|$)/);
    expect(first.getAttribute('aria-label')).toContain('Wedding in Hoboken');
  });

  it('an answered request is not the anchor', () => {
    render(<DeputyGigsList gigs={[gig({ status: 'available', responded_at: '2026-11-20T10:00:00Z' })]} onChanged={() => {}} />);
    expect(document.querySelector('[data-tour="deputy-requests"]')).toBeNull();
  });

  it('the last button focuses the first answer, Yes', () => {
    render(<DeputyGigsList gigs={[gig()]} onChanged={() => {}} />);
    Element.prototype.scrollIntoView = vi.fn();
    focusFirstRequest();
    expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Yes' })[0]);
  });
});
