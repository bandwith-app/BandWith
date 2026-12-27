import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Voice parts, C2: the Voice picker in the chord editor and "who sings what".
// Made-up song and band (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

const ME = '11111111-1111-4111-8111-111111111111';
const SAM = '22222222-2222-4222-8222-222222222222';
let isAdmin = true;
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({
    isAdmin,
    selectedBand: {
      id: 'b1',
      members: [
        { user_id: ME, instrument: 'Lead vocals', is_active: true, profile: { full_name: 'Leo M.' } },
        { user_id: SAM, instrument: 'Keys', is_active: true, profile: { full_name: 'Sam R.' } },
      ],
    },
  }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: ME } }) }));

const fetchSong = vi.fn();
const fetchSetlist = vi.fn();
const saveSong = vi.fn();
const saveSetlist = vi.fn();
vi.mock('@/lib/services/vocalParts', () => ({
  fetchSongVocalParts: (...a: unknown[]) => fetchSong(...a),
  fetchSetlistVocalParts: (...a: unknown[]) => fetchSetlist(...a),
  saveSongVocalParts: (...a: unknown[]) => saveSong(...a),
  saveSetlistVocalParts: (...a: unknown[]) => saveSetlist(...a),
}));

const LYRICS = '# Chorus\n[F]Hold the line\n{bv}(ooh, [G]yeah){/bv}';
const update = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { id: 's1', band_id: 'b1', title: 'Hudson Line', key: 'F', lyrics: '# Chorus\n[F]Hold the line\nMorning comes', chord_chart: null }, error: null }),
        }),
      }),
      // The save-if-unchanged chain (no 189): update → eq(id) → eq/is(updated_at) → select('id').
      update: (v: unknown) => {
        update(v);
        const written = { data: [{ id: 's1' }], error: null };
        const chain: Record<string, unknown> = {
          eq: () => chain,
          is: () => chain,
          select: async () => written,
          then: (ok: (r: typeof written) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(written).then(ok, no),
        };
        return chain;
      },
    }),
    // A database without 189: the editor compares, then updates.
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }),
  },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: vi.fn() }));

import { ChordEditor, openChordEditor, closeChordEditor } from '../ChordEditor';
import { SongBandScope } from '@/lib/songBand';
import { VoiceAssignmentScope, clearVocalPartsCache } from '../WhoSingsWhat';
import { LyricsText } from '@/app/components/ui/LyricsViewer';

beforeEach(() => {
  isAdmin = true;
  fetchSong.mockReset().mockResolvedValue({ s1: { bv: [SAM] } });
  fetchSetlist.mockReset().mockResolvedValue({ r1: null });
  saveSong.mockReset().mockResolvedValue({ error: null });
  saveSetlist.mockReset().mockResolvedValue({ error: null });
  update.mockReset();
  clearVocalPartsCache();
});
afterEach(() => {
  act(() => closeChordEditor());
  cleanup();
});

