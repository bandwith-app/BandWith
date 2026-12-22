/**
 * Dec 20 feedback 111: a personal gig saved on a slow phone. The form was
 * still mounted, with its typed changes, when the app went back to the gig:
 * its guard asked, left with the form, and the gig never came back.
 */
import React, { useEffect, useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AnimatePresence, motion } from 'motion/react';
import { useHandOver } from '../useHandOver';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { hasUnsavedChanges, runGuarded } from '@/lib/unsavedGuard';

afterEach(cleanup);

const Form: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const guard = useLeaveGuard({ dirty: true, onLeave: onClose });
  return (
    <motion.div exit={{ opacity: 0 }} transition={{ duration: 5 }}>
      <button type="button" onClick={onClose}>
        Save changes
      </button>
      {guard.sheet}
    </motion.div>
  );
};

const App: React.FC<{ open: () => void; fades?: boolean }> = ({ open, fades }) => {
  const [form, setForm] = useState(true);
  const back = useHandOver<() => void>((go) => runGuarded(go));
  const node = form && <Form key="form" onClose={() => { setForm(false); back(open); }} />;
  return fades ? <AnimatePresence>{node}</AnimatePresence> : <>{node}</>;
};

describe('going back to the gig a form was opened from (111)', () => {
  it.each([['a form that goes at once', false], ['a form that fades out', true]])('%s: its typed changes never hold the move', (_what, fades) => {
    const open = vi.fn();
    render(<App open={open} fades={fades} />);
    expect(hasUnsavedChanges()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(hasUnsavedChanges()).toBe(false);
    expect(screen.queryByText('Leave without saving?')).toBeNull();
  });

  it('another form still open with changes is asked', () => {
    const open = vi.fn();
    const Other: React.FC = () => useLeaveGuard({ dirty: true }).sheet;
    render(<><Other /><App open={open} /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByText('Leave without saving?')).toBeTruthy();
  });

  it('runs every time, the same gig twice too', () => {
    const run = vi.fn();
    let go: (id: string) => void = () => {};
    const Probe: React.FC = () => {
      const after = useHandOver<string>(run);
      useEffect(() => { go = after; }, [after]);
      return null;
    };
    render(<Probe />);
    act(() => go('g1'));
    act(() => go('g1'));
    expect(run.mock.calls).toEqual([['g1'], ['g1']]);
  });

  it('a notification tapped over the form, changes discarded: the gig tapped stays, nobody is taken back', async () => {
    const opened: string[] = [];
    let at = 0;
    const open = (id: string) => { at++; opened.push(id); };
    const passed = vi.fn();
    const Screen: React.FC = () => {
      const [form, setForm] = useState(true);
      const back = useHandOver<string>(open, () => String(at), passed);
      return form ? <Form onClose={() => { setForm(false); back('edited'); }} /> : null;
    };
    render(<Screen />);
    act(() => runGuarded(() => open('tapped')));
    fireEvent.click(await screen.findByRole('button', { name: /^Discard/ }));
    expect(opened).toEqual(['tapped']);
    expect(passed).toHaveBeenCalledWith('edited');
  });
});
