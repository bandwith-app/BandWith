import { describe, it, expect } from 'vitest';
import { canLeadStage, isStageManager, stageManagerChoices } from '../stageManager';

// Plans L4: an admin names one member the stage manager of one event. On that
// event the member leads Stage like an admin; nowhere else, and nobody else.
describe('who leads an event’s Stage', () => {
  it('an admin always does, named or not', () => {
    expect(canLeadStage({ isAdmin: true, userId: 'a' })).toBe(true);
    expect(canLeadStage({ isAdmin: true, userId: 'a', stageManagerUserId: 'm' })).toBe(true);
  });

  it('the member named on the event does', () => {
    expect(canLeadStage({ isAdmin: false, userId: 'm', stageManagerUserId: 'm' })).toBe(true);
    expect(isStageManager('m', 'm')).toBe(true);
  });

  it('a member not named does not', () => {
    expect(canLeadStage({ isAdmin: false, userId: 'm' })).toBe(false);
    expect(canLeadStage({ isAdmin: false, userId: 'm', stageManagerUserId: null })).toBe(false);
    expect(canLeadStage({ isAdmin: false, userId: 'm', stageManagerUserId: 'someone-else' })).toBe(false);
  });

  it('nobody signed in is never the stage manager (an empty id matches nothing)', () => {
    expect(isStageManager(undefined, undefined)).toBe(false);
    expect(isStageManager('', '')).toBe(false);
    expect(canLeadStage({ isAdmin: false, userId: undefined, stageManagerUserId: undefined })).toBe(false);
  });

  it('never on a personal event', () => {
    expect(canLeadStage({ isAdmin: false, userId: 'm', stageManagerUserId: 'm', personal: true })).toBe(false);
  });
});

describe('who an admin can name', () => {
  const roster = [
    { userId: 'a', name: 'Maya Chen', isAdmin: true },
    { userId: 'm', name: 'Anna Ruiz' },
    { userId: 'x', name: 'Ben Ortiz', active: false },
    { name: 'No account yet' },
    { userId: 'p', name: 'Sam Lee' },
  ];

  it('the band’s active members with an account, minus the admins (they always can)', () => {
    expect(stageManagerChoices(roster).map((m) => m.userId)).toEqual(['m', 'p']);
  });

  it('keeps the one already named, even one who left since (so it can be seen and taken away)', () => {
    expect(stageManagerChoices(roster, 'x').map((m) => m.userId)).toEqual(['m', 'x', 'p']);
  });
});
