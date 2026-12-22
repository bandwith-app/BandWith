/** Dec 20 feedback 79: Try again saves only the part of Rider & stage that did not save (no second rider). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const saveEventStage = vi.fn();
const createContract = vi.fn();
const hasRider = vi.fn(async () => false);
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: (await hasRider()) ? [{ id: 'c' }] : [], error: null }) }) }) }) }) },
}));
vi.mock('../eventStage', () => ({ saveEventStage: (...a: unknown[]) => saveEventStage(...a) }));
vi.mock('../bandStage', () => ({ getBandTerms: vi.fn(async () => ({ data: null })) }));
vi.mock('../contracts', () => ({ createContract: (...a: unknown[]) => createContract(...a), standardTerms: () => 'terms' }));

import { persistComposerStage, type ComposerStagePayload } from '../composerStage';

const ok = { error: null };
const no = { error: { message: 'offline' } };
const payload = () => ({ stage: { items: [] }, createRider: true }) as unknown as ComposerStagePayload;
const gig = { title: 'Club night' };

beforeEach(() => {
  saveEventStage.mockReset();
  createContract.mockReset();
});

describe('persistComposerStage, tried again', () => {
  it('the rider saved the first time is not made twice', async () => {
    saveEventStage.mockResolvedValueOnce(no).mockResolvedValue(ok);
    createContract.mockResolvedValue(ok);
    const p = payload();
    expect(await persistComposerStage('e1', 'b1', p, gig)).toMatchObject({ message: 'offline' });
    expect(await persistComposerStage('e1', 'b1', p, gig)).toBeNull();
    expect(createContract).toHaveBeenCalledTimes(1);
    expect(saveEventStage).toHaveBeenCalledTimes(2);
  });

  it('the stage saved the first time is not written over again', async () => {
    saveEventStage.mockResolvedValue(ok);
    createContract.mockResolvedValueOnce(no).mockResolvedValue(ok);
    const p = payload();
    expect(await persistComposerStage('e1', 'b1', p, gig)).toMatchObject({ message: 'offline' });
    expect(await persistComposerStage('e1', 'b1', p, gig)).toBeNull();
    expect(saveEventStage).toHaveBeenCalledTimes(1);
    expect(createContract).toHaveBeenCalledTimes(2);
  });
});

// R3: Try again after the stage was saved by hand.
describe('tried again only while there is none', () => {
  it('asks the stage to be written only if the gig has none, and makes no second rider', async () => {
    saveEventStage.mockResolvedValue(ok);
    hasRider.mockResolvedValueOnce(true);
    expect(await persistComposerStage('e1', 'b1', payload(), gig, { onlyIfNone: true })).toBeNull();
    expect(saveEventStage.mock.calls[0][3]).toEqual({ onlyIfNone: true });
    expect(createContract).not.toHaveBeenCalled();
  });
});
