/** Eleventh walk: when copying the address failed, the sheet closed without a word. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MapsChooserHost, openMaps } from '../MapsLink';

describe('Copy address', () => {
  it('says so and keeps the address on screen when it cannot copy', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => Promise.reject(new Error('no'))) } });
    render(<MapsChooserHost />);
    act(() => openMaps('212 Water St'));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /copy address/i })));
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t copy');
    expect(screen.getByText('212 Water St')).toBeTruthy();
  });
});
