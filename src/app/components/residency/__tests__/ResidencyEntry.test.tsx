import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../ResidencyForm', () => ({
  ResidencyForm: ({ bandId, onCreated, onSaving }: { bandId: string; onCreated: (c: unknown, lineup: string[]) => void; onSaving?: (saving: boolean) => void }) => (
    <>
    <button type="button" onClick={() => onSaving?.(true)}>Start saving</button>
    <button type="button" onClick={() => onSaving?.(false)}>Saving failed</button>
    <button type="button" onClick={() => onCreated({ series_id: 's1', event_ids: ['a', 'b'], nights: 2, first: '2026-12-19', last: '2026-12-26' }, ['u1'])}>
      Form for {bandId}
    </button>
    </>
  ),
}));

import { ResidencyEntry } from '../ResidencyEntry';

describe('ResidencyEntry', () => {
  it('"One night | Residency" at the top: Residency opens the form in its own layer over the wizard, and hands back what was created', async () => {
    const onCreated = vi.fn();
    render(<ResidencyEntry bandId="b1" members={[]} onCreated={onCreated} />);
    expect(screen.queryByTestId('residency-layer')).toBeNull();
    expect(screen.getByRole('radio', { name: 'One night' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    const layer = screen.getByTestId('residency-layer');
    // Portaled to body (layers inside the wizard must cover every Duo posture).
    expect(layer.parentElement).toBe(document.body);
    // Duo laptop pose: a form with a keyboard sits on the Deck, never across the fold.
    expect(layer.className).toContain('bw-deck-only');
    expect(screen.getByRole('dialog', { name: 'New residency' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Form for b1' }));
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ series_id: 's1', nights: 2 }), ['u1']);
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
  });

  it('Back closes the layer, keeps the wizard and goes back to One night', async () => {
    render(<ResidencyEntry bandId="b1" members={[]} onCreated={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
    expect(screen.getByRole('radio', { name: 'One night' }).getAttribute('aria-checked')).toBe('true');
  });

  it('while the nights are being made, Back keeps the form: opened again it could make them twice', async () => {
    const onSaving = vi.fn();
    render(<ResidencyEntry bandId="b1" members={[]} onCreated={() => {}} onSaving={onSaving} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Residency' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start saving' }));
    expect(onSaving).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('radio', { name: 'Residency', hidden: true }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Saving failed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
  });
});
