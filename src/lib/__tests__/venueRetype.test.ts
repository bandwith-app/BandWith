import { describe, it, expect } from 'vitest';
import { keepOffer, retypeVenue } from '../venueRetype';

// Walk 7, F2.
const old = { venue: 'Glenwood Manor', address: '14 Orchard Rd', city: 'Rhinebeck' };
const type = (name: string, now = old) => retypeVenue(now, old, name);

describe('a venue typed over another', () => {
  it('another name empties the address and city, and offers them back', () => {
    expect(type('Riverstone Hall')).toEqual({ venue: 'Riverstone Hall', address: '', city: '' });
    expect(keepOffer(type('Riverstone Hall'), old)).toBe('14 Orchard Rd');
    expect(type('')).toMatchObject({ address: '', city: '' });
    expect(keepOffer(type(''), old)).toBeNull();
  });
  it('a corrected spelling keeps them, also after deleting and typing again', () => {
    expect(type('glenwood  manor')).toMatchObject({ address: '14 Orchard Rd', city: 'Rhinebeck' });
    expect(type('Glenwod Manor')).toMatchObject({ address: '14 Orchard Rd' });
    expect(type('The Glenwood Manor')).toMatchObject({ address: '14 Orchard Rd' });
    expect(type('Glenwood Manor', type('Glen'))).toEqual(old);
    expect(keepOffer(type('Glenwod Manor'), old)).toBeNull();
  });
  it('an address the person wrote is theirs', () => {
    const own = { venue: 'Riverstone Hall', address: '2 River Rd', city: '' };
    expect(type('Riverstone Hall Barn', own)).toEqual({ ...own, venue: 'Riverstone Hall Barn' });
  });
  it('with no venue before, or no address, nothing is touched', () => {
    const bare = { venue: '', address: '14 Orchard Rd', city: 'Rhinebeck' };
    expect(retypeVenue(bare, bare, 'Riverstone Hall')).toEqual({ ...bare, venue: 'Riverstone Hall' });
  });
  it('a city alone is offered by its name', () => {
    const city = { venue: 'Glenwood Manor', address: '', city: 'Rhinebeck' };
    expect(keepOffer(retypeVenue(city, city, 'Riverstone Hall'), city)).toBe('Rhinebeck');
  });
});
