/** Third walk Q7: the last day's calendar opened on this month, not on the first day's, and let an earlier day be picked. */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DatePicker } from '../DatePicker';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

describe('a date that cannot be before another', () => {
  it('opens on that month, with the earlier days off', () => {
    const onChange = vi.fn();
    render(<DatePicker value="" min="2099-03-10" onChange={onChange} placeholder="Pick the last day" />);
    fireEvent.click(screen.getByRole('button', { name: /Pick the last day/ }));
    const early = screen.getAllByRole('button', { name: /March 9, 2099/ })[0] as HTMLButtonElement;
    expect(early.disabled).toBe(true);
    fireEvent.click(early);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: /March 12, 2099/ })[0]);
    expect(onChange).toHaveBeenCalledWith('2099-03-12');
  });
});
