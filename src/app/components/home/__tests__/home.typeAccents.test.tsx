import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, within, waitFor } from '@testing-library/react';

/**
 * Owner, 30 Nov: Home showed every event in lime. Each event type keeps its
 * own accent on Home as in its own section (calendar card, event page,
 * rehearsal screens); lime stays for the one primary action and "your turn".
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({
  useGigReadiness: () => null,
}));

import { NextUpCard } from '../NextUpCard';
import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import { Metric } from '@/app/components/bw/Metric';
import { yourTurn, type TurnItem } from '@/lib/yourTurn';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const LIME = /(^|\s)(bg-accent|text-accent|border-accent|bg-primary)(\s|$)/;

const handlers = (): YourTurnHandlers => ({
  onOpenEvent: vi.fn(),
  onOpenHold: vi.fn(),
  onPay: vi.fn(),
  onVote: vi.fn(),
  onBuildPoll: vi.fn(),
  onFollowUp: vi.fn(),
  onPractise: vi.fn(),
});

const event = {
  eventId: 'e1',
  date: '2099-01-07',
  title: 'Tuesday night',
  status: 'confirmed',
  start_time: '19:00',
  venue_name: 'Studio B',
  venue_city: 'Brooklyn, NY',
  venue_address: '12 Grand St',
};

describe('Next up card: the event type colour', () => {
  for (const kind of ['gig', 'rehearsal', 'quote', 'personal'] as const) {
    it(`${kind}: card, text, actions and tags in the ${kind} accent, never the brand lime`, () => {
      render(<NextUpCard event={{ ...event, event_type: kind === 'rehearsal' ? 'rehearsal' : 'gig' }} kind={kind} isAdmin isToday onOpen={vi.fn()} onLive={vi.fn()} />);
      const card = screen.getByTestId('next-up');
      expect(card.getAttribute('data-kind')).toBe(kind);
      expect(card.style.backgroundColor).toBe(`var(--accent-${kind})`);
      expect(card.style.color).toBe(`var(--accent-${kind}-fg)`);
      expect(card.className).not.toMatch(LIME);
      // Nothing inside falls back to the brand lime; the actions use the card's ink, not black.
      for (const el of Array.from(card.querySelectorAll<HTMLElement>('*'))) {
        expect(el.getAttribute('class') ?? '').not.toMatch(LIME);
      }
      for (const b of within(card).getAllByRole('button')) {
        expect(b.className).not.toMatch(/(^|\s)(bg-black|text-black|border-black\/40)(\s|$)/);
      }
      expect(within(card).getByRole('button', { name: 'Live' })).toBeTruthy();
    });
  }

  it('without a kind it reads the event: a rehearsal is a rehearsal', () => {
    render(<NextUpCard event={{ ...event, event_type: 'rehearsal' }} isAdmin isToday={false} onOpen={vi.fn()} />);
    expect(screen.getByTestId('next-up').getAttribute('data-kind')).toBe('rehearsal');
    expect(screen.getByText('Rehearsal')).toBeTruthy();
  });

  it('a personal gig is labelled Personal (A-12: one name everywhere)', () => {
    render(<NextUpCard event={{ ...event, event_type: 'gig' }} kind="personal" isAdmin={false} isToday={false} onOpen={vi.fn()} />);
    expect(screen.getByText('Personal')).toBeTruthy();
  });
});

describe('Your turn: an event row carries its event colour', () => {
  const rsvp = (type: 'gig' | 'rehearsal' | 'personal' | 'other'): TurnItem => ({
    kind: 'rsvp',
    id: `rsvp-${type}`,
    event: { id: type, title: `Event ${type}`, date: '2099-01-07', type },
    sortKey: 'a',
  });
  const dotOf = (title: string) => {
    const row = screen.getByText(title).closest('li')!;
    return row.querySelector('[data-tone]') as HTMLElement;
  };

  it('RSVP to a rehearsal: rehearsal dot, not the lime "turn" dot', () => {
    render(<YourTurnList items={[rsvp('rehearsal')]} isAdmin={false} handlers={handlers()} />);
    const dot = dotOf('Event rehearsal · Jan 7');
    expect(dot.getAttribute('data-tone')).toBe('rehearsal');
    expect(dot.className).not.toMatch(LIME);
  });

  it('RSVP to a gig or a wedding: gig; to a personal gig: personal', () => {
    render(<YourTurnList items={[rsvp('gig'), rsvp('other'), rsvp('personal')]} isAdmin={false} handlers={handlers()} />);
    expect(dotOf('Event gig · Jan 7').getAttribute('data-tone')).toBe('gig');
    expect(dotOf('Event other · Jan 7').getAttribute('data-tone')).toBe('gig');
    expect(dotOf('Event personal · Jan 7').getAttribute('data-tone')).toBe('personal');
  });

  it('the section label keeps the lime "your turn" dot', () => {
    render(<YourTurnList items={[rsvp('rehearsal')]} isAdmin={false} handlers={handlers()} />);
    const heading = screen.getByRole('heading', { name: 'Your turn · 1' });
    expect(heading.querySelector('.bg-accent')).toBeTruthy();
  });

  it('a rehearsal known only by its status is a rehearsal', () => {
    const items = yourTurn({
      today: '2099-01-01',
      userId: 'u1',
      isAdmin: false,
      events: [{ id: 'r1', title: 'Jam', event_date: '2099-01-07', status: 'rehearsal', event_type: null, band_id: 'b1' }],
      lineups: { r1: [{ name: 'Me', userId: 'u1', status: 'pending' }] },
    });
    const item = items.find((i) => i.kind === 'rsvp');
    expect(item && item.kind === 'rsvp' && item.event.type).toBe('rehearsal');
  });
});

describe('Home dot meters: the peak dot in the type colour', () => {
  const peakOf = async (label: string) => {
    const meter = screen.getByRole('meter', { name: label });
    let peak: HTMLElement | undefined;
    await waitFor(() => {
      peak = Array.from(meter.querySelectorAll<HTMLElement>('.bw-dot-cell')).find((d) => d.style.backgroundColor.includes('ink'));
      expect(peak).toBeTruthy();
    });
    return peak!.style.backgroundColor;
  };

  it('rehearsals: rehearsal ink; quotes: quote ink; gigs: gig ink', async () => {
    render(
      <>
        <Metric label="REHEARSALS" value={3} fill={3 / 48} kind="rehearsal" />
        <Metric label="QUOTES" value={2} fill={2 / 48} kind="quote" />
        <Metric label="GIGS" value={5} fill={5 / 48} kind="gig" />
        <Metric label="REVENUE" value="4k" fill={0.5} />
      </>,
    );
    expect(await peakOf('REHEARSALS')).toBe('var(--accent-rehearsal-ink)');
    expect(await peakOf('QUOTES')).toBe('var(--accent-quote-ink)');
    expect(await peakOf('GIGS')).toBe('var(--accent-gig-ink)');
    // Not an event type: the brand ink as before.
    expect(await peakOf('REVENUE')).toBe('var(--accent-ink)');
  });
});
