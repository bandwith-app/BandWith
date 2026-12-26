import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, within } from '@testing-library/react';

/**
 * Partner's request, 12-06: people in several bands see whose event it is on
 * Home too (Next up, Coming up): the band's name with its dot.
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({ useGigReadiness: () => null }));

import { NextUpCard } from '../NextUpCard';
import { ComingUpList } from '../ComingUpList';
import { BandDot } from '@/app/components/bw';
import { BAND_COLORS, bandColorHex } from '@/lib/bandColor';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const band = { name: 'Hudson Line', color: { key: 'teal', hex: bandColorHex('teal') } } as const;
const event = { eventId: 'e1', date: '2099-01-07', title: 'Rooftop Session', status: 'confirmed', start_time: '19:00', venue_city: 'Brooklyn, NY' };

describe('BandDot', () => {
  it.each(BAND_COLORS.map((c) => [c.key, c.hex] as const))('%s: its color, a ring in the surrounding text color, hidden from readers', (key, hex) => {
    const { container } = render(<BandDot color={{ key, hex }} />);
    const dot = container.querySelector<HTMLElement>('[data-band-dot]')!;
    expect(dot.getAttribute('data-band-dot')).toBe(key);
    expect(dot.style.backgroundColor).toBeTruthy();
    expect(dot.className).toMatch(/border-current/);
    expect(dot.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('Home, several bands', () => {
  it('Next up names the band with its dot', () => {
    render(<NextUpCard event={event} kind="gig" isAdmin isToday={false} onOpen={vi.fn()} band={band} />);
    const card = screen.getByTestId('next-up');
    const tag = within(card).getByText('Hudson Line').closest('[data-band-chip]')!;
    expect(tag.querySelector('[data-band-dot]')?.getAttribute('data-band-dot')).toBe('teal');
  });

  it('Next up with one band: no band tag', () => {
    render(<NextUpCard event={event} kind="gig" isAdmin isToday={false} onOpen={vi.fn()} />);
    expect(screen.getByTestId('next-up').querySelector('[data-band-dot]')).toBeNull();
  });

  it("on Home's right side the card is the phone's: its day large, its times in tiles, no pills", () => {
    render(<NextUpCard event={event} kind="gig" isAdmin isToday={false} onOpen={vi.fn()} band={band} day={{ when: 'Tomorrow' }} />);
    const card = screen.getByTestId('next-up');
    expect(card.querySelector('[data-big-date]')).toBeTruthy();
    expect(card.querySelector('[data-day-times]')).toBeTruthy();
    expect(within(card).getByText('Hudson Line').closest('[data-band-chip]')!.className).not.toMatch(/rounded-full/);
  });

  it('Coming up: each row names its band with its dot', () => {
    render(
      <ComingUpList
        items={[
          { key: 'a', kind: 'gig', title: 'Brass Night', meta: 'Bowery Ballroom', date: '2099-01-09', onOpen: vi.fn(), band },
          { key: 'b', kind: 'personal', title: 'Wedding sub', date: '2099-01-10', onOpen: vi.fn() },
        ]}
      />,
    );
    const first = screen.getByRole('button', { name: /Brass Night/ });
    expect(first.querySelector('[data-band-dot]')?.getAttribute('data-band-dot')).toBe('teal');
    expect(within(first).getByText(/Hudson Line/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Wedding sub/ }).querySelector('[data-band-dot]')).toBeNull();
  });
});
