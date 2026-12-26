import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InboxRow, type InboxRowProps } from '../InboxRow';

/** Browser test sheet-focus (run 10): "Vote on dates" had the focus as the poll's dates took its place, and the focus fell out of the inbox. */
const row = (over: Partial<InboxRowProps>) => (
  <InboxRow state={{ kind: 'poll', pollId: 'p1' }} icon={null} dot="" typeLine="Rehearsal poll" time="1h" title="Extra rehearsal" unread openLabel="Vote on dates" onOpen={vi.fn()} onAnswer={vi.fn()} onUndo={vi.fn()} {...over} />
);

describe('the inbox row under the keyboard', () => {
  it('the button with the focus turns into something else: the focus stays on the row', () => {
    const { rerender } = render(row({}));
    screen.getByRole('button', { name: /^Vote on dates/ }).focus();
    rerender(row({ state: { kind: 'voted' }, openLabel: undefined }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Extra rehearsal/ }));
  });
  it('the focus elsewhere: the row does not take it', () => {
    const { rerender } = render(row({}));
    rerender(row({ state: { kind: 'voted' }, openLabel: undefined }));
    expect(document.activeElement).toBe(document.body);
  });
});
