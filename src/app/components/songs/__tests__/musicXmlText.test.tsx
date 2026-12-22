/**
 * A score comes from outside: whatever is written in it is text everywhere,
 * never markup (12-21, CodeQL js/xss-through-dom on musicxml.ts).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 20_000 });
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: null }), useOptionalAuth: () => null }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChordImportSheet } from '@/app/components/rehearsal/ChordImportSheet';
import { ChordChartView } from '@/app/components/ui/ChordChart';
import { LyricsText } from '@/app/components/ui/LyricsViewer';
import { readSongFile } from '@/lib/songImport';

const IMG = '<img src=x onerror=alert(1)>';
const SCRIPT = '<script>alert(2)</script>';
const esc = (s: string) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Written as text (escaped) and as real elements, the page's own namespace included. */
const SCORE = `<?xml version="1.0"?><score-partwise version="4.0">
  <work><work-title>${esc(IMG)}</work-title></work>
  <identification><creator type="composer">${esc(SCRIPT)}</creator></identification>
  <part id="P1"><measure number="1">
    <direction><direction-type><rehearsal>${esc('<b>Hook</b>')}</rehearsal></direction-type></direction>
    <direction><direction-type><words>${esc(IMG)}</words></direction-type></direction>
    <harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>
    <note><lyric><syllabic>single</syllabic><text>${esc(IMG)}</text></lyric></note>
    <note><lyric><syllabic>single</syllabic><text><![CDATA[${SCRIPT}]]></text></lyric></note>
    <note><lyric><text>home<img xmlns="http://www.w3.org/1999/xhtml" src="x" onerror="alert(3)"/><script xmlns="http://www.w3.org/1999/xhtml">alert(4)</script></text></lyric></note>
  </measure></part></score-partwise>`;
const bytes = () => new TextEncoder().encode(SCORE);
const noMarkup = () => {
  expect(document.querySelectorAll('img, script, [onerror]')).toHaveLength(0);
};
afterEach(cleanup);

describe('text inside a MusicXML file', () => {
  it('is read without the browser’s parser, and stays the words it was', async () => {
    const parse = vi.spyOn(DOMParser.prototype, 'parseFromString');
    const song = await readSongFile(bytes(), 'tune.musicxml', { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' } as never);
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
    expect(song.title).toBe(IMG);
    expect(song.artist).toBe(SCRIPT);
    expect(song.lyrics).toContain(IMG);
    expect(song.lyrics).toContain(SCRIPT);
  });

  it('shows as text in the import, the lyrics (song page, reader, Practice, Live) and the chart', async () => {
    const onPick = vi.fn();
    render(<ChordImportSheet open onClose={() => {}} onPick={onPick} title="" initialTab="file" />);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([bytes() as BlobPart], 'tune.musicxml');
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes().buffer });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(document.body.textContent).toContain(IMG));
    noMarkup();
    cleanup();

    const song = await readSongFile(bytes(), 'tune.musicxml', { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' } as never);
    for (const view of ['lyrics', 'chords'] as const) {
      render(<LyricsText lyrics={song.lyrics!} size={20} {...({ view } as object)} />);
      expect(document.body.textContent).toContain('onerror=alert(1)');
      expect(document.body.textContent).toContain('alert(2)');
      noMarkup();
      cleanup();
    }
    render(<ChordChartView chart={song.chart!} size={20} />);
    expect(document.body.textContent).toContain('<b>Hook</b>');
    expect(document.querySelectorAll('b')).toHaveLength(0);
    noMarkup();
  });
});

/**
 * Every screen, print and export: text goes in as text. The two places that
 * write HTML hold only the app's own drawings and colors.
 */
describe('HTML written by the app', () => {
  const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.{ts,tsx}', '!/src/test/**'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  const OWN = ['/src/app/components/ui/chart.tsx', '/src/app/components/icons/glyphs.ts'];

  it('nothing else puts a string in the page as HTML, or parses one', () => {
    // Comments included: taking them out would also take out code after a "/*" in a string (accept="image/*").
    const re = /\.innerHTML\s*(\?\?|\|\||&&|\+)?=(?!=)|\.outerHTML\s*(\?\?|\|\||&&|\+)?=(?!=)|\[['"](inner|outer)HTML['"]\]|insertAdjacentHTML|dangerouslySetInnerHTML|document\.write|srcdoc|createContextualFragment|\bsetHTML(Unsafe)?\(|\bDOMParser\b/i;
    const found = Object.entries(SOURCES).filter(([f, s]) => !OWN.includes(f) && re.test(s));
    expect(Object.keys(SOURCES).length).toBeGreaterThan(300);
    expect(found.map(([f]) => f)).toEqual([]);
  });
});
