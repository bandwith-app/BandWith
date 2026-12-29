import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { calc, search, remember } = vi.hoisted(() => ({ calc: vi.fn(), search: vi.fn(async (): Promise<unknown[]> => []), remember: vi.fn() }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: calc, searchVenues: search, getGooglePlaceDetails: vi.fn(), rememberPickedPlace: remember, venueFields: (p: { name: string }) => ({ location: p.name }) }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: {} }));
import { TravelLine } from '@/app/components/travel/Travel';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { setDistanceUnit } from '@/lib/units';
import { setTravelStart, travelStart } from '@/lib/travel';

beforeEach(() => {
  localStorage.clear();
  setDeviceAccount('me');
  setDistanceUnit('km');
  calc.mockReset().mockResolvedValue({ distanceKm: 38, durationMinutes: 45, provider: 'google' });
});
afterEach(cleanup);

describe('how far, beside "Are you in?"', () => {
  it('asks where you start from, then says it; the row under it does not open', async () => {
    const row = vi.fn();
    render(<div onClick={row}><TravelLine to="Harbor Hall, Beacon" /></div>);
    expect(calc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'How far is it?' }));
    fireEvent.change(await screen.findByLabelText('Address'), { target: { value: '118 Kent Ave, Brooklyn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('45 min by car · 38 km')).toBeTruthy();
    expect(travelStart('me')).toEqual({ label: '118 Kent Ave, Brooklyn' });
    expect(row).not.toHaveBeenCalled();
  });
  // Dec 28: it went into the place picked last, which goes to Google with the next searches.
  it('an address picked from the list is not kept as the place picked last', async () => {
    search.mockResolvedValue([{ name: '118 Kent Ave', fullAddress: '118 Kent Ave, Brooklyn', latitude: 40.72, longitude: -73.96 }]);
    render(<TravelLine to="Harbor Hall, Beacon" />);
    fireEvent.click(screen.getByRole('button', { name: 'How far is it?' }));
    fireEvent.change(await screen.findByLabelText('Address'), { target: { value: '118 Kent' } });
    fireEvent.click(await screen.findByRole('option'));
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(travelStart('me')).toMatchObject({ label: '118 Kent Ave, Brooklyn', lat: 40.72 });
    expect(remember).not.toHaveBeenCalled();
    search.mockResolvedValue([]);
  });
  it('nothing where the place is not known, or nobody is signed in', () => {
    const { rerender } = render(<TravelLine to="" />);
    expect(screen.queryByTestId('travel-line')).toBeNull();
    setDeviceAccount(null);
    rerender(<TravelLine to="Harbor Hall, Beacon" />);
    expect(screen.queryByTestId('travel-line')).toBeNull();
  });
  it('with no answer there is no line, and on a row that has the facts only the question', async () => {
    setTravelStart({ label: 'Brooklyn' }, 'me');
    calc.mockResolvedValue(null);
    const { rerender } = render(<TravelLine to="Harbor Hall, Beacon" />);
    await waitFor(() => expect(calc).toHaveBeenCalled());
    expect(screen.queryByTestId('travel-line')).toBeNull();
    calc.mockResolvedValue({ distanceKm: 38, durationMinutes: 45, provider: 'google' });
    rerender(<TravelLine to="Dock Hall, Beacon" askOnly />);
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('travel-line')).toBeNull();
  });
});
