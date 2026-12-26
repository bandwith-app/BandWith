/**
 * Dec 20 feedback 21 (closing the profile with a new name lost it without a
 * word) and 270 ("Saved" even when the server refused the change).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup, act } from '@testing-library/react';

const profile = { id: 'me', full_name: 'Leo M.', phone: '917 555 0101', instrument: 'guitar', bio: '' };
const answer = vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({ data: [{ id: 'me' }], error: null }));
const update = vi.fn((_row: Record<string, unknown>) => ({ eq: () => ({ select: () => answer() }) }));

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', email: 'leo@example.com' }, profile, refreshProfile: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ update }) }, isDemoMode: false }));
vi.mock('@/lib/avatarUpload', () => ({ uploadAvatar: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { EditProfileModal } from '@/app/components/profile/EditProfileModal';
import { handleBackFromStack } from '@/lib/backStack';

afterEach(cleanup);
beforeEach(() => {
  update.mockClear();
  answer.mockReset();
  answer.mockResolvedValue({ data: [{ id: 'me' }], error: null });
});

const typeName = () => fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Leo Martin' } });

describe('Edit profile: leaving (21)', () => {
  it('nothing changed: Back closes at once', () => {
    const onClose = vi.fn();
    render(<EditProfileModal isOpen onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a new name: Back asks "Save your changes?"; Keep editing keeps it; Discard closes', async () => {
    const onClose = vi.fn();
    render(<EditProfileModal isOpen onClose={onClose} />);
    typeName();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect(screen.getByLabelText('Full name')).toHaveValue('Leo Martin');
    act(() => {
      handleBackFromStack();
    });
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(update).not.toHaveBeenCalled();
  });

  it('Save in the question saves, then closes', async () => {
    const onClose = vi.fn();
    render(<EditProfileModal isOpen onClose={onClose} />);
    typeName();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(update.mock.calls[0][0].full_name).toBe('Leo Martin');
  });
});

describe('Edit profile: Save is the main button only with something to save', () => {
  it('quiet as it opens, lime after a change', () => {
    render(<EditProfileModal isOpen onClose={vi.fn()} />);
    const save = () => screen.getByRole('button', { name: 'Save changes' }).getAttribute('data-variant');
    expect(save()).toBe('outline');
    typeName();
    expect(save()).toBe('primary');
  });
});

describe('Edit profile: Saved only when saved (270)', () => {
  it('a refused update (no row changed) is not "Saved": the error stays by the button, with Try again', async () => {
    answer.mockResolvedValueOnce({ data: [], error: null });
    const onClose = vi.fn();
    render(<EditProfileModal isOpen onClose={onClose} />);
    typeName();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Your profile was not saved.Try again');
    expect(screen.queryByText('Saved')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Full name')).toHaveValue('Leo Martin');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
