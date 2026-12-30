import { describe, expect, it } from 'vitest';
import { DRESS_CODES, NO_FOR_BAND, forBandNewRow, forBandRow, forBandRows, forBandSummary, forBandValues, mealWords, onSiteWords, pickSets, setsWords, subForBandRows, usualDressCodes } from '@/lib/forBand';
import { t } from '@/lib/i18n';
import { bandWords, BAND_WORDS } from '@/deputy/forBandWords';
import itDict from '@/lib/i18n/locales/it';
import esDict from '@/lib/i18n/locales/es';
import frDict from '@/lib/i18n/locales/fr';
import deDict from '@/lib/i18n/locales/de';
import ptDict from '@/lib/i18n/locales/pt';

// Review of 2.0, points 5 and 6: what who plays needs to know.
describe('the sets and how long', () => {
  it('says each set, or only the whole when it does not divide', () => {
    expect(setsWords(2, 90, t)).toBe('2 sets · 45 min each');
    expect(setsWords(1, 60, t)).toBe('1 set · 1 h');
    expect(setsWords(3, 100, t)).toBe('3 sets · 1 h 40 min in all');
    expect(setsWords(2, null, t)).toBe('2 sets');
    expect(setsWords(null, 150, t)).toBe('2 h 30 min');
    expect(setsWords(null, 0, t)).toBe('');
  });
  it('writes one length, all the sets together', () => {
    expect(forBandRow({ ...NO_FOR_BAND, sets: 2, minutes: '45' })).toMatchObject({ set_count: 2, performance_minutes: 90 });
    expect(forBandRow({ ...NO_FOR_BAND, minutes: '75' })).toMatchObject({ set_count: null, performance_minutes: 75 });
    expect(forBandRow({ ...NO_FOR_BAND, sets: 3 })).toMatchObject({ set_count: 3, performance_minutes: null });
  });
  it('a gig of 90 minutes stays 90 when its sets are chosen, until the minutes are written', () => {
    const saved = forBandValues({ performanceMinutes: 90 });
    const one = pickSets(saved, 1, saved);
    const two = pickSets(one, 2, saved);
    expect(forBandRow(two)).toMatchObject({ set_count: 2, performance_minutes: 90 });
    expect(pickSets(two, 0, saved)).toEqual(saved);
    expect(forBandRow(pickSets({ ...two, minutes: '60' }, 3, saved))).toMatchObject({ set_count: 3, performance_minutes: 180 });
    // A new gig: the minutes typed are each set's.
    expect(forBandRow(pickSets({ ...NO_FOR_BAND, minutes: '45' }, 2))).toMatchObject({ performance_minutes: 90 });
  });
});

describe('the rest', () => {
  it('nothing written: every column empty, and a new gig never writes the guests', () => {
    expect(Object.values(forBandRow(NO_FOR_BAND)).every((v) => v === null)).toBe(true);
    expect('estimated_guests' in forBandNewRow({ ...NO_FOR_BAND, guests: '80' })).toBe(false);
  });
  it('no meal: no time and no place are kept', () => {
    expect(forBandRow({ ...NO_FOR_BAND, meal: 'no', mealTime: '19:00', mealPlace: 'Kitchen' })).toMatchObject({ meal_included: false, meal_time: null, meal_place: null });
    expect(mealWords(true, '19:00:00', 'Barn kitchen', t)).toBe('7 PM · Barn kitchen');
    expect(mealWords(true, null, '', t)).toBe('Included');
    expect(mealWords(false, null, '', t)).toBe('Not included');
    expect(mealWords(undefined, null, '', t)).toBe('');
  });
  it('what is there comes back as it was written', () => {
    const row = forBandRow({ ...NO_FOR_BAND, onSite: ['lights', 'pa'], onSiteOther: ' Smoke machine, risers ' });
    expect(row.on_site).toEqual(['pa', 'lights', 'Smoke machine, risers']);
    expect(forBandValues({ onSite: row.on_site as string[] })).toMatchObject({ onSite: ['pa', 'lights'], onSiteOther: 'Smoke machine, risers' });
    expect(onSiteWords(row.on_site as string[], t)).toBe('PA and monitors, Lights, Smoke machine, risers');
  });
  it('the page shows only what somebody wrote, the sub the same', () => {
    expect(forBandRows({}, t)).toEqual([]);
    expect(forBandRows({ dressCode: 'suits', guests: 120, setCount: 2, performanceMinutes: 90 }, t).map((r) => `${r.label}: ${r.value}`)).toEqual(['On stage: 2 sets · 45 min each', 'Dress code: Suits', 'Guests: 120']);
    expect(subForBandRows(null, t)).toEqual([]);
    expect(subForBandRows({ meal_included: true, meal_time: '18:30:00', arrival_notes: 'Side door' }, t).map((r) => r.value)).toEqual(['6:30 PM', 'Side door']);
  });
  it('New gig says what it holds, or what it is for', () => {
    expect(forBandSummary(NO_FOR_BAND, t)).toBe('Sets, dress code, meal, parking');
    expect(forBandSummary({ ...NO_FOR_BAND, sets: 2, minutes: '45', dress: 'Suits', meal: 'yes', mealTime: '19:00', arrival: 'Lot', onSite: ['pa'], notes: 'x' }, t)).toBe('2 sets · 45 min each · Suits · Meal at 7 PM · Parking · Already there: 1 · Notes');
  });
});

describe('the four dress codes', () => {
  const gigs = (...words: [string, number][]) => words.flatMap(([dressCode, n]) => Array.from({ length: n }, (_, i) => ({ dressCode, date: `2026-0${i + 1}-01` })));
  it('a new band: the standard four', () => {
    expect(usualDressCodes([])).toEqual([...DRESS_CODES]);
    expect(usualDressCodes(gigs(['Black shirt and jeans', 1]))).toEqual([...DRESS_CODES]);
  });
  it('one written by hand joins them from its second gig; always four', () => {
    expect(usualDressCodes(gigs(['Black shirt and jeans', 2], ['suits', 3]))).toEqual(['Suits', 'Black shirt and jeans', 'All black', 'Smart casual']);
    expect(usualDressCodes(gigs(['A', 2], ['B', 2], ['C', 2], ['D', 2], ['E', 2]))).toHaveLength(4);
  });
});

it("a sub's page says the app's words", () => {
  const dicts = { it: itDict, es: esDict, fr: frDict, de: deDict, pt: ptDict } as Record<string, Record<string, string>>;
  for (const [lang, words] of Object.entries(BAND_WORDS)) for (const [key, word] of Object.entries(words)) expect(dicts[lang][key], `${lang} ${key}`).toBe(word);
  expect(subForBandRows({ set_count: 2, performance_minutes: 90, on_site: ['keyboard'] }, bandWords('it')).map((r) => r.value)).toEqual(['2 set · 45 min ciascuno', 'Tastiera']);
  expect(bandWords('en')('{m} min', { m: 5 })).toBe('5 min');
});

// Walk 12-30, C6: on a sub's page "You play" named their instrument and, under "For the band", the sets.
it('the sets have a name of their own: "You play" is the instrument’s', () => {
  expect(forBandRows({ setCount: 3 }, (s: string, v?: Record<string, unknown>) => s.replace('{count}', String(v?.count)))[0].label).toBe('On stage');
});
