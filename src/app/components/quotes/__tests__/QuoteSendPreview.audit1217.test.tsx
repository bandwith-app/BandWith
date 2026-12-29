/**
 * Codex audit 12-17: 02 #8 (the preview drawn before the route's travel fee
 * differs from the emailed quote) and 05 #7 (pages are images with only a
 * page number for screen readers).
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const pdf = vi.hoisted(() => ({ totals: [] as number[] }));
vi.mock('@/lib/services/quotePdf', () => ({
  generateQuotePdf: (q: { total?: number }) => {
    pdf.totals.push(Number(q.total));
    return Promise.resolve({ pageDataUrls: ['data:image/jpeg;base64,AA=='] });
  },
}));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null, fetchBandPlan: () => Promise.resolve(null) }));

import { QuoteSendPreview } from '../QuoteSendPreview';
import { DEFAULT_BAND_PRICING } from '@/lib/services/pricing';

const base = { open: true, onClose: vi.fn(), bandId: 'b1', bandName: 'Hudson Line', settings: DEFAULT_BAND_PRICING, lang: 'en' as const, onSend: vi.fn(), onShare: vi.fn() };

beforeEach(() => {
  pdf.totals = [];
});

describe('QuoteSendPreview: travel still being priced', () => {
  it('waits for the travel fee, then draws the quote with it; Send stays off until then', async () => {
    const { rerender } = render(<QuoteSendPreview {...base} pending quote={{ clientName: 'Rachel Kim', total: 3600, currency: 'USD' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Preparing the quote…');
    expect(screen.getByRole('button', { name: 'Send to client' })).toBeDisabled();
    await new Promise((r) => setTimeout(r, 20));
    expect(pdf.totals).toEqual([]);
    rerender(<QuoteSendPreview {...base} quote={{ clientName: 'Rachel Kim', total: 3780, currency: 'USD' }} />);
    await screen.findByRole('img', { name: /Page 1 of 1/ });
    expect(pdf.totals).toEqual([3780]);
  });

  it('a quote that changes while the sheet is open is drawn again', async () => {
    const { rerender } = render(<QuoteSendPreview {...base} quote={{ clientName: 'Rachel Kim', total: 3600, currency: 'USD' }} />);
    await screen.findByRole('img', { name: /Page 1 of 1/ });
    rerender(<QuoteSendPreview {...base} quote={{ clientName: 'Rachel Kim', total: 3780, currency: 'USD' }} />);
    await waitFor(() => expect(pdf.totals).toEqual([3600, 3780]));
  });
});

describe('QuoteSendPreview: what a screen reader gets', () => {
  it('a text summary of the amounts and terms, not only page numbers', async () => {
    render(
      <QuoteSendPreview
        {...base}
        quote={{
          clientName: 'Rachel Kim',
          currency: 'USD',
          total: 4200,
          depositAmount: 1260,
          validUntil: '2027-01-15',
          paymentTermsText: 'Balance due on the day of the event.',
          quoteOptions: [
            { id: 'a', label: 'Option 1: 4-piece band', totalWithVat: 3600 } as never,
            { id: 'b', label: 'Option 2: 6-piece band', totalWithVat: 4200 } as never,
          ],
        }}
      />,
    );
    await screen.findByRole('img', { name: /Page 1 of 1/ });
    const summary = screen.getByTestId('quote-preview-summary');
    expect(summary).toHaveTextContent('Option 1: 4-piece band');
    expect(summary).toHaveTextContent('$3,600');
    expect(summary).toHaveTextContent('Option 2: 6-piece band');
    expect(summary).toHaveTextContent('$4,200');
    expect(summary).toHaveTextContent('Balance due on the day of the event.');
    // The page images point at the summary.
    expect(screen.getByRole('img', { name: /Page 1 of 1/ }).getAttribute('aria-describedby')).toBe(summary.id);
  });
});

describe('QuoteSendPreview: the wizard re-renders', () => {
  it('a new save stamp alone does not draw the PDF again', async () => {
    const q = (at: string) => ({ clientName: 'Rachel Kim', total: 3600, currency: 'USD', createdAt: at, updatedAt: at });
    const { rerender } = render(<QuoteSendPreview {...base} quote={q('2026-12-17T10:00:00.000Z')} />);
    await screen.findByRole('img', { name: /Page 1 of 1/ });
    rerender(<QuoteSendPreview {...base} quote={q('2026-12-17T10:00:01.000Z')} />);
    await new Promise((r) => setTimeout(r, 30));
    expect(pdf.totals).toEqual([3600]);
  });
});
