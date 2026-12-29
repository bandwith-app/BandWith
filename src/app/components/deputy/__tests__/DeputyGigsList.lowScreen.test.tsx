import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { DeputyGigsList } from '../DeputyGigsList';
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

/** Walk 3-T T3: a phone on its side at 200% had the three answers stuck over half of the screen. */
describe('the answers on a low screen', () => {
  const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  const bar = (px: number, screenHeight: number) => {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => px });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: screenHeight });
    render(<DeputyGigsList gigs={[gig()]} onChanged={() => {}} />);
    return document.querySelector<HTMLElement>('[data-deputy-answers]')!;
  };
  afterEach(() => {
    cleanup();
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', height);
  });

  it('over a third of it, scroll with the page', () => {
    const answers = bar(190, 390);
    expect(answers.className).not.toMatch(/(^|\s)sticky(\s|$)/);
    expect(answers.getAttribute('style') ?? '').not.toContain('bottom');
  });

  it('a third or less, stay in reach at the bottom', () => {
    expect(bar(100, 390).className).toMatch(/(^|\s)sticky(\s|$)/);
  });

  // Tenth walk J3: the bar stuck again as the message lost the focus, away from the finger on its way to it.
  it('after the message they stick again only once the tap is over', () => {
    vi.useFakeTimers();
    const answers = bar(100, 390);
    const message = document.querySelector('textarea')!;
    fireEvent.focusIn(message);
    fireEvent.focusOut(message);
    expect(answers.className).not.toMatch(/(^|\s)sticky(\s|$)/);
    act(() => void vi.advanceTimersByTime(400));
    expect(answers.className).toMatch(/(^|\s)sticky(\s|$)/);
    vi.useRealTimers();
  });
});
