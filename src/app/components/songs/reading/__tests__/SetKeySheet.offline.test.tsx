import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { SetKeySheet } from '../SetKey';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  reportNetworkStatus(true);
});

describe('Key in this setlist, with no signal', () => {
  it('says why in the sheet, before the tap: no message comes over the keys', () => {
    const onChange = vi.fn();
    render(<SetKeySheet song={{ title: 'Paper Boats', key: 'C' }} inSet="D" set="Rooftop Session" onChange={onChange} onClose={() => {}} />);
    const buttons = () => ['Transpose down a semitone', 'Transpose up a semitone', /^Back to C/].flatMap((name) => screen.getAllByRole('button', { name })) as HTMLButtonElement[];
    expect(buttons().every((b) => !b.disabled)).toBe(true);
    expect(screen.queryByText(/^You’re offline/)).toBeNull();
    act(() => reportNetworkStatus(false));
    expect(screen.getByText(/^You’re offline. The key of a setlist/)).toBeTruthy();
    expect(buttons().every((b) => b.disabled)).toBe(true);
    buttons().forEach((b) => fireEvent.click(b));
    expect(onChange).not.toHaveBeenCalled();
    act(() => reportNetworkStatus(true));
    expect(buttons().every((b) => !b.disabled)).toBe(true);
  });
});
