// "How it reads", beside the editor on a big screen (Repertoire 2.0, block 14): the draft as each one in the
// band will read it, and a tablet turned while a song is written.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy({}, { get: (_, k: string) => (k === 'then' ? (yes: any) => Promise.resolve({ data: [], error: null }).then(yes) : k === 'maybeSingle' || k === 'single' ? async () => ({ data: null, error: null }) : () => chain) });
  return {
    isDemoMode: false,
    supabase: { from: () => chain, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});
const band = vi.hoisted(() => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true }));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));

import { SongEditorPage } from '../SongEditorPage';
import { Preview, type PreviewSong } from '../Preview';
import type { Song } from '@/lib/services/songs';
import type { SongChart } from '@/lib/ireal';
import { withSigns } from '@/lib/songPage/bandMarks';
import { keepBandMarks } from '@/lib/songPage/prefs';

const WORDS = '# Verse 1\n[G]Paper lamps on [D]Canal\n{bv}Slow, conductor, slow{/bv}';
const chart = { v: 1, source: 'manual', title: 'Paper Lamps', key: 'G', time: '4/4', sections: [{ name: 'Verse 1', bars: [{ chords: ['G'] }, { chords: ['D'] }] }] } as unknown as SongChart;
const SONG: PreviewSong = { lyrics: WORDS, chart: null, marks: null, note: '', onPaper: false };
const page = () => screen.getByRole('complementary', { name: 'Preview' });
/** The switches as the app sets them on <html> (lib/deviceRegions.ts). */
const screenIs = (wide: boolean, twoPane: boolean) =>
  act(() => {
    document.documentElement.toggleAttribute('data-bw-wide', wide);
    document.documentElement.toggleAttribute('data-bw-two-pane', twoPane);
    window.dispatchEvent(new Event('bwlayout'));
  });

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-bw-wide');
  document.documentElement.removeAttribute('data-bw-two-pane');
});

describe('the song as each one reads it', () => {
  const Live: React.FC<{ song: PreviewSong; line?: number }> = ({ song, line }) => {
    const [who, setWho] = React.useState<'sings' | 'plays' | 'drums'>('plays');
    return <Preview song={song} who={who} onWho={setWho} line={line} />;
  };
  const pick = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Who reads it' })).getByRole('button', { name }));

  it('Guitar the words with their chords, Singer the words alone, Drums the chart', () => {
    render(<Live song={{ ...SONG, chart }} />);
    expect(page()).toHaveAttribute('data-preview-page', 'chords');
    expect(page().querySelectorAll('[data-chord]')).toHaveLength(2);
    pick('Singer');
    expect(page()).toHaveAttribute('data-preview-page', 'lyrics');
    expect(page().querySelectorAll('[data-chord]')).toHaveLength(0);
    expect(page()).toHaveTextContent('Paper lamps on Canal');
    pick('Drums');
    expect(page()).toHaveAttribute('data-preview-page', 'structure');
    expect(page().querySelectorAll('[data-cell]')).toHaveLength(2);
  });

  it('with the styles, the signs, the shapes and the band’s note; never what the person here hid for themselves', () => {
    keepBandMarks(false);
    localStorage.setItem('bw-voice-highlight', 'on');
    const marks = { ...withSigns(null, WORDS, [{ l: 1, w: 2, t: 'Soft' }]), names: { bv: 'Theo' }, showShapes: true };
    render(<Live song={{ ...SONG, marks, note: 'Watch the ending' }} />);
    expect(page()).toHaveTextContent('Watch the ending');
    expect(page().querySelector('.bw-voice-bv')).toHaveTextContent('Slow, conductor, slow');
    expect(page().querySelector('[data-voice-dim]')).toBeNull();
    expect(page().querySelector('[data-song-over]')).not.toBeNull();
    expect(page().querySelector('[data-preview-styles]')).toHaveTextContent('Theo');
    expect(within(page()).getByRole('list', { name: 'Chord shapes' })).toBeInTheDocument();
    expect(within(page()).queryByRole('button', { name: /My part/ })).toBeNull();
  });

  it('nothing yet, or only on paper: it says so', () => {
    const { rerender } = render(<Live song={{ ...SONG, lyrics: '' }} />);
    expect(page()).toHaveTextContent('Lyrics and chords show here as you write them.');
    rerender(<Live song={{ ...SONG, lyrics: '', onPaper: true }} />);
    expect(page()).toHaveTextContent('This song has only its score and pages.');
  });

  it('follows the line worked on when it is out of view', () => {
    const to = vi.fn();
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const y = this.matches('[data-line="0:1"]') ? 900 : 0;
      return { top: y, bottom: y + 40, left: 0, right: 300, width: 300, height: 40, x: 0, y, toJSON: () => ({}) } as DOMRect;
    });
    Element.prototype.scrollTo = to as never;
    const { rerender } = render(<Live song={SONG} line={1} />);
    expect(to).not.toHaveBeenCalled();
    rerender(<Live song={SONG} line={2} />);
    expect(to).toHaveBeenCalledWith({ top: 900 });
    rect.mockRestore();
    delete (Element.prototype as { scrollTo?: unknown }).scrollTo;
  });
});

