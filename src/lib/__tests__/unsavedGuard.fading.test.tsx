/**
 * #760's first browser run: a new gig saved in part never opened. The wizard
 * was closed but still fading out, and its guard, still registered, took the
 * move ("open the new gig") into a question that left the screen with it.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { AnimatePresence, motion } from 'motion/react';
import { runGuarded, useUnsavedGuard } from '../unsavedGuard';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';

afterEach(cleanup);

const Wizard: React.FC<{ ask: () => void }> = ({ ask }) => {
  useUnsavedGuard(true, ask);
  return <motion.div exit={{ opacity: 0, transition: { duration: 5 } }}>New gig</motion.div>;
};
const Form: React.FC<{ busy: boolean }> = ({ busy }) => {
  const guard = useLeaveGuard({ dirty: true, busy });
  return <motion.div exit={{ opacity: 0, transition: { duration: 5 } }}>Edit gig{guard.sheet}</motion.div>;
};

describe('a form fading out asks nothing', () => {
  it('open: it asks; closed and still on screen: the move goes on at once', () => {
    const ask = vi.fn();
    const move = vi.fn();
    const { rerender } = render(<AnimatePresence>{<Wizard key="w" ask={ask} />}</AnimatePresence>);
    runGuarded(move);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(move).not.toHaveBeenCalled();

    rerender(<AnimatePresence>{null}</AnimatePresence>);
    expect(screen.getByText('New gig')).toBeInTheDocument();
    runGuarded(move);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(move).toHaveBeenCalledTimes(1);
  });

  it('the shared guard too, also when it closes while its save runs', () => {
    const after = vi.fn();
    const { rerender } = render(<AnimatePresence>{<Form key="f" busy />}</AnimatePresence>);
    // It closes, and fades out with what was typed still in it.
    rerender(<AnimatePresence>{null}</AnimatePresence>);
    runGuarded(after);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('the shared guard: a move that waited for the save goes on when the form closes, still busy', async () => {
    const move = vi.fn();
    const cancel = vi.fn();
    const { rerender } = render(<AnimatePresence>{<Form key="f" busy />}</AnimatePresence>);
    act(() => runGuarded(move, cancel));
    expect(move).not.toHaveBeenCalled();
    rerender(<AnimatePresence>{null}</AnimatePresence>);
    await waitFor(() => expect(move).toHaveBeenCalledTimes(1));
    expect(cancel).not.toHaveBeenCalled();
  });
});
