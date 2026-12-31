import de from '@/lib/i18n/locales/de';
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
  ideas: [] as unknown[],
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
const review = vi.fn(async (..._a: unknown[]) => ({ status: 'rejected', error: null as unknown }));
const suggest = vi.fn(async (_i: unknown): Promise<{ data: null; error: unknown; queued?: true }> => ({ data: null, error: null }));
const ideasRead = vi.fn();
vi.mock('@/lib/services/songSuggestions', () => ({
  listSongSuggestions: async (_b: string, o: unknown) => (ideasRead(o), { data: s.ideas, error: null }),
  reviewSongSuggestion: (...a: unknown[]) => review(...a),
  suggestSongChange: (i: unknown) => suggest(i),
  notifySuggestionsChanged: () => undefined,
}));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => true }));
vi.mock('@/lib/liveLock', () => ({ lockGate: (go?: () => unknown) => ((s.proceed = go ?? null), s.locked) }));
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => toast(...a) }));

import { AskToPractiseSheet, useAskToPractise } from '../AskToPractise';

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
  s.ideas = [];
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

  it('not for a song only suggested or put away, for anybody', () => {
    render(<>{['archived', 'suggested'].flatMap((status) => [true, false].map((on) => <Page key={`${status}${on}`} on={on} song={{ ...SONG, status }} />))}</>);
    expect(screen.queryByRole('button', { name: /^Ask to practice/ })).toBeNull();
  });
});

const idea = (id: string, name: string, message: string | null) => ({ id, kind: 'practice', song_id: 's1', created_by: `u-${id}`, author: { full_name: name }, message });

