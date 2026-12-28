/** Walk C4: wherever a yes can be given, the other date of that day is read first, with its band. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/services/deputies', async (orig) => ({ ...(await orig<typeof import('@/lib/services/deputies')>()), whoPlaysForMe: async () => null }));

const away = vi.hoisted(() => ({ days: new Set<string>() }));
vi.mock('@/lib/services/busyDays', async (orig) => ({ ...(await orig<typeof import('@/lib/services/busyDays')>()), useMyBusyDays: () => ({ days: away.days, toggle: vi.fn() }) }));
import type { DateHold } from '@/lib/dateHolds';
import type { DeputyGig } from '@/lib/services/deputies';
import type { TurnItem } from '@/lib/yourTurn';
import { DateHoldCard } from '@/app/components/dashboard/DateHoldCard';
import { DeclinedDateSheet } from '@/app/components/calendar/DeclinedDateSheet';
import { DeputyGigCard } from '@/app/components/deputy/DeputyGigsList';
import { YourTurnList, type YourTurnHandlers } from '@/app/components/home/YourTurnList';
import { alsoOn } from '../AlsoThatDay';
import { TakenDatesProvider } from '../takenDates';

const DAY = '2030-01-02';
const wedding = { id: 1, eventId: 'w', title: 'Hudson Valley Wedding', date: DAY, time: '20:30', status: 'CONFIRMED', band_id: 'velvet', band_name: 'Velvet Static' };
const SAID = 'Also that day: Hudson Valley Wedding · Velvet Static · 8:30 PM';
const line = () => screen.getByTestId('also-that-day').textContent;
const shown = (el: React.ReactElement) => render(<TakenDatesProvider value={[wedding]}>{el}</TakenDatesProvider>);
const noop = {} as unknown as YourTurnHandlers;

afterEach(cleanup);

describe('what the line says', () => {
  it("another band's date with the band's name; one of the same band without it", () => {
    expect(alsoOn([wedding], { eventId: 'x', date: DAY, bandId: 'copper' }, 'Event')).toBe('Hudson Valley Wedding · Velvet Static · 8:30 PM');
    expect(alsoOn([wedding], { eventId: 'x', date: DAY, bandName: 'Copper Line' }, 'Event')).toBe('Hudson Valley Wedding · Velvet Static · 8:30 PM');
    expect(alsoOn([wedding], { eventId: 'x', date: DAY, bandId: 'velvet' }, 'Event')).toBe('Hudson Valley Wedding · 8:30 PM');
    expect(alsoOn([wedding], { eventId: 'x', date: DAY, bandName: 'Velvet Static' }, 'Event')).toBe('Hudson Valley Wedding · 8:30 PM');
  });
  it('a personal gig has no band to name', () => {
    expect(alsoOn([{ ...wedding, band_id: undefined, band_name: 'Personal' }], { eventId: 'x', date: DAY, bandId: 'copper' }, 'Event')).toBe('Hudson Valley Wedding · 8:30 PM');
  });
  it('more than one: the first, and how many others', () => {
    expect(alsoOn([wedding, { ...wedding, id: 2, eventId: 'v', title: 'Late set' }], { eventId: 'x', date: DAY, bandId: 'copper' }, 'Event')).toBe('Hudson Valley Wedding · Velvet Static · 8:30 PM +1');
  });
});

describe("Home's Your turn", () => {
  it('an invitation, a possible gig and a sub\'s request say it above their answers', () => {
    const event = { id: 'h', title: 'Harbor Bar Late Set', date: DAY, type: 'gig' as const };
    const items = [
      { kind: 'rsvp', id: 'r1', event, bandName: 'Copper Line', sortKey: 'a' },
      { kind: 'hold', id: 'h1', eventId: 'e2', date: DAY, place: '', time: '', bandName: 'Copper Line', sortKey: 'b' },
      { kind: 'sub', id: 's1', requestId: 'q1', event: { ...event, id: 'q1' }, bandName: 'The Late Shift', changed: false, sortKey: 'c' },
    ] as TurnItem[];
    for (const item of items) {
      const h = { onAnswer: vi.fn() } as unknown as YourTurnHandlers;
      shown(<YourTurnList items={[item]} isAdmin={false} handlers={item.kind === 'sub' ? noop : h} />);
      expect(line()).toBe(SAID);
      cleanup();
    }
  });
  it('nothing else that day: no line', () => {
    shown(<YourTurnList items={[{ kind: 'rsvp', id: 'r', event: { id: 'w', title: 'x', date: DAY, type: 'gig' }, sortKey: 'a' } as TurnItem]} isAdmin={false} handlers={noop} />);
    expect(screen.queryByTestId('also-that-day')).toBeNull();
  });
});

it('the possible gig, on its row and in its sheet', () => {
  const hold = { eventId: 'e1', bandId: 'copper', bandName: 'Copper Line', date: DAY, startTime: '22:00', myAnswer: null } as unknown as DateHold;
  for (const as of ['row', 'card'] as const) {
    shown(<DateHoldCard as={as} domId="d" hold={hold} />);
    expect(line()).toBe(SAID);
    cleanup();
  }
});

it('a date said no to, before "I can make it"', async () => {
  shown(<DeclinedDateSheet date={{ eventId: 'e1', title: 'Harbor Bar', date: DAY, bandName: 'Copper Line' }} userId="me" today="2030-01-01" onYes={vi.fn()} onUndo={vi.fn()} onMessageAdmin={vi.fn()} onClose={vi.fn()} />);
  await screen.findByRole('button', { name: 'I can make it' });
  expect(line()).toBe(SAID);
});

it("a sub's request, while its answers are there", () => {
  const gig = { id: 'q1', token: 't', band_name: 'The Late Shift', event_title: 'Jazz Brunch', event_type: 'gig', event_date: DAY, start_time: '12:00', end_time: null, status: 'pending', changes: [], closed: false, event_cancelled: false } as unknown as DeputyGig;
  shown(<DeputyGigCard gig={gig} onChanged={vi.fn()} />);
  expect(line()).toBe(SAID);
  cleanup();
  shown(<DeputyGigCard gig={{ ...gig, status: 'available' } as DeputyGig} onChanged={vi.fn()} />);
  expect(screen.queryByTestId('also-that-day')).toBeNull();
});

// Third walk Q4: a yes inside one's own Away days went through without a word.
describe('a date inside my days away', () => {
  const event = { id: 'h', title: 'Jazz Brunch', date: '2030-01-06', type: 'gig' as const };
  const mine = () => render(<TakenDatesProvider value={[wedding]}><YourTurnList items={[{ kind: 'rsvp', id: 'r', event, sortKey: 'a' } as TurnItem]} isAdmin={false} handlers={{ onAnswer: vi.fn() } as unknown as YourTurnHandlers} /></TakenDatesProvider>);

  it('says so beside the answer, and only on those days', () => {
    away.days = new Set(['2030-01-06']);
    mine();
    expect(line()).toBe('You’re away that day');
    cleanup();
    away.days = new Set(['2030-01-07']);
    mine();
    expect(screen.queryByTestId('also-that-day')).toBeNull();
    away.days = new Set();
  });
});
