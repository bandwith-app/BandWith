/**
 * Song editor redesign (12-15): adding a song is one short sheet.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: null }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));
const qa = vi.hoisted(() => ({
  quickAddSong: vi.fn(async (input: Record<string, unknown>) => ({ song: { id: 'new-1', band_id: 'b1', title: input.title } })),
}));
vi.mock('@/lib/services/quickAddSong', async (orig) => ({ ...(await orig<object>()), quickAddSong: qa.quickAddSong }));
vi.mock('@/lib/services/songFiles', () => ({
  prepareSongFile: async (f: File) => ({ file: f, error: null }),
  classifySongFile: (f: File) => (f.type.startsWith('audio/') ? 'audio' : 'chart'),
  songFileAccept: () => '*/*',
  safeHttpsUrl: (u: string) => u,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { AddSongSheet } from '../QuickAddSong';
import { runGuarded } from '@/lib/unsavedGuard';
import { APP_TOAST_EVENT } from '@/lib/appToast';

beforeEach(() => {
  qa.quickAddSong.mockClear();
});
afterEach(() => {
  cleanup();
  // What was typed and not added is kept on the device: each test starts without it.
  localStorage.clear();
});

const title = () => screen.getByLabelText(/song title/i) as HTMLInputElement;
// Admins first choose how to start (Dec 20 feedback, case 43): More options is the whole form.
const wholeForm = () => fireEvent.click(screen.getByRole('button', { name: 'More options' }));

