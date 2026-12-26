/**
 * A quote notification opens the quote at what it is about, lit (Dec 22): the client's answer,
 * their latest message, or how far the quote is once they opened it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ state: vi.fn(), gig: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getBalanceGig: mocks.gig,
}));

import { QuoteClientLink } from '../QuoteClientLink';
import { askSpot, clearSpot, onSpotGone, spotScope } from '@/lib/spotlight';

const ID = '00000000-0000-0000-0000-000000000042';
const quote = { id: ID, quoteNumber: 'Q-2026-0042', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example', status: 'SENT' } as any;
const at = (min: number) => new Date(Date.UTC(2026, 11, 20, 15, min)).toISOString();
const msg = (id: string, kind: string, body: string, min: number) => ({ id, kind, body, channel: null, version: 1, created_at: at(min), link_id: 'link-b' });
const first = [msg('a1', 'client_message', 'Can you do two sets?', 1), msg('a2', 'band_reply', 'Sure, two sets.', 3)];
const link = (over: object = {}) => ({ id: 'link-b', quote_id: ID, token: 'b'.repeat(64), lang: 'en', status: 'viewed', first_viewed_at: at(0), version: 1, revoked_at: null, ...over });
const read = (l: object | null, activity: object[] = first) => ({ data: { link: l, activity }, error: null });

const lit = () => [...document.querySelectorAll('[data-spotlight]')].map((el) => el.textContent ?? '');
/** In small steps: what a read brings is drawn between them, as on a device. */
const wait = async (ms: number) => {
  for (let left = ms; left > 0; left -= 100) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 100)); });
};
const show = (q = quote) => render(<div {...spotScope(q.id)}><QuoteClientLink quote={q} onSend={() => {}} /></div>);
const ask = (id: string, scope = ID) => act(() => askSpot({ kind: 'quote', id }, { scope }));

let said: string[];
let off: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  mocks.state.mockReset();
  mocks.gig.mockReset().mockResolvedValue({ data: null, error: null });
  said = [];
  off = onSpotGone((line) => said.push(line));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  clearSpot();
  off();
  cleanup();
  vi.useRealTimers();
});

describe('a quote notification lights what it is about', () => {
  it('a message: the client’s latest one, not our reply; the keyboard stays closed', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' })));
    ask('message');
    show();
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/Can you do two sets\?/);
    expect(document.activeElement?.tagName).not.toBe('TEXTAREA');
  });

  it('the quote already open: read again first, so the message lit is the new one', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' })));
    show();
    await wait(300);
    let answer: (v: unknown) => void = () => {};
    mocks.state.mockReturnValue(new Promise((r) => { answer = r; }));
    ask('message');
    await wait(1500);
    expect(lit()).toEqual([]);
    await act(async () => answer(read(link({ status: 'discussing' }), [...first, msg('a3', 'client_message', 'Is parking included?', 9)])));
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/Is parking included\?/);
  });

  it('accepted: the acceptance with its next steps', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'accepted', accepted_name: 'Jordan Lee', responded_at: at(12) })));
    ask('answer');
    show();
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/Accepted by Jordan Lee/);
  });

  it('declined: the reason; with no reason, the card that says Declined', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'declined', decline_reason: 'We went with a DJ' })));
    ask('answer');
    show();
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toContain('Declined: “We went with a DJ”');
    clearSpot();
    cleanup();
    mocks.state.mockResolvedValue(read(link({ status: 'declined', decline_reason: null })));
    ask('answer');
    show();
    await wait(400);
    expect(lit()).toEqual(['Declined']);
  });

  it('opened by the client: the card that says how far the quote is', async () => {
    mocks.state.mockResolvedValue(read(link()));
    ask('viewed');
    show();
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/^(You replied|Opened), no answer yet/);
  });

  it('opened by the client, who also asked something: the line that says it was opened, not the question', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' }), [msg('v1', 'viewed', '', 0), msg('a1', 'client_message', 'Can you do two sets?', 1)]));
    ask('viewed');
    show();
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/^Opened by the client/);
  });

  it('an answer undone since: where the quote is now, never "gone"', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'sent' })));
    ask('answer');
    show();
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/no answer yet/);
    expect(said).toEqual([]);
  });

  it('accepted with no link: its next steps', async () => {
    mocks.state.mockResolvedValue(read(null, []));
    ask('answer');
    render(<div {...spotScope(ID)}><QuoteClientLink quote={{ ...quote, status: 'ACCEPTED' }} onSend={() => {}} onPrepareContract={() => {}} /></div>);
    await wait(400);
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toMatch(/Prepare contract/);
  });

  it('a read that fails says so; Try again then lights it, however late', async () => {
    mocks.state.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    ask('message');
    show();
    await wait(40_000);
    expect(lit()).toEqual([]);
    expect(said).toEqual([]);
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' })));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(500);
    expect(lit()[0]).toMatch(/Can you do two sets\?/);
  });

  it('already open and the first read fails: the next one, by itself, lights it', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' })));
    show();
    await wait(300);
    mocks.state.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    ask('message');
    await wait(1000);
    expect(lit()).toEqual([]);
    // The phone is back on the network: the page reads itself again.
    act(() => { window.dispatchEvent(new Event('focus')); });
    await wait(500);
    expect(lit()[0]).toMatch(/Can you do two sets\?/);
  });

  it('another quote opened later: its Try again lights nothing', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' })));
    ask('message');
    const view = show();
    await wait(4000);
    const other = { ...quote, id: '00000000-0000-0000-0000-000000000077' };
    mocks.state.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    view.rerender(<div {...spotScope(other.id)}><QuoteClientLink quote={other} onSend={() => {}} /></div>);
    await wait(300);
    mocks.state.mockResolvedValue(read(link({ quote_id: other.id, status: 'discussing' })));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(1500);
    expect(screen.getByText('Can you do two sets?', { exact: false })).toBeTruthy();
    expect(lit()).toEqual([]);
  });

  it('tapped with another quote open: the one that opens in its place is lit', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' })));
    const view = show();
    await wait(300);
    const other = { ...quote, id: '00000000-0000-0000-0000-000000000077' };
    // As AuthenticatedApp asks: the quote that opens is named while the old one is still here.
    ask('message', other.id);
    await wait(300);
    expect(lit()).toEqual([]);
    view.rerender(<div {...spotScope(other.id)}><QuoteClientLink quote={other} onSend={() => {}} /></div>);
    await wait(600);
    expect(lit()[0]).toMatch(/Can you do two sets\?/);
  });

  it('the accepted card is dark: its outline goes around it, where it shows', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'accepted', accepted_at: at(5), accepted_name: 'Jordan Lee' })));
    ask('answer');
    show();
    await wait(600);
    expect(lit()).toHaveLength(1);
    expect(document.querySelector('[data-spotlight]')).toHaveAttribute('data-spot-around');
  });

  it('about another quote still loading: nothing of this one is lit', async () => {
    mocks.state.mockResolvedValue(read(link({ status: 'discussing' })));
    show();
    ask('message', '00000000-0000-0000-0000-000000000099');
    await wait(3000);
    expect(lit()).toEqual([]);
  });
});
