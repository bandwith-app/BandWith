/**
 * Fee & payouts of a gig while its payouts are read again, over the real lineup hook:
 * the rows on screen keep what they said, and nothing is paid, confirmed or marked from
 * them until newer rows take their place. Made-up band.
 *
 * The guest is on the lineup but not on the band's roster: their name is a read of its
 * own, after the lineup and the payouts have both landed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const answer = async () => ({ data: [{ user_id: 'u-9', status: 'confirmed', role: 'Bass' }], error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (ok: any, no: any) => answer().then(ok, no) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn(async () => ({ data: [], error: null })) } };
});
const pay = vi.hoisted(() => ({
  money: vi.fn(),
  one: vi.fn(async (_event: string, userId: string) => ({ data: { user_id: userId, paid_at: '2026-12-22T20:00:00Z' }, error: null })),
  received: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/payouts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/payouts')>()),
  getEventMemberPayouts: pay.money,
  payMember: pay.one,
  confirmPayoutReceived: pay.received,
}));
const names = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/services/lineupNames', () => ({ lineupNames: names.read }));

import { useEventMembers } from '../useEventMembers';
import { FeePayoutsContent } from '../FeePayoutsContent';
import { PayoutSheet } from '../PayoutSheet';

const ANA = new Map([['u-9', 'Ana Ruiz']]);
const band = { id: 'band-1', members: [] };
const opts = { eventId: 'evt-1', bandId: 'band-1', currentUserId: 'u-1', bands: [band], selectedBand: band } as any;
const down = { data: [], error: new Error('down'), detailsSupported: true, receiptsSupported: true };
const fees = (row: Record<string, unknown> = {}) => ({
  data: [{ event_id: 'evt-1', user_id: 'u-9', fee: 250, paid_at: null, paid_method: null, received_at: null, ...row }],
  error: null,
  detailsSupported: true,
  receiptsSupported: true,
});
const sent = { paid_at: '2026-12-22T20:00:00Z', paid_method: 'cash', paid_on: '2026-12-22' };
const money = (n: number) => `$${n}`;

let hook: ReturnType<typeof useEventMembers>;
/** Put together as EventDetail does. `me`: the guest, on their own fee. `sheet`: "How and when" is open. */
function Page({ me, sheet, fund = 0 }: { me?: boolean; sheet?: boolean; fund?: number }) {
  hook = useEventMembers(me ? { ...opts, currentUserId: 'u-9' } : opts);
  const rows = hook.members ?? [];
  return (
    <>
      <FeePayoutsContent
        isAdmin={!me}
        feeLabel="Fee"
        feeValue=""
        members={rows}
        bandFund={fund}
        bandFundPct={null}
        paidSupported={hook.paidSupported}
        receiptsOn={hook.receiptsSupported}
        formatMoney={money}
        old={hook.payoutsOld}
        onSetPaid={(id) => void hook.setPaid(id, true)}
        ownPayout={me ? rows[0] : undefined}
        onConfirmReceived={() => void hook.confirmReceived()}
      />
      {sheet && (
        <PayoutSheet
          open={rows.length > 0}
          onClose={() => {}}
          who="Ana Ruiz"
          amount={money(rows[0]?.fee ?? 0)}
          today="2026-12-22"
          old={hook.payoutsOld}
          onConfirm={() => void hook.setPaid('u-9', true)}
          awaitsReceipt
        />
      )}
    </>
  );
}

const button = (name: string | RegExp) => screen.getByRole('button', { name, hidden: true });
const noButton = (name: string | RegExp) => expect(screen.queryByRole('button', { name, hidden: true })).toBeNull();
const pause = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

/** Only the payouts fail to load again. */
async function payoutsFail() {
  pay.money.mockResolvedValueOnce(down);
  act(() => void hook.reload());
  await waitFor(() => expect(hook.payoutsOld).toBe(true));
  await waitFor(() => expect(hook.members?.[0].feeUnknown).toBe(true));
}
/** Then the lineup and the payouts land; the guest's name only when the returned function runs. */
async function bothLand(then: ReturnType<typeof fees>) {
  let name = () => {};
  const calls = pay.money.mock.calls.length;
  pay.money.mockResolvedValueOnce(then);
  names.read.mockImplementationOnce(() => new Promise((ok) => (name = () => ok(ANA))));
  act(() => void hook.reload());
  await waitFor(() => expect(pay.money).toHaveBeenCalledTimes(calls + 1));
  await pause(30);
  return () => act(async () => name());
}

