// Cross audit 12-22 (H2, M1): the band rider that could not be read, or is
// still being read, is never offered as a new one: SAVE replaced the real
// plots, inputs and hospitality text. And the text typed in "Hospitality &
// notes" is asked about before it is lost. Made-up people.
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const api = vi.hoisted(() => ({ getBandStage: vi.fn(), getBandTerms: vi.fn(), saveBandStage: vi.fn(), saveBandTerms: vi.fn() }));
vi.mock('@/lib/services/bandStage', async (orig) => ({ ...(await orig<typeof import('@/lib/services/bandStage')>()), ...api }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

import { BandRiderScreen } from '../BandRider';
import { asStageData } from '@/lib/stagePlot';
import { hasUnsavedChanges, runGuarded } from '@/lib/unsavedGuard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const lineup = [{ name: 'Leo M.', instrument: 'drums' }, { name: 'Ana P.', instrument: 'bass' }];
const read = { data: { stage: asStageData({ plots: [{ id: 'p1', name: 'Our big stage', items: [] }], inputs: [] }), terms: '' }, error: null, available: true, mixes: true };
const offline = new Error('Failed to fetch');
const page = (bandId = 'b1') => <BandRiderScreen bandId={bandId} bandName="The Hudson Line" lineup={lineup} units="imperial" onClose={vi.fn()} />;
const SUGGESTED = /A suggestion from your lineup, not saved yet/;
const nothingToSave = () => {
  expect(screen.queryByText(SUGGESTED)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Edit hospitality & notes' })).toBeNull();
  expect(screen.queryByText('Stage plot')).toBeNull();
};

beforeEach(() => {
  api.getBandStage.mockReset().mockResolvedValue(read);
  api.getBandTerms.mockReset().mockResolvedValue({ data: 'Hot meal for 6.', error: null });
  api.saveBandStage.mockReset().mockResolvedValue({ error: null });
  api.saveBandTerms.mockReset().mockResolvedValue({ error: null });
});

describe('the band rider is edited only once it was read', () => {
  it.each([
    ['the stage', () => api.getBandStage.mockResolvedValueOnce({ data: null, error: offline, available: true, mixes: true })],
    ['only the hospitality text', () => api.getBandTerms.mockResolvedValueOnce({ data: '', error: offline })],
    ['the request itself', () => api.getBandStage.mockRejectedValueOnce(offline)],
  ])('%s could not be read: it says so, offers nothing to save, and Try again reads it', async (_what, fail) => {
    fail();
    render(page());
    expect(await screen.findByText('Could not load the rider & stage.')).toBeTruthy();
    nothingToSave();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(await screen.findByText('Hot meal for 6.')).toBeTruthy();
    expect(screen.queryByText('Could not load the rider & stage.')).toBeNull();
    expect(screen.queryByText(SUGGESTED)).toBeNull();
    expect(api.saveBandStage).not.toHaveBeenCalled();
  });

  it('still being read: nothing to edit or save yet', async () => {
    let answer: (v: typeof read) => void = () => {};
    api.getBandStage.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    render(page());
    nothingToSave();
    await act(async () => { answer(read); });
    expect(await screen.findByText('Stage plot')).toBeTruthy();
  });

  it('another band: the first one’s rider is gone while the second one is read', async () => {
    const view = render(page('b1'));
    expect(await screen.findByText('Hot meal for 6.')).toBeTruthy();
    api.getBandStage.mockReturnValueOnce(new Promise(() => {}));
    view.rerender(page('b2'));
    expect(screen.queryByText('Hot meal for 6.')).toBeNull();
    nothingToSave();
  });

  it('read, and there is none: the suggestion from the lineup is offered', async () => {
    api.getBandStage.mockResolvedValue({ ...read, data: null });
    api.getBandTerms.mockResolvedValue({ data: '', error: null });
    render(page());
    expect(await screen.findByText(SUGGESTED)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(api.saveBandStage).toHaveBeenCalledTimes(1);
  });
});

describe('Hospitality & notes: typed text is asked about', () => {
  const type = async (text: string) => {
    render(page());
    fireEvent.click(await screen.findByRole('button', { name: /^Hospitality & notes/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit hospitality & notes' }));
    const box = await screen.findByRole('textbox', { name: 'Hospitality & notes' });
    fireEvent.change(box, { target: { value: text } });
    return screen.getAllByRole('dialog').find((d) => within(d).queryByRole('textbox', { name: 'Hospitality & notes' }))!;
  };

  it('X asks first; Save saves it and closes', async () => {
    const sheet = await type('Hot meal for 8.');
    expect(hasUnsavedChanges()).toBe(true);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(api.saveBandTerms).toHaveBeenCalledWith('b1', 'Hot meal for 8.');
    await waitFor(() => expect(hasUnsavedChanges()).toBe(false));
  });

  it('a tapped notification asks too, and waits', async () => {
    await type('Hot meal for 8.');
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
  });

  it('nothing changed: it just closes', async () => {
    const sheet = await type('Hot meal for 6.');
    expect(hasUnsavedChanges()).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Save your changes?')).toBeNull();
  });

  it('a save that fails says so in the sheet and keeps the text', async () => {
    api.saveBandTerms.mockResolvedValue({ error: offline });
    const sheet = await type('Hot meal for 8.');
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'SAVE' })); });
    expect(within(sheet).getByRole('alert').textContent).toContain('Could not save the changes.');
    expect((within(sheet).getByRole('textbox', { name: 'Hospitality & notes' }) as HTMLTextAreaElement).value).toBe('Hot meal for 8.');
    // Said once, in the sheet: it doesn't stay on the page after Discard.
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Discard' })); });
    await waitFor(() => expect(screen.queryByText(/Could not save the changes\./)).toBeNull());
  });

  it('while it is being saved nothing more can be typed: the save would put its own text over it', async () => {
    let done: (v: { error: null }) => void = () => {};
    api.saveBandTerms.mockReturnValue(new Promise((r) => { done = r; }));
    const sheet = await type('Hot meal for 8.');
    const box = within(sheet).getByRole('textbox', { name: 'Hospitality & notes' }) as HTMLTextAreaElement;
    expect(box.readOnly).toBe(false);
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'SAVE' })); });
    expect(box.readOnly).toBe(true);
    await act(async () => { done({ error: null }); });
  });
});
