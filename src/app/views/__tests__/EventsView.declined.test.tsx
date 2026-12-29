/** App 2.0: dates I said no to in the Calendar: quiet, by date, never counted, one tap to change my mind. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/services/residency', () => ({ residencyProblemNights: async () => new Set() }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventsView } from '../EventsView';
import { giveAnswer, resetRowAnswers, undoAnswer } from '@/lib/rowAnswer';

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ev = (id: number, title: string, date: string) => ({ id, eventId: `e${id}`, band_id: 'b1', title, status: 'CONFIRMED', date, time: '20:00', timeSet: true, location: 'Pier 17', price: '', members: [], color: '' }) as any;
const onChangeMind = vi.fn();
const onUndoAnswer = vi.fn();
const onEventClick = vi.fn();
const view = (all: any[], declined: any[]) =>
  render(
    <EventsView
      eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="list" groupedEvents={[]}
      allEvents={all} rawEvents={all} declinedEvents={declined} onChangeMind={onChangeMind} onUndoAnswer={onUndoAnswer} onEventClick={onEventClick} currentUserId="me"
    />,
  );
const rows = () => screen.getAllByTestId('date-row').map((r) => within(r).getByRole('heading').textContent);

beforeEach(() => [onChangeMind, onUndoAnswer, onEventClick].forEach((f) => f.mockReset()));
afterEach(() => { cleanup(); undoAnswer('e2'); resetRowAnswers(); });

describe('dates I said no to', () => {
  it('sit among the others by date, without a color', () => {
    view([ev(1, 'Before', day(2)), ev(3, 'After', day(9))], [ev(2, 'Not me', day(5))]);
    expect(rows()).toEqual(['Before', 'Not me', 'After']);
    const row = screen.getAllByTestId('date-row')[1];
    expect(row.style.backgroundColor).toBe('var(--muted)');
    expect(within(row).getByTestId('my-answer')).toHaveTextContent("You can't make it");
  });

  it('are shown even when nothing else is coming, and the day is not "Nothing scheduled"', () => {
    view([], [ev(2, 'Not me', day(5))]);
    expect(rows()).toEqual(['Not me']);
    expect(screen.queryByText('Nothing scheduled')).toBeNull();
  });

  it('change my mind from the row; Undo while the answer waits', () => {
    view([], [ev(2, 'Not me', day(5))]);
    fireEvent.click(screen.getByRole('button', { name: 'I can make it: Not me' }));
    expect(onChangeMind).toHaveBeenCalledTimes(1);
    expect(onEventClick).not.toHaveBeenCalled();
    act(() => giveAnswer('e2', 'yes', async () => {}));
    expect(screen.getByTestId('my-answer')).toHaveTextContent("You're in");
    fireEvent.click(screen.getByRole('button', { name: 'Undo: Not me' }));
    expect(onUndoAnswer).toHaveBeenCalledWith('e2');
  });

  it('a day of the month is not colored nor counted by them', () => {
    const { container } = view([], [ev(2, 'Not me', day(0))]);
    expect(container.querySelector('[aria-label*="1 event"]')).toBeNull();
  });

  it('the search finds one too, says so, and opens it (journeys, Dec 26)', () => {
    const no = ev(2, 'Harborview Dinner', day(5));
    render(
      <EventsView
        eventFilter="ALL" setEventFilter={() => {}} eventSearch="harborview" setEventSearch={() => {}} eventView="list" groupedEvents={[]}
        allEvents={[]} rawEvents={[]} declinedEvents={[no]} saidNoTo={[no, ev(4, 'Harborview, long ago', day(-5))]} onEventClick={onEventClick} currentUserId="me"
      />,
    );
    act(() => { window.dispatchEvent(new Event('bw:open-event-search')); });
    const search = within(screen.getByRole('dialog', { name: 'Search events' }));
    const row = search.getByRole('button', { name: /Harborview Dinner/ });
    expect(row).toHaveTextContent("You can't make it");
    expect(search.queryByText(/long ago/)).toBeNull();
    fireEvent.click(row);
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it('the search finds one of tonight past midnight, until it ends (review of walk 11, 7)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const no = { ...ev(2, 'Harborview Late', '2026-11-21'), time: '22:00', endTime: '02:00' };
      const found = (h: number) => {
        vi.setSystemTime(new Date(2026, 10, 22, h, 30));
        render(
          <EventsView
            eventFilter="ALL" setEventFilter={() => {}} eventSearch="harborview" setEventSearch={() => {}} eventView="list" groupedEvents={[]}
            allEvents={[]} rawEvents={[]} declinedEvents={[]} saidNoTo={[no]} onEventClick={onEventClick} currentUserId="me"
          />,
        );
        act(() => { window.dispatchEvent(new Event('bw:open-event-search')); });
        const there = within(screen.getByRole('dialog', { name: 'Search events' })).queryByRole('button', { name: /Harborview Late/ });
        cleanup();
        return !!there;
      };
      expect([found(0), found(3)]).toEqual([true, false]);
    } finally {
      vi.useRealTimers();
    }
  });
});
