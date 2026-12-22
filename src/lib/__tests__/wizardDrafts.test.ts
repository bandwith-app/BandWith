import { describe, it, expect, beforeEach, vi } from 'vitest';
import { listEventDrafts, saveEventDraft, deleteEventDraft, newDraftId } from '../wizardDrafts';

describe('wizardDrafts', () => {
  beforeEach(() => localStorage.clear());

  it('saves, updates in place and deletes drafts per user and band', () => {
    const id = newDraftId();
    saveEventDraft({ id, userId: 'u1', bandId: 'b1', title: 'Wedding Gig', state: { step: 1 } });
    saveEventDraft({ id: newDraftId(), userId: 'u2', bandId: 'b1', title: 'Other', state: {} });
    expect(listEventDrafts('u1', 'b1').map((d) => d.title)).toEqual(['Wedding Gig']);
    expect(listEventDrafts('u1', 'b2')).toEqual([]);

    saveEventDraft({ id, userId: 'u1', bandId: 'b1', title: 'Wedding Gig · Rossi', state: { step: 2 } });
    const mine = listEventDrafts('u1', 'b1');
    expect(mine).toHaveLength(1);
    expect(mine[0].title).toBe('Wedding Gig · Rossi');
    expect(mine[0].state).toEqual({ step: 2 });

    deleteEventDraft(id);
    expect(listEventDrafts('u1', 'b1')).toEqual([]);
    expect(listEventDrafts(null)).toEqual([]);
  });
});

describe('the device can’t store the draft', () => {
  it('saveEventDraft answers null, and what was stored before stays', () => {
    localStorage.clear();
    const id = newDraftId();
    expect(saveEventDraft({ id, userId: 'u1', bandId: 'b1', title: 'Wedding Gig', state: { step: 1 } })?.title).toBe('Wedding Gig');
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      expect(saveEventDraft({ id, userId: 'u1', bandId: 'b1', title: 'Wedding Gig, 2 sets', state: { step: 2 } })).toBeNull();
    } finally {
      full.mockRestore();
    }
    expect(listEventDrafts('u1', 'b1').map((d) => d.title)).toEqual(['Wedding Gig']);
  });
});
