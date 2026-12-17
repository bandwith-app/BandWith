import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { NumberPickButton } from '../NumberPicker';
import { MiniNumber } from '@/app/components/quotes/MiniNumber';

afterEach(() => cleanup());

describe('NumberPickButton', () => {
  it('opens the picker with the likely values and picks one', async () => {
    const onPick = vi.fn();
    render(<NumberPickButton label="Guest count" value={120} options={[50, 100, 150]} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick from the list: Guest count' }));
    const group = await screen.findByRole('radiogroup', { name: 'Guest count' });
    // A typed value off the list still shows, in order, as the one selected.
    expect(within(group).getAllByRole('radio').map(r => r.textContent)).toEqual(['50', '100', '120', '150']);
    expect(within(group).getByRole('radio', { name: '120' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(group).getByRole('radio', { name: '150' }));
    expect(onPick).toHaveBeenCalledWith(150);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('reads each value with its unit', async () => {
    render(<NumberPickButton label="Discount" value={null} options={[5, 10]} format={n => `${n}%`} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick from the list: Discount' }));
    const group = await screen.findByRole('radiogroup', { name: 'Discount' });
    expect(within(group).getAllByRole('radio').map(r => r.textContent)).toEqual(['5%', '10%']);
    expect(within(group).queryByRole('radio', { checked: true })).toBeNull();
  });
});

describe('MiniNumber with a picker', () => {
  const Field: React.FC = () => {
    const [v, setV] = useState(4);
    return (
      <MiniNumber
        label="Musicians for option A"
        value={v}
        onChange={e => setV(parseInt(e.target.value) || 1)}
        pick={{ options: [1, 2, 3, 4, 5, 6], onPick: setV }}
      />
    );
  };

  it('typing still works, and the chevron picks a value into the same field', async () => {
    render(<Field />);
    const input = screen.getByRole('spinbutton', { name: 'Musicians for option A' });
    fireEvent.change(input, { target: { value: '7' } });
    expect(input).toHaveValue(7);
    fireEvent.click(screen.getByRole('button', { name: 'Pick from the list: Musicians for option A' }));
    fireEvent.click(await screen.findByRole('radio', { name: '5' }));
    await waitFor(() => expect(input).toHaveValue(5));
  });
});
