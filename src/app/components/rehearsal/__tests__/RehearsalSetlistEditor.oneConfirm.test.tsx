import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';

/**
 * Part U · U1.8: the setlist editor keeps one confirm button; "Save as new"
 * is a quiet action by the name, and the song picker is its own sheet with
 * its own Done. Made-up songs (New York band).
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// The shared song picker (#536) loads the band's library itself.
vi.mock('@/lib/services/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songs')>()),
  getSongs: vi.fn(async () => ({
    data: [
      { id: 's1', title: 'Brooklyn Lights', artist: 'Hudson Line', duration_seconds: 240 },
      { id: 's2', title: 'Queens Express', artist: 'Hudson Line', duration_seconds: 240 },
      { id: 's3', title: 'Harbor Fog', artist: 'Hudson Line', duration_seconds: 240 },
    ],
    error: null,
  })),
}));

import { RehearsalSetlistEditorModal } from '../RehearsalSetlistEditorModal';

afterEach(cleanup);

const song = (id: string, title: string) => ({ id, title, artist: 'Hudson Line', duration: '4:00', priority: 'medium', type: 'song' }) as never;
const library = [song('s1', 'Brooklyn Lights'), song('s2', 'Queens Express'), song('s3', 'Harbor Fog')];
const template = { id: 't1', name: 'Fall set', songIds: ['s1'], version: 2, updatedAt: '2026-11-20T10:00:00Z', updatedBy: 'Dana' };

const open = () =>
  render(
    <RehearsalSetlistEditorModal
      isOpen
      onClose={vi.fn()}
      initialTemplate={template}
      library={library}
      onSave={vi.fn()}
      onCreate={vi.fn()}
      currentUserInitials="DK"
    />,
  );

describe('setlist editor: one confirm', () => {
  it('after a change the footer has one button; Save as new is a quiet action', () => {
    open();
    fireEvent.change(screen.getByDisplayValue('Fall set'), { target: { value: 'Fall set II' } });
    const update = screen.getByRole('button', { name: /Update setlist/ });
    const footer = update.parentElement!;
    expect(within(footer).getAllByRole('button')).toHaveLength(1);
    const asNew = screen.getByRole('button', { name: /Save as new/ });
    expect(footer.contains(asNew)).toBe(false);
  });

  it('Add songs opens the one song picker of the app (#536), over the setlist', async () => {
    open();
    expect(screen.queryByText(/Search library to add/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add songs' }));
    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs.length).toBe(2);
    const picker = dialogs.find((d) => within(d).queryByRole('heading', { name: 'Add songs' }))!;
    // Same sheet as a gig's sets and the Repertoire: search, source chips, tags, New song.
    expect(within(picker).getByPlaceholderText('Title or artist')).toBeTruthy();
    expect(within(picker).getByRole('button', { name: 'From library' })).toBeTruthy();
    expect(within(picker).getByRole('button', { name: 'Type it in' })).toBeTruthy();
    expect(within(picker).getByRole('button', { name: 'New song' })).toBeTruthy();
    const inList = await within(picker).findByRole('button', { name: /Brooklyn Lights/ });
    expect(within(inList).getByText('In set')).toBeTruthy();
    // The setlist sheet is still there under it, with its title.
    expect(dialogs.some((d) => within(d).queryByRole('heading', { name: 'Edit setlist' }))).toBe(true);

    fireEvent.click(within(picker).getByRole('button', { name: /Queens Express/ }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Add 1 song' }));
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'Reorder Queens Express' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Update setlist/ })).toBeTruthy();
  });

  it('the list reorders and removes like a gig set (no own drag code)', () => {
    open();
    expect(screen.getByRole('button', { name: 'Reorder Brooklyn Lights' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove song' }));
    expect(screen.queryByRole('button', { name: 'Reorder Brooklyn Lights' })).toBeNull();
  });
});
