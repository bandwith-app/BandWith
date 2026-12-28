// @vitest-environment jsdom
/** Walk L8: a page still downloading showed nothing; one that never came had no way back. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lazyLayer, SLOW_PAGE_MS } from '../lazyLayer';

afterEach(cleanup);

describe('a lazy page', () => {
  it('says at once that it is coming', () => {
    const Page = lazyLayer<React.FC<{ onClose: () => void }>>(() => new Promise(() => {}));
    render(<Page onClose={() => {}} />);
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  });

  it('mounted closed, it shows nothing', () => {
    const Page = lazyLayer<React.FC<{ isOpen: boolean }>>(() => new Promise(() => {}));
    render(<Page isOpen={false} />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  // Walk 2-L4: the spinner stayed for as long as the line hung, with no way out, and taps went through.
  it('keeps touches off the page under it, and after some seconds says so with a way back', () => {
    vi.useFakeTimers();
    const Page = lazyLayer<React.FC<{ onClose: () => void }>>(() => new Promise(() => {}));
    const onClose = vi.fn();
    render(<Page onClose={onClose} />);
    expect(screen.getByRole('status', { name: 'Loading…' }).className).not.toContain('pointer-events-none');
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
    act(() => void vi.advanceTimersByTime(SLOW_PAGE_MS));
    expect(screen.getByText('This is taking a while')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(onClose).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('that never comes has a way back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Page = lazyLayer<React.FC<{ onClose: () => void }>>(() => Promise.reject(new Error('Importing a module script failed')));
    const onClose = vi.fn();
    render(<Page onClose={onClose} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Go back' }));
    expect(onClose).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
