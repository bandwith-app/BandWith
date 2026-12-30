import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

const s = vi.hoisted(() => ({
  notes: [] as unknown[],
  locked: false,
  proceed: null as null | (() => unknown),
  people: { data: [{ id: 'u-marta', full_name: 'Marta Cole', instrument: 'Drums' }, { id: 'u-sam', full_name: 'Sam Ortiz' }] as unknown, error: null as unknown },
  kept: true as boolean,
}));
const saveNote = vi.fn();
const add = vi.fn((_n: unknown) => s.kept);
const toast = vi.fn();
const changed = vi.fn();
vi.mock('@/lib/services/rehearsalNotes', async (real) => ({ ...(await real<object>()), saveNote: (...a: unknown[]) => saveNote(...a) }));
vi.mock('@/app/components/event/useBandNotes', () => ({ bandNotesChanged: (b: string) => changed(b), useBandNotes: () => ({ notes: s.notes, add }) }));
vi.mock('@/lib/services/bands', async (real) => ({ ...(await real<object>()), getBandMembersForChat: async () => s.people }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b', members: [{ user_id: 'u-me', profile: { full_name: 'Me' } }, { user_id: 'u-lena', profile: { full_name: 'Lena Park' } }, { user_id: 'u-marta' }, { user_id: 'u-sam' }] } }),
}));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => true }));
vi.mock('@/lib/liveLock', () => ({ lockGate: (go?: () => unknown) => ((s.proceed = go ?? null), s.locked) }));
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => toast(...a) }));

import { useAskToPractise } from '../AskToPractise';

const SONG = { id: 's1', band_id: 'b', title: 'Paper Boats' };
const Page = ({ song = SONG, on = true }: { song?: typeof SONG & { status?: string }; on?: boolean }) => {
  const ask = useAskToPractise(song, on);
  return (<>{ask.row.map((r) => <button key={r.key} onClick={() => r.onSelect?.()}>{r.label}: {r.hint}</button>)}{ask.sheet}</>);
};
const open = () => fireEvent.click(screen.getByRole('button', { name: /^Ask to practice/ }));
const send = () => fireEvent.click(screen.getByRole('button', { name: /^Send/ }));

beforeEach(() => {
  s.notes = [];
  s.locked = false;
  s.kept = true;
  s.people = { data: [{ id: 'u-marta', full_name: 'Marta Cole', instrument: 'Drums' }, { id: 'u-sam', full_name: 'Sam Ortiz' }], error: null };
  vi.clearAllMocks();
  saveNote.mockResolvedValue({ error: null });
});
afterEach(cleanup);

describe('Ask to practice', () => {
  it('goes to who was picked, with the words; with none, nothing in the admin’s language is stored', async () => {
    render(<Page />);
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Sam/ }));
    fireEvent.change(screen.getByLabelText('A few words (optional)'), { target: { value: ' The ending ' } });
    send();
    await waitFor(() => expect(saveNote).toHaveBeenCalledTimes(1));
    expect(saveNote.mock.calls[0][0]).toMatchObject({ eventId: '', songId: 's1', body: 'The ending', preset: null, scope: 'members', assignees: [{ userId: 'u-sam', practisedAt: null }] });
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Sent to Sam/), 'success'));
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'The whole band' }));
    send();
    await waitFor(() => expect(saveNote).toHaveBeenCalledTimes(2));
    expect(saveNote.mock.calls[1][0]).toMatchObject({ body: null, preset: 'review', assignees: [{ userId: 'u-marta' }, { userId: 'u-sam' }] });
  });

  it('no signal: the band this device knows, and the ask kept to go later, with the same id', async () => {
    s.people = { data: null, error: new Error('Failed to fetch') };
    saveNote.mockResolvedValue({ error: new TypeError('Failed to fetch') });
    render(<Page />);
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Lena/ }));
    expect(screen.queryByRole('checkbox', { name: 'Me' })).toBeNull();
    send();
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    expect((add.mock.calls[0][0] as RehearsalNote).id).toBe((saveNote.mock.calls[0][0] as RehearsalNote).id);
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Saved on this device/), 'success'));
  });

  it('refused, or no room to keep it: it says so and stays open with the choice', async () => {
    saveNote.mockResolvedValue({ error: { code: '42501', message: 'new row violates row-level security policy' }, status: 403 });
    render(<Page />);
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Sam/ }));
    send();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.any(String), 'error'));
    expect(add).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: /Sam/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('refused: the list is read again, who is still in the band stays picked', async () => {
    saveNote.mockResolvedValue({ error: { code: '42501', message: 'not a member' }, status: 403 });
    render(<Page />);
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'The whole band' }));
    s.people = { data: [{ id: 'u-sam', full_name: 'Sam Ortiz' }], error: null };
    send();
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /Marta/ })).toBeNull());
    expect(screen.getByRole('checkbox', { name: /Sam/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('somebody left the band meanwhile: it says who it really went to', async () => {
    saveNote.mockResolvedValue({ error: null, people: ['u-sam'] });
    render(<Page />);
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'The whole band' }));
    send();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Sent to Sam/), 'success'));
  });

  it('who practiced and who hasn’t yet, whoever asked', async () => {
    s.notes = [{ id: 'n', bandId: 'b', eventId: '', songId: 's1', createdBy: 'another-admin', createdAt: '2026-12-30T10:00:00Z', assignees: [{ userId: 'u-marta', practisedAt: 'x' }, { userId: 'u-sam', practisedAt: null }, { userId: 'u-gone', practisedAt: null }] }];
    render(<Page />);
    expect(screen.getByRole('button', { name: 'Ask to practice: 1 of 2 practiced it' })).toBeTruthy();
    open();
    expect(changed).toHaveBeenCalledWith('b');
    expect(await screen.findByRole('checkbox', { name: /Marta.*Practiced/ })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Sam.*Not yet/ })).toBeTruthy();
  });

  it('the device locked: it waits for the unlock', async () => {
    s.locked = true;
    render(<Page />);
    open();
    expect(screen.queryByRole('checkbox')).toBeNull();
    s.locked = false;
    React.act(() => void s.proceed?.());
    expect(await screen.findByRole('checkbox', { name: /Sam/ })).toBeTruthy();
  });

  it('not for a member, nor for a song only suggested or put away', () => {
    render(<><Page on={false} /><Page song={{ ...SONG, status: 'archived' }} /><Page song={{ ...SONG, status: 'suggested' }} /></>);
    expect(screen.queryByRole('button', { name: /^Ask to practice/ })).toBeNull();
  });
});
