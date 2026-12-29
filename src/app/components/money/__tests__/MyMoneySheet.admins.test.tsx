/**
 * Tenth walk I3: "Remind the admins" reaches the admins but the one asking (254). The only admin has no one to
 * remind: no button; one of several reads that the others were told.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act, cleanup } from '@testing-library/react';

const getMemberStatement = vi.fn();
const buildStatementPdfReady = vi.fn(async (_input: Record<string, unknown>) => new Blob(['%PDF'], { type: 'application/pdf' }));
const shareFile = vi.fn(async (_blob: Blob, _name: string) => 'downloaded');
const rpc = vi.fn();
const from = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }));
const getMyPayoutPref = vi.fn();
const setMyPayoutPref = vi.fn();
const confirmPayoutReceived = vi.fn();
const undoPayoutReceived = vi.fn();
const showAppToast = vi.fn();
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => showAppToast(...a) }));
const { undoOutcome: realUndoOutcome } = await vi.importActual<typeof import('@/lib/services/payouts')>('@/lib/services/payouts');
const getPayoutNotes = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ data: [], error: null, supported: false }));
vi.mock('@/lib/services/payouts', () => ({
  getMemberStatement: (...a: unknown[]) => getMemberStatement(...a),
  // M1 (221): the member's own preference and their own "Received".
  getMyPayoutPref: (...a: unknown[]) => getMyPayoutPref(...a),
  setMyPayoutPref: (...a: unknown[]) => setMyPayoutPref(...a),
  confirmPayoutReceived: (...a: unknown[]) => confirmPayoutReceived(...a),
  // 12-20 #176 (281): the member's undo of their own "Received".
  undoPayoutReceived: (...a: unknown[]) => undoPayoutReceived(...a),
  undoOutcome: (...a: [unknown, boolean?]) => realUndoOutcome(...a),
  // 254: who sent it and "I haven't received this" (a server before 254 has neither).
  getPayoutNotes: (...x: unknown[]) => getPayoutNotes(...x),
  flagPayout: async () => ({ flaggedAt: '2026-12-01T10:00:00Z', error: null }),
}));
vi.mock('@/lib/services/statementPdf', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/statementPdf')>()),
  buildStatementPdfReady: (input: Record<string, unknown>) => buildStatementPdfReady(input),
}));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: (blob: Blob, name: string) => shareFile(blob, name) }));

const laptop = vi.fn(() => false);
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => laptop() }));

const band = vi.hoisted(() => ({ admins: [] as string[] }));
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({ bands: [{ id: 'b1', members: band.admins.map((user_id) => ({ user_id, role: 'admin', is_active: true })) }] }),
  useBand: () => ({ selectedBand: null, bands: [] }),
}));

import { MyMoneySheet } from '../MyMoneySheet';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { setActiveCurrency } from '@/lib/currency';

const money = (n: number) => `$${n.toFixed(2)}`;
const rows = [
  { eventId: 'a', title: 'Private party in Montauk', date: '2026-11-12', venue: 'Dune House', fee: 250, paidAt: 'T', method: 'zelle', paidOn: '2026-11-14', note: 'Sent after the gig' },
  { eventId: 'b', title: 'Summer Fest Opening', date: '2026-11-25', venue: 'Riverside Bandshell', fee: 250.5, paidAt: null, method: null, paidOn: null, note: null },
  { eventId: 'c', title: 'Hudson Valley Wedding', date: '2026-12-06', venue: 'Glenwood Manor', fee: 250, paidAt: null, method: null, paidOn: null, note: null },
];
const props = { open: true, onClose: () => {}, bandId: 'b1', bandName: 'Velvet Static', userId: 'me', name: 'Marta C.', today: '2026-12-01', formatMoney: money };

beforeEach(() => {
  getMemberStatement.mockReset();
  getMemberStatement.mockResolvedValue({ data: rows, error: null });
  getMyPayoutPref.mockReset();
  getMyPayoutPref.mockResolvedValue({ data: null, error: null, supported: true });
  setMyPayoutPref.mockReset();
  confirmPayoutReceived.mockReset();
  undoPayoutReceived.mockReset();
  showAppToast.mockReset();
  buildStatementPdfReady.mockClear();
  shareFile.mockClear();
  rpc.mockClear();
  from.mockClear();
});

describe('I3: who "Remind the admins" reaches', () => {
  const open = (admins: string[]) => {
    band.admins = admins;
    getPayoutNotes.mockResolvedValue({ data: [], error: null, supported: true });
    render(<MyMoneySheet {...props} />);
  };
  afterEach(cleanup);
  it('the only admin: no button', async () => {
    open(['me']);
    await screen.findByText('Hudson Valley Wedding');
    await waitFor(() => expect(getPayoutNotes).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /^Remind the admins/ })).toBeNull();
  });
  it('an admin with another one: the other admins were told', async () => {
    open(['me', 'mike']);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Remind the admins/ }))[0]);
    expect(await screen.findByText('Done. The other admins were told.')).toBeTruthy();
    expect(screen.queryByText('Done. The band’s admins were told.')).toBeNull();
  });
  it('a member: the band’s admins', async () => {
    open(['mike']);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Remind the admins/ }))[0]);
    expect(await screen.findByText('Done. The band’s admins were told.')).toBeTruthy();
  });
});