describe('AddSongSheet', () => {
  it('admins: Key · BPM · Duration, the two optional buttons and Ready / Learning in one sheet', async () => {
    const onSaved = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={onSaved} />);
    wholeForm();
    expect(screen.getByLabelText('Key')).toBeTruthy();
    expect(screen.getByLabelText('BPM')).toBeTruthy();
    expect(screen.getByLabelText('Duration')).toBeTruthy();
    expect(screen.getByRole('button', { name: /add lyrics & chords/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /add a recording/i })).toBeTruthy();
    fireEvent.change(title(), { target: { value: 'Hudson River Blues' } });
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '330' } });
    fireEvent.click(screen.getByRole('button', { name: 'Learning' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-1' })));
    expect(qa.quickAddSong).toHaveBeenCalledWith(expect.objectContaining({ title: 'Hudson River Blues', status: 'learning', durationSeconds: 210, isAdmin: true }));
   }, 20000);

  it('a recording picked before the title names the song (the Academy’s promise)', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={() => {}} />);
    wholeForm();
    fireEvent.click(screen.getByRole('button', { name: /add a recording/i }));
    const input = document.querySelector('[data-quick-add-file]') as HTMLInputElement;
    const file = new File(['x'], 'brooklyn_nights-demo.mp3', { type: 'audio/mpeg' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(title().value).toBe('brooklyn nights demo'));
    expect(screen.getByText('brooklyn_nights-demo.mp3')).toBeTruthy();
  });

  // Audit D-22: picking several charts kept only the last one, silently. A song
  // has one chart: the first is kept and the sheet says so; the recording too.
  it('several charts in one pick: the first is kept, and the sheet says so', async () => {
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={() => {}} />);
    wholeForm();
    fireEvent.change(title(), { target: { value: 'Coney Island Baby' } });
    const input = document.querySelector('[data-quick-add-file]') as HTMLInputElement;
    const files = [
      new File(['a'], 'coney-lead-sheet.pdf', { type: 'application/pdf' }),
      new File(['b'], 'coney-horns.pdf', { type: 'application/pdf' }),
      new File(['c'], 'coney-demo.mp3', { type: 'audio/mpeg' }),
    ];
    fireEvent.change(input, { target: { files } });
    await waitFor(() => expect(screen.getByText('coney-lead-sheet.pdf')).toBeTruthy());
    expect(screen.queryByText('coney-horns.pdf')).toBeNull();
    expect(screen.getByText('coney-demo.mp3')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('A song has one chart: coney-horns.pdf was not added.');
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(qa.quickAddSong).toHaveBeenCalled());
    const input0 = qa.quickAddSong.mock.calls[0][0] as { chartFile?: File; recording?: File };
    expect(input0.chartFile?.name ?? (input0 as Record<string, File>).chart?.name).toBe('coney-lead-sheet.pdf');
  });

  it('members suggest with title, artist and a link only', async () => {
    const onSaved = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin={false} onSaved={onSaved} />);
    expect(screen.queryByLabelText('Key')).toBeNull();
    expect(screen.queryByRole('button', { name: /add lyrics & chords/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Learning' })).toBeNull();
    fireEvent.change(title(), { target: { value: 'Empire State of Mind' } });
    fireEvent.change(screen.getByLabelText(/link/i), { target: { value: 'https://youtu.be/abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Suggest a song' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const input = qa.quickAddSong.mock.calls[0][0];
    expect(input).toMatchObject({ isAdmin: false, link: 'https://youtu.be/abc' });
    expect(input.lyrics).toBeUndefined();
  });
  // Walk A12: one rule for every way out. What is typed waits on the device; only Discard drops it.
  it('closing with work in it keeps it and says where it comes back; Start over drops it', async () => {
    const said = vi.fn();
    window.addEventListener(APP_TOAST_EVENT, said);
    const onClose = vi.fn();
    const sheet = (open: boolean) => <AddSongSheet open={open} onClose={onClose} bandId="b1" isAdmin onSaved={() => {}} backBy="New song" />;
    const view = render(sheet(true));
    wholeForm();
    fireEvent.change(title(), { target: { value: 'Hudson River Blues' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Discard this song?')).toBeNull();
    view.rerender(sheet(false));
    await waitFor(() => expect(said).toHaveBeenCalled());
    expect((said.mock.calls[0][0] as CustomEvent).detail.message).toBe('Not added yet. What you typed is kept on this device: New song brings it back.');
    view.rerender(sheet(true));
    expect(title().value).toBe('Hudson River Blues');
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    view.rerender(sheet(false));
    view.rerender(sheet(true));
    expect(screen.queryByDisplayValue('Hudson River Blues')).toBeNull();
    window.removeEventListener(APP_TOAST_EVENT, said);
  });

  it('a picked file can’t be kept: closing asks, Keep editing stays, Discard closes', async () => {
    const onClose = vi.fn();
    render(<AddSongSheet open onClose={onClose} bandId="b1" isAdmin onSaved={() => {}} />);
    wholeForm();
    fireEvent.change(title(), { target: { value: 'Hudson River Blues' } });
    fireEvent.click(screen.getByRole('button', { name: /add a recording/i }));
    fireEvent.change(document.querySelector('[data-quick-add-file]') as HTMLInputElement, { target: { files: [new File(['x'], 'take.mp3', { type: 'audio/mpeg' })] } });
    await screen.findByText('take.mp3');
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(onClose).not.toHaveBeenCalled();
    expect(await screen.findByText('Discard this song?')).toBeTruthy();
    const keep = screen.getAllByRole('button', { name: 'Keep editing' });
    fireEvent.click(keep[keep.length - 1]);
    await waitFor(() => expect(screen.queryByText('Discard this song?')).toBeNull());
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closing an empty sheet just closes', () => {
    const onClose = vi.fn();
    render(<AddSongSheet open onClose={onClose} bandId="b1" isAdmin onSaved={() => {}} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// Audit Dec 22 (M1): a notification tapped over the sheet closed it with everything typed.
describe('AddSongSheet, and another page opened over it', () => {
  it('something typed: it is kept, the sheet closes and the move goes on', () => {
    const close = vi.fn();
    render(<AddSongSheet open onClose={close} bandId="b1" isAdmin onSaved={() => {}} />);
    wholeForm();
    fireEvent.change(title(), { target: { value: 'Hudson River Blues' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(screen.queryByText('Discard this song?')).toBeNull();
    expect(close).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(localStorage.key(0)!)).toContain('Hudson River Blues');
  });

  it('saved: opening the new song right away asks nothing', async () => {
    const go = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="b1" isAdmin onSaved={() => runGuarded(go)} />);
    wholeForm();
    fireEvent.change(title(), { target: { value: 'Hudson River Blues' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Discard this song?')).toBeNull();
  }, 20000);
});
