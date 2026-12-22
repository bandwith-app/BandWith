import { describe, it, expect } from 'vitest';
import { savedOverList } from '../savedOverList';

describe('a personal gig just saved, shown before the list catches up (111)', () => {
  const listed = { eventId: 'g1', title: 'Vocal lesson', date: '2026-11-19', time: '11:00', notes: 'Bring charts', price: '60', paymentStatus: 'paid', currency: 'USD', band_name: 'Personal' };

  it('shows what the form saved, an emptied field too', () => {
    const next = savedOverList(listed, { title: 'Vocal lesson with Dana', date: '2026-11-19', time: '12:00', notes: undefined, price: '60' });
    expect(next).toMatchObject({ title: 'Vocal lesson with Dana', time: '12:00' });
    expect(next.notes).toBeUndefined();
  });

  it('keeps what the saved row doesn’t carry: a paid gig stays paid', () => {
    const next = savedOverList(listed, { title: 'x', paymentStatus: undefined, currency: undefined, band_name: undefined });
    expect(next).toMatchObject({ paymentStatus: 'paid', currency: 'USD', band_name: 'Personal', eventId: 'g1' });
  });
});
