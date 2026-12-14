import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { DraftPreviewSheet } from '../DraftPreviewSheet';

/** Part U · U1.8: on a draft, Delete is a quiet action; the red is for the confirm step. */
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
afterEach(cleanup);

const draft = {
  id: 'd1',
  userId: 'u1',
  bandId: 'b1',
  title: 'Brooklyn Bowl',
  date: '2026-12-12',
  eventType: 'gig',
  savedAt: '2026-11-28T10:00:00Z',
  state: {},
} as never;

describe('draft sheet', () => {
  it('Continue editing is the one action; Delete draft is small and not red', () => {
    const onDelete = vi.fn();
    render(<DraftPreviewSheet draft={draft} onClose={vi.fn()} onContinue={vi.fn()} onDelete={onDelete} />);
    const del = screen.getByRole('button', { name: /Delete draft/ });
    // Red is the danger variant (its ink: --bw-pill-danger on a dark sheet, else destructive).
    expect(del.getAttribute('data-variant')).not.toBe('danger');
    expect(del.className).toMatch(/h-9/);
    expect(del.className).not.toMatch(/w-full/);
    fireEvent.click(del);
    // The confirm step is where it turns red.
    const confirm = screen.getByRole('button', { name: 'Delete' });
    expect(confirm.getAttribute('data-variant')).toBe('danger');
    fireEvent.click(confirm);
    expect(onDelete).toHaveBeenCalled();
  });
});
