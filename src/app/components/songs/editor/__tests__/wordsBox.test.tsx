// Lyrics & chords, written on one page (block 4): the text box, the tools over the keys, the chord keys.
// The chords' places are lib/songPage/words' (wordsFollow.test.ts); here, what the box does with each event.
import React from 'react';
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { setLocalePref } from '@/lib/i18n';
import { useChordPlacer } from '../../ChordEditor';
import { useWordsBox } from '../useWordsBox';
import { SectionChords, WordsBar } from '../WordsTools';

const SONG = '# Verse 1\n[C]Ferry lights [G]across the [D]water\n\n# Chorus\n[Am]Hold the [F]rail\n\n# Verse 2\nSalt and silver shore';
let now = '';
let changes: { text: string; typing: boolean }[] = [];

const Page: React.FC<{ start: string; chart?: SongChart | null }> = ({ start, chart = null }) => {
  const [text, setText] = React.useState(start);
  now = text;
  const onChange = (next: string, typing = false) => {
    changes.push({ text: next, typing });
    setText(next);
  };
  const placer = useChordPlacer({ text, onChange, songKey: 'C', chart, hint: false, voices: false });
  const words = useWordsBox({ text, onChange, placer, chart, shown: true, onUndo: () => setText(start) });
  return (
    <>
      {words.box}
      <div data-testid="foot">{words.signing && words.sign ? <WordsBar words={words} onSigns={words.toggleSigns} onNames={() => {}} /> : words.head ? <SectionChords words={words} /> : (placer.picker ?? <WordsBar words={words} onSigns={words.toggleSigns} onNames={() => {}} />)}</div>
      {words.signing && words.sign && <p>Signs on {words.sign.name}</p>}
      <button onClick={() => setText(start)}>back to the start</button>
    </>
  );
};
const open = (start = SONG, chart?: SongChart) => {
  changes = [];
  render(<Page start={start} chart={chart} />);
  const box = screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
  act(() => box.focus());
  return box;
};
/** The words as they are read: the signs that aren't shown take no room. */
const seen = (s: string) => s.replace(/\u2064/g, '\n').replace(/[\u2060-\u2063]/g, '');
/** What a keyboard does: these letters out, those in, the caret after them. */
const put = (box: HTMLTextAreaElement, out: string, by: string, isComposing = false) => {
  const at = out ? box.value.indexOf(out) : box.selectionStart;
  if (at < 0) throw new Error(`no "${out}"`);
  const next = box.value.slice(0, at) + by + box.value.slice(at + out.length);
  const e = createEvent.input(box, { target: { value: next }, isComposing });
  // The caret is where the letters end, before the page hears of it.
  Object.defineProperty(e, 'isComposing', { value: isComposing });
  box.setSelectionRange(at + by.length, at + by.length);
  fireEvent(box, e);
};
const select = (box: HTMLTextAreaElement, what: string) => {
  const at = box.value.indexOf(what);
  act(() => box.setSelectionRange(at, at + what.length));
  fireEvent.select(box);
};
const caret = (box: HTMLTextAreaElement, after: string) => {
  const at = box.value.indexOf(after) + after.length;
  act(() => box.setSelectionRange(at, at));
  fireEvent.select(box);
};
const clip = (box: HTMLTextAreaElement, kind: 'cut' | 'copy' | 'paste', text = '') => {
  let data = text;
  const clipboardData = { getData: () => data, setData: (_: string, v: string) => (data = v) };
  fireEvent[kind](box, { clipboardData });
  return data;
};
const foot = () => within(screen.getByTestId('foot'));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('section names (walk 8 B13)', () => {
  afterEach(() => act(() => setLocalePref('en')));
  it('read as on every other screen, and the words saved stay as written', async () => {
    await act(() => setLocalePref('it'));
    changes = [];
    render(<Page start={SONG} />);
    const drawn = document.querySelector('.bw-words-drawn')!;
    await vi.waitFor(() => expect([...drawn.querySelectorAll('[data-as]')].map((e) => e.getAttribute('data-as'))).toEqual(['Strofa 1', 'Ritornello', 'Strofa 2']));
    expect(drawn.textContent).toContain('Chorus');
    expect(now).toBe(SONG);
    expect(changes).toEqual([]);
  });
  it('the line being written shows what is written', async () => {
    await act(() => setLocalePref('it'));
    changes = [];
    render(<Page start={SONG} />);
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    act(() => box.focus());
    caret(box, 'Chor');
    const as = [...document.querySelectorAll('.bw-words-drawn [data-as]')].map((e) => e.getAttribute('data-as'));
    expect(as).not.toContain('Ritornello');
    expect(as).toContain('Strofa 2');
  });
});

