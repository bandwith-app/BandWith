/**
 * Audit 12-15 C-5: naming a stage manager told nobody, and the row didn't say
 * what happens next. Migration 257 tells the member; the row now says so.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

import { StageManagerRow } from '../StageManagerRow';

afterEach(cleanup);
const choices = [{ userId: 'u-maya', name: 'Maya Brooks' }, { userId: 'u-theo', name: 'Theo Grant' }];

describe('naming a stage manager says who is told', () => {
  it('before a pick: the member picked gets a notification; after: names them', async () => {
    const onAssign = vi.fn(async () => ({ error: null }));
    render(<StageManagerRow canAssign mine={false} current={null} choices={choices} online onAssign={onAssign} />);
    fireEvent.click(screen.getByRole('button', { name: /Stage manager/ }));
    expect(screen.getByTestId('stage-manager-next').textContent).toBe('The member you pick gets a notification.');
    fireEvent.click(screen.getByRole('radio', { name: 'Maya Brooks' }));
    await waitFor(() => expect(onAssign).toHaveBeenCalledWith('u-maya'));
    expect(screen.getByTestId('stage-manager-next').textContent).toBe('Maya Brooks gets a notification.');
  });

  it('offline: no promise of a notification, only "Needs internet to change."', () => {
    render(<StageManagerRow canAssign mine={false} current="u-maya" choices={choices} online={false} onAssign={async () => ({ error: null })} />);
    fireEvent.click(screen.getByRole('button', { name: /Stage manager/ }));
    expect(screen.queryByTestId('stage-manager-next')).toBeNull();
    expect(screen.getByText('Needs internet to change.')).toBeTruthy();
  });
});
