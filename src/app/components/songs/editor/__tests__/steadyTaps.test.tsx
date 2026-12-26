import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useSteadyTaps } from '../steadyTaps';

const Pad: React.FC<{ onE: () => void; onDone: () => void }> = ({ onE, onDone }) => (
  <div {...useSteadyTaps()}>
    <p>Bar 3</p>
    <button onClick={onE}>
      <span>E</span>
    </button>
    <div data-editor-foot="picker">
      <button onClick={onDone}>
        <span>Done</span>
      </button>
    </div>
  </div>
);

describe('a tap in the editor', () => {
  const setup = () => {
    const onE = vi.fn(), onDone = vi.fn();
    render(<Pad onE={onE} onDone={onDone} />);
    return { onE, onDone, e: screen.getByText('E'), done: screen.getByText('Done') };
  };

  it('the page moved under the finger: the click on another button does nothing', () => {
    const { onE, onDone, e, done } = setup();
    fireEvent.pointerDown(done);
    fireEvent.pointerUp(done);
    fireEvent.click(e, { detail: 1 });
    fireEvent.pointerDown(screen.getByText('Bar 3'));
    fireEvent.click(e, { detail: 1 });
    expect(onE).not.toHaveBeenCalled();
    // The next tap is its own.
    fireEvent.pointerDown(done);
    fireEvent.pointerUp(done);
    fireEvent.click(done.parentElement!, { detail: 1 });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('the keys are coming up: the tools over them wait, the rest of the page does not', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
    const { onE, onDone, e, done } = setup();
    const tap = (x: HTMLElement) => {
      fireEvent.pointerDown(x);
      fireEvent.pointerUp(x);
      fireEvent.click(x, { detail: 1 });
    };
    fireEvent(window, new Event('resize'));
    now.mockReturnValue(5200);
    tap(done);
    expect(onDone).not.toHaveBeenCalled();
    tap(e);
    expect(onE).toHaveBeenCalledTimes(1);
    now.mockReturnValue(5301);
    tap(done);
    expect(onDone).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('a keyboard or a screen reader clicks with no finger: it always counts', () => {
    const { onE, e, done } = setup();
    fireEvent.click(e, { detail: 1 });
    fireEvent.pointerDown(done);
    fireEvent.click(e, { detail: 0 });
    fireEvent.pointerDown(done);
    fireEvent.pointerCancel(done);
    fireEvent.click(e, { detail: 1 });
    expect(onE).toHaveBeenCalledTimes(3);
  });
});
