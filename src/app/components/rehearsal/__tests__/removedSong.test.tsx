import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A rehearsal's setlists: Remove has the Undo it has everywhere else. Made-up songs. */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/app/components/ui/SongPicker', () => ({ SongPicker: () => null }));

import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';
import { RehearsalReviewSetlistModal } from '../RehearsalReviewSetlistModal';
import { RehearsalSetlistEditorModal } from '../RehearsalSetlistEditorModal';

const toasts: AppToast[] = [];
const hear = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
beforeEach(() => {
  toasts.length = 0;
  window.addEventListener(APP_TOAST_EVENT, hear);
});
afterEach(() => {
  window.removeEventListener(APP_TOAST_EVENT, hear);
  cleanup();
});

const TITLES = ['Brooklyn Lights', 'Queens Express', 'Harbor Fog'];
const shown = () => (document.body.textContent!.match(new RegExp(TITLES.join('|'), 'g')) ?? []).filter((x, i, all) => all.indexOf(x) === i);
const undoLast = () => act(() => toasts[toasts.length - 1].action!.onClick());

describe('a song taken out of a rehearsal’s setlist', () => {
  it('its editor: Undo puts it back at its place', () => {
    const library = TITLES.map((title, i) => ({ id: `s${i}`, title, artist: 'Hudson Line', duration: '4:00', priority: 'medium', type: 'song' })) as never;
    render(
      <RehearsalSetlistEditorModal
        isOpen onClose={vi.fn()} library={library} onSave={vi.fn()} onCreate={vi.fn()} currentUserInitials="DK"
        initialTemplate={{ id: 't1', name: 'Fall set', songIds: ['s0', 's1', 's2'], version: 2, updatedAt: '2026-11-20T10:00:00Z', updatedBy: 'Dana' }}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove song' })[1]);
    expect(shown()).toEqual(['Brooklyn Lights', 'Harbor Fog']);
    expect(toasts[0].message).toBe('“Queens Express” removed');
    undoLast();
    expect(shown()).toEqual(TITLES);
  });

  it('its review: the same', () => {
    const Page = () => {
      const [snapshot, setSnapshot] = useState({ sources: [], mergeReport: { totalDuplicatesSkipped: 0, duplicatesSkippedSongIds: [] }, songs: TITLES.map((title, i) => ({ songId: `s${i}`, titleAtSnapshot: title, durationAtSnapshot: '4:00' })) } as never);
      return <RehearsalReviewSetlistModal isOpen onClose={vi.fn()} snapshot={snapshot} totalDuration="12:00" onUpdateSnapshot={(s) => setSnapshot(s as never)} />;
    };
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Brooklyn Lights' }));
    expect(shown()).toEqual(['Queens Express', 'Harbor Fog']);
    undoLast();
    expect(shown()).toEqual(TITLES);
  });
});
