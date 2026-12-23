/**
 * "Payment received" opens Money flow on that entry, lit (Dec 22). The list holds the latest
 * ten: an older one is read by itself. The totals never change because of it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const getTransaction = vi.fn();
vi.mock('@/lib/services/transactions', () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
  getTransaction: (...a: unknown[]) => getTransaction(...a),
}));

import { FinanceExpanded } from '../FinanceExpanded';
import { moneyFlowOf } from '@/test/moneyFlowOf';
import { askSpot, clearSpot, onSpotGone } from '@/lib/spotlight';
import type { Transaction } from '@/lib/services/transactions';

const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const row = (n: number, title: string, date: string, over: Partial<Transaction> = {}) =>
  ({ id: uuid(n), band_id: 'b1', title, amount: 100 + n, type: 'income', category: 'GIG', date, created_at: `${date}T10:00:00Z`, updated_at: `${date}T10:00:00Z`, ...over }) as Transaction;
const list = [row(1, 'Year-end gala', '2026-12-18'), row(2, 'Rooftop Session', '2026-12-10'), row(3, 'Strings', '2026-12-02')];
const old = row(9, 'Summer Fest', '2026-07-04');

const lit = () => [...document.querySelectorAll('[data-spotlight]')].map((el) => el.textContent ?? '');
/** In small steps: what a read brings is drawn between them, as on a device. */
const wait = async (ms: number) => {
  for (let left = ms; left > 0; left -= 100) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 100)); });
};
const ask = (id: string) => act(() => askSpot({ kind: 'transaction', id }));
type Props = Partial<React.ComponentProps<typeof FinanceExpanded>>;
const page = (over: Props = {}) => (
  <FinanceExpanded bandId="b1" onClose={() => {}} flow={moneyFlowOf(900, 100)} transactions={list} {...over} />
);
const titles = () => screen.getAllByRole('button').map((b) => b.textContent ?? '').filter((x) => /Year-end|Rooftop|Strings|Summer/.test(x)).map((x) => x.replace(/GIG.*/, ''));

let said: string[];
let off: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  getTransaction.mockReset();
  said = [];
  off = onSpotGone((line) => said.push(line));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  clearSpot();
  off();
  cleanup();
  vi.useRealTimers();
});

