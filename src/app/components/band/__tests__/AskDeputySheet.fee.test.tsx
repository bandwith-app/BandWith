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
}));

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

  it('the sheet says the first yes is booked', async () => {
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={member} />);
    await screen.findByLabelText('Fee offered');
    expect(screen.getByText(/The first sub to say yes gets the gig/)).toBeTruthy();
  });
});

describe('the admin reads why a request closed (253)', () => {
  it('"Covered by another sub" for a request another sub took first; "Request cancelled" when withdrawn', async () => {
    const { deputyStatusLabel } = await import('../AskDeputySheet');
    expect(deputyStatusLabel({ status: 'cancelled', closed_reason: 'covered' })).toBe('Covered by another sub');
    expect(deputyStatusLabel({ status: 'cancelled', closed_reason: null })).toBe('Request cancelled');
    expect(deputyStatusLabel({ status: 'available' })).toBe('Available');
  });
});
