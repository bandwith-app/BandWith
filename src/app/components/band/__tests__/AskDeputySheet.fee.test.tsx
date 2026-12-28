import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Audit 12-15 D-14: the fee a sub saw was the replaced member's own fee
// (members see only their own fee). The admin sets the fee in the sheet; left
// empty, each sub gets their usual fee. The member's fee never leaves.

const list = vi.fn();
const listRequests = vi.fn();
const open = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (...a: unknown[]) => list(...a),
  listDeputyRequests: (...a: unknown[]) => listRequests(...a),
  openDeputyRequest: (...a: unknown[]) => open(...a),
  pingDeputyRequest: vi.fn(async () => ({ data: 'sent', error: null })),
  deputiesUnavailable: () => false,
  deputyRequestsUnavailable: () => false,
  getEventCurrency: async (eventId: string) => {
    const r = await gigCurrency(eventId);
    return r === 'FAIL' ? { data: null, error: new Error('offline') } : { data: r, error: null };
  },
  getDeputyRequestCurrency: async (id: string) => {
    const r = await requestCurrency(id);
    return r === 'FAIL' ? { data: null, error: new Error('offline') } : { data: r, error: null };
  },
}));
const gigCurrency = vi.fn(async (_eventId: string): Promise<string | null> => null);
const requestCurrency = vi.fn(async (_id: string): Promise<string | null> => null);

const opened = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { AskDeputySheet } from '../AskDeputySheet';

const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Brooklyn Bowl', dateLabel: 'Fri, Jan 15' };
const sub = { id: 'd1', band_id: 'b1', name: 'Alex Rivera', instrument: 'bass', phone: null, email: null, notes: null, default_fee: 120, user_id: 'u1' };
const member = { userId: 'm1', name: 'Marta', role: 'Bass', fee: 400 };