describe('the text box', () => {
  it('shows the words alone; opened, focused and left, nothing changes', () => {
    const box = open(`${SONG}\r\n{bv}Ooh ooh{/bv}  `);
    expect(seen(box.value)).toBe('Verse 1\nFerry lights across the water\n\nChorus\nHold the rail\n\nVerse 2\nSalt and silver shore\nOoh ooh  ');
    expect(box.value).not.toContain('#');
    act(() => box.blur());
    expect(changes).toEqual([]);
  });

  it('letters, an autocorrected word, a dictated line: each chord stays on its word', () => {
    const box = open();
    put(box, 'Ferry lights', 'Ferry lightss');
    put(box, 'lightss', 'lights');
    expect(now).toBe(SONG);
    put(box, 'across', 'along');
    put(box, 'Hold the rail', 'Hold on to the rail');
    expect(now).toBe(SONG.replace('across', 'along').replace('Hold the', 'Hold on to the'));
    expect(changes.every((c) => c.typing)).toBe(true);
  });

  it('a chord typed in brackets goes up on its word, also from a keyboard that composes', () => {
    const box = open();
    caret(box, 'Salt and ');
    put(box, '', '[Em]', true);
    expect(box.value).toContain('Salt and [Em]silver');
    fireEvent.compositionEnd(box);
    expect(box.value).toContain('Salt and silver');
    expect(now).toContain('Salt and [Em]silver');
    expect(box.selectionStart).toBe(box.value.indexOf('silver'));
  });

  it('a deleted word says what went with it; the next word typed there takes it back', () => {
    const box = open();
    put(box, 'across', '');
    expect(screen.getByText('G went with its word. Undo brings it back.')).toBeInTheDocument();
    put(box, 'lights ', 'lights ');
    caret(box, 'lights ');
    put(box, '', 'over');
    expect(now).toBe(SONG.replace('across', 'over'));
    expect(screen.queryByText(/went with/)).toBeNull();
  });

  it('cut here, pasted there: the words arrive with their chords, and nothing is called lost', () => {
    const box = open();
    select(box, 'Hold the rail');
    expect(clip(box, 'cut')).toBe('Hold the rail');
    expect(screen.queryByText(/went with/)).toBeNull();
    caret(box, 'silver shore');
    clip(box, 'paste', '\n');
    clip(box, 'paste', 'Hold the rail');
    expect(now).toBe('# Verse 1\n[C]Ferry lights [G]across the [D]water\n\n# Chorus\n\n\n# Verse 2\nSalt and silver shore\n[Am]Hold the [F]rail');
  });

  it('lines pasted with chords over the words become the song’s format, and leave the others alone', () => {
    const box = open();
    caret(box, 'Verse 2\n');
    clip(box, 'paste', '[Bridge]\r\nC          G\r\nPaper lamps on the pier\r\n');
    expect(now).toBe(SONG.replace('Salt and', '# Bridge\n[C]Paper lamps [G]on the pier\nSalt and'));
  });

  it('the phone’s own Undo (a shake) is the editor’s: words and chords come back together', () => {
    const box = open();
    put(box, 'Ferry lights across', '');
    const e = new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true });
    act(() => void box.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    expect(now).toBe(SONG);
  });

  it('a section’s name is written as a name: typed with its sign, renamed, and Backspace at its start makes it words', () => {
    const box = open();
    put(box, 'Chorus', 'Refrain');
    expect(now).toBe(SONG.replace('Chorus', 'Refrain'));
    // The caret put right at the start of its line goes on the name.
    act(() => box.setSelectionRange(box.value.indexOf('\n', box.value.indexOf('water')) + 1, box.value.indexOf('\n', box.value.indexOf('water')) + 1));
    fireEvent.select(box);
    expect(box.value.slice(box.selectionStart)).toMatch(/^Refrain/);
    // Backspace.
    const at = box.selectionStart;
    const cut = createEvent.input(box, { target: { value: box.value.slice(0, at - 1) + box.value.slice(at) } });
    box.setSelectionRange(at - 1, at - 1);
    fireEvent(box, cut);
    expect(now).toBe(SONG.replace('# Chorus', 'Refrain'));
    expect(box.value.slice(box.selectionStart)).toMatch(/^Refrain/);
    // The sign typed again, letter by letter.
    put(box, '', '#');
    expect(box.value).toContain('#Refrain');
    put(box, '', ' ');
    expect(now).toBe(SONG.replace('Chorus', 'Refrain'));
    expect(box.value).not.toContain('#');
    expect(box.value.slice(box.selectionStart)).toMatch(/^Refrain/);
  });

  it('copied, a name keeps its sign for wherever it goes', () => {
    const box = open();
    act(() => box.setSelectionRange(0, box.value.indexOf('Ferry') + 5));
    fireEvent.select(box);
    expect(clip(box, 'copy')).toBe('# Verse 1\nFerry');
  });

  it('text changed from outside (Undo) is what is written on from', () => {
    const box = open();
    put(box, 'Ferry', 'Harbor');
    fireEvent.click(screen.getByText('back to the start'));
    put(box, 'water', 'river');
    expect(now).toBe(SONG.replace('water', 'river'));
  });
});