beforeEach(() => {
  pay.money.mockReset();
  pay.money.mockResolvedValue(fees());
  names.read.mockReset();
  names.read.mockResolvedValue(ANA);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('payouts read again', () => {
  it('an admin: $250 stays $250 meanwhile, and Pay comes back with the new rows, not before', async () => {
    render(<Page />);
    await waitFor(() => expect(button('Mark as sent: Ana Ruiz')).toBeEnabled());
    await payoutsFail();
    expect(screen.getAllByText('$250').length).toBeGreaterThan(0);
    expect(screen.queryByText('$0')).toBeNull();
    expect(screen.getByTestId('payouts-old')).toBeInTheDocument();
    expect(button('Mark as sent: Ana Ruiz')).toBeDisabled();

    // Someone else paid them in cash.
    const nameArrives = await bothLand(fees(sent));
    expect(screen.getByTestId('payouts-old')).toBeInTheDocument();
    expect(button('Mark as sent: Ana Ruiz')).toBeDisabled();
    await act(async () => void expect(await hook.setPaid('u-9', true)).toBe(false));
    expect(pay.one).not.toHaveBeenCalled();

    await nameArrives();
    expect(screen.queryByTestId('payouts-old')).toBeNull();
    noButton('Mark as sent: Ana Ruiz');
    expect(screen.getByText(/^Sent · Cash/)).toBeInTheDocument();
    expect(screen.getAllByText('$250').length).toBeGreaterThan(0);
  });

  it('a row already paid stays paid meanwhile', async () => {
    pay.money.mockResolvedValueOnce(fees(sent));
    render(<Page />);
    await screen.findByText(/^Sent · Cash/);
    await payoutsFail();
    expect(screen.getByText(/^Sent · Cash/)).toBeInTheDocument();
    expect(screen.getAllByText('$250').length).toBeGreaterThan(0);
    noButton('Mark as sent: Ana Ruiz');
  });

  it('a member: their payout and "Received" stay on the page, off until the new rows are there', async () => {
    pay.money.mockResolvedValueOnce(fees(sent));
    render(<Page me />);
    await waitFor(() => expect(button('Received')).toBeEnabled());
    await payoutsFail();
    expect(screen.getByText(/^Sent · Cash/)).toBeInTheDocument();
    expect(button('Received')).toBeDisabled();

    // The admin took it back.
    const nameArrives = await bothLand(fees());
    expect(button('Received')).toBeDisabled();
    await act(async () => void expect(await hook.confirmReceived()).toBe(false));
    expect(pay.received).not.toHaveBeenCalled();

    await nameArrives();
    noButton('Received');
  });

  it('the payout sheet already open: the same amount, and nothing is marked from it until the new rows are there', async () => {
    render(<Page sheet />);
    await waitFor(() => expect(button('Mark as sent')).toBeEnabled());
    const amounts = screen.getAllByText(/\$250/).length;
    await payoutsFail();
    expect(screen.getAllByText(/\$250/)).toHaveLength(amounts);
    expect(screen.queryByText(/\$0/)).toBeNull();
    expect(button('Mark as sent')).toBeDisabled();

    const nameArrives = await bothLand(fees());
    expect(button('Mark as sent')).toBeDisabled();
    fireEvent.click(button('Mark as sent'));
    expect(pay.one).not.toHaveBeenCalled();

    await nameArrives();
    await waitFor(() => expect(button('Mark as sent')).toBeEnabled());
  });

  it('never read at all: no amount, no "paid" or "owed", nothing to pay', async () => {
    pay.money.mockResolvedValue(down);
    // What the gig's fee leaves with every musician at zero: not the band's.
    const page = render(<Page fund={1600} />);
    await screen.findByTestId('payouts-old');
    await waitFor(() => expect(hook.members).toHaveLength(1));
    const nothing = () => {
      expect(screen.queryByText(/\$/)).toBeNull();
      noButton('Mark as sent: Ana Ruiz');
      expect(screen.queryByText(/owed|paid|sent|confirmed|coming up/i, { ignore: '[data-testid="payouts-old"], [data-testid="payouts-old"] *' })).toBeNull();
    };
    nothing();
    // It fails again: there is still no amount to keep.
    act(() => void hook.reload());
    await waitFor(() => expect(pay.money).toHaveBeenCalledTimes(2));
    await pause(30);
    nothing();

    // A member, on their own fee.
    page.rerender(<Page me />);
    await waitFor(() => expect(hook.members).toHaveLength(1));
    nothing();
  });
});
