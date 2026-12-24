import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { bar, plain } from '@/lib/scorePhoto/__tests__/helpers';
import type { PageReading } from '@/lib/scorePhoto/format';

/** The way of the notes through the screens. The photos and the drawing itself need a real browser: e2e/specs/score-photo.spec.ts. */
const h = vi.hoisted(() => ({
  first: null as unknown,
  second: null as unknown,
  fail: null as string | null,
  closed: [] as boolean[],
  dropped: 0,
  saved: [] as { pages: { id: string }[]; results: Record<string, unknown>; check: unknown }[],
  draft: null as unknown,
  boxes: [] as string[],
  asked: [] as string[][],
}));
vi.mock('@/lib/scorePhoto/client', async (real) => {
  const actual = await real<typeof import('@/lib/scorePhoto/client')>();
  return {
    ...actual,
    readPages: async (o: Parameters<typeof actual.readPages>[0]) => {
      if (h.fail) throw new actual.ReadError(h.fail as 'allowance');
      h.asked.push(o.pages.map((p) => p.id));
      o.onJob({ id: `j${h.asked.length}`, pages: o.pages.map((p) => p.id) });
      const all = Object.fromEntries(o.pages.map((p) => [p.id, { state: 'done' as const, canRetry: false, first: h.first as PageReading, second: h.second as PageReading }]));
      o.onProgress(all);
      return all;
    },
    closeReading: async (_: string, accepted: boolean) => void h.closed.push(accepted),
  };
});
vi.mock('@/lib/scorePhoto/draft', async (real) => ({
  ...(await real<typeof import('@/lib/scorePhoto/draft')>()),
  draftBox: (...of: string[]) => (
    h.boxes.push(of.join('/')),
    {
      load: async () => (h.draft === 'broken' ? { state: 'error' } : h.draft ? { state: 'found', draft: h.draft } : { state: 'none' }),
      save: async (d: (typeof h.saved)[number]) => (h.saved.push(d), true),
      drop: async () => void h.dropped++,
    }
  ),
}));
vi.mock('../CropStep', () => ({
  CropStep: ({ onUse, onKeep, onRetake, onCancel }: { onUse: (p: unknown) => void; onKeep: () => void; onRetake: () => void; onCancel: () => void }) => (
    <div data-scan-step="crop">
      <button onClick={() => onUse({ jpeg: new Blob(['new']), width: 100, height: 140, look: { problems: [] } })}>Use it</button>
      <button onClick={onKeep}>Leave as it was</button>
      <button onClick={onRetake}>Again</button>
      <button onClick={onCancel}>Never mind</button>
    </div>
  ),
}));
vi.mock('../NotesPicture', () => ({ NotesPicture: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));
vi.mock('../PhotoStrip', () => ({ PhotoStrip: () => <div /> }));

import { ScorePhotoFlow, type ScorePhotoResult } from '../ScorePhotoFlow';

const right = plain([bar('C5:q D5:q E5:q F5:q'), bar('G5:h G5:h')], { name: 'Flute' });
const other = plain([bar('C5:q D5:q E5:q F5:q'), bar('G5:h A5:h')], { name: 'Flute' });
const pageDraft = (more = {}, ids = ['p1']) => ({
  startedAt: Date.now(), rights: true, jobs: [], results: {}, check: null,
  pages: ids.map((id) => ({ id, jpeg: new ArrayBuffer(4), width: 100, height: 140, problems: [] })), ...more,
});

const open = async (onAccept: (r: ScorePhotoResult) => Promise<void> = async () => undefined, onCancel = () => undefined) => {
  render(<ScorePhotoFlow songTitle="Porch Light" bandId="b1" onAccept={onAccept} onCancel={onCancel} />);
  await waitFor(() => expect(document.querySelector('[data-scan-step]')).not.toBeNull());
};
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  Object.assign(h, { first: right, second: other, fail: null, closed: [], dropped: 0, saved: [], draft: pageDraft(), boxes: [], asked: [] });
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => undefined;
});

