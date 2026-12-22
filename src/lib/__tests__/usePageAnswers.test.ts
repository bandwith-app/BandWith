import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { EventMember } from '@/lib/services/events';
import { usePageAnswers, type PageAnswer } from '../usePageAnswers';

/**
 * Hand check Dec 22: with a gig open, another one opened by its notification and Back, the first
 * gig's answer (or its Accept / Decline) was gone until it was opened again.
 */
const answer = (id: string, status: string, waiting: PageAnswer['waiting'] = null): PageAnswer =>
  ({ membership: { id: `m-${id}`, event_id: id, user_id: 'me', status, created_at: '' } as EventMember, waiting });

/** Pages open, the last one on screen; every read is answered by the test. */
function pages(first: string[], user: string | null = 'me') {
  const asked: Array<{ id: string; known: PageAnswer | undefined; reply: (a: PageAnswer) => Promise<void> }> = [];
  let stack = first;
  const read = vi.fn((id: string, _me: string, known: PageAnswer | undefined) =>
    new Promise<PageAnswer>((done) => { asked.push({ id, known, reply: (a) => act(async () => done(a)) }); }));
  const hook = renderHook(({ open, userId }: { open: string[]; userId: string | null }) =>
    usePageAnswers({ openId: open[open.length - 1] ?? null, userId, isOpen: (id) => stack.includes(id), read }),
  { initialProps: { open: first, userId: user } });
  return {
    asked, hook,
    status: () => hook.result.current.answer?.membership?.status,
    show: (open: string[], userId: string | null = user) => { stack = open; hook.rerender({ open, userId }); },
  };
}

describe('usePageAnswers', () => {
  it('Back from another gig: the first one still has its answer, read again', async () => {
    const p = pages(['A']);
    await p.asked[0].reply(answer('A', 'pending'));
    p.show(['A', 'B']);
    expect(p.status(), 'B: not read yet, nothing claimed').toBeUndefined();
    await p.asked[1].reply(answer('B', 'confirmed'));
    p.show(['A']);
    expect(p.status(), 'at once').toBe('pending');
    expect(p.asked[2]).toMatchObject({ id: 'A', known: answer('A', 'pending') });
    await p.asked[2].reply(answer('A', 'confirmed'));
    expect(p.status(), 'answered elsewhere meanwhile').toBe('confirmed');
  });

  it('a late reply never lands on the gig on screen', async () => {
    const p = pages(['A']);
    p.show(['A', 'B']);
    p.show(['A', 'B', 'C']);
    p.show(['A', 'B']);
    p.show(['A']);
    const [a, b, c, bAgain, aAgain] = p.asked;
    await c.reply(answer('C', 'confirmed'));
    await b.reply(answer('B', 'confirmed'));
    await bAgain.reply(answer('B', 'confirmed'));
    expect(p.status()).toBeUndefined();
    await aAgain.reply(answer('A', 'pending'));
    expect(p.status()).toBe('pending');
    await a.reply(answer('A', 'maybe'));
    expect(p.status(), 'the first read, older than the second').toBe('pending');
  });

  it('a read asked for before an answer does not undo it, nor one while it is being sent', async () => {
    const p = pages(['A']);
    await p.asked[0].reply(answer('A', 'pending'));
    act(() => { void p.hook.result.current.reload('A'); });
    act(() => p.hook.result.current.change('A', (a) => ({ ...a, membership: a.membership && { ...a.membership, status: 'confirmed' } })));
    await p.asked[1].reply(answer('A', 'pending'));
    expect(p.status()).toBe('confirmed');
    p.hook.result.current.sending.current = 'A';
    p.show(['A', 'B']);
    p.show(['A']);
    await p.asked[3].reply(answer('A', 'pending'));
    expect(p.status(), 'still on its way').toBe('confirmed');
  });

  it('closed and opened again while its answer is being sent: it still gets one', async () => {
    const p = pages(['A']);
    await p.asked[0].reply(answer('A', 'pending'));
    p.hook.result.current.sending.current = 'A';
    p.show([]);
    p.show(['A']);
    await p.asked[1].reply(answer('A', 'pending'));
    expect(p.status()).toBe('pending');
    act(() => p.hook.result.current.change('A', () => answer('A', 'confirmed')));
    expect(p.status(), 'saved').toBe('confirmed');
  });

  it('a read of the page closed never lands on the page opened again', async () => {
    const p = pages(['A']);
    await p.asked[0].reply(answer('A', 'pending'));
    p.show(['A', 'B']);
    p.show(['A']); // its second read, slow
    p.show([]);
    p.show(['A']);
    await p.asked[3].reply(answer('A', 'pending'));
    act(() => p.hook.result.current.change('A', () => answer('A', 'confirmed')));
    await p.asked[2].reply(answer('A', 'pending'));
    expect(p.status()).toBe('confirmed');
  });

  it('an answer saved for a gig beneath stays its own', async () => {
    const p = pages(['A']);
    await p.asked[0].reply(answer('A', 'pending'));
    p.show(['A', 'B']);
    await p.asked[1].reply(answer('B', 'pending'));
    act(() => p.hook.result.current.change('A', () => answer('A', 'confirmed', 'confirmed')));
    expect(p.hook.result.current.answer).toEqual(answer('B', 'pending'));
    p.show(['A']);
    expect(p.hook.result.current.answer).toEqual(answer('A', 'confirmed', 'confirmed'));
  });

  it('taken off the gig meanwhile: no answer, not the old one', async () => {
    const p = pages(['A']);
    await p.asked[0].reply(answer('A', 'confirmed'));
    p.show(['A', 'B']);
    p.show(['A']);
    await p.asked[2].reply({ membership: null, waiting: null });
    expect(p.hook.result.current.answer).toEqual({ membership: null, waiting: null });
  });

  it('closed: forgotten, its late reply too; another account starts from nothing', async () => {
    const p = pages(['A']);
    await p.asked[0].reply(answer('A', 'confirmed'));
    p.show([]);
    p.show(['A']);
    expect(p.status()).toBeUndefined();
    p.show([]);
    await p.asked[1].reply(answer('A', 'confirmed'));
    expect(p.hook.result.current.known.current).toEqual({});
    p.show(['A']);
    await p.asked[2].reply(answer('A', 'confirmed'));
    p.show(['A'], 'other');
    expect(p.status()).toBeUndefined();
    expect(p.asked[3]).toMatchObject({ id: 'A', known: undefined });
  });
});
