import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

type Answer = { data: { id: string; title: string }[] | null; error: Error | null };
const h = vi.hoisted(() => ({ answer: (_: unknown) => {} }));
vi.mock('@/lib/services/songs', async (real) => ({ ...(await real<object>()), getSongs: () => new Promise((done) => (h.answer = done)) }));

import { RegiaExtraSheet } from '../StageRegia';

afterEach(cleanup);
const open = () => {
  render(<RegiaExtraSheet open bandId="b1" inSetlist={new Set()} notice={null} onPick={vi.fn()} onClose={vi.fn()} accent="#D4FB46" />);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search songs' }), { target: { value: 'canal' } });
};
const answer = (a: Answer) => act(async () => h.answer(a));
/** The place that says it is there from the start: a reader says what changes in it. */
const place = () => document.querySelector<HTMLElement>('[data-no-match]')!;

describe('the stage manager looks for a song not in the setlist', () => {
  it('while the list loads: loading, never "no match"', () => {
    open();
    expect(place()).toHaveAttribute('role', 'status');
    expect(place()).toBeEmptyDOMElement();
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByText(/No match/)).toBeNull();
  });
  it('the list couldn’t be read: says that, never "no match"', async () => {
    open();
    await answer({ data: null, error: new Error('offline') });
    expect(place()).toBeEmptyDOMElement();
    expect(screen.getByText('Offline: the songs couldn’t be loaded.')).toBeInTheDocument();
    expect(screen.queryByText('Loading')).toBeNull();
  });
  it('opened again after that: loading again, not "no match"', async () => {
    const sheet = (isOpen: boolean) => <RegiaExtraSheet open={isOpen} bandId="b1" inSetlist={new Set()} notice={null} onPick={vi.fn()} onClose={vi.fn()} accent="#D4FB46" />;
    const view = render(sheet(true));
    await answer({ data: null, error: new Error('offline') });
    view.rerender(sheet(false));
    view.rerender(sheet(true));
    expect(place()).toBeEmptyDOMElement();
    expect(screen.getByText('Loading')).toBeInTheDocument();
  });
  it('read, and nothing matches: said in that place; with a match, the song', async () => {
    open();
    const said = place();
    await answer({ data: [{ id: 's9', title: 'Low Tide in Red Hook' }], error: null });
    expect(place()).toBe(said);
    expect(said).toHaveTextContent('No match for “canal”');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'tide' } });
    expect(said).toBeEmptyDOMElement();
    expect(screen.getByRole('button', { name: /Low Tide in Red Hook/ })).toBeInTheDocument();
  });
  it('Clear empties the search and the songs come back', async () => {
    open();
    await answer({ data: [{ id: 's9', title: 'Low Tide in Red Hook' }], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(place()).toHaveFocus();
    expect(screen.getByRole('button', { name: /Low Tide in Red Hook/ })).toBeInTheDocument();
  });
  it('nothing typed and every song in the setlist: no search to clear', async () => {
    render(<RegiaExtraSheet open bandId="b1" inSetlist={new Set(['s9'])} notice={null} onPick={vi.fn()} onClose={vi.fn()} accent="#D4FB46" />);
    await answer({ data: [{ id: 's9', title: 'Low Tide in Red Hook' }], error: null });
    expect(screen.getByText('No songs found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });
});
