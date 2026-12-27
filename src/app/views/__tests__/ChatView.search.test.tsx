/** The chat search says "no match" only of what was searched: a list that came, and messages that answered. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const search = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/services/chats', async (o) => ({ ...(await o<object>()), searchChatsAndMessages: search }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
import { ChatView } from '../ChatView';

const signal = (on: boolean) => act(async () => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
  window.dispatchEvent(new Event(on ? 'online' : 'offline'));
});
const FAILED = { data: [], error: { message: 'boom', code: 'XX000' } };
const FOUND = { type: 'message', chat_id: 'c1', chat_name: 'Velvet Static', chat_type: 'band', message_id: 'm1', message_content: 'Bring the capo', message_sender: 'Marta', message_date: '2026-12-20T15:00:00Z', match_text: 'Bring the capo' };
const ui = (chatSearch: string, over: Partial<React.ComponentProps<typeof ChatView>> = {}) => (
  <ChatView chatFilter="all" setChatFilter={() => {}} chatSearch={chatSearch} setChatSearch={() => {}} filteredChats={[]} {...over} />
);
const noMatch = () => screen.queryByRole('heading', { name: /match\.$/ })?.textContent ?? null;
const answered = (n = 1) => waitFor(() => expect(search).toHaveBeenCalledTimes(n));

beforeEach(() => search.mockReset().mockResolvedValue({ data: [], error: null }));
afterEach(async () => {
  cleanup();
  await signal(true);
});

describe('the chat search', () => {
  it('everything searched: nothing in the chats nor in the messages', async () => {
    render(ui('capo'));
    await waitFor(() => expect(noMatch()).toBe('No chats or messages match.'));
    expect(screen.queryByText(/Couldn’t search/)).toBeNull();
  });

  it('the messages were refused: no chat matches, the messages weren’t searched, Try again', async () => {
    search.mockResolvedValue(FAILED);
    render(ui('capo'));
    expect(await screen.findByText('Couldn’t search all the messages')).toBeTruthy();
    expect(noMatch()).toBe('No chats match.');
    search.mockResolvedValue({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(noMatch()).toBe('No chats or messages match.'));
    expect(screen.queryByText('Couldn’t search all the messages')).toBeNull();
  });

  it('no signal: says what is searched, and searches again by itself when it is back', async () => {
    await signal(false);
    search.mockResolvedValue({ data: [], error: { message: 'TypeError: Failed to fetch', code: '' } });
    render(ui('capo'));
    expect(await screen.findByText('No signal. Only the messages kept on this device are searched. The rest are searched when it’s back.')).toBeTruthy();
    expect(noMatch()).toBe('No chats match.');
    search.mockResolvedValue({ data: [FOUND], error: null });
    await signal(true);
    expect(await screen.findByText('Bring the capo')).toBeTruthy();
    expect(screen.queryByText(/^No signal/)).toBeNull();
  });

  it('what was found shows, with the word on the rest beside it, once', async () => {
    search.mockResolvedValue({ data: [FOUND], error: FAILED.error });
    render(ui('capo'));
    expect(await screen.findByText('Bring the capo')).toBeTruthy();
    expect(screen.getAllByText('Couldn’t search all the messages')).toHaveLength(1);
    expect(noMatch()).toBeNull();
  });

  it('one letter looks at the chats alone, and says no more than that', () => {
    render(ui('q'));
    expect(noMatch()).toBe('No chats match.');
    expect(search).not.toHaveBeenCalled();
  });

  it('the chats haven’t come, or couldn’t be read: nothing "doesn’t match"', async () => {
    const page = render(ui('q', { loading: true }));
    expect(noMatch()).toBeNull();
    expect(screen.getByRole('status', { name: 'Loading chats' })).toBeTruthy();
    page.rerender(ui('q', { loadFailed: true }));
    expect(noMatch()).toBeNull();
    expect(screen.getByText('Could not load your chats')).toBeTruthy();
    search.mockResolvedValue(FAILED);
    page.rerender(ui('capo', { loadFailed: true }));
    await answered();
    expect(noMatch()).toBeNull();
    // Said once: the chats' own line covers their messages.
    expect(screen.queryByText('Couldn’t search all the messages')).toBeNull();
    // The chats are back: what was typed is searched again.
    search.mockResolvedValue({ data: [], error: null });
    page.rerender(ui('capo'));
    await waitFor(() => expect(noMatch()).toBe('No chats or messages match.'));
  });

  it('typed, cleared and typed again: the old answer doesn’t come first', async () => {
    const page = render(ui('capo'));
    await waitFor(() => expect(noMatch()).toBe('No chats or messages match.'));
    page.rerender(ui(''));
    let land!: (v: unknown) => void;
    search.mockReturnValueOnce(new Promise((r) => { land = r; }));
    page.rerender(ui('capo'));
    expect(noMatch()).toBeNull();
    await answered(2);
    expect(noMatch()).toBeNull();
    await act(async () => land({ data: [FOUND], error: null }));
    expect(screen.getByText('Bring the capo')).toBeTruthy();
  });

  it('the answer to words typed before never stands for these', async () => {
    let late!: (v: unknown) => void;
    search.mockReturnValueOnce(new Promise((r) => { late = r; }));
    const page = render(ui('capo'));
    await answered();
    search.mockResolvedValue({ data: [], error: null });
    page.rerender(ui('hudson'));
    await waitFor(() => expect(noMatch()).toBe('No chats or messages match.'));
    await act(async () => late({ data: [FOUND], error: null }));
    expect(within(document.body).queryByText('Bring the capo')).toBeNull();
    expect(noMatch()).toBe('No chats or messages match.');
  });
});