describe('a member suggested it (371)', () => {
  it('whoever opens it finds the whole band and the words in; the ask says which ideas it answers', async () => {
    s.ideas = [idea('g1', 'Sam Ortiz', 'The ending'), idea('g2', 'Marta Cole', null), { ...idea('g3', 'Lena Park', 'x'), kind: 'note' }];
    render(<Page />);
    open();
    expect(await screen.findByText('Sam Ortiz and Marta Cole suggest the band practices it.')).toBeTruthy();
    expect(ideasRead).toHaveBeenCalledWith({ status: 'pending', songId: 's1' });
    expect(screen.getByRole('checkbox', { name: 'The whole band' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('A few words (optional)')).toHaveValue('The ending');
    send();
    await waitFor(() => expect(saveNote).toHaveBeenCalledTimes(1));
    expect(saveNote.mock.calls[0][0]).toMatchObject({ ideas: ['g1', 'g2'], assignees: [{ userId: 'u-marta' }, { userId: 'u-sam' }] });
    expect(review).not.toHaveBeenCalled();
  });

  it('writing already when it is read: what is written stays, where it is', async () => {
    s.ideas = [idea('g1', 'Sam Ortiz', 'The ending')];
    render(<Page />);
    open();
    const field = screen.getByLabelText('A few words (optional)');
    fireEvent.change(field, { target: { value: 'Mine' } });
    expect(await screen.findByText('Sam Ortiz suggests the band practices it.')).toBeTruthy();
    expect(screen.getByLabelText('A few words (optional)')).toBe(field);
    expect(field).toHaveValue('Mine');
    expect(screen.getByRole('checkbox', { name: 'The whole band' })).toHaveAttribute('aria-checked', 'false');
  });

  it('Not now answers each of them, and nobody is asked; refused, it stays open and says so', async () => {
    const onClose = vi.fn();
    s.ideas = [idea('g1', 'Sam Ortiz', null), idea('g2', 'Marta Cole', null)];
    render(<AskToPractiseSheet open song={SONG} onClose={onClose} ideas={[...s.ideas] as never} />);
    // The first isn't answered; the second is, and isn't told again.
    review.mockResolvedValueOnce({ status: null as never, error: { message: 'Only band admins can review suggestions', code: '42501' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.any(String), 'error'));
    expect(onClose).not.toHaveBeenCalled();
    s.ideas = [idea('g1', 'Sam Ortiz', null)];
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(review.mock.calls.map((c) => [(c[0] as { id: string }).id, c[1]])).toEqual([['g1', 'reject'], ['g2', 'reject'], ['g1', 'reject']]);
    expect(saveNote).not.toHaveBeenCalled();
  });

  it('Not now on one answered by another admin already: the other is still answered, and it closes', async () => {
    const onClose = vi.fn();
    s.ideas = [idea('g1', 'Sam Ortiz', null), idea('g2', 'Marta Cole', null)];
    render(<AskToPractiseSheet open song={SONG} onClose={onClose} ideas={[...s.ideas] as never} />);
    review.mockResolvedValueOnce({ status: null as never, error: { message: 'This suggestion was already reviewed', code: '55000' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(review).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledWith('Marta Cole will see your answer.', 'success');
  });

  it('Not now on two people’s: both are named, and the sentence is about two', async () => {
    s.ideas = [idea('g1', 'Sam Ortiz', null), idea('g2', 'Marta Cole', null)];
    render(<AskToPractiseSheet open song={SONG} onClose={vi.fn()} ideas={[...s.ideas] as never} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Sam Ortiz and Marta Cole will see your answer.', 'success'));
    expect(de['{names} will see your answer.']).toContain('sehen');
  });

  it('replaced while it is open: it isn’t sent for the old one; it says so, shows the new words, and the next Send carries it', async () => {
    s.ideas = [idea('g1', 'Sam Ortiz', 'The ending')];
    render(<Page />);
    open();
    expect(await screen.findByText('Sam Ortiz suggests the band practices it.')).toBeTruthy();
    s.ideas = [idea('g9', 'Sam Ortiz', 'The bridge')];
    send();
    await waitFor(() => expect(toast).toHaveBeenCalledWith('The suggestions changed meanwhile. Check before you send.'));
    expect(saveNote).not.toHaveBeenCalled();
    expect(screen.getByLabelText('A few words (optional)')).toHaveValue('The bridge');
    send();
    await waitFor(() => expect(saveNote).toHaveBeenCalledTimes(1));
    expect(saveNote.mock.calls[0][0]).toMatchObject({ ideas: ['g9'], body: 'The bridge' });
  });

  it('Not now on one just replaced: the new one is shown, nobody is told anything yet', async () => {
    s.ideas = [idea('g1', 'Sam Ortiz', 'The ending')];
    render(<Page />);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }).then((b) => { s.ideas = [idea('g9', 'Sam Ortiz', 'The bridge')]; return b; }));
    expect(await screen.findByDisplayValue('The bridge')).toBeTruthy();
    expect(review).not.toHaveBeenCalled();
  });

  it('nobody had suggested it when it opened: an idea that arrives meanwhile is seen before it goes', async () => {
    render(<Page />);
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'The whole band' }));
    s.ideas = [idea('g1', 'Sam Ortiz', 'The ending')];
    send();
    expect(await screen.findByText('Sam Ortiz suggests the band practices it.')).toBeTruthy();
    expect(saveNote).not.toHaveBeenCalled();
    send();
    await waitFor(() => expect(saveNote).toHaveBeenCalledTimes(1));
    expect(saveNote.mock.calls[0][0]).toMatchObject({ ideas: ['g1'] });
  });

  it('another one arrives in the list while I write: the names say it, what I wrote stays', async () => {
    const sheet = (ideas: unknown[]) => <AskToPractiseSheet open song={SONG} onClose={vi.fn()} ideas={ideas as never} />;
    const { rerender } = render(sheet([idea('g1', 'Sam Ortiz', 'The ending')]));
    fireEvent.change(await screen.findByDisplayValue('The ending'), { target: { value: 'Mine' } });
    rerender(sheet([idea('g1', 'Sam Ortiz', 'The ending'), idea('g2', 'Marta Cole', 'x')]));
    expect(await screen.findByText('Sam Ortiz and Marta Cole suggest the band practices it.')).toBeTruthy();
    expect(screen.getByDisplayValue('Mine')).toBeTruthy();
  });

  it('nobody suggested it: the plain sheet, with no Not now', async () => {
    render(<Page />);
    open();
    expect(await screen.findByRole('checkbox', { name: 'The whole band' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
  });

  it('what an admin once kept for themselves isn’t counted as asked', () => {
    s.notes = [{ id: 'n', bandId: 'b', eventId: '', songId: 's1', createdBy: 'u-me', onlyMe: true, createdAt: '2026-12-30T10:00:00Z', assignees: [{ userId: 'u-me', practisedAt: null }] }];
    render(<Page />);
    expect(screen.getByRole('button', { name: 'Ask to practice: The whole band, or only some' })).toBeTruthy();
  });
});

describe('Ask to practice, a member (371)', () => {
  const pick = (name: RegExp) => fireEvent.click(screen.getByRole('radio', { name }));
  it('only me, from the start: a note nobody else reads; no suggestion is sent', async () => {
    render(<Page on={false} />);
    open();
    expect(screen.getByRole('radio', { name: /^Only me/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.change(screen.getByLabelText('A few words (optional)'), { target: { value: ' The bridge ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('It’s in your To practice.', 'success'));
    expect(saveNote.mock.calls[0][0]).toMatchObject({ onlyMe: true, eventId: '', body: 'The bridge', preset: null, createdBy: 'u-me', assignees: [{ userId: 'u-me' }] });
    expect(suggest).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('radio')).toBeNull());
  });

  it('only me with no signal: kept here, with the same id', async () => {
    saveNote.mockResolvedValue({ error: new TypeError('Failed to fetch') });
    render(<Page on={false} />);
    open();
    fireEvent.click(screen.getByRole('button', { name: /^Add/ }));
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    expect(add.mock.calls[0][0]).toMatchObject({ onlyMe: true, preset: 'review', id: (saveNote.mock.calls[0][0] as RehearsalNote).id });
  });

  it('the band: a suggestion to the admins, not a note; with no signal it says it goes later', async () => {
    render(<Page on={false} />);
    open();
    fireEvent.keyDown(screen.getByRole('radio', { name: /^Only me/ }), { key: 'ArrowDown' });
    expect(screen.getByRole('radio', { name: /^The band/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /^The band/ })).toHaveFocus();
    fireEvent.change(screen.getByLabelText('A few words (optional)'), { target: { value: 'The ending' } });
    send();
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Sent to the admins', 'success'));
    expect(suggest).toHaveBeenCalledWith({ bandId: 'b', songId: 's1', kind: 'practice', message: 'The ending' });
    expect(saveNote).not.toHaveBeenCalled();
    suggest.mockResolvedValue({ data: null, error: null, queued: true });
    open();
    pick(/^The band/);
    send();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Saved on this device/), 'success'));
  });

  it('refused: it says so and stays open with the words', async () => {
    suggest.mockResolvedValue({ data: null, error: { code: '42501', message: 'no' } });
    render(<Page on={false} />);
    open();
    pick(/^The band/);
    fireEvent.change(screen.getByLabelText('A few words (optional)'), { target: { value: 'The ending' } });
    send();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.any(String), 'error'));
    expect(screen.getByLabelText('A few words (optional)')).toHaveValue('The ending');
  });

  it('kept already, suggested already: both rows say so, and the row in the menu too', async () => {
    s.notes = [{ id: 'n', bandId: 'b', eventId: '', songId: 's1', createdBy: 'u-me', onlyMe: true, createdAt: '2026-12-30T10:00:00Z', assignees: [{ userId: 'u-me', practisedAt: null }] }];
    s.ideas = [idea('g1', 'Me', null)];
    render(<Page on={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask to practice: In your To practice' }));
    expect(await screen.findByRole('radio', { name: /^The band.*suggested it already/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Only me.*Already in your To practice/ })).toBeTruthy();
    expect(ideasRead).toHaveBeenCalledWith({ status: 'pending', createdBy: 'u-me', songId: 's1' });
  });
});
