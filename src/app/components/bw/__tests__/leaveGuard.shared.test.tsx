/**
 * Dec 20 feedback, block 2 "Leaving a form" (19-24, 94-267): the shared
 * guard. A sheet with something typed asks the same question before it
 * closes, by any way out; an empty one just closes.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { BwSheet } from '../Screen';
import { useLeaveGuard } from '../LeaveGuard';
import { confirmLeave, hasUnsavedChanges, runGuarded } from '@/lib/unsavedGuard';
import { handleBackFromStack } from '@/lib/backStack';

afterEach(cleanup);

const ExpenseSheet: React.FC<{ onSave?: () => Promise<void>; onClosed?: () => void }> = ({ onSave, onClosed }) => {
  const [open, setOpen] = useState(true);
  const [what, setWhat] = useState('');
  return (
    <BwSheet
      open={open}
      onClose={() => {
        setOpen(false);
        onClosed?.();
      }}
      title="Add expense"
      leaveGuard={{ dirty: what !== '', onSave }}
    >
      <input aria-label="What" value={what} onChange={(e) => setWhat(e.target.value)} />
    </BwSheet>
  );
};

const lastOf = <T,>(a: T[]): T => a[a.length - 1];
const closeButton = () => screen.getAllByRole('button', { name: 'Close' })[0];

describe('BwSheet leaveGuard (case 23)', () => {
  it('closes at once when nothing was typed', async () => {
    const onClosed = vi.fn();
    render(<ExpenseSheet onClosed={onClosed} />);
    fireEvent.click(closeButton());
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Leave without saving?')).toBeNull();
  });

  it('a tap outside asks first when something was typed, and Keep editing keeps it', async () => {
    const onClosed = vi.fn();
    render(<ExpenseSheet onClosed={onClosed} />);
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'Parking' } });
    // The scrim (tap outside) is the element right before the dialog.
    const scrim = document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;
    fireEvent.click(scrim);
    expect(onClosed).not.toHaveBeenCalled();
    expect(await screen.findByText('Leave without saving?')).toBeInTheDocument();
    fireEvent.click(lastOf(screen.getAllByRole('button', { name: 'Keep editing' })));
    await waitFor(() => expect(screen.queryByText('Leave without saving?')).toBeNull());
    expect(screen.getByLabelText('What')).toHaveValue('Parking');
  });

  it('X then Discard closes; system Back asks too', async () => {
    const onClosed = vi.fn();
    render(<ExpenseSheet onClosed={onClosed} />);
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'Parking' } });
    act(() => {
      handleBackFromStack();
    });
    expect(await screen.findByText('Leave without saving?')).toBeInTheDocument();
    expect(onClosed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('navigation through runGuarded asks while dirty, and runs after Save', async () => {
    const onSave = vi.fn(() => Promise.resolve());
    const navigate = vi.fn();
    render(<ExpenseSheet onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'Parking' } });
    expect(hasUnsavedChanges()).toBe(true);
    act(() => runGuarded(navigate));
    expect(navigate).not.toHaveBeenCalled();
    expect(await screen.findByText('Save your changes?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('a failed save keeps the question open with the error and Try again', async () => {
    const onSave = vi.fn(() => Promise.reject({ message: 'new row violates row-level security policy', code: '42501' }));
    const navigate = vi.fn();
    render(<ExpenseSheet onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'Parking' } });
    act(() => runGuarded(navigate));
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Not saved\. Only band admins can do this\./)).toBeInTheDocument();
    expect(screen.queryByText(/row-level security/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });
});

const Page: React.FC<{ dirty: boolean; onLeave: () => void }> = ({ dirty, onLeave }) => {
  const guard = useLeaveGuard({ dirty, kind: 'draft', onSave: () => undefined });
  return (
    <div>
      <button type="button" onClick={() => guard.leave(onLeave)}>
        Back
      </button>
      {guard.sheet}
    </div>
  );
};

describe('useLeaveGuard on a page', () => {
  it('long forms ask "Save as a draft?" with Save draft / Keep editing / Discard', async () => {
    const onLeave = vi.fn();
    render(<Page dirty onLeave={onLeave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Save as a draft?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Keep editing' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1));
  });

  it('confirmLeave answers false after Keep editing', async () => {
    render(<Page dirty onLeave={() => {}} />);
    let answer: boolean | undefined;
    act(() => {
      void confirmLeave().then((a) => (answer = a));
    });
    fireEvent.click(lastOf(await screen.findAllByRole('button', { name: 'Keep editing' })));
    await waitFor(() => expect(answer).toBe(false));
  });

  it('the browser asks before a reload while dirty, not when clean', () => {
    const { rerender } = render(<Page dirty onLeave={() => {}} />);
    const e1 = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e1);
    expect(e1.defaultPrevented).toBe(true);
    rerender(<Page dirty={false} onLeave={() => {}} />);
    const e2 = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e2);
    expect(e2.defaultPrevented).toBe(false);
  });
});

describe('review fixes', () => {
  it('navigation + Discard closes the sheet too, and nothing asks again', async () => {
    const onClosed = vi.fn();
    const navigate = vi.fn();
    render(<ExpenseSheet onClosed={onClosed} />);
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'Parking' } });
    act(() => runGuarded(navigate));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(onClosed).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(hasUnsavedChanges()).toBe(false));
  });

  it('a dirty sheet over a dirty page: both ask, in turn', async () => {
    const navigate = vi.fn();
    const Both: React.FC = () => {
      const page = useLeaveGuard({ dirty: true, title: 'Page question' });
      const sheet = useLeaveGuard({ dirty: true, title: 'Sheet question' });
      return (
        <>
          {page.sheet}
          {sheet.sheet}
        </>
      );
    };
    render(<Both />);
    act(() => runGuarded(navigate));
    const first = await screen.findByRole('dialog', { name: 'Sheet question' });
    fireEvent.click(within(first).getByRole('button', { name: 'Discard' }));
    const second = await screen.findByRole('dialog', { name: 'Page question' });
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(within(second).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
  });

  it('Save that resolves false (useSaveAction.run) keeps the question open with the error', async () => {
    const onLeave = vi.fn();
    const Failing: React.FC = () => {
      // As useSaveAction: its error is set by the failed run.
      const [saveError, setSaveError] = useState<string | null>(null);
      const guard = useLeaveGuard({
        dirty: true,
        onSave: async () => {
          setSaveError('Not saved. Only band admins can do this.');
          return false;
        },
        saveError,
      });
      return (
        <>
          <button type="button" onClick={() => guard.leave(onLeave)}>
            Back
          </button>
          {guard.sheet}
        </>
      );
    };
    render(<Failing />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Not saved. Only band admins can do this.')).toBeInTheDocument();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('a second request while the question is open answers the first one "keep editing"', async () => {
    render(<Page dirty onLeave={() => {}} />);
    let first: boolean | undefined;
    act(() => {
      void confirmLeave().then((a) => (first = a));
    });
    await screen.findByText('Save as a draft?');
    act(() => {
      void confirmLeave();
    });
    await waitFor(() => expect(first).toBe(false));
  });

  it('the form closing under the question takes the question away and answers "keep editing" (review 2, M2)', async () => {
    const Host: React.FC = () => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(false)}>
            close from outside
          </button>
          <BwSheet open={open} onClose={() => setOpen(false)} title="Add expense" leaveGuard={{ dirty: open, onSave: () => Promise.resolve() }}>
            <p>form</p>
          </BwSheet>
        </>
      );
    };
    render(<Host />);
    let answer: boolean | undefined;
    act(() => {
      void confirmLeave().then((a) => (answer = a));
    });
    await screen.findByText('Save your changes?');
    fireEvent.click(screen.getByRole('button', { name: 'close from outside', hidden: true }));
    await waitFor(() => expect(screen.queryByText('Save your changes?')).toBeNull());
    await waitFor(() => expect(answer).toBe(false));
  });

  it('a move that arrives while saving is the one that runs, the first one is cancelled (review 2, M3)', async () => {
    let finishSave: () => void = () => {};
    const onSave = vi.fn(() => new Promise<void>((r) => (finishSave = r)));
    render(<ExpenseSheet onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'Parking' } });
    const first = vi.fn();
    const firstCancel = vi.fn();
    act(() => runGuarded(first, firstCancel));
    await screen.findByText('Save your changes?');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const second = vi.fn();
    act(() => runGuarded(second));
    await act(async () => {
      finishSave();
    });
    await waitFor(() => expect(second).toHaveBeenCalledTimes(1));
    expect(first).not.toHaveBeenCalled();
    expect(firstCancel).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});


// Review of 94: the question's own Save closes (unmounts) the form before it
// resolves, as the edit gig page does. The navigation still goes on once saved,
// and is cancelled if the save fails.
describe('useLeaveGuard: Save closes the form before it answers', () => {
  const Host = ({ result }: { result: boolean }) => {
    const [open, setOpen] = useState(true);
    const Inner = () => {
      const g = useLeaveGuard({
        dirty: true,
        onSave: async () => {
          setOpen(false);
          await new Promise((r) => setTimeout(r, 10));
          return result;
        },
      });
      return <>{g.sheet}</>;
    };
    return open ? <Inner /> : <p>form closed</p>;
  };

  it('saved: the move goes on after the form is gone', async () => {
    render(<Host result />);
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(cancel).not.toHaveBeenCalled();
    expect(screen.getByText('form closed')).toBeTruthy();
  });

  it('not saved: the move is cancelled, never left hanging', async () => {
    render(<Host result={false} />);
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(go).not.toHaveBeenCalled();
  });
});

describe('a move made while the form saves, and the save is refused for good (219)', () => {
  // Refused: the form shows the saved values again, so it is clean in the same render.
  const Form: React.FC<{ state: 'typed' | 'saving' | 'refused' | 'saved'; onLeave: () => void }> = ({ state, onLeave }) => {
    const guard = useLeaveGuard({
      dirty: state === 'typed' || state === 'saving',
      busy: state === 'saving',
      saveError: state === 'refused' ? 'Not saved: you’re not an admin anymore.' : null,
      onLeave,
    });
    return guard.sheet;
  };
  it.each([
    ['refused', 0, 1],
    ['saved', 1, 0],
  ] as const)('%s: goes on %i times, cancelled %i times', async (end, went, cancelled) => {
    const [go, cancel, onLeave] = [vi.fn(), vi.fn(), vi.fn()];
    const { rerender } = render(<Form state="saving" onLeave={onLeave} />);
    act(() => runGuarded(go, cancel));
    rerender(<Form state={end} onLeave={onLeave} />);
    await waitFor(() => expect(go.mock.calls.length + cancel.mock.calls.length).toBe(1));
    expect(go).toHaveBeenCalledTimes(went);
    expect(onLeave).toHaveBeenCalledTimes(went);
    expect(cancel).toHaveBeenCalledTimes(cancelled);
  });
});
