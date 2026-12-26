/**
 * The usual title is offered, never typed in (12-02 #6): a ✓ on the right of the empty field takes
 * it. The one-page "Ask the band" on phones had lost the ✓ that the tablet's page kept.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const band = { id: 'b1', name: 'Band', members: [] as unknown[] };
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: band, refreshMembers: () => {} }) }));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useCandidateFreeCounts: () => new Map(),
}));

import { RehearsalPollModal } from '../RehearsalPollModal';

describe('Ask the band on one page: the offered title', () => {
  it('one tap on ✓ makes it the title', async () => {
    render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="a1" />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /^Name and notes/ }));
    const title = screen.getByPlaceholderText('Upcoming Rehearsal Availability') as HTMLInputElement;
    expect(title.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Use Upcoming Rehearsal Availability' }));
    expect(title.value).toBe('Upcoming Rehearsal Availability');
  });
});
