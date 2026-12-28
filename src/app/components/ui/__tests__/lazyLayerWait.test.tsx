// @vitest-environment jsdom
/** Walk L8: a page still downloading showed nothing; one that never came had no way back. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lazyLayer } from '../lazyLayer';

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