describe('from the photos to checked notes', () => {
  it('nothing is read before the person says they may use the music', async () => {
    h.draft = pageDraft({ rights: false });
    await open();
    expect(screen.getByRole('button', { name: 'Read the page' })).toBeDisabled();
    await act(async () => void fireEvent.click(document.querySelector('[data-rights]')!));
    expect(screen.getByRole('button', { name: 'Read the page' })).toBeEnabled();
  });

  it('asks about the doubtful bar, then hands over the notes and where the doubts were', async () => {
    const accept = vi.fn(async (_: ScorePhotoResult) => undefined);
    await open(accept);
    await press('Read the page');
    expect(await screen.findByText('The two readings found different notes.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use this score' })).toBeNull();
    await press('It’s right');
    expect(accept).not.toHaveBeenCalled();
    await press('Use this score');
    await waitFor(() => expect(h.dropped).toBeGreaterThan(0));
    const got = accept.mock.calls[0][0];
    expect(got).toMatchObject({ pages: 1, title: null, doubts: [{ part: 0, bar: 1, reason: 'notes' }] });
    expect(got.xml).toContain('<score-partwise version="4.0">');
    expect(h.closed).toEqual([true]);
  });

  it('a save that fails keeps the work and says so', async () => {
    const accept = vi.fn(async () => {
      throw new Error('no');
    });
    h.second = right;
    await open(accept);
    await press('Read the page');
    await press('Use this score');
    expect(await screen.findByText('It didn’t save. Try again.')).toBeInTheDocument();
    expect(h.closed).toEqual([]);
    expect(h.dropped).toBe(0);
    await press('Use this score');
    expect(accept).toHaveBeenCalledTimes(2);
  });

  it('a page that is not music stops at the page, it is no empty score', async () => {
    h.first = { ...right, isMusic: false, parts: [] };
    await open();
    await press('Read the page');
    expect(await screen.findByText('No staff music found on this page.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use this score' })).toBeNull();
  });

  it('no pages left this month: said, and the photos stay', async () => {
    h.fail = 'allowance';
    await open();
    await press('Read the page');
    expect(await screen.findByText('Your band has no pages left this month.')).toBeInTheDocument();
    await press('Back to the photos');
    expect(screen.getByText('Page 1')).toBeInTheDocument();
  });

  it('leaving asks: later keeps everything, delete lets go of the reading too', async () => {
    const cancel = vi.fn();
    await open(undefined, cancel);
    await press('Read the page');
    await press('Back');
    await press(/Finish later/);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(h.dropped).toBe(0);
    await press('Back');
    await press(/Delete the photos/);
    await press('Delete');
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(2));
    expect(h.closed).toEqual([false]);
    expect(h.dropped).toBe(1);
  });
});

