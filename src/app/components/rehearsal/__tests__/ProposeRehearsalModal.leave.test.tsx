/**
 * Dec 20 feedback 107, 272, 316: Propose rehearsal asks before what was
 * typed is lost (X, Back); a proposal saved whose notice failed says the
 * admin wasn't told, with Send it again, never "Proposal sent"; a refusal
 * is said in words.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/lib/services/rehearsalPolls', () => ({
  checkMemberProposalEligibility: async () => ({ canPropose: true, nextAvailableDate: null }),
  createMemberRehearsalProposal: svc.create,
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { ProposeRehearsalModal } from '../ProposeRehearsalModal';
import { handleBackFromStack } from '@/lib/backStack';

afterEach(() => {
  cleanup();
  svc.create.mockReset();
});

const open = async (extra: Record<string, unknown> = {}) => {
  const onClose = vi.fn();
  const toast = vi.fn();
  render(<ProposeRehearsalModal isOpen onClose={onClose} bandId="b1" userId="u1" onShowToast={toast} {...extra} />);
  await screen.findByLabelText('Topic');
  return { onClose, toast };
};

describe('propose rehearsal: leaving (107)', () => {
  it('comes up from the bottom, its one action in reach', async () => {
    await open({ bandName: 'Velvet Static' });
    const sheet = screen.getByRole('dialog', { name: 'Propose rehearsal' });
    expect(sheet.classList.contains('bw-sheet')).toBe(true);
    expect(within(sheet).getByText('For Velvet Static')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Tighten the wedding set' } });
    svc.create.mockResolvedValue({ data: { id: 'p1' }, error: null });
    await act(async () => {
      fireEvent.click(within(sheet).getByRole('button', { name: 'Send: Submit to admin' }));
    });
    expect(svc.create).toHaveBeenCalledTimes(1);
  });

  it('untouched: X closes at once', async () => {
    const { onClose } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('typed: X and Back ask; Keep editing keeps the text, Discard closes', async () => {
    const { onClose } = await open();
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Tighten the wedding set' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    let q = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull());
    expect((screen.getByLabelText('Topic') as HTMLInputElement).value).toBe('Tighten the wedding set');
    act(() => {
      handleBackFromStack();
    });
    q = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe('propose rehearsal: sending (272, 316)', () => {
  it('saved but the admin was not told: no "Proposal sent", Send it again', async () => {
    const retry = vi.fn(async () => true);
    svc.create.mockResolvedValue({ data: { id: 'p1' }, error: null, unsent: { retry } });
    const { onClose, toast } = await open();
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Tighten the wedding set' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send: Submit to admin' }));
    });
    expect(toast).not.toHaveBeenCalled();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Proposal saved. The admin wasn’t told.');
    await act(async () => {
      fireEvent.click(within(alert).getByRole('button', { name: 'Send it again' }));
    });
    expect(retry).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith('Proposal sent to band admin.', 'success');
    expect(onClose).toHaveBeenCalled();
  });

  it('a refused proposal is said in words', async () => {
    svc.create.mockResolvedValue({ data: null, error: { message: 'new row violates row-level security policy', code: '42501' } });
    await open();
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Tighten the wedding set' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send: Submit to admin' }));
    });
    expect(screen.getByRole('alert').textContent).toContain('Failed to submit proposal. Only band admins can do this.');
    expect(screen.queryByText(/row-level/)).toBeNull();
  });
});

describe('propose rehearsal: its own save running (Dec 21 review)', () => {
  it('X opens no question while the create is pending; after it fails the text is still there', async () => {
    let done: (v: unknown) => void = () => {};
    svc.create.mockReturnValue(new Promise((r) => { done = r; }));
    const { onClose } = await open();
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Tighten the wedding set' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send: Submit to admin' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      done({ data: null, error: { message: 'x', code: '42501' } });
    });
    expect((screen.getByLabelText('Topic') as HTMLInputElement).value).toBe('Tighten the wedding set');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('propose rehearsal: saved, not told (Dec 21 review)', () => {
  it('calls onSuccess so the parent refetches, though the notice failed', async () => {
    svc.create.mockResolvedValue({ data: { id: 'p1' }, error: null, unsent: { retry: vi.fn(async () => false) } });
    const onSuccess = vi.fn();
    await open({ onSuccess });
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Tighten the wedding set' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send: Submit to admin' }));
    });
    expect(screen.getByRole('alert').textContent).toContain('The admin wasn’t told');
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });
});
