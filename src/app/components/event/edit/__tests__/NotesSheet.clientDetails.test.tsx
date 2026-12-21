/**
 * Dec 20 feedback, block 4 (E4), case 81: guests, length, dress code and the
 * client's phone and email are shown on the gig page after it is created,
 * but nothing could correct them. They are all in "Client & notes", with
 * Edit, and saved with the rest of the card. Made-up band (New York).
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
import { notesCardPatch, changedPatch, eventDataPatch } from '@/lib/eventOverviewEdit';

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '21:00', timeSet: true, endTime: '23:30', location: 'Aurora Rooftop', price: '1800', members: [], color: '',
  clientName: 'Aurora Events', notes: 'Parking in the back.',
  guests: 150, performanceMinutes: 150, dressCode: 'All black', clientPhone: '917 555 0134', clientEmail: 'events@aurora.example',
} as any;

const api = () => ({ saveFields: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() });
const open = (event = gig) => {
  const a = api();
  render(<OverviewEditSheets card="notes" onClose={() => {}} event={event} kind="gig" api={a as any} lineup={[]} tasks={[]} currentUserId="u1" />);
  return a;
};
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;

describe('81: Client & notes edits guests, length, dress code and the client’s phone and email', () => {
  it('shows what the gig has', () => {
    open();
    expect(field('Guests').value).toBe('150');
    expect(field('Length').value).toBe('150');
    expect(screen.getByText(/2 h 30/)).toBeTruthy();
    expect(field('Dress code').value).toBe('All black');
    expect(field('Client phone').value).toBe('917 555 0134');
    expect(field('Client email').value).toBe('events@aurora.example');
  });

  it('a corrected guest count, length and dress code are saved', () => {
    const a = open();
    fireEvent.change(field('Guests'), { target: { value: '160' } });
    fireEvent.change(field('Length'), { target: { value: '120' } });
    fireEvent.change(field('Dress code'), { target: { value: 'Black tie' } });
    fireEvent.change(field('Client phone'), { target: { value: '917 555 0199' } });
    fireEvent.click(save());
    expect(a.saveFields).toHaveBeenCalledTimes(1);
    const patch = (a.saveFields.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    // Only the columns that were edited (review M1).
    expect(patch).toEqual({
      estimated_guests: 160,
      performance_minutes: 120,
      dress_code: 'Black tie',
      client_phone: '917 555 0199',
    });
  });

  it('review M1: only the edited column is written (guests 0 stays 0, other columns untouched)', () => {
    const a = open({ ...gig, guests: 0 });
    fireEvent.change(field('Client / promoter'), { target: { value: 'Aurora Events NYC' } });
    fireEvent.click(save());
    const patch = (a.saveFields.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(patch).toEqual({ client_name: 'Aurora Events NYC' });
  });

  it('nothing changed: nothing to save', () => {
    open();
    expect(save().disabled).toBe(true);
  });
});

describe('81: the card’s patch', () => {
  it('empty fields clear the columns; the length left empty follows the times again', () => {
    const p = notesCardPatch('gig', { clientName: '', notes: '', guests: '', minutes: '', dressCode: ' ', clientPhone: '', clientEmail: '' });
    expect(p).toMatchObject({ estimated_guests: null, performance_minutes: null, dress_code: null, client_phone: null, client_email: null });
  });
  it('a rehearsal keeps only its notes', () => {
    expect(notesCardPatch('rehearsal', { clientName: 'x', notes: 'n', guests: '9', minutes: '60', dressCode: 'x', clientPhone: 'x', clientEmail: 'x' })).toEqual({ notes: 'n' });
  });
  it('compares with what is saved and updates the page at once', () => {
    const same = notesCardPatch('gig', { clientName: 'Aurora Events', notes: 'Parking in the back.', guests: '150', minutes: '150', dressCode: 'All black', clientPhone: '917 555 0134', clientEmail: 'events@aurora.example' });
    expect(changedPatch(gig, same)).toBeNull();
    const next = notesCardPatch('gig', { clientName: 'Aurora Events', notes: 'Parking in the back.', guests: '200', minutes: '150', dressCode: 'All black', clientPhone: '917 555 0134', clientEmail: 'events@aurora.example' });
    expect(changedPatch(gig, next)).not.toBeNull();
    expect(eventDataPatch({ estimated_guests: 200, performance_minutes: 90, dress_code: 'Suits', client_phone: '1', client_email: 'a@b.c' }, gig)).toMatchObject({
      guests: 200, performanceMinutes: 90, dressCode: 'Suits', clientPhone: '1', clientEmail: 'a@b.c',
    });
  });
});
