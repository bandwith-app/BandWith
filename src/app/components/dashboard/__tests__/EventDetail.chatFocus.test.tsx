/**
 * The gig's page slides out over its chat, which comes in under it. For that half second the focus stayed on
 * "Event chat", where Enter pressed it again; then it was on nothing, and only then in the chat.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimatePresence } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: null, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
const mocks = vi.hoisted(() => ({
  setPaid: vi.fn(async () => true),
  markAllPaid: vi.fn(async () => true),
  confirmReceived: vi.fn(async () => true),
  closeUnconfirmed: vi.fn(async () => true),
  prefs: vi.fn(),
  notes: vi.fn(async (_ids: string[]) => ({ data: [] as Record<string, unknown>[], error: null, supported: true })),
  receiptsSupported: true,
  openExternal: vi.fn(),
  members: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/services/payouts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/payouts')>()),
  getEventPayoutPrefs: mocks.prefs,
  getPayoutNotes: (ids: string[]) => mocks.notes(ids),
}));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: mocks.openExternal }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: mocks.members,
    loading: false,
    error: null,
    paidSupported: true,
    payoutDetailsSupported: true,
    receiptsSupported: mocks.receiptsSupported,
    markAllPaid: mocks.markAllPaid,
    markingPaid: false,
    markError: null,
    reload: vi.fn(),
    setPaid: mocks.setPaid,
    settingPaid: null,
    confirmReceived: mocks.confirmReceived,
    confirming: false,
    closeUnconfirmed: mocks.closeUnconfirmed,
    closing: null,
  }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import { usePageLayers } from '@/lib/pageLayers';
import type { EventData } from '../EventCard';

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Hudson Valley Wedding',
  status: 'CONFIRMED',
  eventType: 'wedding',
  date: '2027-12-26',
  time: '17:00',
  location: 'Glenwood Manor, Rhinebeck',
  venueName: 'Glenwood Manor',
  price: '3600',
  members: [],
  color: '#000',
};

const asked = vi.fn();
let answer: (opens: boolean) => void = () => {};
/** As the app: one page at a time on a phone, the chat's z-index under the gig's. */
const App: React.FC = () => {
  usePageLayers();
  const [chat, setChat] = useState(false);
  const onChat = async () => {
    asked();
    if (await new Promise<boolean>((done) => { answer = done; })) setChat(true);
  };
  return (
    <>
      <style>{'.bw-event-detail { z-index: 90 } .bw-chat-detail { z-index: 80 }'}</style>
      {chat && <div className="bw-pane-detail bw-chat-detail" data-testid="chat"><h1>Chat</h1><button>Back to the gig</button></div>}
      <AnimatePresence>{!chat && <EventDetail key="gig" event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" onChat={onChat} />}</AnimatePresence>
    </>
  );
};

beforeEach(() => {
  for (const [name, of] of [['offsetWidth', () => window.innerWidth], ['offsetHeight', () => window.innerHeight]] as const)
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: of });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetHeight;
});

const chatButton = () => screen.getAllByRole('button', { name: /chat/i })[0];

describe('the gig’s chat, opened from the gig', () => {
  it('has the focus as it comes in, while the gig’s page is still leaving, and that page answers no key', async () => {
    const { container } = render(<App />);
    // Come in all the way, or it has nothing to slide out of.
    await waitFor(() => expect(container.querySelector<HTMLElement>('.bw-event-detail')!.style.opacity).toBe('1'), { timeout: 5000 });
    chatButton().focus();
    fireEvent.click(chatButton());
    await act(async () => answer(true));
    const chat = screen.getByTestId('chat');
    let leaving: Element | null = null;
    await waitFor(() => {
      expect(chat.contains(document.activeElement)).toBe(true);
      leaving = container.querySelector('.bw-event-detail');
    }, { interval: 5 });
    expect(leaving).not.toBeNull();
    expect(leaving!.hasAttribute('inert')).toBe(true);
  });

  it('is asked for once, however many times it is pressed; again after one that did not open', async () => {
    render(<App />);
    fireEvent.click(chatButton());
    fireEvent.click(chatButton());
    expect(asked).toHaveBeenCalledTimes(1);
    await act(async () => answer(false));
    fireEvent.click(chatButton());
    expect(asked).toHaveBeenCalledTimes(2);
  });
});
