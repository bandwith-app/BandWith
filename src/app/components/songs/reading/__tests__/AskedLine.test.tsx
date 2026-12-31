import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const s = vi.hoisted(() => ({ notes: [] as unknown[] }));
const practised = vi.fn();
vi.mock('@/app/components/event/useBandNotes', () => ({ useBandNotes: () => ({ notes: s.notes, practised }) }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'b', members: [{ user_id: 'leo', profile: { full_name: 'Leo Marsh' } }, { user_id: 'sam', profile: { full_name: 'Sam Ortiz' } }] } }) }));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => true }));
import { AskedLine } from '../AskedLine';

const ask = (id: string, over: object = {}) => ({ id, bandId: 'b', eventId: '', date: '2026-12-30', songId: 's1', songTitle: 'Paper Boats', preset: null, body: 'The ending', scope: 'members', status: 'open', createdBy: 'leo', createdAt: `2026-12-30T10:0${id}:00Z`, assignees: [{ userId: 'me', practisedAt: null }], ...over });
const line = () => document.querySelector('[data-asked]')?.textContent ?? null;
const show = () => render(<AskedLine songId="s1" bandId="b" />);

beforeEach(() => void practised.mockReset());
afterEach(cleanup);

describe('the line in the song’s menu (370, 371)', () => {
  it('who asks, and whose idea it was; mine is mine', () => {
    s.notes = [ask('1', { ideaBy: ['sam'] })];
    const { unmount } = show();
    expect(line()).toContain('Leo Marsh · Sam Ortiz’s idea: The ending');
    unmount();
    s.notes = [ask('1', { ideaBy: ['me', 'sam'] })];
    show();
    expect(line()).toContain('Leo Marsh · Your idea: The ending');
  });

  it('what I keep for myself: only the words', () => {
    s.notes = [ask('1', { createdBy: 'me', onlyMe: true })];
    show();
    expect(line()).toBe('The ending Mark practiced');
  });

  it('mine and an admin’s on the same song: both lines, theirs first, and each is marked by itself', () => {
    s.notes = [ask('1'), ask('2', { createdBy: 'me', onlyMe: true, body: 'The bridge' })];
    show();
    expect(line()).toMatch(/^Leo Marsh: The ending.*For you: The bridge/);
    const marks = screen.getAllByRole('button', { name: 'Mark practiced' });
    fireEvent.click(marks[1]);
    expect(practised.mock.calls).toEqual([['2', true]]);
    fireEvent.click(marks[0]);
    expect(practised.mock.calls[1]).toEqual(['1', true]);
  });

  it('somebody else’s ask is no line of mine', () => {
    s.notes = [ask('1', { assignees: [{ userId: 'sam', practisedAt: null }] })];
    show();
    expect(line()).toBeNull();
  });
});
