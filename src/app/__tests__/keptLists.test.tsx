// @vitest-environment jsdom
/** Offline study, Dec 24: the band's people, gear, to-do lists and documents could not be opened with no signal. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db, keptStore } from '@/lib/offline/__tests__/keptStore';

vi.mock('@/lib/offline/storage', async () => (await import('@/lib/offline/__tests__/keptStore')).storageMock());
vi.mock('@/lib/supabase', async () => (await import('@/lib/offline/__tests__/keptStore')).supabaseMock());
const band = vi.hoisted(() => ({ id: 'b1', name: 'Hudson Line', user_role: 'admin', members: [] as never[] }));
const now = vi.hoisted(() => ({ band: null as null | { id: string; name: string; user_role: string; members: never[] } }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: now.band ?? band, bands: [band], loading: false, error: null, isAdmin: true, refreshBands: async () => {}, refreshMembers: () => {} }),
  useOptionalBand: () => ({ selectedBand: band, bands: [band], isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'me' }, profile: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/app/components/money/MyMoneySheet', () => ({ MyMoneySheet: () => null }));
vi.mock('@/app/components/band/PendingInvitesSection', () => ({ PendingInvitesSection: () => null }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { BandMembersView } from '@/app/views/BandMembersView';
import { InventoryView } from '@/app/views/InventoryView';
import { TaskTemplatesView } from '@/app/views/TaskTemplatesView';
import { ContractsView } from '@/app/views/ContractsView';
import { NewChatModal } from '@/app/components/chat/NewChatModal';
import { flushDeletes, pendingDeletes, resetDeferredDeletes } from '@/lib/deferredDelete';
import { dropHeld, kept } from '@/lib/heldWrites';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
beforeEach(() => {
  localStorage.clear();
  keptStore.clear();
  setDeviceAccount('me');
  db.online = true;
  now.band = null;
  resetDeferredDeletes();
  db.rpc = {};
  db.tables = {
    band_members: [{ id: 'm2', user_id: 'u2', band_id: 'b1', role: 'member', is_active: true, instrument: 'Bass', profile: { id: 'u2', full_name: 'Marta Reyes', email: 'marta@example.com', phone: '(201) 555-0142' } }],
    inventory: [{ id: 'i1', band_id: 'b1', name: 'PA speakers', category: 'pa', quantity: 2, status: 'ready' }],
    task_templates: [{ id: 't1', band_id: 'b1', name: 'Wedding prep', tasks: [], created_at: '2026-12-01T12:00:00Z' }],
    contracts: [{ id: 'c1', band_id: 'b1', title: 'Pier Night contract', client_name: 'Emma Parker', status: 'draft', content: 'Terms', created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z' }],
  };
});
afterEach(() => { cleanup(); __resetDeviceAccount(); });

const pages: [string, () => React.ReactElement, RegExp, RegExp][] = [
  ['the people in the band', () => <BandMembersView onClose={() => {}} />, /Marta Reyes/, /No members yet/],
  ['the gear', () => <InventoryView onBack={() => {}} bandId="b1" />, /PA speakers/, /No gear yet/],
  ['the to-do lists', () => <TaskTemplatesView onBack={() => {}} bandId="b1" />, /Wedding prep/, /No to-do lists yet/],
  ['the documents', () => <ContractsView onBack={() => {}} bandId="b1" />, /Pier Night contract|Emma Parker/, /No documents yet/],
];

describe.each(pages)('%s with no signal', (_name, page, there, empty) => {
  it('as read last on this device, with when; read again when the signal is back', async () => {
    const first = render(page());
    expect((await screen.findAllByText(there)).length).toBeGreaterThan(0);
    await settle();
    expect(screen.queryAllByText(/^Saved copy from/)).toEqual([]);
    first.unmount();
    db.online = false;
    render(page());
    expect((await screen.findAllByText(there)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Saved copy from/).length).toBeGreaterThan(0);
    db.online = true;
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(screen.queryAllByText(/^Saved copy from/)).toEqual([]));
  });

  it('never read here: not told as empty', async () => {
    db.online = false;
    render(page());
    await settle();
    expect(screen.queryByText(empty)).toBeNull();
  });
});

// Final review of 1.2.0: what was changed on the page, not read again, was back as before with no signal.
it.each([['gear', 1, 'Edit PA speakers', 'button', 'Delete item'], ['todo-lists', 2, 'Actions for Wedding prep', 'menuitem', 'Delete']] as const)('%s: one deleted is not there when opened again with no signal', async (copy, page, open, role, action) => {
  const inCopy = () => [...keptStore].find(([k]) => k.endsWith(`:kept:${copy}`))?.[1] as { v: unknown[] } | undefined;
  render(pages[page][1]());
  fireEvent.click(await screen.findByRole('button', { name: open }));
  await waitFor(() => expect(inCopy()?.v).toHaveLength(1));
  fireEvent.click(await screen.findByRole(role, { name: action }));
  // Its Undo is still offered, or the server says no: it is still there.
  await waitFor(() => expect(pendingDeletes()).toHaveLength(1));
  await settle();
  expect(inCopy()?.v).toHaveLength(1);
  cleanup();
  db.online = false;
  await act(() => flushDeletes());
  await settle();
  expect(inCopy()?.v).toHaveLength(1);
  // With no signal it waits on this device: off the page, opened again too (Dec 26).
  expect(kept('delete')).toHaveLength(1);
  render(pages[page][1]());
  await settle();
  expect(screen.queryByRole('button', { name: open })).toBeNull();
  cleanup();
  // Not gone after all: it is there again, and deleted with signal it leaves the copy.
  dropHeld('delete', kept('delete')[0].key);
  db.online = true;
  render(pages[page][1]());
  fireEvent.click(await screen.findByRole('button', { name: open }));
  fireEvent.click(await screen.findByRole(role, { name: action }));
  await act(() => flushDeletes());
  await waitFor(() => expect(inCopy()?.v).toEqual([]));
});

it('the people: another band and back with no signal, they are still there', async () => {
  const page = () => <BandMembersView onClose={() => {}} />;
  const { rerender } = render(page());
  expect((await screen.findAllByText(/Marta Reyes/)).length).toBeGreaterThan(0);
  await settle();
  db.online = false;
  now.band = { ...band, id: 'b2', name: 'Pier Trio' };
  rerender(page());
  await settle();
  now.band = null;
  rerender(page());
  await settle();
  expect(screen.getAllByText(/Marta Reyes/).length).toBeGreaterThan(0);
  expect([...keptStore].find(([k]) => k.includes(':b1:kept:members'))?.[1]).toMatchObject({ v: [{ user_id: 'u2' }] });
});

it('a new chat with no signal: never "No one else is in your bands yet"', async () => {
  db.online = false;
  render(<NewChatModal onClose={() => {}} onChatCreated={() => {}} />);
  await settle();
  fireEvent.click(screen.getAllByRole('tab')[0]);
  await settle();
  expect(screen.queryByText('No one else is in your bands yet.')).toBeNull();
  expect(screen.queryByText('NO BANDS FOUND')).toBeNull();
  expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
});
