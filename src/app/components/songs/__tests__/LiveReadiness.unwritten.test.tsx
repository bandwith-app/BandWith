/** Third walk Q2: "All songs are ready for Live" over a setlist where 8 of 9 had no words and no chords. */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { SetlistReadinessRow, SongReadinessRow } from '../LiveReadiness';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
afterEach(cleanup);

const words = { title: 'Last Train to Bay Ridge', bpm: 120, lyrics: '[C]All aboard the last [G]train' };
const bare = (title: string) => ({ title, bpm: 100 });

describe('songs with nothing written', () => {
  it('the setlist says what is true, not "all ready", and which songs', () => {
    render(<SetlistReadinessRow songs={[words, bare('Harbor Lights'), bare('Night Ferry')]} isAdmin />);
    expect(screen.queryByText('All songs are ready for Live')).toBeNull();
    const row = screen.getByRole('button', { name: 'Sound is ready. 2 songs have no words or chords yet' });
    expect(row.hasAttribute('data-live-ready')).toBe(false);
    fireEvent.click(row);
    expect(screen.getByText('Harbor Lights')).toBeTruthy();
    expect(screen.getByText('Night Ferry')).toBeTruthy();
  });

  it('green only when nothing is missing', () => {
    render(<SetlistReadinessRow songs={[words]} isAdmin />);
    expect(screen.getByText('All songs are ready for Live')).toBeTruthy();
  });

  it('one song’s own row does not say "Ready" either', () => {
    render(<SongReadinessRow song={{ bpm: 100 }} isAdmin />);
    expect(screen.getByTestId('live-readiness').textContent).toContain('No words or chords yet');
    expect(screen.getByTestId('live-readiness').hasAttribute('data-live-ready')).toBe(false);
  });
});
