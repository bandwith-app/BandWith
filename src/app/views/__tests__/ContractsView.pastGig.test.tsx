/** Walk 11: a contract never signed isn't sent to the client once its gig is over; not before that, on the band's clock too. */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, within } from '@testing-library/react';

const doc = (over: Record<string, unknown>) => ({
  id: 'd', band_id: 'b-1', event_id: 'g-1', title: 'Pier agreement', type: 'contract', status: 'sent', sent_at: '2026-11-10T10:00:00Z', event_name: 'Pier Night', event_date: '2026-11-21',
  client_name: 'Noa Reyes', client_email: 'noa@example.com', content: 'Two sets of 45 minutes.', view_token: 'v', version: 1, created_at: '2026-11-01T10:00:00Z', ...over,
});
const h = vi.hoisted(() => ({ docs: [] as unknown[], dates: {} as Record<string, unknown>, shell: null as 'rail' | null }));
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({ data: h.docs, error: null })),
  linkedGigDates: vi.fn(async () => h.dates),
  listLinkableEvents: vi.fn(async () => []),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
}));
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<object>()), useHubShell: () => h.shell }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ContractsView } from '../ContractsView';
import { setBandZones } from '@/lib/gigTiming';

const night = (over: object = {}) => ({ id: 'g-1', event_date: '2026-11-21', start_time: '22:00', end_time: '02:00', is_recurring: false, ...over });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  h.dates = { 'g-1': night() };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setBandZones([]);
  h.shell = null;
});

const SENDS = /^(Send|Send again|Resend|Resend to client|Send to client)(:|$)/;
/** What the ··· and the open page offer, from the list. */
async function offered(columns: 'one' | 'two', at: Date, over: Record<string, unknown> = {}) {
  vi.setSystemTime(at);
  h.docs = [doc(over)];
  h.shell = columns === 'two' ? 'rail' : null;
  render(<ContractsView onBack={() => {}} bandId="b-1" />);
  await screen.findByRole('heading', { level: 3, name: 'Pier agreement' });
  // Its gig's hours are read after the list.
  await act(async () => void (await Promise.resolve()));
  fireEvent.click(screen.getByRole('button', { name: 'Actions for Pier agreement' }));
  const menu = await screen.findByRole('dialog');
  const words = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim());
  const inMenu = words(menu);
  fireEvent.click(within(menu).getByRole('button', { name: 'View' }));
  // Beside the list on two columns, a sheet over it on one.
  const page = columns === 'two' ? await screen.findByTestId('doc-detail') : (await screen.findByTestId('doc-actions')).closest<HTMLElement>('[role="dialog"]')!;
  return { inMenu, onPage: words(page) };
}
const has = (list: string[], re: RegExp) => list.some((x) => re.test(x));

for (const columns of ['one', 'two'] as const)
  describe(`${columns} column${columns === 'two' ? 's' : ''}`, () => {
    for (const status of ['sent', 'viewed', 'draft'])
      it(`${status}, its gig over: Edit and Mark as signed, nothing to send`, async () => {
        const { inMenu, onPage } = await offered(columns, new Date(2026, 10, 24, 12), { status });
        for (const list of [inMenu, onPage]) {
          expect(list.filter((x) => SENDS.test(x))).toEqual([]);
          expect(has(list, /^Edit/)).toBe(true);
          expect(has(list, /^Mark as signed/)).toBe(true);
        }
      });

    it('moved to a day to come: it can be sent again', async () => {
      h.dates = { 'g-1': night({ event_date: '2026-12-12' }) };
      const { inMenu, onPage } = await offered(columns, new Date(2026, 10, 24, 12), { event_date: '2026-12-12' });
      expect(has(inMenu, SENDS)).toBe(true);
      expect(has(onPage, SENDS)).toBe(true);
    });

    for (const type of ['contract', 'rider']) {
      it(`${type}: past midnight, the show still on, it can be sent; once it ends, it can’t`, async () => {
        const on = await offered(columns, new Date(2026, 10, 22, 0, 30), { type });
        expect(has(on.inMenu, SENDS) && has(on.onPage, SENDS)).toBe(true);
        cleanup();
        const over = await offered(columns, new Date(2026, 10, 22, 2, 30), { type });
        expect(has(over.inMenu, SENDS) || has(over.onPage, SENDS)).toBe(false);
      });
      it(`${type}: hours before the show on the band’s clock, past midnight on the phone’s`, async () => {
        // A phone six hours ahead of the band, wherever this runs: whole hours behind UTC.
        const behind = new Date().getTimezoneOffset() / 60 + 6;
        setBandZones([{ id: 'b-1', time_zone: `Etc/GMT${behind >= 0 ? '+' : ''}${behind}` }]);
        h.dates = { 'g-1': night({ start_time: '20:00', end_time: '23:00' }) };
        const { inMenu, onPage } = await offered(columns, new Date(2026, 10, 22, 0, 30), { type });
        expect(has(inMenu, SENDS) && has(onPage, SENDS)).toBe(true);
      });
    }
  });
