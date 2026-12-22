/**
 * Dec 20 feedback, block 2 "Messages" (93-316): "Saved" only when it really
 * saved; otherwise the error stays next to the button, with Try again, in
 * the app's language, never the server's own text.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { NotSavedError, RefusedError, isRefusal, requireWritten, useSaveAction } from '../saveAction';
import { UserError } from '../userError';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { APP_TOAST_EVENT } from '../appToast';

afterEach(cleanup);

const Form: React.FC<{ save: () => Promise<unknown>; toast?: boolean }> = ({ save, toast }) => {
  const action = useSaveAction(save, { fallback: 'Not saved', toast });
  return (
    <div>
      <button type="button" onClick={() => void action.run()}>
        Save
      </button>
      <SaveStatus save={action} />
    </div>
  );
};

describe('useSaveAction + SaveStatus', () => {
  it('says Saved, in a live region, after a real save', async () => {
    render(<Form save={() => Promise.resolve(1)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
  });

  it('a failure stays next to the button in words, with Try again that saves again', async () => {
    const save = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce({ message: 'canceling statement due to statement timeout', code: '57014' })
      .mockResolvedValueOnce('ok');
    render(<Form save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not saved. The server took too long to answer.');
    expect(alert).not.toHaveTextContent(/canceling statement/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(save).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
  });

  it('a write that changed no row is not "Saved" (case 219)', async () => {
    render(<Form save={async () => requireWritten({ data: [], error: null }, 'Not saved: you’re not an admin anymore.')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved: you’re not an admin anymore.');
    expect(screen.getByRole('status')).not.toHaveTextContent('Saved');
  });

  it('a form that closes can say Saved as the app toast', async () => {
    const seen: string[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent).detail.message);
    window.addEventListener(APP_TOAST_EVENT, on);
    render(<Form save={() => Promise.resolve()} toast />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(seen).toEqual(['Saved']));
    window.removeEventListener(APP_TOAST_EVENT, on);
  });
});

describe('requireWritten', () => {
  it('passes the rows, throws the error, and refuses zero rows', () => {
    expect(requireWritten({ data: [{ id: 1 }], error: null })).toEqual([{ id: 1 }]);
    expect(requireWritten({ data: { id: 1 }, error: null })).toEqual([{ id: 1 }]);
    const err = { message: 'x' };
    expect(() => requireWritten({ data: null, error: err })).toThrow();
    expect(() => requireWritten({ data: [], error: null })).toThrow(NotSavedError);
  });
});

describe('review fixes', () => {
  it('a throwing onSaved does not turn a real save into "Not saved"', async () => {
    const Probe: React.FC = () => {
      const a = useSaveAction(() => Promise.resolve(1), {
        fallback: 'Not saved',
        onSaved: () => {
          throw new Error('screen bug');
        },
      });
      return (
        <>
          <button type="button" onClick={() => void a.run().catch(() => {})}>
            Save
          </button>
          <SaveStatus save={a} />
        </>
      );
    };
    render(<Probe />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('.single() with zero rows (PGRST116) is a quiet refusal too', () => {
    expect(() => requireWritten({ data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } })).toThrow(NotSavedError);
  });
});

describe('refused for good, or worth another try (219)', () => {
  it.each([
    ['no row changed', new RefusedError('x'), true],
    ['row-level security', { code: '42501', message: 'x' }, true],
    ['zero rows for .single()', { code: 'PGRST116' }, true],
    ['the same, worded by a service', new UserError('x', { cause: { code: '42501' } }), true],
    ['a detail the server kept (276)', new NotSavedError('Name not saved'), false],
    ['no connection', new TypeError('Failed to fetch'), false],
    ['the session ran out', { status: 401, code: '42501' }, false],
    ['nothing', null, false],
  ])('%s', (_what, error, refused) => {
    expect(isRefusal(error)).toBe(refused);
  });
});
