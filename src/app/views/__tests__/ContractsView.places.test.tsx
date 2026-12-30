/** The documents by whose turn it is: yours first, then the client's, then what is done (folded when long). */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

const doc = (id: string, title: string, over: Record<string, unknown>) => ({
  id, band_id: 'b-1', event_id: null, title, type: 'contract', status: 'draft', event_name: null, content: 'Two sets of 45 minutes.', version: 1, created_at: '2026-11-01T10:00:00Z', ...over,
});
const signed = (n: number) => doc(`s-${n}`, `Signed agreement ${n}`, { status: 'signed', sent_at: '2026-10-01T10:00:00Z', signed_at: '2026-10-05T10:00:00Z', file_url: 'signed.pdf' });
let docs: unknown[] = [];
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({ data: docs, error: null })),
  listLinkableEvents: vi.fn(async () => []),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const shell = vi.hoisted(() => ({ now: null as 'rail' | 'top' | null }));
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<object>()), useHubShell: () => shell.now }));
// HubLayout reads the window itself: the same wide one.
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return {
    ...real,
    useRailLayout: () => {
      const layout = real.useRailLayout();
      return shell.now === 'rail' ? { ...layout, wide: true, rail: false, twoPane: true, navDock: 'left' as const } : layout;
    },
  };
});

import { ContractsView } from '../ContractsView';
import { handleBackFromStack } from '@/lib/backStack';

