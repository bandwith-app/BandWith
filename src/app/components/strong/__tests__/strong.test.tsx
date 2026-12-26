import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daySteps } from '@/lib/gigDaySteps';
import { BigDate } from '../BigDate';
import { cardLeft, leaveCard } from '../CardGrow';
import { MusicDisplay, type DisplaySong } from '../MusicDisplay';
import { NextStep } from '../NextStep';
import { LearningCard, SetlistDisplay } from '../SongRows';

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

describe('few lengths known: the songs are counted, nothing is drawn', () => {
  it('on the gig', () => {
    render(<MusicDisplay songs={songs(3)} fact="12 songs" detail="10 min · 9 with no length" onOpenSetlist={() => {}} />);
    const tile = screen.getByTestId('tile-setlist');
    expect(screen.getByRole('img', { name: '12 songs' })).toBeTruthy();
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
    const { container } = render(<LearningCard title="Superstition" line="E minor" seconds={266} shape={null} count={1} onOpen={() => {}} />);
    expect(container.querySelector('svg.w-full')).toBeNull();
    expect(container.textContent).toContain('Superstition');
  });
});

describe('what can be touched', () => {
  it('the times are facts with one pencil; the setlist opens whole', () => {
    const onEditTimes = vi.fn();
    const onOpenSetlist = vi.fn();
    render(<MusicDisplay times={[{ key: 'show', label: 'Show', value: '9:00 PM' }]} onEditTimes={onEditTimes} songs={songs(12)} fact="12 songs" onOpenSetlist={onOpenSetlist} />);
    expect(screen.getAllByRole('button')).toHaveLength(2);
    screen.getByText('9:00').click();
    expect(onEditTimes).not.toHaveBeenCalled();
    screen.getByRole('button', { name: 'Edit date & times' }).click();
    expect(onEditTimes).toHaveBeenCalledTimes(1);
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