describe('the tools over the keys', () => {
  it('Mark takes the line, a voice goes on it and off again', () => {
    const box = open();
    caret(box, 'Ferry');
    fireEvent.click(foot().getByRole('button', { name: 'Mark' }));
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe('Ferry lights across the water');
    fireEvent.click(foot().getByRole('button', { name: 'Backing' }));
    expect(now).toBe(SONG.replace('[C]Ferry lights [G]across the [D]water', '{bv}[C]Ferry lights [G]across the [D]water{/bv}'));
    expect(foot().getByRole('button', { name: 'Backing' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(foot().getByRole('button', { name: 'Backing' }));
    expect(now).toBe(SONG);
  });

  it('from a section’s name, Mark takes the whole section', () => {
    changes = [];
    render(<Page start={SONG} />);
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    act(() => box.focus());
    caret(box, 'Chor');
    fireEvent.click(foot().getByRole('button', { name: 'Mark' }));
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe('Hold the rail');
  });

  it('a section is added where the caret is; the caret goes under its name', () => {
    const box = open();
    caret(box, 'Verse 2\nSal');
    fireEvent.click(foot().getByRole('button', { name: 'Bridge' }));
    expect(now).toBe(SONG.replace('Salt', '\n# Bridge\nSalt'));
    expect(box.value.slice(box.selectionStart)).toBe('Salt and silver shore');
  });
});

describe('placing chords', () => {
  it('Chord picks the word at the caret; Done goes back to it', () => {
    const box = open();
    caret(box, 'Salt and sil');
    fireEvent.click(foot().getByRole('button', { name: 'Chord' }));
    expect(box).toHaveAttribute('readonly');
    expect(foot().getByText('Chord on “silver”')).toBeInTheDocument();
    fireEvent.click(within(foot().getByRole('group', { name: 'Chords of the song' })).getByRole('button', { name: 'F' }));
    expect(now).toBe(SONG.replace('silver', '[F]silver'));
    fireEvent.click(foot().getByRole('button', { name: 'Done' }));
    expect(box).not.toHaveAttribute('readonly');
    expect(document.activeElement).toBe(box);
    expect(box.value.slice(0, box.selectionStart)).toMatch(/silver$/);
  });

  it('Signs is one tap from the word at the caret, or the word picked; tapped again, back to writing', () => {
    const box = open();
    caret(box, 'Salt and sil');
    fireEvent.click(foot().getByRole('button', { name: 'Signs' }));
    expect(screen.getByText('Signs on silver')).toBeInTheDocument();
    expect(box).toHaveAttribute('readonly');
    expect(foot().getByRole('button', { name: 'Signs' })).toHaveAttribute('aria-pressed', 'true');
    expect(foot().getByRole('button', { name: 'Chord' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(foot().getByRole('button', { name: 'Signs' }));
    expect(screen.queryByText(/^Signs on/)).toBeNull();
    expect(box).not.toHaveAttribute('readonly');
    select(box, 'shore');
    fireEvent.click(foot().getByRole('button', { name: 'Signs' }));
    expect(screen.getByText('Signs on shore')).toBeInTheDocument();
    // And from its signs to its chords.
    fireEvent.click(foot().getByRole('button', { name: 'Chord' }));
    expect(foot().getByText('Chord on “shore”')).toBeInTheDocument();
  });

  it('no words yet: Chord and Signs wait for them', () => {
    open('');
    expect(foot().getByRole('button', { name: 'Chord' })).toBeDisabled();
    expect(foot().getByRole('button', { name: 'Signs' })).toBeDisabled();
  });

  it('calls a section as every other screen does, whatever language it was written in', () => {
    const box = open(SONG.replace('Verse 1', 'Strofa 1').replace('Verse 2', 'Strofa 2'));
    caret(box, 'Strofa 2');
    fireEvent.click(foot().getByRole('button', { name: 'Chord' }));
    expect(foot().getByText('Chords for Verse 2, from')).toBeInTheDocument();
    expect(foot().getByRole('button', { name: 'Verse 1' })).toBeInTheDocument();
  });

  it('from a section’s name: another section’s chords, word by word, or the chart’s', () => {
    const chart = { sections: [{ label: 'Verse', bars: [{ chords: ['Dm'] }, { chords: ['Bb'] }] }] } as unknown as SongChart;
    const box = open(SONG, chart);
    caret(box, 'Verse 2');
    fireEvent.click(foot().getByRole('button', { name: 'Chord' }));
    const from = within(foot().getByRole('group', { name: 'Copy chords from…' }));
    expect(from.getAllByRole('button').map((b) => b.textContent)).toEqual(['The chart', 'Verse 1', 'Chorus']);
    fireEvent.click(from.getByRole('button', { name: 'Chorus' }));
    expect(now).toBe(SONG.replace('Salt and silver', '[Am]Salt and [F]silver'));
  });
});

describe('a line of chords only', () => {
  const ROW = '# Intro\n♪ [C] [G]  [Am] | [F]  x2\n\n# Verse 1\n[C]Ferry lights';
  const row = () => [...document.querySelectorAll<HTMLButtonElement>('[data-row-chord]')];

  it('while writing, each chord is there to tap: only that one changes', () => {
    // jsdom draws nothing: every letter gets a place.
    Range.prototype.getClientRects = () => [{ left: 10, right: 40, top: 100, bottom: 124, width: 30, height: 24 }] as unknown as DOMRectList;
    const box = open(ROW);
    expect(row().map((b) => b.getAttribute('aria-label'))).toEqual(['Chord C', 'Chord G', 'Chord Am', 'Chord F']);
    for (const b of row()) expect(parseFloat(b.style.height)).toBeGreaterThanOrEqual(44);
    fireEvent.click(row()[2]);
    expect(row()[2].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(screen.getByRole('group', { name: 'Chords of the song' })).getByRole('button', { name: 'G' }));
    expect(now).toBe(ROW.replace('[Am]', '[G]'));
    // The line is written as it is stored; it is read as on the page.
    expect(seen(box.value).split('\n')[1]).toBe('♪ [C] [G]  [G] | [F]  x2');
    const signs = (what: string) => [...document.querySelectorAll(`.bw-words-drawn [${what}]`)].map((e) => e.textContent).join('');
    expect(signs('data-unseen')).toBe('♪[][][][]');
    // Its brackets are seen only with the caret in it.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    act(() => box.focus());
    caret(box, '| [F]');
    expect([signs('data-quiet'), signs('data-unseen')]).toEqual(['♪[][][][]', '']);
    caret(box, 'Ferry');
    expect([signs('data-quiet'), signs('data-unseen')]).toEqual(['', '♪[][][][]']);
  });
});

describe('the song’s chords, over the keys', () => {
  const key = (name: string) => within(foot().getByRole('group', { name: 'Chords of the song' })).getByRole('button', { name });

  it('one tap puts it on the word being written: the keys stay, the caret too, and it takes the place of the one there', () => {
    const box = open();
    caret(box, 'Salt and sil');
    const at = box.selectionStart;
    fireEvent.click(key('Am'));
    expect(now).toContain('Salt and [Am]silver shore');
    expect(key('Am').getAttribute('aria-pressed')).toBe('true');
    expect(box.readOnly).toBe(false);
    expect(document.activeElement).toBe(box);
    expect(box.selectionStart).toBe(at);
    fireEvent.click(key('F'));
    expect(now).toBe(SONG.replace('silver', '[F]silver'));
    // The same one again changes nothing.
    const n = changes.length;
    fireEvent.click(key('F'));
    expect(changes.length).toBe(n);
  });

  it('nothing to put it on, a name or an empty line: it is off, and no other word takes it', () => {
    const box = open();
    for (const where of ['Verse 2', 'across the water\n']) {
      caret(box, where);
      expect(key('C').getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(key('C'));
      expect(changes).toEqual([]);
    }
  });

  it('a song with no chords yet has only Chord', () => {
    open('# Verse\nSalt and silver');
    expect(foot().queryByRole('group', { name: 'Chords of the song' })).toBeNull();
    expect(foot().getByRole('button', { name: 'Chord' })).toBeTruthy();
  });
});
