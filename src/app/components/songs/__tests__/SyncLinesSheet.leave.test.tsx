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
import { keepTapsWith } from '@/lib/syncLinesDraft';
import { liveLines, lyricsHash } from '@/lib/lineTiming';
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

  it('kept by the app before, which didn’t say on which recording: its taps are not used, its bars are', async () => {
    const old = `bw:sync-lines-draft:song-1:${lyricsHash(LYRICS)}`;
    localStorage.setItem(old, JSON.stringify({ v: 1, mode: 'tap', taps: [1000, 5000, 9000] }));
    const first = open({ recording: 'a1' });
    expect(within(await screen.findByRole('dialog', { name: /Lyrics timing/ })).getByText('0 of 6 lines')).toBeTruthy();
    first.unmount();
    const bars = liveLines(LYRICS).map(() => 7);
    localStorage.setItem(old, JSON.stringify({ v: 1, mode: 'bars', taps: [], bars }));
    open({ recording: 'a1' });
    const again = await screen.findByRole('dialog', { name: /Lyrics timing/ });
    expect(within(again).getByRole('tab', { name: 'Bars per line' }).getAttribute('aria-selected')).toBe('true');
    expect(again.textContent).toContain('7');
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
