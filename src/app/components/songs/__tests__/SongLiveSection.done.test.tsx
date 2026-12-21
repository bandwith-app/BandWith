/**
 * Case 39 (12-20 feedback, DF8): I save the lyrics timing in "Get ready for
 * Live" and the step still says "to do" until a reload. Now a saved step
 * shows Done at once, and the page (Ready for Live) hears about it.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/liveV2', () => ({ useLiveV2: () => true }));
const svc = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(async () => ({ error: null as unknown })) }));
vi.mock('@/lib/services/lineTimings', () => ({ loadLineSync: svc.load, saveLineTiming: svc.save }));

import { SongLiveSection } from '../SongLiveSection';
import { validLineTiming } from '@/lib/lineTiming';
import { rowThenLines } from '@/lib/__fixtures__/liveReadySongs';
import type { Song } from '@/lib/services/songs';

const LYRICS = rowThenLines.lyrics;
const SONG = { id: 'song-1', band_id: 'band-1', title: 'Ferry Lights', status: 'ready', lyrics: LYRICS, bpm: 120, time_signature: '4/4', duration_seconds: 30, line_timing: null } as unknown as Song;

beforeEach(() => {
  localStorage.clear();
  svc.load.mockResolvedValue({
    source: { lyrics: LYRICS, bpm: 120, timeSignature: '4/4', durationSeconds: 30, lineTiming: null, tempoMap: null, firstDownbeatMs: null, chart: null },
    error: null,
  });
  svc.save.mockClear();
});
afterEach(cleanup);

/** The page around the section: it keeps the song the section hands back, as SongPage does. */
const Page: React.FC<{ onSaved: (s: Song) => void }> = ({ onSaved }) => {
  const [song, setSong] = React.useState(SONG);
  return (
    <SongLiveSection
      song={song}
      isAdmin
      v2
      onOpenFiles={() => {}}
      onTellAdmin={() => {}}
      onSaved={(s) => {
        setSong(s);
        onSaved(s);
      }}
    />
  );
};

const step = (key: string) => document.querySelector(`[data-live-step="${key}"]`) as HTMLElement;

describe('Get ready for Live: a saved step is done at once (case 39)', () => {
  it('saving the lyrics timing marks its step Done, without a reload, and hands the song back', async () => {
    const onSaved = vi.fn();
    render(<Page onSaved={onSaved} />);
    expect(within(step('timing')).queryByLabelText('Done')).toBeNull();
    fireEvent.click(await within(step('timing')).findByRole('button', { name: /Lyrics timing/ }));
    const sheet = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.save).toHaveBeenCalled());
    await waitFor(() => expect(within(step('timing')).getByLabelText('Done')).toBeTruthy());
    expect(onSaved).toHaveBeenCalled();
    expect(validLineTiming(onSaved.mock.calls[onSaved.mock.calls.length - 1][0].line_timing, LYRICS)).not.toBeNull();
  });
});
