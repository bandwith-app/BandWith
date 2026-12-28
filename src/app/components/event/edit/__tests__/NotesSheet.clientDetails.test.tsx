/**
 * Dec 20 feedback, block 4 (E4), case 81: guests, length, dress code and the
 * client's phone and email are shown on the gig page after it is created,
 * and corrected there. Review of 2.0, point 6: what the band needs is in
 * "For the band", the client in "Client". Made-up band (New York).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';
import { notesCardPatch, eventDataPatch, type EditCard } from '@/lib/eventOverviewEdit';

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '21:00', timeSet: true, endTime: '23:30', location: 'Aurora Rooftop', price: '1800', members: [], color: '',
  clientName: 'Aurora Events', notes: 'Parking in the back.',
  guests: 150, setCount: 2, performanceMinutes: 150, dressCode: 'All black', clientPhone: '917 555 0134', clientEmail: 'events@aurora.example',
} as any;

const api = () => ({ saveFields: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() });
const open = (card: EditCard, event = gig, allEvents: any[] = []) => {
  const a = api();
  render(<OverviewEditSheets card={card} onClose={() => {}} event={event} kind="gig" api={a as any} lineup={[]} allEvents={allEvents} currentUserId="u1" />);
  return a;
};
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;
const chip = (name: string) => screen.getByRole('button', { name });
const saved = (a: ReturnType<typeof api>) => (a.saveFields.mock.calls[0] as unknown as [Record<string, unknown>])[0];

describe('For the band, on the gig page', () => {
  it('shows what the gig has', () => {
    open('band');
    expect(chip('2 sets').getAttribute('aria-pressed')).toBe('true');
    expect(field('Minutes for each set').value).toBe('75');
    expect(screen.getByText('2 h 30 min in all')).toBeTruthy();
    expect(chip('All black').getAttribute('aria-pressed')).toBe('true');
    expect(field('Guests').value).toBe('150');
    expect(field('Notes for the band').value).toBe('Parking in the back.');
    expect(screen.queryByLabelText('Client phone')).toBeNull();
    expect(save().disabled).toBe(true);
  });

  it('only the columns touched are written', () => {
    const a = open('band');
    fireEvent.change(field('Guests'), { target: { value: '160' } });
    fireEvent.change(field('Minutes for each set'), { target: { value: '60' } });
    fireEvent.change(field('Dress code, in your words'), { target: { value: 'Black tie' } });
    fireEvent.click(chip('Included'));
    fireEvent.change(field('Where'), { target: { value: 'Staff room' } });
    fireEvent.click(chip('Drum kit'));
    fireEvent.click(save());
    expect(saved(a)).toEqual({ estimated_guests: 160, performance_minutes: 120, dress_code: 'Black tie', meal_included: true, meal_place: 'Staff room', on_site: ['drums'] });
  });

  it('review M1: 0 guests, 0 minutes and a length that does not divide stay as they are stored', () => {
    const a = open('band', { ...gig, guests: 0, setCount: 3, performanceMinutes: 100 });
    fireEvent.change(field('Parking and entrance'), { target: { value: 'Side door' } });
    fireEvent.click(save());
    expect(saved(a)).toEqual({ arrival_notes: 'Side door' });
  });

  it('a length saved with no sets stays the whole length when they are chosen', () => {
    const a = open('band', { ...gig, setCount: undefined, performanceMinutes: 90 });
    fireEvent.click(chip('2 sets'));
    expect(field('Minutes for each set').value).toBe('45');
    fireEvent.click(save());
    expect(saved(a)).toEqual({ set_count: 2 });
  });

  it("the band's own dress code is one of the four after two gigs", () => {
    open('band', gig, [{ band_id: 'b1', dressCode: 'White shirts' }, { band_id: 'b1', dressCode: 'White shirts' }, { band_id: 'b2', dressCode: 'Capes' }, { band_id: 'b2', dressCode: 'Capes' }]);
    expect(chip('White shirts')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Capes' })).toBeNull();
  });
});

describe('Client, on the gig page', () => {
  it('has the client only, and says who sees it', () => {
    const a = open('notes');
    expect(field('Client phone').value).toBe('917 555 0134');
    expect(field('Client email').value).toBe('events@aurora.example');
    expect(screen.queryByLabelText('Dress code')).toBeNull();
    expect(screen.queryByLabelText('Notes for the band')).toBeNull();
    expect(screen.getByText('Only admins see this.')).toBeTruthy();
    expect(save().disabled).toBe(true);
    fireEvent.change(field('Client / promoter'), { target: { value: 'Aurora Events NYC' } });
    fireEvent.click(save());
    expect(saved(a)).toEqual({ client_name: 'Aurora Events NYC' });
  });
});

describe('the cards’ patches', () => {
  const v = { clientName: ' ', clientPhone: '', clientEmail: 'x@y.z', notes: 'n' };
  it('empty fields clear the columns; a rehearsal keeps only its notes', () => {
    expect(notesCardPatch('gig', v)).toEqual({ client_name: null, client_phone: null, client_email: 'x@y.z' });
    expect(notesCardPatch('rehearsal', v)).toEqual({ notes: 'n' });
  });
  it('a save is on the page at once', () => {
    expect(eventDataPatch({ estimated_guests: 200, performance_minutes: 90, dress_code: 'Suits', client_phone: '1', client_email: 'a@b.c', set_count: 2, meal_included: false, meal_time: null, meal_place: null, arrival_notes: 'Side door', on_site: ['pa'] }, gig)).toEqual({
      guests: 200, performanceMinutes: 90, dressCode: 'Suits', clientPhone: '1', clientEmail: 'a@b.c', setCount: 2, mealIncluded: false, mealTime: undefined, mealPlace: undefined, arrivalNotes: 'Side door', onSite: ['pa'],
    });
  });
});