describe('what was paid for or checked is not lost', () => {
  const last = () => h.saved[h.saved.length - 1];
  const ids = () => last().pages.map((p: { id: string }) => p.id);
  const choose = (which: 'library' | 'retake') =>
    act(async () => void fireEvent.change(document.querySelector(`[data-scan-${which}]`)!, { target: { files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] } }));
  /** Two pages read, the first of two doubtful bars checked. */
  const halfChecked = async () => {
    h.draft = pageDraft({}, ['p1', 'p2']);
    await open();
    await press('Read 2 pages');
    await press('It’s right');
  };

  it('the last change is kept when the page closes right after it', async () => {
    await halfChecked();
    cleanup();
    await waitFor(() => expect((last()?.check as { items: { done: boolean }[] } | null)?.items.map((x) => x.done)).toEqual([true, false]));
    expect(Object.keys(last().results)).toEqual(['p1', 'p2']);
  });

  it('nothing is deleted from the device by a page that never had anything', async () => {
    h.draft = 'broken';
    await open();
    expect(await screen.findByText('The pages you kept couldn’t be opened. Close this and try again.')).toBeInTheDocument();
    await act(async () => void (await new Promise((r) => setTimeout(r, 450))));
    cleanup();
    expect(h.dropped).toBe(0);
    expect(h.saved).toEqual([]);
  });

  it('two songs with the same title are kept apart by their id', async () => {
    render(<ScorePhotoFlow songTitle="Porch Light" songId="s7" bandId="b1" onAccept={async () => undefined} onCancel={() => undefined} />);
    await act(async () => undefined);
    expect(h.boxes[0]).toBe('demo/b1/s7');
  });

  const result = () => ({ first: right, second: other });
  it('choosing a photo and thinking better of it changes nothing', async () => {
    h.draft = pageDraft({ results: { p1: result() } });
    await open();
    await choose('library');
    await press('Never mind');
    await press('Read the page');
    expect(h.asked).toEqual([]);
    expect(await screen.findByText('The two readings found different notes.')).toBeInTheDocument();
  });

  it('a page taken again keeps its place, and only that page is read again', async () => {
    h.draft = pageDraft({ results: { p1: result(), p2: result() }, jobs: [{ id: 'old', pages: ['p1', 'p2'] }] }, ['p1', 'p2']);
    await open();
    await press('Change the corners of page 1');
    await press('Again');
    // The picker was closed without a photo: the page is still there.
    expect(document.querySelector('[data-scan-step="crop"]')).not.toBeNull();
    await choose('retake');
    await press('Use it');
    await press('Read 2 pages');
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toHaveLength(1);
    expect(h.asked[0][0]).not.toMatch(/^p[12]$/);
    cleanup();
    await waitFor(() => expect(ids()).toEqual([h.asked[0][0], 'p2']));
    // The other page of that job is still wanted.
    expect(h.closed).toEqual([]);
  });

  it('asks before the checking starts over, and keeps what was read', async () => {
    await halfChecked();
    await press('Take it again');
    await press('Remove page 2');
    expect(screen.getByText('Check the bars again?')).toBeInTheDocument();
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[1]));
    expect(screen.getByText('Page 2')).toBeInTheDocument();
    await press('Remove page 2');
    await press('Change the pages');
    expect(screen.queryByText('Page 2')).toBeNull();
    await press('Read the page');
    expect(await screen.findByText('The two readings found different notes.')).toBeInTheDocument();
    expect(h.asked).toHaveLength(1);
  });

  it('while the score is on its way to the band nobody can walk out', async () => {
    let done = () => undefined as void;
    const cancel = vi.fn();
    h.second = right;
    await open(() => new Promise<void>((r) => (done = r)), cancel);
    await press('Read the page');
    await press('Use this score');
    await press('Back');
    expect(screen.queryByText('Stop here?')).toBeNull();
    await act(async () => done());
    await waitFor(() => expect(h.dropped).toBe(1));
  });

  it('a page looked at and left as it was is not read again', async () => {
    h.draft = pageDraft({ results: { p1: result() } });
    await open();
    await press('Change the corners of page 1');
    await press('Leave as it was');
    await press('Read the page');
    expect(await screen.findByText('The two readings found different notes.')).toBeInTheDocument();
    expect(h.asked).toEqual([]);
  });

  it('opened again, a page that was being read goes on by itself', async () => {
    h.draft = pageDraft({ jobs: [{ id: 'old', pages: ['p1', 'p2'] }], results: { p1: result() } }, ['p1', 'p2']);
    await open();
    await waitFor(() => expect(h.asked).toEqual([['p2']]));
  });

  it('but a page added since is not sent without a tap', async () => {
    h.draft = pageDraft({ jobs: [{ id: 'old', pages: ['p1'] }], results: { p1: result() } }, ['p1', 'p2']);
    await open();
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(h.asked).toEqual([]);
    expect(screen.getByRole('button', { name: 'Read 2 pages' })).toBeEnabled();
  });

  it('nothing can be put over kept pages that would not open', async () => {
    h.draft = 'broken';
    await open();
    await screen.findByText('The pages you kept couldn’t be opened. Close this and try again.');
    expect(screen.getByRole('button', { name: 'Choose photos' })).toBeDisabled();
  });

  it('tapping the reading that is already shown does nothing', async () => {
    await open();
    await press('Read the page');
    const tab = (name: string) => screen.queryByRole('tab', { name }) ?? screen.getByRole('radio', { name });
    const on = (name: string) => tab(name).getAttribute('aria-selected') ?? tab(name).getAttribute('aria-checked');
    await screen.findByText('The two readings found different notes.');
    await act(async () => void fireEvent.click(tab('First reading')));
    expect(on('First reading')).toBe('true');
    await act(async () => void fireEvent.click(tab('Second reading')));
    expect(on('Second reading')).toBe('true');
  });
});
