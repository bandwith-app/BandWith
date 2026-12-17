/**
 * Song editor redesign (12-15): one way to read a key, a length and a tempo,
 * the same in the song form, the quick add, the onboarding and a suggestion.
 */
import { describe, it, expect } from 'vitest';
import { SONG_KEY_ROOTS, writtenKey, parseDurationText, formatDuration, scaleBpm, cleanBpm } from './songFields';

describe('writtenKey', () => {
  it('keeps the spelling the band wrote, sharps and flats alike', () => {
    expect(writtenKey('Bb')).toBe('Bb');
    expect(writtenKey('A#')).toBe('A#');
    expect(writtenKey('Dm')).toBe('Dm');
    expect(writtenKey('Gb')).toBe('Gb');
    expect(writtenKey('F#m')).toBe('F#m');
  });
  it('reads the usual long forms, never uppercasing the flat or the minor', () => {
    expect(writtenKey('C maj')).toBe('C');
    expect(writtenKey('a minor')).toBe('Am');
    expect(writtenKey('bb')).toBe('Bb');
    expect(writtenKey('E min')).toBe('Em');
    expect(writtenKey('Eb major')).toBe('Eb');
    expect(writtenKey('c#-')).toBe('C#m');
    expect(writtenKey('B♭')).toBe('Bb');
  });
  it('leaves anything that is not a plain major or minor key', () => {
    expect(writtenKey('C7')).toBeNull();
    expect(writtenKey('Dorian')).toBeNull();
    expect(writtenKey('')).toBeNull();
    expect(writtenKey(null)).toBeNull();
    expect(writtenKey('Cb')).toBeNull();
  });
  it('offers the 12 roots with both spellings of the black keys', () => {
    expect(SONG_KEY_ROOTS).toEqual(['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B']);
  });
});

describe('parseDurationText', () => {
  it('reads min:sec typed with a colon, a dot or a comma', () => {
    expect(parseDurationText('3:30')).toBe(210);
    expect(parseDurationText('3.30')).toBe(210);
    expect(parseDurationText('3,05')).toBe(185);
    expect(parseDurationText('12:00')).toBe(720);
    expect(parseDurationText(' 4:5 ')).toBe(245);
  });
  it('reads digits only as min + sec (a phone keypad has no colon)', () => {
    expect(parseDurationText('330')).toBe(210);
    expect(parseDurationText('1205')).toBe(725);
    expect(parseDurationText('4')).toBe(240);
    expect(parseDurationText('12')).toBe(720);
  });
  it('says empty for nothing, and invalid for seconds over 59 or junk', () => {
    expect(parseDurationText('')).toBeUndefined();
    expect(parseDurationText('   ')).toBeUndefined();
    expect(parseDurationText('3:75')).toBeNull();
    expect(parseDurationText('390')).toBeNull();
    expect(parseDurationText('abc')).toBeNull();
    expect(parseDurationText('0:00')).toBeNull();
  });
  it('formats seconds as m:ss', () => {
    expect(formatDuration(210)).toBe('3:30');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(0)).toBe('');
    expect(formatDuration(null)).toBe('');
  });
});

describe('BPM', () => {
  it('halves and doubles within the tempo range', () => {
    expect(scaleBpm('120', 0.5)).toBe('60');
    expect(scaleBpm('120', 2)).toBe('240');
    expect(scaleBpm('150', 2)).toBe('150');
    expect(scaleBpm('', 2)).toBe('');
  });
  it('keeps three digits only', () => {
    expect(cleanBpm('12a0')).toBe('120');
    expect(cleanBpm('1200')).toBe('120');
  });
});
