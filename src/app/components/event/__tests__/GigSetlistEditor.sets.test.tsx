import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act, render, screen, fireEvent, cleanup } from '@testing-library/react';

// 12-11 (simpler sets): in the gig's own setlist a second set could only be
// made once there were two, and a song of Set 1 added to Set 2 ended up in
// the setlist twice (Rooftop Session: Superstition 01 and 11).
vi.mock('@/lib/services/songs', () => ({
  replaceSetlistSongs: vi.fn(),
  createSetlist: vi.fn(),
  getSetlist: vi.fn(),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }) },
}));
// The song picker, cut down: what it was told, and the admin picking Superstition.
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: any) =>
    p.isOpen ? (
      <div>
        <p>picker for {p.overline}</p>
        <p>elsewhere: {Object.entries(p.elsewhere ?? {}).map(([id, set]) => `${id}=${set}`).join(',')}</p>
        <button type="button" onClick={() => p.onSelectMultiple([{ id: 'S', title: 'Superstition', artist: 'Stevie Wonder' }])}>
          picker: add Superstition
        </button>
        <button type="button" onClick={() => p.onSelect({ id: 'C', title: 'Canal Street', artist: 'Trad.' })}>picker: one more</button>
        <button type="button" onClick={() => p.onRemoveSelected(['C'])}>picker: untick it</button>
        <button type="button" onClick={p.onClose}>picker: close</button>
      </div>
    ) : null,
}));

import { GigSetlistEditor, useGigSetlistDraft, type GigSetlistSong } from '../GigSetlistEditor';

const oneSet: GigSetlistSong[] = [
  { id: 'r1', songId: 'S', setNumber: 1, title: 'Superstition', artist: 'Stevie Wonder' },
  { id: 'r2', songId: 'V', setNumber: 1, title: 'Valerie', artist: 'Amy Winehouse' },
];
const twoSets: GigSetlistSong[] = [...oneSet, { id: 'r3', songId: 'G', setNumber: 2, title: 'Get Lucky', artist: 'Daft Punk' }];
const setIds = (sets: { songs: { songId: string }[] }[]) => sets.map((s) => s.songs.map((sg) => sg.songId));

const Harness: React.FC<{ songs: GigSetlistSong[]; onSets?: (s: any) => void }> = ({ songs, onSets }) => {
  const draft = useGigSetlistDraft({ songs, setlistId: 'sl-1', eventId: 'e1', bandId: 'b1', onSaved: vi.fn() });
  onSets?.(draft.sets);
  return <GigSetlistEditor draft={draft} />;
};

afterEach(cleanup);

describe('the gig setlist draft', () => {
  it('adding a song of Set 1 to Set 2 moves it: it is in the setlist once', () => {
    const { result } = renderHook(() => useGigSetlistDraft({ songs: twoSets, setlistId: 'sl-1', onSaved: vi.fn() }));
    act(() => result.current.add(result.current.sets[1].uid, [{ id: 'S', title: 'Superstition', artist: 'Stevie Wonder' }]));
    expect(setIds(result.current.sets)).toEqual([['V'], ['G', 'S']]);
  });

  it('a set can be moved and removed', () => {
    const { result } = renderHook(() => useGigSetlistDraft({ songs: twoSets, setlistId: 'sl-1', onSaved: vi.fn() }));
    act(() => result.current.moveSet(result.current.sets[1].uid, -1));
    expect(setIds(result.current.sets)).toEqual([['G'], ['S', 'V']]);
    act(() => result.current.removeSet(result.current.sets[0].uid));
    expect(setIds(result.current.sets)).toEqual([['S', 'V']]);
  });
});

describe('the gig setlist editor', () => {
  it('with one set, New set makes Set 2, and its songs go there', () => {
    let sets: any[] = [];
    render(<Harness songs={oneSet} onSets={(s) => (sets = s)} />);
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add songs to Set 2' }));
    expect(screen.getByText('picker for Set 2')).toBeTruthy();
    // The picker is told which songs are already in another set.
    expect(screen.getByText('elsewhere: S=Set 1,V=Set 1')).toBeTruthy();
    fireEvent.click(screen.getByText('picker: add Superstition'));
    expect(setIds(sets)).toEqual([['V'], ['S']]);
  });

  it('Add spares, a song one by one, then unticked: in and out of the Spares (366)', () => {
    let sets: any[] = [];
    render(<Harness songs={oneSet} onSets={(s) => (sets = s)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add spares' }));
    fireEvent.click(screen.getByText('picker: one more'));
    expect(sets.map((s) => [!!s.spare, s.songs.map((x: any) => x.songId)])).toEqual([[false, ['S', 'V']], [true, ['C']]]);
    fireEvent.click(screen.getByText('picker: untick it'));
    expect(setIds(sets).flat()).toEqual(['S', 'V']);
  });

  it('a song is moved to the Spares from its row when there are none yet (366)', () => {
    let sets: any[] = [];
    render(<Harness songs={oneSet} onSets={(s) => (sets = s)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move Valerie to another set' }));
    fireEvent.click(screen.getByRole('button', { name: /^Spares/ }));
    expect(sets.map((s) => [!!s.spare, s.songs.map((x: any) => x.songId)])).toEqual([[false, ['S']], [true, ['V']]]);
  });

  it('New set or Add spares, the picker closed with nothing: nothing is left behind (366)', () => {
    let sets: any[] = [];
    render(<Harness songs={oneSet} onSets={(s) => (sets = s)} />);
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(screen.getByText('picker: close'));
    fireEvent.click(screen.getByRole('button', { name: 'Add spares' }));
    fireEvent.click(screen.getByText('picker: one more'));
    fireEvent.click(screen.getByText('picker: untick it'));
    fireEvent.click(screen.getByText('picker: close'));
    expect(setIds(sets)).toEqual([['S', 'V']]);
  });

  it('each set adds its own songs, no "Which set?" question', () => {
    render(<Harness songs={twoSets} />);
    expect(screen.getByRole('button', { name: 'Add songs to Set 1' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add songs to Set 2' }));
    expect(screen.queryByText('Which set?')).toBeNull();
    expect(screen.getByText('picker for Set 2')).toBeTruthy();
  });
});
