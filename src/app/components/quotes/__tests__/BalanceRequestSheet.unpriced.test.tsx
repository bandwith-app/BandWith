/**
 * Codex r3 #11: an older proposal with a cleared option, agreed by phone (no
 * client link). Final balance makes no link for it (rev 2 #7), so nothing can
 * be sent: the sheet says which option needs its fee and its send buttons
 * are off (before, WhatsApp did nothing and Email failed with "Publish the
 * quote first", every time).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ publish: vi.fn(), publishLink: vi.fn(), email: vi.fn(), open: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: mocks.open }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ currency: 'USD', stripe_payment_link: '', bank_account_holder: '', bank_iban: '' })),
}));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: vi.fn(async () => ({ data: { link: null, activity: [] }, error: null })),
  getBalanceGig: vi.fn(async () => ({
    data: { id: 'evt-1', status: 'confirmed', currency: 'USD', event_date: '2099-06-12', fee: 2000, deposit_amount: null, deposit_paid: false, payment_status: 'pending' },
    error: null,
  })),
  publishQuoteLink: mocks.publishLink,
  publishQuoteBalance: mocks.publish,
  sendQuoteBalanceEmail: mocks.email,
}));
vi.setConfig({ testTimeout: 30_000 });

import { BalanceRequestSheet } from '../BalanceRequestSheet';

const option = (id: string, grossFee: number) => ({ id, name: id, lineupLabel: '4 Musicians', grossFee, discountPercent: 0, vatRate: 0, totalWithVat: grossFee, depositPercentage: 0 });
const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0008', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example',
  currency: 'USD', total: 2000, subtotal: 2000, baseFee: 2000, depositRequired: false, eventDate: '2099-06-12', eventName: 'Rooftop wedding',
  musicians: [], customItems: [], includeProposalSummary: true, quoteOptions: [option('opt-a', 2500), option('opt-b', 0)],
} as any;

afterEach(() => cleanup());

describe('Final balance for a package with an option that has no price (Codex r3 #11)', () => {
  it('says which option needs its fee; nothing can be sent', async () => {
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const notice = await screen.findByTestId('balance-unpriced-option');
    expect(notice.textContent).toBe('Option B has no price. Open the quote and enter its fee to send it.');
    expect(mocks.publishLink).not.toHaveBeenCalled();
    const sends = screen.getAllByRole('button').filter((b) => /email|whatsapp|copy link/i.test(b.textContent || ''));
    expect(sends.length).toBeGreaterThan(0);
    for (const b of sends) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.open).not.toHaveBeenCalled();
  });
});
