/** Review L4: a "failed again" from an earlier sheet does not show on the next one. */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { QuoteLeftSheet } from '../QuoteLeftSheet';

afterEach(cleanup);

describe('QuoteLeftSheet', () => {
  it('opened again after a failed retry, it starts on the first message', async () => {
    const props = { onRetry: vi.fn(async () => false), onOpenQuote: vi.fn(), onClose: vi.fn() };
    const { rerender } = render(<QuoteLeftSheet open {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByTestId('quote-left').textContent).toContain('this time either'));
    rerender(<QuoteLeftSheet open={false} {...props} />);
    rerender(<QuoteLeftSheet open {...props} />);
    await waitFor(() => expect(screen.getByTestId('quote-left').textContent).not.toContain('this time either'));
  });
});
