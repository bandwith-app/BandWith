/** The review card as Home asks for it: the real line of what opens by itself, over a page with things on it. */
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ asked: vi.fn(async () => true) }));
vi.mock('@/lib/storeReview', () => ({
  reviewApp: () => ({ platform: 'ios', fromStore: true, demo: false, version: async () => '2.2.0' }),
  askStoreForReview: app.asked,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { useReviewAsk, REVIEW_IDLE_MS } from '../useReviewAsk';
import { __resetAutoOpen, noteOwnCard, useAutoTurn } from '@/lib/autoOpen';
import { holdSound } from '@/lib/liveMode';
import { useBeOnStage } from '@/lib/onStage';
import { clearLiveLock, restoreLiveLock } from '@/lib/liveLock';
import { readReviewMemory, noteSeen, noteTrouble } from '@/lib/reviewMemory';

const NOW = new Date(2026, 10, 17, 11, 0);
const gig = { status: 'CONFIRMED', date: '2026-11-16', time: '21:00', endTime: '23:30', myAnswer: 'in' as const, band_id: 'b1' };

interface Page { onHome?: boolean; blocked?: boolean; ready?: boolean; children?: React.ReactNode }
const Home: React.FC<Page> = ({ onHome = true, blocked = false, ready = true, children }) => {
  useReviewAsk({ userId: 'u1', accountCreatedAt: '2026-01-10T10:00:00Z', events: [gig], ready, onHome, blocked });
  return <div>{children}</div>;
};
const Question: React.FC = () => {
  useAutoTurn('question', 'question', true);
  return null;
};

/** In steps: what a timer sets off runs between them, as in the app. */
const wait = async (ms = REVIEW_IDLE_MS + 2000) => {
  for (let t = 0; t < ms; t += 100) await act(async () => { await vi.advanceTimersByTimeAsync(100); });
};
const open = async (page: React.ReactElement) => {
  const view = render(page);
  await wait(100);
  return view;
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  localStorage.clear();
  noteSeen('u1', new Date(2026, 9, 1));
  __resetAutoOpen(800);
  app.asked.mockClear().mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the review card on Home', () => {
  it('Home left alone the day after a gig: asked once, and remembered', async () => {
    const view = await open(<Home />);
    await wait(REVIEW_IDLE_MS - 1000);
    expect(app.asked).not.toHaveBeenCalled();
    await wait();
    expect(app.asked).toHaveBeenCalledTimes(1);
    expect(readReviewMemory()!.asks).toHaveLength(1);
    view.unmount();
    __resetAutoOpen(800);
    await open(<Home />);
    await wait();
    expect(app.asked).toHaveBeenCalledTimes(1);
  });

  it('lets the line go once asked: what arrives afterwards doesn’t wait behind it', async () => {
    const shown = vi.fn();
    const Late: React.FC = () => {
      if (useAutoTurn('late', 'question', true)) shown();
      return null;
    };
    const view = await open(<Home />);
    await wait();
    expect(app.asked).toHaveBeenCalledTimes(1);
    view.rerender(<><Home /><Late /></>);
    await wait(2000);
    expect(shown).toHaveBeenCalled();
  });

  it('never while Live is on screen, nor with the lock up', async () => {
    const OnStage: React.FC = () => {
      useBeOnStage();
      return null;
    };
    const view = await open(<><Home /><OnStage /></>);
    await wait();
    expect(app.asked).not.toHaveBeenCalled();
    view.unmount();
    localStorage.setItem('bw-live-lock-v1', JSON.stringify({ eventId: 'e1', at: Date.now(), locked: true }));
    (window as unknown as { __bwLockDevice: object }).__bwLockDevice = { platform: 'ios' };
    restoreLiveLock();
    __resetAutoOpen(800);
    await open(<Home />);
    await wait();
    expect(app.asked).not.toHaveBeenCalled();
    delete (window as unknown as { __bwLockDevice?: object }).__bwLockDevice;
    clearLiveLock();
  });

  it('never uses up the others’ turn: a permission due later still comes in this visit', async () => {
    const shown = vi.fn();
    const Permission: React.FC = () => {
      if (useAutoTurn('push', 'permission', true)) shown();
      return null;
    };
    const view = await open(<Home />);
    await wait();
    expect(app.asked).toHaveBeenCalledTimes(1);
    view.rerender(<><Home /><Permission /></>);
    await wait(2000);
    expect(shown).toHaveBeenCalled();
  });

  it('not while the screen is being used', async () => {
    await open(<Home />);
    for (let i = 0; i < 6; i++) {
      await wait(REVIEW_IDLE_MS - 1000);
      act(() => void document.dispatchEvent(new Event('pointerdown')));
    }
    expect(app.asked).not.toHaveBeenCalled();
  });

  it.each<[string, React.ReactElement]>([
    ['off Home', <Home onHome={false} />],
    ['with a question, the tour or an offer on the way', <Home blocked />],
    ['before the lineups are read', <Home ready={false} />],
    ['with a sheet open', <Home><div role="dialog">Sheet</div></Home>],
    ['with a form being typed in', <Home><input aria-label="name" autoFocus /></Home>],
    ['with a message at the bottom', <Home><div data-bw-toast-live="status"><p>Saved</p></div></Home>],
  ])('not %s', async (_w, page) => {
    await open(page);
    await wait();
    await wait();
    expect(app.asked).not.toHaveBeenCalled();
  });

  it('not while a song sounds', async () => {
    const stop = holdSound();
    await open(<Home />);
    await wait();
    expect(app.asked).not.toHaveBeenCalled();
    stop();
  });

  it('not on a day something failed', async () => {
    noteTrouble(NOW);
    await open(<Home />);
    await wait();
    expect(app.asked).not.toHaveBeenCalled();
  });

  it('not in a visit where one of our cards came up, also once it is gone', async () => {
    const view = await open(<><Home /><Question /></>);
    await wait();
    view.rerender(<><Home /></>);
    await wait();
    await wait();
    expect(app.asked).not.toHaveBeenCalled();
  });

  it('nor after the offer of an update', async () => {
    noteOwnCard();
    await open(<Home />);
    await wait();
    expect(app.asked).not.toHaveBeenCalled();
  });

  it('the store could not be reached: not counted', async () => {
    app.asked.mockResolvedValue(false);
    await open(<Home />);
    await wait();
    expect(app.asked).toHaveBeenCalledTimes(1);
    expect(readReviewMemory()!.asks).toEqual([]);
  });
});
