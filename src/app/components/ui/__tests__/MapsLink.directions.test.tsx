/** "Directions" gives the way there, and is what a voice has to say to press it. */
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { loadAllDictionaries } from '@/test/dictionaries';
import { keepsOwnApp } from '@/lib/openLink';
import { MapsLink, mapsUrls } from '../MapsLink';

const PLACE = 'Blackbox Studios, 48 Ingraham St, Brooklyn';

describe('Directions', () => {
  it('every map opens on the way there, in its own app', () => {
    const { apple, google, waze } = mapsUrls(PLACE);
    expect(new URL(apple).searchParams.get('daddr')).toBe(PLACE);
    expect(google).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/);
    expect(new URL(google).searchParams.get('destination')).toBe(PLACE);
    expect(new URL(waze).searchParams.get('navigate')).toBe('yes');
    expect([apple, google, waze].map(keepsOwnApp)).toEqual([true, true, true]);
  });

  it('its name starts with the word on it, in every language', async () => {
    render(<MapsLink query={PLACE}>Blackbox Studios</MapsLink>);
    expect(screen.getByRole('button', { name: `Directions to ${PLACE}` })).toBeTruthy();
    const off = Object.entries(await loadAllDictionaries()).filter(([, d]) => !d['Directions to {place}']?.startsWith(`${d.Directions} `) || !d['Directions to {place}'].includes('{place}'));
    expect(off.map(([l]) => l)).toEqual([]);
  });
});