describe('Find a sub: the fee is the admin\'s choice (D-14)', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue({ data: [sub], error: null });
    listRequests.mockReset().mockResolvedValue({ data: [], error: null });
    open.mockReset().mockResolvedValue({ data: { id: 'r1', token: 't'.repeat(64) }, error: null });
  });

  it('left empty: the sub\'s usual fee, never the replaced member\'s', async () => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} formatFee={(n) => `$${n}`} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ask in the app/ }));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(open.mock.calls[0][0].fee).toBe(120);
    expect(screen.queryByText(/\$400|400/)).toBeNull();
  });

  it('set by the admin: that fee goes to every sub asked', async () => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} formatFee={(n) => `$${n}`} />);
    fireEvent.change(await screen.findByLabelText('Fee offered'), { target: { value: '175' } });
    fireEvent.click(screen.getByRole('button', { name: /Ask in the app/ }));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(open.mock.calls[0][0].fee).toBe(175);
  });

  it('asked already: its button is no longer the one to press (walk B6)', async () => {
    const { rerender } = render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    expect((await screen.findByRole('button', { name: /Ask in the app/ })).className).toContain('bg-accent');
    rerender(<div />);
    listRequests.mockResolvedValue({ data: [{ id: 'r1', event_id: 'e1', deputy_id: 'd1', deputy_name: 'Alex Rivera', replaces_user_id: 'm1', role: 'Bass', fee_offered: 120, token: 't', status: 'pending', reply_note: null, responded_at: null, closed_reason: null, changes: [], created_at: '2027-01-01T10:00:00Z' }], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    await screen.findByText(/Asked · no answer yet/);
    expect(screen.getByRole('button', { name: /Ask in the app/ }).className).not.toContain('bg-accent');
  });

  it('the sheet says the first yes is booked', async () => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    await screen.findByLabelText('Fee offered');
    expect(screen.getByText(/The first sub to say yes gets the gig/)).toBeTruthy();
  });

  it('the people come before how it works, and a sub with only an email has a main button too', async () => {
    list.mockResolvedValue({ data: [{ ...sub, user_id: null, email: 'alex@example.com' }], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    const email = await screen.findByRole('button', { name: 'Email' });
    expect(email.className).toContain('bg-accent');
    const how = screen.getByText(/^Send a request for/);
    expect(email.compareDocumentPosition(how) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('the admin reads why a request closed (253)', () => {
  it('"Covered by another sub" for a request another sub took first; "Request cancelled" when withdrawn', async () => {
    const { deputyStatusLabel } = await import('../AskDeputySheet');
    expect(deputyStatusLabel({ status: 'cancelled', closed_reason: 'covered' })).toBe('Covered by another sub');
    expect(deputyStatusLabel({ status: 'cancelled', closed_reason: null })).toBe('Request canceled');
    expect(deputyStatusLabel({ status: 'available' })).toBe('Accepted');
  });
});

// Final audit #3: the fee typed is read as people write amounts; an empty field
// is the only way to the sub's usual fee, and text that is not an amount sends nothing.
describe('Find a sub: the fee typed (final audit #3)', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue({ data: [sub], error: null });
    listRequests.mockReset().mockResolvedValue({ data: [], error: null });
    open.mockReset().mockResolvedValue({ data: { id: 'r1', token: 't'.repeat(64) }, error: null });
  });
  const offer = async (typed: string) => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    fireEvent.change(await screen.findByLabelText('Fee offered'), { target: { value: typed } });
    fireEvent.click(screen.getByRole('button', { name: /Ask in the app/ }));
  };

  it.each([
    ['1,200', 1200],
    ['1.250,00', 1250],
    ['1,250.50', 1250.5],
    ['0', 0],
  ])('"%s" offers %s', async (typed, fee) => {
    await offer(typed);
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(open.mock.calls[0][0].fee).toBe(fee);
  });

  it('text that is not an amount sends no request and says so', async () => {
    await offer('12 bucks');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });
});

// Final audit #4: a new request after a cancelled one goes out with its own fee, to the cent.
describe('Find a sub: a new request after a cancelled one (final audit #4)', () => {
  const withEmail = { ...sub, email: 'alex@example.com' };
  const cancelled = {
    id: 'r0', token: 'c'.repeat(64), event_id: 'e1', deputy_id: 'd1', deputy_name: 'Alex Rivera', status: 'cancelled',
    role: 'Old part', fee_offered: 150, created_at: '2099-01-01T00:00:00Z', responded_at: null, changes: [],
  };
  beforeEach(() => {
    opened.urls.length = 0;
    list.mockReset().mockResolvedValue({ data: [withEmail], error: null });
    listRequests.mockReset().mockResolvedValue({ data: [cancelled], error: null });
    open.mockReset().mockResolvedValue({ data: { id: 'r2', token: 'n'.repeat(64) }, error: null });
  });

  it('the message offers the new fee, cents kept, not the cancelled request\'s', async () => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    fireEvent.change(await screen.findByLabelText('Fee offered'), { target: { value: '200.50' } });
    fireEvent.click(await screen.findByRole('button', { name: /Email/ }));
    await waitFor(() => expect(opened.urls.length).toBe(1));
    expect(open.mock.calls[0][0].fee).toBe(200.5);
    const body = decodeURIComponent(opened.urls[0]);
    expect(body).toContain('200.50');
    expect(body).not.toContain('150');
    expect(body).not.toContain('Old part');
    expect(body).toContain('n'.repeat(64));
  });
});

// Re-audit #2 (final audit 12-18): a request already out (its token reused) is
// described with what it stores, never the fee typed now for another sub; and
// every fee is written in the request's currency (the gig's), not the band's today.
describe('Find a sub: the message says what the request stores (re-audit #2)', () => {
  const withEmail = { ...sub, email: 'alex@example.com' };
  const live = (o: Record<string, unknown>) => ({
    id: 'r1', token: 'l'.repeat(64), event_id: 'e1', deputy_id: 'd1', deputy_name: 'Alex Rivera', status: 'pending',
    role: null, fee_offered: null, currency: 'USD', created_at: '2099-01-01T00:00:00Z', responded_at: null, changes: [], ...o,
  });
  const email = async (typed?: string) => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    if (typed !== undefined) fireEvent.change(await screen.findByLabelText('Fee offered'), { target: { value: typed } });
    fireEvent.click(await screen.findByRole('button', { name: /Email/ }));
    await waitFor(() => expect(opened.urls.length).toBe(1));
    return decodeURIComponent(opened.urls[0]);
  };
  beforeEach(() => {
    opened.urls.length = 0;
    list.mockReset().mockResolvedValue({ data: [withEmail], error: null });
    open.mockReset().mockResolvedValue({ data: { id: 'r2', token: 'n'.repeat(64) }, error: null });
    gigCurrency.mockReset().mockResolvedValue('EUR');
    requestCurrency.mockReset().mockResolvedValue('EUR');
  });

  it('resent with no fee stored: no fee line, whatever is typed now', async () => {
    listRequests.mockReset().mockResolvedValue({ data: [live({})], error: null });
    const body = await email('200.50');
    expect(open).not.toHaveBeenCalled();
    expect(body).toContain('l'.repeat(64));
    expect(body).not.toMatch(/200[.,]50|120/);
  });

  it("resent with a fee stored: that fee, in the request's currency", async () => {
    listRequests.mockReset().mockResolvedValue({ data: [live({ fee_offered: 150, currency: 'GBP' })], error: null });
    const body = await email('200.50');
    expect(body).toMatch(/Fee: £150(?![0-9])/);
    expect(body).not.toMatch(/200[.,]50|\$/);
  });

  it("a new request: the typed fee in the gig's currency (a EUR gig in a band priced in dollars now)", async () => {
    listRequests.mockReset().mockResolvedValue({ data: [], error: null });
    const body = await email('200.50');
    expect(open.mock.calls[0][0].fee).toBe(200.5);
    expect(body).toContain('€200.50');
    expect(gigCurrency).toHaveBeenCalledWith('e1');
  });
});

