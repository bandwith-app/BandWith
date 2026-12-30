import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daySteps } from '@/lib/gigDaySteps';
import { sectionLabel } from '@/lib/songFormat';
import { installTextScale } from '@/lib/textScale';
import { DotText } from '@/app/components/bw/DotText';
import { BigDate } from '../BigDate';
import { cardLeft, leaveCard } from '../CardGrow';
import { MusicDisplay, TimesRow, type DisplaySong } from '../MusicDisplay';
import { Facts } from '../Facts';
import { MusicDots } from '../MusicDots';
import { NextStep } from '../NextStep';
import { LearningCard, SetlistDisplay, SongFactsRow, SongPlace } from '../SongRows';

/** English, as the page has it here. */
const tr = (key: string, vars?: Record<string, string | number>) => key.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? ''));
const songs = (known: number): DisplaySong[] => Array.from({ length: 12 }, (_, i) => ({ title: `Song ${i + 1}`, seconds: i < known ? 200 : 0 }));
/** What a screen reader gets: the names of the pictures and the words not hidden. */
const heard = (el: Element): string => {
  if (el.getAttribute('aria-hidden') === 'true') return '';
  if (el.getAttribute('aria-label')) return ` ${el.getAttribute('aria-label')} `;
  return [...el.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : n instanceof Element ? heard(n) : '')).join(' ');
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 16, 15, 0));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('read out once, as words', () => {
  it('the date', () => {
    const { container } = render(<BigDate date="2026-11-20" />);
    expect(heard(container).trim()).toMatch(/^Friday, November 20\s+in 4 days$/i);
  });
  it('the time that comes next, not again in the list under it', () => {
    const { container } = render(<NextStep steps={daySteps('2026-11-16', { loadIn: '17:00', soundcheck: '18:30', show: '21:00', end: '23:30' })} />);
    const words = heard(container);
    expect(words.match(/Load-in/g)).toHaveLength(1);
    expect(words.match(/5 PM/g)).toHaveLength(1);
    expect(words).toContain('Show 9 PM–11:30 PM');
  });
});

describe('while it is on, the word is the event’s own', () => {
  const on = daySteps('2026-11-16', { show: '14:00', end: '17:00' });
  it.each([
    ['a gig', {}, 'On stage now'],
    ['a rehearsal', { rehearsal: true }, 'Rehearsing'],
    ['a lesson', { personal: true }, 'Now'],
  ])('%s', (_, of, word) => {
    const { container } = render(<NextStep steps={on} {...of} />);
    expect(heard(container)).toMatch(new RegExp(`^\\s*${word}\\s`));
    if (word !== 'On stage now') expect(container.textContent).not.toContain('On stage');
  });
});

describe('the big date', () => {
  it('one size for the weekday and the month: it is on what holds the two, neither has its own', () => {
    const { container } = render(<BigDate date="2026-11-21" />);
    const words = [...container.querySelectorAll<HTMLElement>('[data-big-word]')];
    expect(words.map((w) => w.textContent)).toEqual(['Sat', 'Nov']);
    expect(words.map((w) => w.style.fontSize)).toEqual(['', '']);
    expect(words[0].parentElement).toBe(words[1].parentElement);
    expect(words[0].parentElement!.hasAttribute('data-big-words')).toBe(true);
  });
});

describe('few lengths known: the songs are counted, nothing is drawn', () => {
  it('on the gig', () => {
    render(<MusicDisplay songs={songs(3)} fact="12 songs" detail="10 min · 9 with no length" onOpenSetlist={() => {}} />);
    const tile = screen.getByTestId('tile-setlist');
    expect(tile.textContent).toContain('12 songs');
    expect(tile.textContent).toContain('9 with no length');
    expect(tile.textContent).toContain('Song 12');
    expect(tile.querySelector('.bw-music-in')).toBeNull();
  });
  it('on the setlist, and the time line when they are all there', () => {
    const { container, rerender } = render(<SetlistDisplay songs={songs(3)} />);
    expect(container.querySelector('.bw-music-in')).toBeNull();
    rerender(<SetlistDisplay songs={songs(12)} />);
    expect(container.querySelector('.bw-music-in')).not.toBeNull();
  });
  it('a song with no named sections has its name and length, and no drawing', () => {
    const { container } = render(<LearningCard title="Superstition" songKey="Em" seconds={266} shape={null} count={1} onOpen={() => {}} />);
    expect(container.querySelector('svg.w-full')).toBeNull();
    expect(container.textContent).toContain('Superstition');
  });
  it('the names of the sections are said as on the song’s page', () => {
    const { container } = render(<LearningCard title="Superstition" shape={[{ name: 'verse 2', size: 8 }, { name: 'hook', size: 4 }, { name: 'Breakdown by Leo', size: 4 }]} count={1} onOpen={() => {}} />);
    expect(container.textContent).toContain(`Sections: ${['verse 2', 'hook', 'Breakdown by Leo'].map((n) => sectionLabel(n, tr)).join(', ')}`);
    expect(container.textContent).not.toContain('verse 2,');
  });
});

