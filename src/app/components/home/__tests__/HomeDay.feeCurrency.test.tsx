/** Final review of 1.0.37: on Home's right side a €200 fee of a dollar band read $200. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setActiveCurrency } from '@/lib/currency';
import type { Change } from '@/lib/whatChanged';
import { DayMine, DayNews } from '../HomeDay';

beforeEach(() => setActiveCurrency('USD'));
afterEach(() => {
  cleanup();
  setActiveCurrency('EUR');
});
const nothing = () => {};
const mine = (feeCurrency?: string | null) => render(<DayMine fee={200} feeCurrency={feeCurrency} onRetry={nothing} onAnswer={nothing} />).container.textContent;
const news = (currency?: string | null) => {
  const change = { kind: 'fee', amount: 200, currency, eventId: 'lyon', title: 'Festival Lyon', row: { id: 'n1', type: 'fee_changed', created_at: new Date().toISOString() } } as unknown as Change;
  return render(<DayNews changes={{ list: () => [change], unread: false, onOpen: nothing, onRetry: nothing }} above={null} />).container.textContent;
};

describe('Home’s right side: a fee in the gig’s own currency', () => {
  it('"Your fee" and "Your fee is …" say euros for a euro gig', () => {
    expect(mine('EUR')).toContain('€200');
    expect(news('EUR')).toContain('Your fee is €200');
  });
  it('no currency saved: the band’s', () => {
    expect(mine(null)).toContain('$200');
    expect(news()).toContain('Your fee is $200');
  });
});
