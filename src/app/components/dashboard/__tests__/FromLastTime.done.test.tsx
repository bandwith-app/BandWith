import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));

import { EarlierRow } from '../FromLastTime';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

const note: RehearsalNote = {
  id: 'n1', eventId: 'e1', songId: 's1', title: 'Paper Boats', section: null, line: null, body: 'Watch the stop before the last chorus',
  scope: 'band', status: 'open', markedAtS: null, createdBy: 'u-1', okBy: null, okAt: null, createdAt: '2026-11-17T20:00:00Z', assignees: [],
} as unknown as RehearsalNote;
function Row({ isAdmin = true, userId = 'u-1' }: { isAdmin?: boolean; userId?: string }) {
  const [status, setStatus] = useState<'open' | 'ok'>('open');
  return <EarlierRow note={{ ...note, status } as RehearsalNote} earlier={{ notes: [], userId, isAdmin, practised: vi.fn(), ok: (_id, v) => setStatus(v ? 'ok' : 'open') }} />;
}
afterEach(cleanup);

// 2.0: "OK" closed a note for the whole band, with nothing saying so and no way back.
describe('Done on a note from last time', () => {
  it('says it is for the whole band, stays in its place and Undo opens it again', () => {
    render(<Row />);
    fireEvent.click(screen.getByRole('button', { name: 'Done: closes this note for the whole band' }));
    expect(screen.getByRole('status').textContent).toBe('Done for the whole band');
    expect(screen.getByText('Watch the stop before the last chorus')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: /^Done/ })).toBeTruthy();
  });
  it('who may not close it has no Done', () => {
    render(<Row isAdmin={false} userId="u-9" />);
    expect(screen.queryByRole('button', { name: /^Done/ })).toBeNull();
  });
});