describe('what can be touched', () => {
  it('any time opens the one sheet of date and times; the setlist opens whole', () => {
    const onEditTimes = vi.fn();
    const onOpenSetlist = vi.fn();
    render(<MusicDisplay times={[{ key: 'show', label: 'Show', value: '9:00 PM' }]} onEditTimes={onEditTimes} songs={songs(12)} fact="12 songs" onOpenSetlist={onOpenSetlist} />);
    expect(screen.getAllByRole('button')).toHaveLength(2);
    screen.getByText('9:00').click();
    expect(onEditTimes).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /^Show 9:00 PM, Edit date & times$/ })).toBeTruthy();
    screen.getByTestId('tile-setlist').click();
    expect(onOpenSetlist).toHaveBeenCalledTimes(1);
  });
  it('without the right to change them there is no pencil', () => {
    render(<MusicDisplay times={[{ key: 'show', label: 'Show', value: '9:00 PM' }]} songs={songs(12)} fact="12 songs" onOpenSetlist={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

describe('the card that becomes the page', () => {
  it('only for the event tapped, and never with reduced motion', () => {
    leaveCard('ev-1', document.body);
    expect(cardLeft(['ev-2'])).toBeNull();
    expect(cardLeft([undefined, 'ev-1'])).not.toBeNull();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(cardLeft(['ev-1'])).toBeNull();
  });
});

describe('Facts', () => {
  it('puts each dot before its word, in the margin that is cut off, so a wrapped line keeps none at its end', () => {
    render(<Facts><span>Velvet Static</span><span>Gig</span></Facts>);
    const row = screen.getByText('Gig').parentElement!;
    expect(row.className).toContain("before:content-['·']");
    expect(row.className).not.toContain('after:');
    expect(row.parentElement!.className).toContain('overflow-hidden');
  });
});

describe('a date far away says its year', () => {
  it('next year yes, the next months no', () => {
    const { container, unmount } = render(<BigDate date="2027-11-20" />);
    expect(container.textContent).toContain('2027 · ');
    unmount();
    expect(render(<BigDate date="2027-01-20" />).container.textContent).not.toContain('2027');
  });
});

describe('a song in a list', () => {
  it('its key is written as a musician writes it, on every list', () => {
    const { container } = render(<><SongFactsRow songKey="Ebm" /><SongFactsRow songKey="F#" /></>);
    expect([...container.children].map((e) => e.textContent)).toEqual(['E♭m', 'F♯']);
    expect([...container.children].map((e) => e.querySelector('.normal-case')?.textContent)).toEqual(['E♭m', 'F♯']);
    // The app's own flat and sharp, as beside a moved key.
    expect(container.querySelectorAll('[data-acc-glyph]')).toHaveLength(2);
  });
  it('its artist is never cut, and its key and tempo, together, are on the next line', () => {
    const { container } = render(<SongFactsRow artist="Marvin Gaye & Tammi Terrell" songKey="Eb" bpm={130} state="Learning" />);
    expect([...container.children].map((e) => e.textContent)).toEqual(['Marvin Gaye & Tammi Terrell', 'E♭ · 130\u00a0BPMLearning']);
    expect(container.firstElementChild!.className).not.toContain('truncate');
    expect(screen.getByText(/130 BPM/).className).toContain('whitespace-nowrap');
  });
});

describe('The night’s times on a narrow phone', () => {
  it('go two by two, never one against the other', () => {
    render(<MusicDisplay times={[{ key: 'loadIn', label: 'Load-in', value: '15:00' }, { key: 'show', label: 'Show', value: '20:30' }]} songs={songs(3)} fact="3 songs" />);
    expect(screen.getByTestId('display-times').firstElementChild?.className).toContain('@max-[380px]:grid-cols-2');
  });
});

describe('MusicDisplay where the setlist is open already', () => {
  it('is only to read: no button and no arrow', () => {
    render(<MusicDisplay songs={songs(12)} fact="12 songs · 40 min" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('tile-setlist').textContent).toContain('12 songs · 40 min');
  });
});

describe('a day in large dots has air', () => {
  it('two empty columns between its digits, and only the weekday over the month beside it when plain', () => {
    const { container } = render(<BigDate date="2026-11-30" size={56} plain />);
    const xs = [...new Set([...container.querySelectorAll('circle')].map((c) => Number(c.getAttribute('cx'))))].sort((a, b) => a - b);
    // Five columns, then the next digit: farther than one empty column would be.
    expect(xs).toHaveLength(10);
    expect(xs[5] - xs[4]).toBeGreaterThan((xs[1] - xs[0]) * 2.5);
    expect(container.textContent).toBe('MonNov');
  });
  it('a time keeps its colon close: 5:00, not 5 : 00', () => {
    const width = (air: number) => Number(render(<DotText text="5:00" size={48} air={air} />).container.querySelector('svg')!.getAttribute('width'));
    expect(width(2)).toBeLessThan(width(1));
  });
  it('a zero is open inside: with a slash it reads as an 8', () => {
    const lit = (text: string) => render(<DotText text={text} size={56} />).container.querySelectorAll('circle').length;
    expect(lit('0')).toBe(16);
    expect(lit('8')).toBe(17);
    expect(lit('0')).toBe(lit('O'));
  });
});

describe('where a song is', () => {
  it('the key goes with the last word of the band, never alone and never cut', () => {
    const { container } = render(<SongPlace name="The Hudson Valley Wedding Collective" songKey="Eb" after="Suggested" />);
    expect(container.textContent).toBe('The Hudson Valley Wedding Collective · E♭ · Suggested');
    expect(container.querySelector('.inline-block')!.textContent).toBe('Collective · E♭ · Suggested');
    expect(container.querySelector('[class*="truncate"], [class*="line-clamp"]')).toBeNull();
  });
});

describe('a song played in another key', () => {
  it('says by how much in its row, and where it is', () => {
    const { container, rerender } = render(<SongFactsRow songKey="D" own="C" />);
    expect(container.querySelector('[data-moved="2"]')!.textContent).toContain('D +2');
    rerender(<SongFactsRow songKey="D" own="D" />);
    expect(container.textContent).toBe('D');
    rerender(<SongPlace name="My version" songKey="D" own="C" />);
    expect(container.textContent).toMatch(/^My version · D \+2/);
  });
});

describe('the song being learned', () => {
  it('title, artist, then its key and tempo', () => {
    const { container } = render(<LearningCard title="Superstition" artist="Stevie Wonder" songKey="Ebm" bpm={100} shape={null} count={2} onOpen={() => {}} />);
    const text = container.textContent!;
    const at = ['Learning', 'Superstition', 'Stevie Wonder', 'E♭m · 100\u00a0BPM'].map((x) => text.indexOf(x));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((x, y) => x - y)).toEqual(at);
  });
});

describe('the names under a line of music', () => {
  const names = (width: number) => {
    const was = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
    const { container } = render(<MusicDots pieces={['Intro', 'Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Bridge', 'Chorus'].map((label, i) => ({ size: [8, 24, 20, 26, 20, 12, 28][i], label }))} cols={62} />);
    if (was) Object.defineProperty(HTMLElement.prototype, 'clientWidth', was);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    return [...container.querySelectorAll('.absolute')].map((e) => e.textContent);
  };
  it('all of them on a wide line, none on one too narrow for most: never one over the next', () => {
    expect(names(700)).toHaveLength(7);
    expect(names(200)).toEqual([]);
  });
  it('at twice the text each needs twice the room, and their line is as high as they are', () => {
    expect(names(500)).toHaveLength(6);
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const drawn = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
    const stop = installTextScale();
    expect(names(500)).toEqual([]);
    stop();
    drawn.mockRestore();
    const { container } = render(<MusicDots pieces={[{ size: 60, label: '1' }]} />);
    expect(container.querySelector('.absolute')!.parentElement!.className).toContain('[.bw-large-text_&]:h-[1.2em]');
  });
});

// The walk, German at 320: three columns cut "Sperrstunde" short.
describe('TimesRow with more than four times', () => {
  it('takes its columns from the longest word, so a narrow row has two', () => {
    const times = ['loadIn', 'soundcheck', 'doors', 'show', 'curfew'].map((key) => ({ key, label: key, value: '8:00 PM' }));
    const { container } = render(<TimesRow times={times} />);
    const row = container.querySelector<HTMLElement>('[data-time-label]')!.parentElement!.parentElement!;
    expect(row.className).not.toContain('grid-cols-3');
    // "soundcheck", ten letters of the mono label.
    expect(row.style.getPropertyValue('--day-col')).toBe('74px');
  });
});

// Ninth walk F6: Portuguese "ABERTURA DAS PORTAS" was cut on a computer.
describe('TimesRow labels', () => {
  it('a long one wraps, never cut', () => {
    const { container } = render(<TimesRow beside times={[{ key: 'doors', label: 'Abertura das portas', value: '7:00 PM' }]} />);
    expect(container.querySelector('[data-time-label]')!.className).not.toContain('truncate');
  });
});
