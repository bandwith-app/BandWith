import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

// Undo hands the earlier text to the screen once, outside any state update:
// React may run an update twice (StrictMode), and the screen's draft is not
// this hook's state to change from in there. Made-up line.

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { useChordPlacer } from '../ChordEditor';

const onChange = vi.fn();

const Harness: React.FC = () => {
  const [text, setText] = React.useState('Hello again');
  const placer = useChordPlacer({
    text,
    onChange: (next) => {
      onChange(next);
      setText(next);
    },
    songKey: 'C',
    chart: null,
  });
  return (
    <>
      {placer.body}
      {placer.picker}
      <button type="button" onClick={placer.undo}>Undo</button>
    </>
  );
};

afterEach(cleanup);

describe('useChordPlacer: undo', () => {
  it('calls onChange once, with the text from before', () => {
    render(<React.StrictMode><Harness /></React.StrictMode>);
    fireEvent.click(screen.getByRole('button', { name: 'again' }));
    fireEvent.change(screen.getByLabelText('New chord'), { target: { value: 'G' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onChange).toHaveBeenLastCalledWith('Hello [G]again');
    onChange.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onChange.mock.calls).toEqual([['Hello again']]);
  });
});
