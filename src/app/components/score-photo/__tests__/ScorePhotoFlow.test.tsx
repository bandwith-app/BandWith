import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { bar, plain } from '@/lib/scorePhoto/__tests__/helpers';
import type { PageReading } from '@/lib/scorePhoto/format';

/** The way of the notes through the screens. The photos and the drawing itself need a real browser: e2e/specs/score-photo.spec.ts. */
const h = vi.hoisted(() => ({
  first: null as unknown,
  second: null as unknown,
  fail: null as string | null,
  closed: [] as boolean[],
  dropped: 0,
  saved: [] as { jobId: string | null; pages: unknown[] }[],
  draft: null as unknown,
}));
vi.mock('@/lib/scorePhoto/client', async (real) => {
  const actual = await real<typeof import('@/lib/scorePhoto/client')>();
  return {
    ...actual,
    readPages: async (o: Parameters<typeof actual.readPages>[0]) => {
      if (h.fail) throw new actual.ReadError(h.fail as 'allowance');
      o.onJob('j1');
      const all = o.pages.map(() => ({ state: 'done' as const, canRetry: false, first: h.first as PageReading, second: h.second as PageReading }));
      o.onProgress(all);
      return all;
    },
    closeReading: async (_: string, accepted: boolean) => void h.closed.push(accepted),
  };
});
vi.mock('@/lib/scorePhoto/draft', async (real) => ({
  ...(await real<typeof import('@/lib/scorePhoto/draft')>()),
  loadDraft: async () => h.draft,
  saveDraft: async (_: string, d: { jobId: string | null; pages: unknown[] }) => (h.saved.push(d), true),
  dropDraft: async () => void h.dropped++,
}));
vi.mock('../NotesPicture', () => ({ NotesPicture: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));
vi.mock('../PhotoStrip', () => ({ PhotoStrip: () => <div /> }));

import { ScorePhotoFlow, type ScorePhotoResult } from '../ScorePhotoFlow';

const right = plain([bar('C5:q D5:q E5:q F5:q'), bar('G5:h G5:h')], { name: 'Flute' });
const other = plain([bar('C5:q D5:q E5:q F5:q'), bar('G5:h A5:h')], { name: 'Flute' });
const pageDraft = (more = {}) => ({
  bandId: 'b1', songTitle: 'Porch Light', startedAt: Date.now(), rights: true, jobId: null, results: [], check: null,
  pages: [{ id: 'p1', jpeg: new ArrayBuffer(4), width: 100, height: 140, problems: [] }], ...more,
});

const open = async (onAccept: (r: ScorePhotoResult) => Promise<void> = async () => undefined, onCancel = () => undefined) => {
  render(<ScorePhotoFlow songTitle="Porch Light" bandId="b1" onAccept={onAccept} onCancel={onCancel} />);
  await waitFor(() => expect(document.querySelector('[data-scan-step]')).not.toBeNull());
};
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  Object.assign(h, { first: right, second: other, fail: null, closed: [], dropped: 0, saved: [], draft: pageDraft() });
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
