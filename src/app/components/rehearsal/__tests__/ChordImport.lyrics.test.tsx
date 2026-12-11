import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// Partner, 12-11: "saving lyrics from Import chords and lyrics doesn't seem to
// work". They were saved, but step 1 looked the same after the import, and
// closing the sheet dropped pasted lyrics without a word.
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChordImportSheet } from '../ChordImportSheet';
import { IrealImportField } from '../IrealImportField';

afterEach(cleanup);
const field = (lyrics: string, onRemove = vi.fn()) => (
  <IrealImportField chart={null} onChange={() => {}} onImport={() => {}} title="Harlem Nocturne" lyrics={lyrics} onRemoveLyrics={onRemove} savedBy="Saved when you add the song" />
);

describe('imported lyrics in the song form', () => {
  it('step 1 shows them: first line, how many lines, when they are saved', () => {
    const onRemove = vi.fn();
    const { rerender } = render(field(''));
    expect(screen.queryByRole('group', { name: 'Lyrics' })).toBeNull();
    rerender(field('Verse 1\nDeep in the night\nUnder the Harlem light', onRemove));
    const card = screen.getByRole('group', { name: 'Lyrics' });
    expect(card.textContent).toContain('Deep in the night');
    expect(card.textContent).toContain('2 lines');
    expect(card.textContent).toContain('Saved when you add the song');
    // As the import stores them: the card shows the words, not "# Verse" or the chords.
    rerender(field('# Verse\n[Am]First line [G]of the song\nAm  G  C\nSecond line\n\n# Chorus\nSing it again', onRemove));
    expect(card.textContent).toContain('First line of the song');
    expect(card.textContent).not.toMatch(/#|Verse/);
    expect(card.textContent).toContain('3 lines');
    fireEvent.click(screen.getByRole('button', { name: 'Remove lyrics' }));
    expect(onRemove).toHaveBeenCalled();
  });

  const sheet = (onPick = vi.fn(), onClose = vi.fn()) => {
    render(<ChordImportSheet open onClose={onClose} onPick={onPick} title="" initialTab="lyrics" />);
    return { onPick, onClose, paste: () => fireEvent.change(screen.getByRole('textbox', { name: 'Lyrics' }), { target: { value: 'Deep in the night' } }) };
  };
  const closeIt = () => fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);

  it('closing with pasted lyrics asks first; Use these lyrics brings them in', () => {
    const s = sheet();
    s.paste();
    closeIt();
    expect(s.onClose).not.toHaveBeenCalled();
    expect(screen.getByText('These lyrics are not in the song yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use these lyrics' }));
    expect(s.onPick).toHaveBeenCalledWith(expect.objectContaining({ lyrics: expect.stringContaining('Deep in the night') }));
    expect(s.onClose).toHaveBeenCalled();
  });

  it('Close without them really closes; with nothing pasted there is no question', () => {
    const s = sheet();
    s.paste();
    closeIt();
    fireEvent.click(screen.getByRole('button', { name: 'Close without them' }));
    expect(s.onPick).not.toHaveBeenCalled();
    expect(s.onClose).toHaveBeenCalledTimes(1);
    closeIt();
    expect(s.onClose).toHaveBeenCalledTimes(2);
  });

  it('what came in scrolls into sight once the sheet has gone', async () => {
    const seen: Element[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () { seen.push(this); };
    try {
      const Form = () => {
        const [lyrics, setLyrics] = React.useState('');
        return <IrealImportField chart={null} onChange={() => {}} onImport={(s) => setLyrics(s.lyrics ?? '')} title="" lyrics={lyrics} onRemoveLyrics={() => {}} />;
      };
      render(<Form />);
      fireEvent.click(screen.getByRole('button', { name: 'Import chords and lyrics' }));
      fireEvent.click(await screen.findByRole('tab', { name: 'Lyrics' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Lyrics' }), { target: { value: 'Deep in the night' } });
      fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
      fireEvent.click(screen.getByRole('button', { name: 'Use these lyrics' }));
      await waitFor(() => expect(seen.some((e) => e.getAttribute('aria-label') === 'Lyrics' && /Deep in the night/.test(e.textContent ?? ''))).toBe(true));
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });
});
