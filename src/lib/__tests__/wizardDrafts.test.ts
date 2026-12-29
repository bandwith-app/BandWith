import { describe, it, expect, beforeEach, vi } from 'vitest';
import { discardAccountWrites } from '../accountWrites';
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { deleteEventDraft, forgetSentDrafts, listEventDrafts, newDraftId, saveEventDraft } from '../wizardDrafts';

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

// Dec 28: a new gig's form (the client, the fee) stayed on the device after "Sign out".
describe('its account leaves the device', () => {
  const A = 'aaaaaaaa-1111-4111-8111-111111111111';
  const B = 'bbbbbbbb-2222-4222-8222-222222222222';
  const KEY = 'bw-event-drafts-v1';
  const draft = (id: string, userId: string, synced?: boolean) => ({ id, userId, bandId: null, title: id, savedAt: '2026-12-28T10:00:00Z', state: { client: 'Emma' }, ...(synced ? { synced } : {}) });
  const left = () => (JSON.parse(localStorage.getItem(KEY) ?? '[]') as { id: string }[]).map((d) => d.id);
  beforeEach(() => {
    localStorage.clear();
    __resetDeviceAccount();
  });

  it('the ones its account has online go; the ones not sent stay, for its next sign-in', () => {
    localStorage.setItem(KEY, JSON.stringify([draft('sent', A, true), draft('unsent', A), draft('theirs', B)]));
    setDeviceAccount(A);
    setDeviceAccount(null);
    forgetSentDrafts();
    expect(left()).toEqual(['unsent', 'theirs']);
  });

  it('another account in, with no sign-out: its own stay', () => {
    localStorage.setItem(KEY, JSON.stringify([draft('sent', A, true), draft('mine', B, true)]));
    setDeviceAccount(B);
    forgetSentDrafts();
    expect(left()).toEqual(['mine']);
  });

  it('a deleted account leaves none; the others’ stay', async () => {
    localStorage.setItem(KEY, JSON.stringify([draft('unsent', A), draft('sent', A, true), draft('theirs', B)]));
    await discardAccountWrites(A);
    expect(left()).toEqual(['theirs']);
  });
});
