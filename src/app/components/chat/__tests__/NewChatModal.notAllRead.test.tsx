/** New chat with one band's people not read: a search never says that nobody has that name. */
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const people = vi.hoisted(() => ({ b2: null as unknown }));
vi.mock('@/lib/services/chats', () => ({ createChat: vi.fn(), chatErrorMessage: (_e: unknown, m: string) => m }));
vi.mock('@/lib/services/bands', () => ({
  getBands: async () => ({ data: [{ id: 'b1', name: 'Velvet Static', user_role: 'admin', members: [] }, { id: 'b2', name: 'Night Owls', user_role: 'admin', members: [] }], error: null }),
  getBandMembersForChat: async (id: string) => (id === 'b1' ? { data: [{ id: 'u2', user_id: 'u2', email: 'marta@example.com', full_name: 'Marta C.', role: 'member', instrument: 'Bass' }], error: null } : people.b2),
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

beforeEach(() => { people.b2 = { data: null, error: { message: 'boom', code: 'XX000' } }; });
afterEach(cleanup);
const searchFor = async (name: string) => {
  render(<NewChatModal onClose={() => {}} onChatCreated={() => {}} />);
  await screen.findByRole('button', { name: /Velvet Static/ });
  fireEvent.click(screen.getByRole('tab', { name: /people|direct|person/i }));
  await screen.findByRole('button', { name: /Marta/ });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: name } });
};

it('one band wasn’t read: says so, with Try again', async () => {
  await searchFor('Dana');
  expect(screen.queryByText(/No one matches/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});
it('all read: nobody has that name', async () => {
  people.b2 = { data: [], error: null };
  await searchFor('Dana');
  expect(screen.getByText(/No one matches/)).toBeTruthy();
});