describe('the Voice picker in the chord editor', () => {
  it('marks a whole line as backing, then a second tap clears it', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Morning' }));
    const voice = screen.getByRole('group', { name: 'Voice' });
    fireEvent.click(within(voice).getByRole('button', { name: 'Backing' }));
    expect(within(voice).getByRole('button', { name: 'Backing' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'comes' }).querySelector('[data-voice="bv"]')).not.toBeNull();
    fireEvent.click(within(voice).getByRole('button', { name: 'Backing' }));
    expect(screen.getByRole('button', { name: 'comes' }).querySelector('[data-voice]')).toBeNull();
  });

  it('has a "?" for the guide to marking voice parts', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Morning' }));
    const voice = screen.getByRole('group', { name: 'Voice' });
    expect(within(voice).getByRole('button', { name: 'Help for this screen' })).toHaveAttribute('data-academy', 'mark-voice-parts');
  });

  it('draws the backing bar once per run of words, not on every word', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Morning' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Voice' })).getByRole('button', { name: 'Backing' }));
    const first = screen.getByRole('button', { name: 'Morning' }).querySelector('[data-voice="bv"]')!;
    const next = screen.getByRole('button', { name: 'comes' }).querySelector('[data-voice="bv"]')!;
    expect(first).not.toHaveAttribute('data-voice-cont');
    expect(next).toHaveAttribute('data-voice-cont', 'true');
  });

  it('marks just a few words and saves them in the lyrics', async () => {
    render(<ChordEditor />);
    act(() => openChordEditor('s1'));
    fireEvent.click(await screen.findByRole('button', { name: 'the' }));
    const voice = screen.getByRole('group', { name: 'Voice' });
    fireEvent.click(within(voice).getByRole('button', { name: 'Just these words' }));
    fireEvent.click(screen.getByRole('button', { name: 'line' }));
    fireEvent.click(within(voice).getByRole('button', { name: '2nd voice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save chords' }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0]).toEqual({ lyrics: '# Chorus\n[F]Hold {v2}the line{/v2}\nMorning comes' });
    // The save itself finishes: "Chords saved", no error (a failure fails here, not after the test).
    // Block 3 (case 37): the editor stays open after saving, its Save still there.
    expect(await screen.findByText('Chords saved')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('who sings what', () => {
  it('nobody marked yet: an admin finds the way to it, except where the page says not to (the song plays)', async () => {
    const words = '# Verse\nHold the line';
    const at = (assign?: boolean) => (
      <VoiceAssignmentScope songId="s1" songTitle="Hudson Line" lyrics={words}>
        <LyricsText lyrics={words} size={20} assign={assign} />
      </VoiceAssignmentScope>
    );
    fetchSong.mockResolvedValue({ s1: null });
    const { rerender } = render(at());
    expect(await screen.findByRole('button', { name: 'Who sings what' })).toBeTruthy();
    rerender(at(false));
    expect(screen.queryByRole('button', { name: 'Who sings what' })).toBeNull();
  });

  it('shows the names in the legend and lets an admin assign a part; my part follows', async () => {
    const { container } = render(
      <VoiceAssignmentScope songId="s1" songTitle="Hudson Line" lyrics={LYRICS}>
        <LyricsText lyrics={LYRICS} size={20} />
      </VoiceAssignmentScope>,
    );
    const legend = screen.getByRole('group', { name: 'Voice parts' });
    await waitFor(() => expect(legend).toHaveTextContent('Sam R.'));
    // Leo isn't assigned: his instrument (lead vocals) decides, backing dims.
    expect(container.querySelector('p[data-voice="bv"]')).toHaveAttribute('data-voice-dim', 'true');

    fireEvent.click(within(legend).getByRole('button', { name: 'Who sings what' }));
    // Leo is added as a voice (12-20 #53), then given the backing part.
    fireEvent.click(await screen.findByRole('button', { name: 'Add a voice' }));
    const voice = screen.getByRole('group', { name: 'New voice' });
    fireEvent.click(within(voice).getByRole('button', { name: 'Leo M.' }));
    fireEvent.click(within(voice).getByRole('button', { name: 'Add' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Part' })).getByRole('button', { name: 'Backing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveSong).toHaveBeenCalledWith('s1', expect.objectContaining({ bv: [SAM, ME] })));
    // Now Leo sings the backing: it is bright, his lead lines dim.
    await waitFor(() => expect(container.querySelector('p[data-voice="bv"]')).not.toHaveAttribute('data-voice-dim'));
    // My own name reads "you".
    expect(legend).toHaveTextContent(/Backing\s*· Sam R., you/);
  });

  it('on a gig, an admin can change it for this gig only', async () => {
    render(
      <VoiceAssignmentScope songId="s1" setlistSongId="r1" songTitle="Hudson Line" lyrics={LYRICS}>
        <LyricsText lyrics={LYRICS} size={20} />
      </VoiceAssignmentScope>,
    );
    const legend = screen.getByRole('group', { name: 'Voice parts' });
    await waitFor(() => expect(legend).toHaveTextContent('Sam R.'));
    fireEvent.click(within(legend).getByRole('button', { name: 'Who sings what' }));
    // From the gig it is about the gig, and it says what Save changes.
    expect((await screen.findByRole('button', { name: 'This gig only' })).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Save changes only this gig. Who usually sings this song stays the same.')).toBeTruthy();
    // Tonight Leo sings the backing instead of Sam.
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sam R.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a voice' }));
    const voice = screen.getByRole('group', { name: 'New voice' });
    fireEvent.click(within(voice).getByRole('button', { name: 'Leo M.' }));
    fireEvent.click(within(voice).getByRole('button', { name: 'Add' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Part' })).getByRole('button', { name: 'Backing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveSetlist).toHaveBeenCalledWith('r1', expect.objectContaining({ bv: [ME] })));
    expect(saveSong).not.toHaveBeenCalled();
    await waitFor(() => expect(legend).not.toHaveTextContent('Sam R.'));
  });

  it('“Every gig” is one tap away and says so; Save with nothing changed for the gig makes no copy', async () => {
    const scope = (
      <VoiceAssignmentScope songId="s1" setlistSongId="r1" songTitle="Hudson Line" lyrics={LYRICS}>
        <LyricsText lyrics={LYRICS} size={20} />
      </VoiceAssignmentScope>
    );
    render(scope);
    const legend = screen.getByRole('group', { name: 'Voice parts' });
    await waitFor(() => expect(legend).toHaveTextContent('Sam R.'));
    fireEvent.click(within(legend).getByRole('button', { name: 'Who sings what' }));
    await screen.findByRole('button', { name: 'Remove Sam R.' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'This gig only' })).toBeNull());
    expect(saveSetlist).not.toHaveBeenCalled();
    fireEvent.click(within(legend).getByRole('button', { name: 'Who sings what' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Every gig' }));
    expect(screen.getByText('Save changes who usually sings this song, at every gig.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Sam R.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveSong).toHaveBeenCalled());
    expect(saveSetlist).not.toHaveBeenCalled();
  });

  it('opened again, the song asks who sings: what was read before shows at once, then the new singers', async () => {
    const scope = (
      <VoiceAssignmentScope songId="s1" setlistSongId="r1" songTitle="Hudson Line" lyrics={LYRICS}>
        <LyricsText lyrics={LYRICS} size={20} />
      </VoiceAssignmentScope>
    );
    const first = render(scope);
    await waitFor(() => expect(screen.getByRole('group', { name: 'Voice parts' })).toHaveTextContent('Sam R.'));
    first.unmount();
    // Meanwhile another admin gave tonight's backing to Leo.
    let answer: (r: unknown) => void = () => undefined;
    fetchSetlist.mockReturnValue(new Promise((ok) => (answer = ok)));
    render(scope);
    expect(screen.getByRole('group', { name: 'Voice parts' })).toHaveTextContent('Sam R.');
    await act(async () => answer({ r1: { bv: [ME] } }));
    expect(screen.getByRole('group', { name: 'Voice parts' })).not.toHaveTextContent('Sam R.');
  });

  it('nothing set yet: the sheet starts from each member’s instrument and says so', async () => {
    fetchSong.mockResolvedValue({ s1: null });
    render(
      <VoiceAssignmentScope songId="s1" songTitle="Hudson Line" lyrics={LYRICS}>
        <LyricsText lyrics={LYRICS} size={20} />
      </VoiceAssignmentScope>,
    );
    const legend = screen.getByRole('group', { name: 'Voice parts' });
    await waitFor(() => expect(fetchSong).toHaveBeenCalled());
    fireEvent.click(within(legend).getByRole('button', { name: 'Who sings what' }));
    // Leo plays "Lead vocals": already a singer, on Lead; Sam (keys) is not.
    const singers = await screen.findByRole('group', { name: 'Singers' });
    expect(within(singers).getByRole('button', { name: /^Leo M\./ })).toHaveTextContent('Lead');
    expect(within(singers).queryByRole('button', { name: /^Sam R\./ })).toBeNull();
    expect(screen.getByText('Filled in from each member’s instrument. Change it and save.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveSong).toHaveBeenCalledWith('s1', expect.objectContaining({ lead: [ME] })));
  });

  it('a private song: nobody else sings it, so nothing to hand out', async () => {
    render(
      <SongBandScope band={{ selectedBand: null, isAdmin: true, mine: true }}>
        <VoiceAssignmentScope songId="s1" songTitle="Hudson Line" lyrics={LYRICS}>
          <LyricsText lyrics={LYRICS} size={20} />
        </VoiceAssignmentScope>
      </SongBandScope>,
    );
    await waitFor(() => expect(fetchSong).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Who sings what/ })).toBeNull();
  });

  it('members read it but get no button', async () => {
    isAdmin = false;
    render(
      <VoiceAssignmentScope songId="s1" songTitle="Hudson Line" lyrics={LYRICS}>
        <LyricsText lyrics={LYRICS} size={20} />
      </VoiceAssignmentScope>,
    );
    const legend = screen.getByRole('group', { name: 'Voice parts' });
    await waitFor(() => expect(legend).toHaveTextContent('Sam R.'));
    expect(within(legend).queryByRole('button', { name: 'Who sings what' })).toBeNull();
  });
});