afterEach(cleanup);
const titles = (el: HTMLElement) => within(el).queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('Contracts & docs, by whose turn it is', () => {
  it('a draft is my turn, a sent one waits for the client, a signed one is done; in this order', async () => {
    docs = [signed(1), doc('w', 'Gala agreement', { status: 'sent', sent_at: '2026-11-10T10:00:00Z' }), doc('d', 'Rooftop agreement', {})];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const turn = await screen.findByTestId('docs-turn');
    const waiting = screen.getByTestId('docs-waiting');
    const done = screen.getByTestId('docs-done');
    expect([titles(turn), titles(waiting), titles(done)]).toEqual([['Rooftop agreement'], ['Gala agreement'], ['Signed agreement 1']]);
    expect(turn.compareDocumentPosition(waiting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(waiting.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('more than three done, with others: folded with their number, opened with a tap', async () => {
    docs = [doc('d', 'Rooftop agreement', {}), ...[1, 2, 3, 4].map(signed)];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const head = within(await screen.findByTestId('docs-done')).getByRole('button', { name: /^Done · 4/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(titles(screen.getByTestId('docs-done'))).toEqual([]);
    fireEvent.click(head);
    expect(titles(screen.getByTestId('docs-done'))).toHaveLength(4);
  });

  it('only done ones: nothing is folded', async () => {
    docs = [1, 2, 3, 4].map(signed);
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    expect(titles(await screen.findByTestId('docs-done'))).toHaveLength(4);
  });
});

describe('two columns: the paper whose turn it is stands beside the list (owner, Dec 27)', () => {
  const draw = (list: unknown[]) => {
    docs = list;
    shell.now = 'rail';
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
  };
  afterEach(() => void (shell.now = null));
  const sent = doc('w', 'Gala agreement', { status: 'sent', sent_at: '2026-11-10T10:00:00Z' });

  it('mine first, before the client’s; its next step is on its page only, and Back leaves the page', async () => {
    draw([signed(1), sent, doc('d', 'Rooftop agreement', {})]);
    const page = await screen.findByRole('region', { name: /Rooftop agreement/ });
    expect(page.contains(document.activeElement)).toBe(false);
    expect(document.querySelector('.bw-hub-list [aria-current="true"]')?.textContent).toContain('Rooftop agreement');
    expect(within(screen.getByTestId('docs-turn')).queryByRole('button', { name: /^(Send|Edit): Rooftop agreement/ })).toBeNull();
    expect(handleBackFromStack()).toBe(false);
  });

  it('another one tapped is open in its place', async () => {
    draw([sent, doc('d', 'Rooftop agreement', {})]);
    await screen.findByRole('region', { name: /Rooftop agreement/ });
    fireEvent.click(screen.getByRole('heading', { level: 3, name: 'Gala agreement' }));
    expect(await screen.findByRole('region', { name: /Gala agreement/ })).toBeTruthy();
    await waitFor(() => expect(document.querySelectorAll('[data-bw-beside]')).toHaveLength(1));
  });

  it('a new contract for a gig stands there: no other paper is marked as the open one; a paper tapped is', async () => {
    docs = [sent, doc('d', 'Rooftop agreement', {})];
    shell.now = 'rail';
    render(<ContractsView onBack={() => {}} bandId="b-1" prefill={{ eventId: null, eventName: 'Pier Party', clientName: 'Emma Parker', clientEmail: '', eventDate: '2026-11-21' }} />);
    await screen.findByTestId('contract-form');
    await screen.findByRole('heading', { level: 3, name: 'Gala agreement' });
    expect(document.querySelector('.bw-hub-list [aria-current="true"]')).toBeNull();
    fireEvent.click(screen.getByRole('heading', { level: 3, name: 'Gala agreement' }));
    await waitFor(() => expect(document.querySelector('.bw-hub-list [aria-current="true"]')?.textContent).toContain('Gala agreement'));
  });

  it('no paper yet: nothing beside its next step', async () => {
    draw([]);
    expect(await screen.findByText('No documents yet')).toBeTruthy();
    expect(document.querySelector('[data-bw-beside]')).toBeNull();
  });
});

it('folded while its form is being written in: the same field, with the focus and the words', async () => {
  docs = [doc('d', 'Rooftop agreement', {})];
  shell.now = 'top';
  const view = render(<ContractsView onBack={() => {}} bandId="b-1" />);
  fireEvent.click(await screen.findByRole('heading', { level: 3, name: 'Rooftop agreement' }));
  fireEvent.click(within(await screen.findByTestId('doc-detail')).getByRole('button', { name: /^Edit/ }));
  const title = within(await screen.findByTestId('contract-form')).getByDisplayValue<HTMLInputElement>('Rooftop agreement');
  title.focus();
  fireEvent.change(title, { target: { value: 'Pier agreement' } });
  shell.now = null;
  view.rerender(<ContractsView onBack={() => {}} bandId="b-1" />);
  expect(document.activeElement).toBe(title);
  expect(title.value).toBe('Pier agreement');
});

describe('upright, the list behind a paper being made or edited is dimmed, as Repertoire’s is', () => {
  const page = document as unknown as { elementFromPoint?: () => Element | null };
  beforeEach(() => void (page.elementFromPoint = () => null));
  afterEach(() => {
    shell.now = null;
    delete page.elementFromPoint;
  });
  const scrim = () => document.querySelector<HTMLElement>('.bw-hub-scrim');
  const draw = async (list = [doc('d', 'Rooftop agreement', {})]) => {
    docs = list;
    shell.now = 'top';
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await screen.findByRole('heading', { level: 3, name: 'Rooftop agreement' });
    expect(scrim()).toBeNull();
  };

  it('choosing its gig: a tap there leaves it', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: /^New contract/ }));
    await waitFor(() => expect(scrim()).toBeTruthy());
    fireEvent.click(scrim()!);
    await waitFor(() => expect(scrim()).toBeNull());
    expect(screen.queryByText('Which gig is it for?')).toBeNull();
  });

  it('written in: a tap there asks first, and the words stay', async () => {
    await draw();
    fireEvent.click(screen.getByRole('heading', { level: 3, name: 'Rooftop agreement' }));
    fireEvent.click(within(await screen.findByTestId('doc-detail')).getByRole('button', { name: /^Edit/ }));
    const form = await screen.findByTestId('contract-form');
    expect(scrim()).toBeTruthy();
    const title = within(form).getByDisplayValue('Rooftop agreement');
    fireEvent.change(title, { target: { value: 'Pier agreement' } });
    fireEvent.click(scrim()!);
    expect(await screen.findByRole('button', { name: /^Discard/ })).toBeTruthy();
    expect(screen.getByTestId('contract-form').contains(title)).toBe(true);
    expect((title as HTMLInputElement).value).toBe('Pier agreement');
  });

  it('a tap on the other tab goes there at once; with something written, once it is discarded', async () => {
    await draw([doc('d', 'Rooftop agreement', {}), doc('r', 'Stage rider', { type: 'rider' })]);
    const tab = (name: RegExp) => screen.getByRole('tab', { name, hidden: true });
    const tap = (name: RegExp) => {
      page.elementFromPoint = () => tab(name);
      fireEvent.click(scrim()!);
    };
    fireEvent.click(screen.getByRole('heading', { level: 3, name: 'Rooftop agreement' }));
    await waitFor(() => expect(scrim()).toBeTruthy());
    tap(/^Riders/);
    await waitFor(() => expect(tab(/^Riders/).getAttribute('aria-selected')).toBe('true'));
    await waitFor(() => expect(scrim()).toBeNull());

    fireEvent.click(tab(/^All/));
    fireEvent.click(await screen.findByRole('heading', { level: 3, name: 'Rooftop agreement' }));
    fireEvent.click(within(await screen.findByTestId('doc-detail')).getByRole('button', { name: /^Edit/ }));
    fireEvent.change(within(await screen.findByTestId('contract-form')).getByDisplayValue('Rooftop agreement'), { target: { value: 'Pier agreement' } });
    tap(/^Riders/);
    const discard = await screen.findByRole('button', { name: /^Discard/ });
    expect(tab(/^Riders/).getAttribute('aria-selected')).toBe('false');
    fireEvent.click(discard);
    await waitFor(() => expect(tab(/^Riders/).getAttribute('aria-selected')).toBe('true'));
    await waitFor(() => expect(screen.queryByTestId('contract-form')).toBeNull());
  });

  it('written in: a tap over a row’s Send, seen through the dimming, never sends', async () => {
    await draw();
    fireEvent.click(screen.getByRole('heading', { level: 3, name: 'Rooftop agreement' }));
    fireEvent.click(within(await screen.findByTestId('doc-detail')).getByRole('button', { name: /^Edit/ }));
    const form = await screen.findByTestId('contract-form');
    fireEvent.change(within(form).getByDisplayValue('Rooftop agreement'), { target: { value: 'Pier agreement' } });
    const send = within(screen.getByTestId('docs-turn')).getByRole('button', { name: /^Send/, hidden: true });
    const pressed = vi.fn();
    send.addEventListener('click', pressed);
    page.elementFromPoint = () => send;
    fireEvent.click(scrim()!);
    expect(await screen.findByRole('button', { name: /^Discard/ })).toBeTruthy();
    expect(pressed).not.toHaveBeenCalled();
  });
});

// Walk 11, L4: a rider of a gig already played was "Expired" under Your turn, with a Resend that wrote to the venue.
describe.each([['a phone', null], ['two columns', 'rail' as const]])('a rider whose gig has been played, on %s', (_name, now) => {
  const rider = (over: Record<string, unknown>) => doc('r', 'Rooftop rider', { type: 'rider', event_date: '2026-10-10', client_email: 'venue@example.com', ...over });
  beforeEach(() => void (shell.now = now));
  afterEach(() => void (shell.now = null));

  it.each([['sent', { status: 'sent', sent_at: '2026-10-01T10:00:00Z' }], ['never sent', {}]])('%s: done, not expired, nothing to send', async (_what, over) => {
    docs = [rider(over)];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    expect(titles(await screen.findByTestId('docs-done'))).toEqual(['Rooftop rider']);
    expect(screen.queryByTestId('docs-turn')).toBeNull();
    expect(screen.queryByText(/Expired/)).toBeNull();
    if (!now) fireEvent.click(screen.getByRole('heading', { level: 3, name: 'Rooftop rider' }));
    await waitFor(() => expect(screen.getByTestId('doc-actions')).toBeTruthy());
    expect(screen.queryAllByRole('button', { name: /^(Send|Resend)/ })).toEqual([]);
    fireEvent.click(screen.getAllByRole('button', { name: /^Actions for Rooftop rider/ })[0]);
    await screen.findByRole('button', { name: /^(Open PDF|Download PDF)/ });
    expect(screen.queryAllByRole('button', { name: /^(Send|Resend)/ })).toEqual([]);
  });

  it('for a gig ahead it is sent and sent again as before; a contract of a past gig is still my turn', async () => {
    docs = [rider({ event_date: '2099-10-10', status: 'sent', sent_at: '2026-10-01T10:00:00Z' }), doc('c', 'Gala agreement', { status: 'sent', sent_at: '2026-10-01T10:00:00Z', event_date: '2026-10-10' })];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    expect(titles(await screen.findByTestId('docs-done'))).toEqual(['Rooftop rider']);
    expect(titles(screen.getByTestId('docs-turn'))).toEqual(['Gala agreement']);
    expect(screen.getAllByText(/Expired/).length).toBeGreaterThan(0);
  });
});

describe('the right side says what the list knows', () => {
  it('a kind and a search that show none: no document is offered to pick', async () => {
    shell.now = 'rail';
    docs = [doc('d', 'Rooftop agreement', {}), doc('r', 'Stage plot', { type: 'rider' })];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    await screen.findByTestId('docs-turn');
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'rooftop' } });
    fireEvent.click(screen.getByRole('tab', { name: /^Riders/ }));
    await waitFor(() => expect(screen.queryByTestId('docs-turn')).toBeNull());
    await waitFor(() => expect(document.querySelector('[data-start-page]')).toBeTruthy());
    expect(document.querySelector('[data-start-page]')!.textContent).not.toContain('Pick a document');
    shell.now = null;
  });
});
