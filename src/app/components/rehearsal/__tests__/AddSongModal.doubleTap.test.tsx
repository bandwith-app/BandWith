/**
 * Plan live v2 A1: two quick taps on Next, the second while the first step was
 * still leaving, left the form on step 2's fields under "Step 3 of 3" for good
 * (seen on CI 11-24, duo-open). Cause: the steps sat in an exit-then-enter
 * transition, so for a moment the old step's fields stayed on screen under the
 * new label and a second tap raced the exit. Rule now: the fields on screen
 * are always the ones of the step named, right after every tap.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Hudson Street Band' } }),
  useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Hudson Street Band' } }),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
  useOptionalAuth: () => ({ user: { id: 'u1' } }),
}));

import { AddSongModal } from '../AddSongModal';

afterEach(cleanup);

const next = () => screen.getByRole('button', { name: /^next/i });
const back = () => { const all = screen.getAllByRole('button', { name: /^back$/i }); return all[all.length - 1]; };
const titleField = () => screen.queryByLabelText(/song title/i);
const durationBox = () => screen.queryByText('Duration');
const lyricsBox = () => screen.queryByLabelText(/Lyrics · text, Markdown or JSON/i);

function expectOnly(step: 1 | 2 | 3) {
  expect(screen.getByText(`Step ${step} of 3`)).toBeInTheDocument();
  expect(!!titleField()).toBe(step === 1);
  expect(!!durationBox()).toBe(step === 2);
  expect(!!lyricsBox()).toBe(step === 3);
}

describe('song wizard: Next tapped twice fast', () => {
  it('right after each tap, only the named step’s fields are on screen', () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    fireEvent.change(titleField()!, { target: { value: 'Superstition' } });
    expectOnly(1);
    fireEvent.click(next());
    expectOnly(2);
    fireEvent.click(next());
    expectOnly(3);
  });

  it('Back twice fast lands on the first step’s fields only', () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    fireEvent.change(titleField()!, { target: { value: 'Superstition' } });
    fireEvent.click(next());
    fireEvent.click(next());
    fireEvent.click(back());
    expectOnly(2);
    fireEvent.click(back());
    expectOnly(1);
    expect((titleField() as HTMLInputElement).value).toBe('Superstition');
  });
});
