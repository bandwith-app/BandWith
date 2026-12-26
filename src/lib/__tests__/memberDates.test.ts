import { describe, expect, it } from 'vitest';
import { isMemberDate } from '../memberDates';

const lineups = { e1: [{ userId: 'me', status: 'confirmed' }], e2: [{ userId: 'me', status: 'declined' }], e3: [{ userId: 'you', status: 'confirmed' }] };

describe('isMemberDate', () => {
  it('the ones I am in and did not decline', () => {
    expect(['e1', 'e2', 'e3', 'e4'].filter((id) => isMemberDate({ id, band_id: 'b1' }, lineups, 'me'))).toEqual(['e1']);
  });
  it('my own gig outside any band has no line-up: it is mine', () => {
    expect(isMemberDate({ id: 'solo', band_id: null }, lineups, 'me')).toBe(true);
  });
});
