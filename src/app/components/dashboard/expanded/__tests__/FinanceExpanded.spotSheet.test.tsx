/** A payment notification while an entry is open in Money flow (Dec 22). In real time: the sheet leaves with an animation. */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/services/transactions', () => ({ createTransaction: vi.fn(), updateTransaction: vi.fn(), deleteTransaction: vi.fn(), getTransaction: vi.fn(async (_band: string, id: string) => ({ data: list.find((x) => x.id === id) ?? null, error: null })) }));
// Rendering the sheet is slow on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

import { FinanceExpanded } from '../FinanceExpanded';
import { askSpot, clearSpot } from '@/lib/spotlight';
import type { Transaction } from '@/lib/services/transactions';

const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const row = (n: number, title: string, date: string) =>
  ({ id: uuid(n), band_id: 'b1', title, amount: 100 + n, type: 'income', category: 'GIG', date, created_at: `${date}T10:00:00Z`, updated_at: `${date}T10:00:00Z` }) as Transaction;
const list = [row(1, 'Year-end gala', '2026-12-18'), row(3, 'Strings', '2026-12-02')];
const lit = () => [...document.querySelectorAll('[data-spotlight]')].map((el) => el.textContent ?? '');
const page = () => <FinanceExpanded bandId="b1" onClose={() => {}} transactions={list} />;

afterEach(() => {
  clearSpot();
  cleanup();
});

it('an entry open with nothing typed makes way for the one asked for; one being typed stays', async () => {
  render(page());
  fireEvent.click(screen.getByRole('button', { name: /Strings/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Edit transaction' });
  fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'Strings, 2 sets' } });
  act(() => askSpot({ kind: 'transaction', id: uuid(1) }));
  await act(async () => { await new Promise((r) => setTimeout(r, 1200)); });
  expect((within(screen.getByRole('dialog', { name: 'Edit transaction' })).getByLabelText('Description') as HTMLInputElement).value).toBe('Strings, 2 sets');
  fireEvent.change(within(sheet).getByLabelText('Description'), { target: { value: 'Strings' } });
  act(() => askSpot({ kind: 'transaction', id: uuid(1) }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 10_000 });
  await waitFor(() => expect(lit()[0]).toMatch(/Year-end gala/), { timeout: 10_000 });
});