describe('beside the editor, or in its place', () => {
  const open = () => {
    const song = { id: 'song-1', band_id: 'band-1', title: 'Paper Lamps', artist: 'June Calloway', key: 'G', bpm: 96, time_signature: '4/4', lyrics: WORDS, notes: null, chord_chart: null, band_marks: null, status: 'ready', updated_at: 't1' };
    return render(
      <div className="bw-pane-detail">
        <SongEditorPage song={song as unknown as Song} pane={false} step="words" stepRev={0} onDone={vi.fn()} onSaved={vi.fn()} onSetStatus={vi.fn(async () => true)} liveV2={false} />
      </div>,
    );
  };
  const box = () => screen.getByRole('textbox', { name: 'Lyrics', hidden: true }) as HTMLTextAreaElement;

  it('a phone has it in the place of the editor, one tap away (12-26: no device with less)', () => {
    open();
    expect(screen.queryByRole('complementary', { name: 'Preview' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(page()).toHaveTextContent('Paper lamps on');
    expect(screen.getByTestId('song-editor')).toHaveAttribute('data-preview', 'over');
  });

  it('on two columns it is always there, drawn from the draft; the editor has the whole window', async () => {
    screenIs(true, true);
    const { container } = open();
    expect(container.querySelector('.bw-pane-detail')).toHaveAttribute('data-editor-room');
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
    fireEvent.change(box(), { target: { value: box().value.replace('Canal', 'Grand') } });
    expect(await within(page()).findByText(/Grand/)).toBeInTheDocument();
    expect(page()).not.toHaveTextContent('Canal');
  });

  it('a tablet held upright: Preview takes the editor’s place, Edit gives it back', () => {
    screenIs(true, false);
    open();
    expect(screen.queryByRole('complementary', { name: 'Preview' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(page()).toHaveTextContent('Paper lamps on');
    expect(screen.getByTestId('song-editor')).toHaveAttribute('data-preview', 'over');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('complementary', { name: 'Preview' })).toBeNull();
  });

  it('a part of the editor tapped while it shows: that part, not the preview', () => {
    screenIs(true, false);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.queryByRole('complementary', { name: 'Preview' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
  });

  it('turned while a song is written: the same words, the caret where it was, the same part open', () => {
    screenIs(true, true);
    open();
    const was = box();
    act(() => was.focus());
    fireEvent.change(was, { target: { value: was.value.replace('Canal', 'Grand') } });
    act(() => was.setSelectionRange(16, 16));
    screenIs(true, false);
    expect(box()).toBe(was);
    expect(document.activeElement).toBe(was);
    expect(was.selectionStart).toBe(16);
    expect(was.value).toContain('Grand');
    screenIs(true, true);
    expect(box()).toBe(was);
    expect(page()).toHaveTextContent('Grand');
    screenIs(false, false);
    expect(box().value).toContain('Grand');
    // On a phone the keys' bar takes the tabs' place while words are written: the part says it itself.
    expect(screen.getByTestId('song-editor')).toHaveAttribute('data-editor', 'words');
  });
});
