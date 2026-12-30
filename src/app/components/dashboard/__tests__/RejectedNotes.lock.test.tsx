/** A note the band couldn't take is the only copy of those words: not removed while locked in Live. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const lock = vi.hoisted(() => ({ on: true }));
vi.mock('@/lib/liveLock', async (orig) => ({ ...(await orig<object>()), lockGate: () => lock.on }));

import { RejectedNotes } from '@/app/components/dashboard/RehearsalNotes';

afterEach(cleanup);

describe('“Remove note”', () => {
  it('asks for the unlock first', () => {
    const gone = vi.fn();
    const controls = { rejected: [{ id: 'n1', body: 'Capo 2', assignees: [] }], dismissRejected: gone } as never;
    render(<RejectedNotes controls={controls} />);
    fireEvent.click(screen.getByRole('button', { name: /Remove note/ }));
    expect(gone).not.toHaveBeenCalled();
    lock.on = false;
    fireEvent.click(screen.getByRole('button', { name: /Remove note/ }));
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
