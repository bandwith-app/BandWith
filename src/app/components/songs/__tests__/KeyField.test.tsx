/**
 * UX review 12-15: one key picker for the onboarding and the song form. A key
 * saved in another spelling shows as its picker entry; anything else stays.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { KeyField, canonicalKey, SONG_KEYS } from '../KeyField';

afterEach(cleanup);

describe('canonicalKey', () => {
  it('reads the usual spellings', () => {
    expect(canonicalKey('C maj')).toBe('C');
    expect(canonicalKey('A min')).toBe('Am');
    expect(canonicalKey('a minor')).toBe('Am');
    expect(canonicalKey('D#')).toBe('Eb');
    expect(canonicalKey('Bb')).toBe('Bb');
    expect(canonicalKey('Dbm')).toBe('C#m');
  });
  it('leaves what is not a plain key', () => {
    expect(canonicalKey('C7')).toBeNull();
    expect(canonicalKey('Dorian')).toBeNull();
    expect(canonicalKey('')).toBeNull();
  });
  it('offers the 24 keys', () => {
    expect(SONG_KEYS).toHaveLength(24);
    expect(SONG_KEYS).toEqual(expect.arrayContaining(['Bb', 'Eb', 'F#', 'Ab', 'Db', 'F#m', 'C#m', 'Bbm']));
  });
});

describe('KeyField', () => {
  it('with no key yet, says "Key" once: in the label, or in the field when there is no label', () => {
    const { rerender } = render(<KeyField label="Key" value="" onChange={() => {}} />);
    const empty = () => (screen.getByLabelText('Key') as HTMLSelectElement).options[0].text;
    expect(empty()).toBe('–');
    rerender(<KeyField label="Key" value="" onChange={() => {}} hideLabel />);
    expect(empty()).toBe('Key');
  });
  it('shows a stored "C maj" as C major and keeps an unusual key as it is', () => {
    const { rerender } = render(<KeyField label="Key" value="C maj" onChange={() => {}} />);
    expect((screen.getByLabelText('Key') as HTMLSelectElement).value).toBe('C');
    rerender(<KeyField label="Key" value="C7" onChange={() => {}} />);
    expect((screen.getByLabelText('Key') as HTMLSelectElement).value).toBe('C7');
  });
  it('picks a key', () => {
    const onChange = vi.fn();
    render(<KeyField label="Key" value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'Eb' } });
    expect(onChange).toHaveBeenCalledWith('Eb');
  });
});
