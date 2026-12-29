import { beforeEach, describe, expect, it } from 'vitest';
import { forgetLeftBehind } from '../leftBehind';
import { rememberPickedPlace } from '../services/location';
import { docLanguageFor, knownDocLanguage, rememberDocLanguage } from '../i18n/docLanguage';

// Dec 28: what the device kept with no account's name on it, and said something about somebody.
beforeEach(() => localStorage.clear());

describe('what an account leaves on the device, outside its own copies', () => {
  it('the place picked last, the clients’ languages and the amounts of a paid gig go', () => {
    rememberPickedPlace({ name: 'Harbor Hall', latitude: 41.5, longitude: -73.9 } as never);
    rememberDocLanguage('emma@example.com', 'es');
    localStorage.setItem('bw-paid-price:gig-1', '500/800');
    expect(localStorage.getItem('bw.places.lastPick')).not.toBeNull();
    forgetLeftBehind();
    expect(localStorage.length).toBe(0);
    expect(knownDocLanguage('emma@example.com')).toBeNull();
    expect(docLanguageFor('emma@example.com')).toBe('en');
  });

  it('the device’s own choices stay', () => {
    localStorage.setItem('bw-song-guitar', 'on');
    localStorage.setItem('bw.analytics.consent', 'denied');
    forgetLeftBehind();
    expect(localStorage.length).toBe(2);
  });
});
