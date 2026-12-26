import { describe, expect, it } from 'vitest';
import { tabOwnsSecondPage } from '../secondPage';
import app from '@/app/AuthenticatedApp.tsx?raw';

describe('the second page on two panes', () => {
  it('is the tab’s own only while nothing else is open on the first', () => {
    expect(tabOwnsSecondPage({ twoPane: true, hubOpen: false, card: null })).toBe(true);
    expect(tabOwnsSecondPage({ twoPane: true, hubOpen: false, card: 'quotes' })).toBe(false);
    expect(tabOwnsSecondPage({ twoPane: true, hubOpen: false, card: 'finance' })).toBe(false);
    expect(tabOwnsSecondPage({ twoPane: true, hubOpen: true, card: null })).toBe(false);
    expect(tabOwnsSecondPage({ twoPane: false, hubOpen: false, card: null })).toBe(false);
  });

  it('beside Quotes says what to tap', () => {
    expect(app).toMatch(/expandedCard === 'quotes' \? t\('Tap a quote to open it here\.'\)/);
    expect(app.match(/tabOwnsSecondPage\(/g)).toHaveLength(1);
  });
});
