/** New chat: one tap on a person, a band or an event opens the chat. No second button to press. */
import React from 'react';
import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

const { createChat } = vi.hoisted(() => ({ createChat: vi.fn() }));
vi.mock('@/lib/services/chats', () => ({ createChat, chatErrorMessage: (_e: unknown, m: string) => m }));
vi.mock('@/lib/services/bands', () => ({
  getBands: async () => ({ data: [{ id: 'b1', name: 'Velvet Static', user_role: 'admin', members: [{ user_id: 'u1' }, { user_id: 'u2' }] }], error: null }),
  getBandMembersForChat: async () => ({ data: [{ id: 'u2', user_id: 'u2', email: 'marta@example.com', full_name: 'Marta C.', role: 'member', instrument: 'Bass' }], error: null }),
}));
vi.mock('@/lib/services/events', () => ({ getEvents: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/supabase', () => {
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'in', 'neq', 'order', 'is']) q[k] = () => q;
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  return { supabase: { from: () => q, auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }), getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) } }, isDemoMode: false };
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import NewChatModal from '../NewChatModal';

beforeEach(() => createChat.mockReset());
afterEach(cleanup);

it('a tap on the band opens its chat', async () => {
  createChat.mockResolvedValue({ data: { id: 'chat-1' }, error: null });
  const made = vi.fn();
  render(<NewChatModal onClose={() => {}} onChatCreated={made} />);
  fireEvent.click(await screen.findByRole('button', { name: /Velvet Static/ }));
  await waitFor(() => expect(made).toHaveBeenCalledWith('chat-1', { type: 'band', name: 'Velvet Static', initials: 'VS' }));
  expect(createChat).toHaveBeenCalledTimes(1);
});

it('two quick taps make one chat; one that failed says so and can be tapped again', async () => {
  let fail!: () => void;
  createChat.mockReturnValueOnce(new Promise((_, no) => { fail = () => no(new Error('x')); }));
  const made = vi.fn();
  render(<NewChatModal onClose={() => {}} onChatCreated={made} />);
  const row = await screen.findByRole('button', { name: /Velvet Static/ });
  fireEvent.click(row);
  fireEvent.click(row);
  expect(createChat).toHaveBeenCalledTimes(1);
  fail();
  expect(await screen.findByRole('alert')).toBeTruthy();
  createChat.mockResolvedValue({ data: { id: 'chat-1' }, error: null });
  fireEvent.click(screen.getByRole('button', { name: /Velvet Static/ }));
  await waitFor(() => expect(made).toHaveBeenCalledTimes(1));
});

it('the sheet is as light or dark as the app, not black over a light page', async () => {
  render(<NewChatModal onClose={() => {}} onChatCreated={() => {}} />);
  await screen.findByRole('button', { name: /Velvet Static/ });
  const sheet = screen.getByRole('dialog');
  expect(sheet).toHaveClass('bg-background', 'text-foreground');
  expect(sheet.outerHTML).not.toMatch(/\bdark\b|(?:bg|text|border)-sheet|text-white\//);
});
