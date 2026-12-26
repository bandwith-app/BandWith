import { describe, expect, it } from 'vitest';
import { datesWithANo, withCovers, type CoverableMember } from '../covers';

const no: CoverableMember[] = [{ userId: 'g', status: 'Declined' }];

describe('who plays for whom', () => {
  it('asks only about dates to come with a no; an event carries its day in event_date', () => {
    const events = [
      { id: 'coming', event_date: '2026-12-26' },
      { id: 'old-row', date: '2027-01-02T20:00:00Z' },
      { id: 'past', event_date: '2026-12-25' },
      { id: 'all-in', event_date: '2027-01-03' },
      { id: 'not-read', event_date: '2027-01-04' },
    ];
    expect(datesWithANo(events, { coming: no, 'old-row': no, past: no, 'all-in': [{ userId: 'g', status: 'confirmed' }] }, '2026-12-26')).toEqual(['coming', 'old-row']);
  });

  it('a sub called off since is gone from the lineup', () => {
    const was = withCovers(no, [{ userId: 'g', name: 'Sam Oduya', role: null }]);
    expect(was[0].coveredBy?.name).toBe('Sam Oduya');
    expect(withCovers(was, [])[0].coveredBy).toBeNull();
  });
});
