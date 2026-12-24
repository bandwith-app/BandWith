import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  asked: [] as string[],
  online: true,
  tell: [] as (() => void)[],
  hold: null as Promise<void> | null,
}));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async (fn: string, args: { p_band_id: string }) => {
      h.asked.push(`${fn}:${args.p_band_id}`);
      if (h.hold) await h.hold;
      const a = h.answers[args.p_band_id];
      if (a === 'throws') throw new TypeError('Failed to fetch');
      return a === 'error' ? { data: null, error: { message: 'no' } } : { data: a ?? { platform: {}, band: {} }, error: null };
    },
  },
}));
vi.mock('@/lib/offline/networkState', () => ({
  getIsNetworkOnline: () => h.online,
  subscribeNetworkStatus: (f: () => void) => (h.tell.push(f), () => void (h.tell = h.tell.filter((x) => x !== f))),
}));

import { useScorePhotoOn } from '../available';

const LISTED = { platform: {}, band: { score_photo: true } };
const shows = async (band: string | null) => {
  const r = renderHook(({ b }: { b: string | null }) => useScorePhotoOn(b), { initialProps: { b: band } });
  await act(async () => void (await new Promise((f) => setTimeout(f, 0))));
  return r;
};
const network = (on: boolean) =>
  act(async () => {
    h.online = on;
    h.tell.forEach((f) => f());
    await new Promise((f) => setTimeout(f, 0));
  });

beforeEach(() => {
  Object.assign(h, { answers: {}, asked: [], online: true, tell: [], hold: null });
  localStorage.clear();
});

describe('the way in to photo reading', () => {
  it.each([
    ['nothing said', { platform: {}, band: {} }, false],
    ['the band is on the list', LISTED, true],
    ['on the list, but the one switch is off', { platform: { score_photo: false }, band: { score_photo: true } }, false],
    ['on for everybody', { platform: { score_photo: true }, band: {} }, true],
    ['on for everybody, this band held back', { platform: { score_photo: true }, band: { score_photo: false } }, false],
    ['an error', 'error', false],
    ['no answer', 'throws', false],
    ['an answer that is none', [], false],
  ])('%s', async (_, answer, on) => {
    h.answers.b1 = answer;
    expect((await shows('b1')).result.current).toBe(on);
  });

  it('is not there before the server has answered', async () => {
    let go = () => undefined as void;
    h.hold = new Promise<void>((f) => (go = f));
    h.answers.b1 = LISTED;
    const r = await shows('b1');
    expect(r.result.current).toBe(false);
    await act(async () => go());
    await waitFor(() => expect(r.result.current).toBe(true));
  });

  it('in two bands: there for the one on the list, gone at once in the other', async () => {
    h.answers.b1 = LISTED;
    const r = await shows('b1');
    expect(r.result.current).toBe(true);
    r.rerender({ b: 'b2' });
    expect(r.result.current).toBe(false);
    await act(async () => void (await new Promise((f) => setTimeout(f, 0))));
    expect(r.result.current).toBe(false);
  });

  it('offline it is gone, whatever was said before; back online the server is asked again', async () => {
    h.answers.b1 = LISTED;
    const r = await shows('b1');
    await network(false);
    expect(r.result.current).toBe(false);
    h.answers.b1 = { platform: {}, band: {} };
    await network(true);
    expect(r.result.current).toBe(false);
    expect(h.asked).toHaveLength(2);
  });

  it('an old yes kept on the device is not enough', async () => {
    localStorage.setItem('bw-flags:b1', JSON.stringify(LISTED));
    h.answers.b1 = 'throws';
    expect((await shows('b1')).result.current).toBe(false);
  });

  it('no band, no question', async () => {
    expect((await shows(null)).result.current).toBe(false);
    expect(h.asked).toEqual([]);
  });
});
