/**
 * Case 38 (12-20 feedback, DF7): I tap the time of each line while the track
 * plays, close the screen (X, Back, a tap outside) and every tap was gone,
 * with no question. Now it asks "Save 3 lines?": Save and finish later /
 * Keep going / Discard, and opening it again picks up where I was.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { SyncLinesSheet } from '../SyncLinesSheet';
import { onQuietChange, soundNow } from '@/lib/liveMode';
import { keepTapsWith } from '@/lib/syncLinesDraft';
import { liveLines, lyricsHash } from '@/lib/lineTiming';
import { timingFromLineBars } from '@/lib/syncLines';
import { meterOf } from '@/lib/meter';
import { handleBackFromStack } from '@/lib/backStack';
import { runGuarded } from '@/lib/unsavedGuard';
import { rowThenLines } from '@/lib/__fixtures__/liveReadySongs';

const LYRICS = rowThenLines.lyrics;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('pause'));
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const open = (over: Partial<React.ComponentProps<typeof SyncLinesSheet>> = {}) => {
  const onSave = vi.fn(async () => null as unknown);
  const onClose = vi.fn();
  const r = render(
    <SyncLinesSheet
      songId="song-1"
      songTitle="Ferry Lights"
      lyrics={LYRICS}
      meter={meterOf('4/4')}
      bpm={120}
      durationSeconds={null}
      trackUrl={async () => 'https://files.test/ferry.m4a'}
      firstDownbeatMs={1000}
      tempo={null}
      stored={null}
      onSave={onSave}
      onClose={onClose}
      {...over}
    />,
  );
  return { ...r, onSave, onClose };
};

/** Taps `n` lines, one every 4 s of the track. */
const tapLines = async (n: number) => {
  const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
  await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
  const el = document.querySelector('audio')!;
  let now = 0;
  Object.defineProperty(el, 'currentTime', { configurable: true, get: () => now, set: (v: number) => (now = v) });
  for (let i = 0; i < n; i++) {
    now = 1 + i * 4;
    fireEvent.click(within(dialog).getByRole('button', { name: /^Tap/ }));
  }
  expect(within(dialog).getByText(`${n} of 6 lines`)).toBeTruthy();
  return dialog;
};

const question = () => screen.getByRole('dialog', { name: /Save 3 lines\?/ });

