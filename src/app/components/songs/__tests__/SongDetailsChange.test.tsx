// A suggested key reads as everywhere in the app, on the page and in the note that is sent.
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { detailsLines, SongDetailsChange } from '../SongDetailsChange';

afterEach(cleanup);

it('draws the flat, and writes it in the note', () => {
  render(<SongDetailsChange song={{ key: 'Bb' }} proposed={{ key: 'F#m' }} />);
  const row = screen.getByRole('list');
  expect(row).toHaveTextContent('B♭');
  expect(row).toHaveTextContent('F♯m');
  expect(row.querySelectorAll('[data-acc-glyph]')).toHaveLength(2);
  const t = ((s: string, v?: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? '')) as never;
  expect(detailsLines(t, { key: 'Bb' }, { key: 'F#m' })).toBe('Key: B♭ to F♯m');
  expect(detailsLines(t, {}, { key: 'C' })).toBe('Key: – to C');
});
