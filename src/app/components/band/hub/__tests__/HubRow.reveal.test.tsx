import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HubRow } from '../HubGroup';
import { revealRow } from '@/lib/revealRow';

vi.mock('@/lib/revealRow', () => ({ revealRow: vi.fn() }));

const List: React.FC = () => {
  const [open, setOpen] = useState('');
  return (
    <>
      <ul>
        {['Leo M.', 'My money'].map((r) => <HubRow key={r} title={r} open={open === r} onClick={() => setOpen(r)} />)}
      </ul>
      <button onClick={() => setOpen('Leo M.')}>Band opens</button>
      <button onClick={() => setOpen('')}>A page in front</button>
    </>
  );
};
const tap = (name: string) => fireEvent.click(screen.getByText(name));

afterEach(() => {
  cleanup();
  vi.mocked(revealRow).mockClear();
});

// The Band list opened scrolled to the profile's row, with Members and Repertoire out of sight (iPad, Dec 30).
describe('a row lit beside the list', () => {
  it('lit by itself, the list stays where it is', () => {
    render(<List />);
    tap('Band opens');
    expect(revealRow).not.toHaveBeenCalled();
  });
  it('tapped, it is seen whole; lit again when what was in front closes, the list is left alone', () => {
    render(<List />);
    tap('My money');
    expect(revealRow).toHaveBeenCalledTimes(1);
    tap('A page in front');
    tap('Band opens');
    expect(revealRow).toHaveBeenCalledTimes(1);
  });
});
