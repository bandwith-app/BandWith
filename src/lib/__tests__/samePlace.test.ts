import { describe, it, expect } from 'vitest';
import { samePlace } from '../samePlace';

describe('samePlace: the same place written a bit differently', () => {
  it.each([
    ['glenwood manor', 'Glenwood Manor', ''],
    ['The Glenwood Manor', 'Glenwood Manor', ''],
    ['Glenwod Manor', 'Glenwood Manor', ''],
    ['Glenwood  Manor.', 'Glenwood Manor', ''],
    ['Café Lumière', 'Cafe Lumiere', ''],
    ['Glenwood Manor, Rhinebeck', 'Glenwood Manor', '12 River Rd Rhinebeck'],
    ['Liberty Hall', 'Liberty Hall, Albany', ''],
    ['Pier17 Loft', 'Pier 17 Loft', ''],
  ])('%s is %s', (typed, known, details) => expect(samePlace(typed, known, details)).toBe(true));

  it.each([
    ['Boston Garden Hall', 'Liberty Hall', 'New York'],
    ['Pier 40', 'Pier 17', ''],
    ['Studio B', 'Studio A', ''],
    ['Liberty Hall, Newark', 'Liberty Hall', 'Main St Albany'],
    ['Liberty', 'Liberty Hall', ''],
    ['', 'Liberty Hall', ''],
  ])('%s is not %s', (typed, known, details) => expect(samePlace(typed, known, details)).toBe(false));
});
