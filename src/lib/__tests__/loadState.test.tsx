/**
 * Dec 20 feedback, block 2 "Not loaded" (60-313): a read that failed says
 * "Couldn't load", with Try again; never the empty state.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { must, useLoad } from '../loadState';
import { LoadFailed, Loadable, StaleCopyNote } from '@/app/components/bw/LoadFailed';

afterEach(cleanup);

const Files: React.FC<{ read: () => Promise<string[]> }> = ({ read }) => {
  const files = useLoad(read, []);
  return (
    <Loadable
      load={files}
      failed="Couldn’t load your files"
      loading={<p>Loading</p>}
      isEmpty={(d) => d.length === 0}
      empty={<p>No files yet</p>}
    >
      {(rows) => (
        <ul>
          {rows.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </Loadable>
  );
};

describe('useLoad + Loadable', () => {
  it('a failed read says it could not load, not "No files yet", and Try again reads again', async () => {
    const read = vi
      .fn<() => Promise<string[]>>()
      .mockImplementationOnce(async () => must<string[]>({ data: null, error: { message: 'Failed to fetch' } }))
      .mockResolvedValueOnce(['Rider 2027.pdf']);
    render(<Files read={read} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load your files');
    expect(screen.queryByText('No files yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Rider 2027.pdf')).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('an empty read that worked shows the empty state', async () => {
    render(<Files read={() => Promise.resolve([])} />);
    expect(await screen.findByText('No files yet')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the older data on a failed re-read', async () => {
    let fail = false;
    const Probe: React.FC = () => {
      const l = useLoad(() => (fail ? Promise.reject(new Error('x')) : Promise.resolve(['a'])), []);
      return (
        <div>
          <span data-testid="status">{l.status}</span>
          <span data-testid="data">{l.data?.join(',') ?? ''}</span>
          <button type="button" onClick={l.retry}>
            again
          </button>
        </div>
      );
    };
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: 'again' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'));
    expect(screen.getByTestId('data')).toHaveTextContent('a');
  });
});

const signal = (on: boolean) =>
  act(async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
    window.dispatchEvent(new Event(on ? 'online' : 'offline'));
  });

describe('LoadFailed with no signal', () => {
  afterEach(() => signal(true));

  it('everywhere, with no words of its own: quiet, no alarm, no button; read again by itself, once', async () => {
    await signal(false);
    const onRetry = vi.fn();
    render(<LoadFailed message="Couldn’t load your gear" onRetry={onRetry} />);
    expect(screen.getByRole('status')).toHaveTextContent('No signal. This page loads by itself when it’s back.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(onRetry).not.toHaveBeenCalled();
    await signal(true);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a place with better words keeps them; one that can’t read again promises nothing', async () => {
    await signal(false);
    const view = render(<LoadFailed message="Couldn’t load" noSignal="No signal. Open Gear once." onRetry={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('No signal. Open Gear once.');
    view.rerender(<LoadFailed message="Couldn’t load the song" />);
    expect(screen.getByRole('status')).toHaveTextContent('Couldn’t load the song');
    expect(screen.queryByText(/by itself/)).toBeNull();
  });

  it('read by itself and failed again with signal: the alarm and Try again', async () => {
    await signal(false);
    const read = vi.fn(async (): Promise<string[]> => { throw new Error('x'); });
    render(<Files read={read} />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^No signal/));
    const before = read.mock.calls.length;
    await signal(true);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load your files'));
    expect(read.mock.calls.length).toBe(before + 1);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('LoadFailed / StaleCopyNote', () => {
  it('LoadFailed is an alert with Try again', () => {
    const onRetry = vi.fn();
    render(<LoadFailed message="Couldn’t load your calendar" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load your calendar');
  });

  it('StaleCopyNote says how old the copy is', () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(20, 30, 0, 0);
    render(<StaleCopyNote savedAt={yesterday.getTime()} onRetry={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent(/Saved copy from yesterday/);
  });
});

describe('useLoad across deps (review fix)', () => {
  it('another band’s failed read never shows the first band’s data', async () => {
    const Probe: React.FC<{ band: string }> = ({ band }) => {
      const l = useLoad(() => (band === 'B' ? Promise.reject(new Error('x')) : Promise.resolve([`${band}-file`])), [band]);
      return (
        <span data-testid="out">
          {l.status}:{l.data?.join(',') ?? ''}
        </span>
      );
    };
    const view = render(<Probe band="A" />);
    await waitFor(() => expect(screen.getByTestId('out')).toHaveTextContent('ready:A-file'));
    view.rerender(<Probe band="B" />);
    await waitFor(() => expect(screen.getByTestId('out')).toHaveTextContent(/^error:$/));
  });

  it('switched off for another band, the first band’s data goes (review 2)', async () => {
    const Probe: React.FC<{ band: string | null }> = ({ band }) => {
      const l = useLoad(() => Promise.resolve([`${band}-file`]), [band], { enabled: !!band });
      return (
        <span data-testid="out">
          {l.status}:{l.data?.join(',') ?? ''}
        </span>
      );
    };
    const view = render(<Probe band="A" />);
    await waitFor(() => expect(screen.getByTestId('out')).toHaveTextContent('ready:A-file'));
    view.rerender(<Probe band={null} />);
    await waitFor(() => expect(screen.getByTestId('out')).toHaveTextContent(/^loading:$/));
  });
});

it('on one line, the words never go below a readable width: the button goes under them', () => {
  for (const line of [<LoadFailed compact message="Nicht alle Nachrichten konnten durchsucht werden" onRetry={() => {}} />, <StaleCopyNote savedAt={null} onRetry={() => {}} />]) {
    const { container } = render(line);
    expect((container.firstChild as HTMLElement).className).toMatch(/\bflex-wrap\b/);
    expect(container.querySelector('p')!.closest('[class*="basis-[180px]"]')).toBeTruthy();
    cleanup();
  }
});