describe('Lyrics timing: closing with lines tapped asks first (case 38)', () => {
  it('X asks "Save 3 lines?" with Save and finish later, Keep going, Discard; Keep going stays', async () => {
    const { onClose } = open();
    const dialog = await tapLines(3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    const q = question();
    expect(within(q).getByRole('button', { name: 'Save and finish later' })).toBeTruthy();
    expect(within(q).getByRole('button', { name: 'Discard' })).toBeTruthy();
    fireEvent.click(within(q).getByRole('button', { name: 'Keep going' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Save 3 lines\?/ })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('3 of 6 lines')).toBeTruthy();
  });

  it('Quiet Live: the track that plays says so (the phone is told too), until it stops or the page closes', async () => {
    const told: boolean[] = [];
    const off = onQuietChange(() => told.push(soundNow()));
    const { unmount } = open();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /^Tap/ })).not.toBeDisabled());
    const el = document.querySelector('audio')!;
    act(() => void fireEvent.play(el));
    act(() => void fireEvent.pause(el));
    act(() => void fireEvent.play(el));
    unmount();
    off();
    expect(told).toEqual([true, false, true, false]);
  });

  it('Back asks the same question', async () => {
    const { onClose } = open();
    await tapLines(3);
    act(() => {
      handleBackFromStack();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(question()).toBeTruthy();
  });

  it('moving elsewhere in the app (tab bar, a notification) asks too', async () => {
    const { onClose } = open();
    await tapLines(3);
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(within(question()).getByRole('button', { name: 'Save and finish later' }));
    await waitFor(() => expect(go).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
  });

  it('Keep going tells whoever asked to move that I stayed', async () => {
    open();
    await tapLines(3);
    const go = vi.fn();
    const stay = vi.fn();
    act(() => runGuarded(go, stay));
    fireEvent.click(within(question()).getByRole('button', { name: 'Keep going' }));
    expect(stay).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
  });

  it('Save and finish later: closes; opening it again picks up at line 4', async () => {
    const first = open();
    const dialog = await tapLines(3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.click(within(question()).getByRole('button', { name: 'Save and finish later' }));
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    expect(first.onSave).not.toHaveBeenCalled();
    first.unmount();
    open();
    const again = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(again).getByText('3 of 6 lines')).toBeTruthy();
    expect(within(again).getByRole('button', { name: /^Tap/ }).textContent).toContain('Calling everyone I know');
  });

  it('Discard: closes, and opening it again starts from line 1', async () => {
    const first = open();
    const dialog = await tapLines(3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.click(within(question()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    first.unmount();
    open();
    const again = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(again).getByText('0 of 6 lines')).toBeTruthy();
  });

  it('nothing tapped: closes at once', async () => {
    const { onClose } = open();
    const dialog = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: /Save/ })).toBeNull();
  });

  it('a draft made for other words is not picked up', async () => {
    const first = open();
    const dialog = await tapLines(3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.click(within(question()).getByRole('button', { name: 'Save and finish later' }));
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    first.unmount();
    open({ lyrics: LYRICS.replace('Calling everyone I know', 'Calling everyone') });
    const again = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(again).getByText('0 of 6 lines')).toBeTruthy();
  });

  it('taps are of the recording they were made on: another one starts from line 1, and the first keeps its own', async () => {
    const first = open({ recording: 'a1' });
    await tapLines(3);
    first.unmount();
    const other = open({ recording: 'b2' });
    expect(within(await screen.findByRole('dialog', { name: /Lyrics timing/ })).getByText('0 of 6 lines')).toBeTruthy();
    other.unmount();
    open({ recording: 'a1' });
    expect(within(await screen.findByRole('dialog', { name: /Lyrics timing/ })).getByText('3 of 6 lines')).toBeTruthy();
  });

  it('a picked file gets its place on the server with the song’s save: its taps go with it', async () => {
    const first = open({ recording: 'take.m4a:4' });
    await tapLines(3);
    first.unmount();
    keepTapsWith('song-1', 'take.m4a:4', 'c3');
    open({ recording: 'c3' });
    expect(within(await screen.findByRole('dialog', { name: /Lyrics timing/ })).getByText('3 of 6 lines')).toBeTruthy();
  });

  // Kept by the app before (1.1.0): the draft doesn't say on which recording.
  const old = `bw:sync-lines-draft:song-1:${lyricsHash(LYRICS)}`;
  const keepOld = (over = {}) => localStorage.setItem(old, JSON.stringify({ v: 1, mode: 'tap', taps: [1000, 5000, 9000], ...over }));
  const opened = async () => within(await screen.findByRole('dialog', { name: /Lyrics timing/ }));

  it('taps kept by the app before: they don’t say on which recording, so it asks on the song’s own too', async () => {
    keepOld();
    const first = open({ recording: 'a1' });
    const dialog = await opened();
    expect(dialog.getByText('0 of 6 lines')).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Yes, pick up from there' }));
    expect(dialog.getByText('3 of 6 lines')).toBeTruthy();
    first.unmount();
    // Now they say their recording: asked once, and still there.
    expect(localStorage.getItem(old)).toBeNull();
    open({ recording: 'a1' });
    expect((await opened()).getByText('3 of 6 lines')).toBeTruthy();
  });

  it('on a song timed in bars too: it opens where the question is', async () => {
    keepOld();
    open({ recording: 'a1', stored: timingFromLineBars(LYRICS, liveLines(LYRICS).map(() => 2), meterOf('4/4')) });
    expect((await opened()).getByText('You tapped 3 lines before. Was it on this recording?')).toBeTruthy();
  });

  it('on a file just picked it asks; closing without an answer loses nothing', async () => {
    keepOld();
    const first = open({ recording: 'take.m4a:4', picked: true });
    const dialog = await opened();
    expect(dialog.getByText('0 of 6 lines')).toBeTruthy();
    expect(dialog.getByText('You tapped 3 lines before. Was it on this recording?')).toBeTruthy();
    first.unmount();
    expect(localStorage.getItem(old)).toContain('9000');

    open({ recording: 'take.m4a:4', picked: true });
    fireEvent.click((await opened()).getByRole('button', { name: 'Yes, pick up from there' }));
    expect((await opened()).getByText('3 of 6 lines')).toBeTruthy();
    expect((await opened()).queryByText(/You tapped 3 lines before/)).toBeNull();
    expect(localStorage.getItem(old)).toBeNull();
    expect(localStorage.getItem(`${old}:take.m4a:4`)).toContain('9000');
  });

  it('not answered, and the file is the song’s own now: it still asks', async () => {
    keepOld();
    open({ recording: 'take.m4a:4', picked: true }).unmount();
    open({ recording: 'a1' });
    const dialog = await opened();
    expect(dialog.getByText('0 of 6 lines')).toBeTruthy();
    expect(dialog.getByText('You tapped 3 lines before. Was it on this recording?')).toBeTruthy();
  });

  it('a device that can’t write, and Discard: they are gone for good', async () => {
    keepOld();
    const no = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    open({ recording: 'a1' });
    fireEvent.click((await opened()).getByRole('button', { name: 'Yes, pick up from there' }));
    fireEvent.click((await opened()).getByRole('button', { name: 'Close' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    no.mockRestore();
    expect(localStorage.getItem(old)).toBeNull();
  });

  it('they go only when I say so', async () => {
    keepOld();
    open({ recording: 'take.m4a:4', picked: true });
    fireEvent.click((await opened()).getByRole('button', { name: 'Discard' }));
    expect((await opened()).queryByText(/You tapped 3 lines before/)).toBeNull();
    expect(localStorage.getItem(old)).toBeNull();
  });

  it('not answered, then every line tapped anew and saved: the old ones go, and it doesn’t ask again', async () => {
    keepOld();
    const first = open({ recording: 'a1' });
    const dialog = await tapLines(6);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    first.unmount();
    expect(localStorage.getItem(old)).toBeNull();
    open({ recording: 'a1' });
    expect((await opened()).queryByText(/You tapped 3 lines before/)).toBeNull();
  });

  it('not answered, and the save failed: they stay', async () => {
    keepOld();
    open({ recording: 'a1', onSave: async () => new Error('no') });
    const dialog = await tapLines(6);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText('Couldn’t save the lines. Try again.');
    expect(localStorage.getItem(old)).toContain('9000');
  });

  it('lines already tapped on this recording stay, and so do the ones from before', async () => {
    keepOld();
    localStorage.setItem(`${old}:a1`, JSON.stringify({ v: 1, mode: 'tap', taps: [700] }));
    open({ recording: 'a1' });
    const dialog = await opened();
    expect(dialog.getByText('1 of 6 lines')).toBeTruthy();
    expect(localStorage.getItem(old)).toContain('9000');
    // None left on this one: now it asks.
    fireEvent.click(dialog.getByRole('button', { name: 'Undo' }));
    expect(dialog.getByText('You tapped 3 lines before. Was it on this recording?')).toBeTruthy();
  });

  it('a device that can’t write keeps them where they were', async () => {
    keepOld();
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    open({ recording: 'a1' });
    fireEvent.click((await opened()).getByRole('button', { name: 'Yes, pick up from there' }));
    expect((await opened()).getByText('3 of 6 lines')).toBeTruthy();
    expect(localStorage.getItem(old)).toContain('9000');
  });

  it('bars per line kept by the app before belong to the words: picked up on any recording', async () => {
    const bars = liveLines(LYRICS).map(() => 7);
    keepOld({ mode: 'bars', taps: [], bars });
    open({ recording: 'take.m4a:4', picked: true });
    const again = await opened();
    expect(again.getByRole('tab', { name: 'Bars per line' }).getAttribute('aria-selected')).toBe('true');
    expect(again.queryByText(/lines before/)).toBeNull();
    expect(localStorage.getItem(old)).toBeNull();
  });

  it('saving every line clears the draft', async () => {
    const first = open();
    const dialog = await tapLines(6);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    first.unmount();
    open();
    const again = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(again).getByText('0 of 6 lines')).toBeTruthy();
  });

  it('every line tapped, closed before Save (app killed): opening it again keeps all 6 (review 12-21 M5)', async () => {
    const first = open();
    await tapLines(6);
    first.unmount();
    open();
    const again = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(again).getByText('6 of 6 lines')).toBeTruthy();
  });
});

describe('Lyrics timing: the device can’t keep the taps', () => {
  it('Save and finish later stays open and says why; the taps are still there', async () => {
    const { onClose } = open();
    const dialog = await tapLines(3);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    const q = question();
    fireEvent.click(within(q).getByRole('button', { name: 'Save and finish later' }));
    expect(await within(q).findByText(/couldn’t keep your taps/)).toBeTruthy();
    expect(within(q).queryByText(/Your taps stay on this device/)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Keep going' }));
    expect(screen.getByText('3 of 6 lines')).toBeTruthy();
  });
});
