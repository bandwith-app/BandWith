import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const pdf = vi.hoisted(() => ({ fail: false, calls: 0 }));
vi.mock('@/lib/services/quotePdf', () => ({
  generateQuotePdf: () => {
    pdf.calls += 1;
    return pdf.fail
      ? Promise.reject(new Error('no canvas'))
      : Promise.resolve({ pageDataUrls: ['data:image/jpeg;base64,AA==', 'data:image/jpeg;base64,AA==', 'data:image/jpeg;base64,AA=='] });
  },
}));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null, fetchBandPlan: () => Promise.resolve(null) }));

import { QuoteSendPreview } from '../QuoteSendPreview';
import { DEFAULT_BAND_PRICING } from '@/lib/services/pricing';

const base = {
  open: true,
  onClose: vi.fn(),
  bandId: 'b1',
  bandName: 'Hudson Line',
  settings: DEFAULT_BAND_PRICING,
  lang: 'en' as const,
};

beforeEach(() => {
  pdf.fail = false;
  pdf.calls = 0;
});

describe('QuoteSendPreview', () => {
  it('shows every page of the client’s PDF, then Send to client saves and emails it', async () => {
    const onSend = vi.fn();
    const onShare = vi.fn();
    render(<QuoteSendPreview {...base} quote={{ clientName: 'Rachel Kim', clientEmail: 'rachel@example.com' }} onSend={onSend} onShare={onShare} />);
    expect(screen.getByRole('button', { name: 'Send to client' })).toBeDisabled();
    expect(await screen.findByRole('img', { name: 'Page 3 of 3' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /^Page \d of 3$/ })).toHaveLength(3);
    screen.getByText('Saves the quote and emails rachel@example.com the link to it, with the PDF.');
    fireEvent.click(screen.getByRole('button', { name: 'Send to client' }));
    expect(onSend).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Other ways' }));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('without the client’s email, Send to client saves and opens the channels instead', async () => {
    const onSend = vi.fn();
    const onShare = vi.fn();
    render(<QuoteSendPreview {...base} quote={{ clientName: 'Rachel Kim' }} onSend={onSend} onShare={onShare} />);
    await screen.findByRole('img', { name: 'Page 1 of 3' });
    screen.getByText('No client email: saves the quote, then you pick how to send it.');
    fireEvent.click(screen.getByRole('button', { name: 'Send to client' }));
    expect(onSend).not.toHaveBeenCalled();
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('draws nothing before the band’s own price list is there', () => {
    render(<QuoteSendPreview {...base} settings={null} quote={{}} onSend={vi.fn()} onShare={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Preparing the quote…');
    expect(pdf.calls).toBe(0);
  });

  it('a PDF that could not be drawn can be tried again', async () => {
    pdf.fail = true;
    render(<QuoteSendPreview {...base} quote={{}} onSend={vi.fn()} onShare={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The PDF could not be created.');
    pdf.fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('img', { name: 'Page 1 of 3' })).toBeInTheDocument();
  });
});

it('with the phone’s text enlarged a travel fee to check stays beside Send, what Send does scrolls with the pages', () => {
  document.body.classList.add('bw-large-text');
  try {
    render(<QuoteSendPreview {...base} travelCheck quote={{ clientName: 'Rachel Kim', clientEmail: 'rachel@example.com' }} onSend={vi.fn()} onShare={vi.fn()} />);
    expect(screen.getByTestId('quote-travel-changed').closest('.overflow-y-auto')).toBeNull();
    expect(screen.getByText(/^Saves the quote and emails/).closest('.overflow-y-auto')).not.toBeNull();
  } finally {
    document.body.classList.remove('bw-large-text');
  }
});

// Ninth walk F5: "Outras formas" spilled out of its pill on a 390 phone.
it('the two buttons go one under the other when their words do not fit side by side', () => {
  render(<QuoteSendPreview {...base} quote={{}} onSend={vi.fn()} onShare={vi.fn()} />);
  const [other, send] = [screen.getByRole('button', { name: 'Other ways' }), screen.getByRole('button', { name: 'Send to client' })];
  expect(other.parentElement!.className).toContain('flex-wrap');
  for (const b of [other, send]) expect(b.className).toContain('min-w-max');
});