describe('Money flow from a payment notification', () => {
  it('lights that entry in the list, once it was read: it is still there and unchanged', async () => {
    const onRefetch = vi.fn();
    let answer: (v: unknown) => void = () => {};
    getTransaction.mockReturnValue(new Promise((r) => { answer = r; }));
    render(page({ onRefetch }));
    ask(uuid(2));
    await wait(1000);
    expect(lit()).toEqual([]);
    await act(async () => answer({ data: list[1], error: null }));
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/Rooftop Session/);
    expect(document.activeElement?.textContent).toMatch(/Rooftop Session/);
    expect(getTransaction).toHaveBeenCalledTimes(1);
    expect(onRefetch).not.toHaveBeenCalled();
  });

  it('listed this morning and deleted since: one line, and the page is read again', async () => {
    getTransaction.mockResolvedValue({ data: null, error: null });
    const onRefetch = vi.fn();
    render(page({ onRefetch }));
    ask(uuid(2));
    await wait(600);
    expect(lit()).toEqual([]);
    expect(said).toEqual(['This entry is no longer there.']);
    expect(onRefetch).toHaveBeenCalledTimes(1);
  });

  it('listed and corrected since: the page is read again', async () => {
    getTransaction.mockResolvedValue({ data: { ...list[1], type: 'expense' }, error: null });
    const onRefetch = vi.fn();
    render(page({ onRefetch }));
    ask(uuid(2));
    await wait(600);
    expect(onRefetch).toHaveBeenCalledTimes(1);
  });

  it('with no connection the one listed is lit as it was', async () => {
    getTransaction.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(page());
    ask(uuid(2));
    await wait(600);
    expect(lit()[0]).toMatch(/Rooftop Session/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the page could not be read this morning: read again first, then the entry deleted since is said gone', async () => {
    getTransaction.mockResolvedValue({ data: null, error: null });
    const onRefetch = vi.fn();
    const view = render(page({ onRefetch, error: new Error('Failed to fetch') }));
    // As the page's own read does: loading at once, then the list.
    onRefetch.mockImplementation(() => view.rerender(page({ onRefetch, loading: true })));
    ask(uuid(2));
    await wait(1000);
    expect(onRefetch).toHaveBeenCalledTimes(1);
    expect(lit()).toEqual([]);
    view.rerender(page({ onRefetch, transactions: [list[0], list[2]] }));
    await wait(600);
    expect(lit()).toEqual([]);
    expect(said).toEqual(['This entry is no longer there.']);
  });

  it('an older one shown before, tapped again with no connection: lit as it was, nothing calls it unopened', async () => {
    getTransaction.mockResolvedValueOnce({ data: old, error: null }).mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(page());
    ask(old.id);
    await wait(4000);
    ask(old.id);
    await wait(600);
    expect(lit()[0]).toMatch(/Summer Fest/);
    expect(screen.queryByText('Couldn’t open this entry')).toBeNull();
  });

  it('the same notification tapped again after it was deleted: never lit, one line says so', async () => {
    getTransaction.mockResolvedValueOnce({ data: old, error: null });
    render(page());
    ask(old.id);
    await wait(4000);
    expect(titles()).toContain('Summer Fest');
    let answer: (v: unknown) => void = () => {};
    getTransaction.mockReturnValue(new Promise((r) => { answer = r; }));
    ask(old.id);
    await wait(1000);
    expect(lit()).toEqual([]);
    await act(async () => answer({ data: null, error: null }));
    await wait(200);
    expect(said).toEqual(['This entry is no longer there.']);
    expect(titles()).not.toContain('Summer Fest');
  });

  it('another band: the entry of the first one is not listed there', async () => {
    getTransaction.mockResolvedValueOnce({ data: old, error: null });
    const view = render(page());
    ask(old.id);
    await wait(4000);
    expect(titles()).toContain('Summer Fest');
    getTransaction.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    view.rerender(page({ bandId: 'b2' }));
    await wait(300);
    expect(titles()).not.toContain('Summer Fest');
  });

  it('an entry older than the ones listed is shown in its place by date and lit; the totals stay', async () => {
    getTransaction.mockResolvedValue({ data: old, error: null });
    const onRefetch = vi.fn();
    render(page({ onRefetch }));
    const totals = document.body.textContent?.split('Recent activity')[0];
    ask(old.id);
    await wait(600);
    expect(getTransaction).toHaveBeenCalledWith('b1', old.id);
    expect(lit()[0]).toMatch(/Summer Fest/);
    expect(titles()).toEqual(['Year-end gala', 'Rooftop Session', 'Strings', 'Summer Fest']);
    expect(document.body.textContent?.split('Recent activity')[0]).toBe(totals);
    expect(onRefetch).not.toHaveBeenCalled();
    // It stays once the light is out.
    await wait(4000);
    expect(lit()).toEqual([]);
    expect(titles()).toContain('Summer Fest');
  });

  it('a payment that came in after the list was read: shown on top, and the page is read again once', async () => {
    const fresh = row(10, 'Summer Fest deposit', '2026-12-22');
    getTransaction.mockResolvedValue({ data: fresh, error: null });
    const onRefetch = vi.fn();
    const view = render(page({ onRefetch }));
    ask(fresh.id);
    await wait(600);
    expect(titles()[0]).toBe('Summer Fest deposit');
    expect(onRefetch).toHaveBeenCalledTimes(1);
    view.rerender(page({ onRefetch, transactions: [...list] }));
    await wait(600);
    expect(onRefetch).toHaveBeenCalledTimes(1);
    view.rerender(page({ onRefetch, transactions: [fresh, ...list] }));
    await wait(100);
    expect(titles().filter((x) => x === 'Summer Fest deposit')).toHaveLength(1);
  });

  it('gone: one line says so and the list stays', async () => {
    getTransaction.mockResolvedValue({ data: null, error: null });
    render(page());
    ask(old.id);
    await wait(600);
    expect(said).toEqual(['This entry is no longer there.']);
    expect(titles()).toHaveLength(3);
    expect(lit()).toEqual([]);
  });

  it('a read that fails is not "gone": it says so, and Try again finds it', async () => {
    getTransaction.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(page());
    ask(old.id);
    await wait(600);
    expect(said).toEqual([]);
    expect(screen.getByRole('alert').textContent).toMatch(/Couldn’t open this entry/);
    // Long after the first wait is over.
    await wait(40_000);
    getTransaction.mockResolvedValue({ data: old, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(600);
    expect(lit()[0]).toMatch(/Summer Fest/);
    expect(screen.queryByRole('alert')).toBeNull();
  }, 20_000);

  it('a second payment asked for: the first row stays as it was drawn', async () => {
    getTransaction.mockImplementation(async (_band: string, id: string) => ({ data: list.find((r) => r.id === id) ?? null, error: null }));
    render(page());
    const drawn = () => screen.getByText('Rooftop Session').closest('button')!.parentElement;
    ask(uuid(2));
    await wait(600);
    const first = drawn();
    ask(uuid(3));
    await wait(200);
    expect(drawn()).toBe(first);
  });

  it('waits for the list still loading, and never calls the entry gone meanwhile', async () => {
    getTransaction.mockResolvedValue({ data: list[1], error: null });
    const view = render(page({ loading: true, transactions: [] }));
    ask(uuid(2));
    await wait(12_000);
    expect(said).toEqual([]);
    expect(getTransaction).not.toHaveBeenCalled();
    view.rerender(page());
    await wait(400);
    expect(lit()[0]).toMatch(/Rooftop Session/);
  });

  it('deleted later here, it leaves the list without a word', async () => {
    getTransaction.mockResolvedValueOnce({ data: old, error: null }).mockResolvedValue({ data: null, error: null });
    const view = render(page());
    ask(old.id);
    await wait(5000);
    expect(titles()).toContain('Summer Fest');
    // Delete reads the list again.
    view.rerender(page({ transactions: [...list] }));
    await wait(300);
    expect(getTransaction).toHaveBeenCalledTimes(2);
    expect(titles()).toHaveLength(3);
    expect(said).toEqual([]);
  });
});