// Round 3 (#2): the admin sees the offer's real currency, the message uses the created
// request's stored currency, and a currency that can't be read is never guessed.
describe('Find a sub: the currency is the request\'s, never guessed (re-audit r3 #2)', () => {
  const withEmail = { ...sub, email: 'alex@example.com' };
  beforeEach(() => {
    opened.urls.length = 0;
    list.mockReset().mockResolvedValue({ data: [withEmail], error: null });
    listRequests.mockReset().mockResolvedValue({ data: [], error: null });
    open.mockReset().mockResolvedValue({ data: { id: 'r2', token: 'n'.repeat(64) }, error: null });
    gigCurrency.mockReset().mockResolvedValue('EUR');
    requestCurrency.mockReset().mockResolvedValue('EUR');
  });

  it("the fee field shows the gig's currency (EUR in a band priced in dollars)", async () => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    expect(await screen.findByTestId('deputy-fee-currency')).toHaveProperty('textContent', '€ EUR');
  });

  // Simulator gate 12-18 #3: a sub's usual fee is saved with no currency, so it is
  // shown as the number it is, never with the gig's (or the band's) symbol guessed.
  it('the usual fee is shown without a guessed currency symbol', async () => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    await screen.findByTestId('deputy-fee-currency');
    expect(screen.getByText(/usual fee 120(?![\d.,])/)).toBeTruthy();
    expect(screen.queryByText(/usual fee [€$£]/)).toBeNull();
  });

  it("the message uses the created request's stored currency", async () => {
    requestCurrency.mockResolvedValue('GBP');
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    fireEvent.change(await screen.findByLabelText('Fee offered'), { target: { value: '200.50' } });
    fireEvent.click(await screen.findByRole('button', { name: /Email/ }));
    await waitFor(() => expect(opened.urls.length).toBe(1));
    expect(requestCurrency).toHaveBeenCalledWith('r2');
    expect(decodeURIComponent(opened.urls[0])).toContain('£200.50');
  });

  it("a currency that can't be read: nothing is asked, the sheet says to try again", async () => {
    gigCurrency.mockResolvedValue('FAIL');
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    fireEvent.change(await screen.findByLabelText('Fee offered'), { target: { value: '200' } });
    fireEvent.click(await screen.findByRole('button', { name: /Email/ }));
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn’t read this gig’s currency");
    expect(open).not.toHaveBeenCalled();
    expect(opened.urls.length).toBe(0);
    expect(screen.queryByText(/usual fee \$/)).toBeNull();
    // Back online: the next tap reads it again and goes out.
    gigCurrency.mockResolvedValue('EUR');
    fireEvent.click(screen.getByRole('button', { name: /Email/ }));
    await waitFor(() => expect(opened.urls.length).toBe(1));
    expect(decodeURIComponent(opened.urls[0])).toContain('€200');
  });
});
