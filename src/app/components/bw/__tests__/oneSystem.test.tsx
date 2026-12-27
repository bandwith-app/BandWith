/**
 * One system (2.0): the same thing looks the same and sits in the same place on every page. What can be read from the
 * sources is held here; a page that needs an exception writes it here, with its reason.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PillButton } from '@/app/components/bw/Form';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { InPageAction, PageAction } from '@/app/components/bw/PageAction';
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';

const all = import.meta.glob('/src/app/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sources = Object.entries(all).filter(([path]) => !path.includes('__tests__'));
const file = (end: string) => sources.find(([path]) => path.endsWith(end))![1];
const it_ = Object.values(import.meta.glob('/src/lib/i18n/locales/it.ts', { query: '?raw', import: 'default', eager: true }))[0] as string;
afterEach(cleanup);

describe('the words of the bar', () => {
  it.each(['layout/BottomNavigation.tsx', 'layout/DuoRail.tsx'])('%s: nothing under 12 px, the count badge included', (path) => {
    const src = file(path);
    const sizes = [...src.matchAll(/text-\[(\d+(?:\.\d+)?)px\]|heldSize\('(\d+)px'|'--held-size': '(\d+)px'/g)].map((m) => Number(m[1] ?? m[2] ?? m[3]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });
  it('the names start at 12 px; 11 is for a phone whose own wider letters stand in', () => {
    expect(file('layout/BottomNavigation.tsx')).toMatch(/NAV_LABEL_SIZES = \[12, 11\]/);
  });
});

describe('one main button', () => {
  it('the icon comes first, then the word, centred', () => {
    render(<PillButton icon={<svg data-testid="i" />}>Create account</PillButton>);
    const button = screen.getByRole('button', { name: 'Create account' });
    expect(button.className).toMatch(/justify-center/);
    expect(button.className).not.toMatch(/justify-between/);
    expect(screen.getByTestId('i').compareDocumentPosition(screen.getByText('Create account')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('no second shape (the word at the left, an arrow at the right end) anywhere', () => {
    expect(sources.filter(([, src]) => /\btrailingIcon\b/.test(src)).map(([path]) => path)).toEqual([]);
  });
  it('a bar with nothing in it is never drawn: the page has its end room, and no bar', () => {
    const Page = ({ button }: { button: boolean }) => {
      const [foot, setFoot] = React.useState<HTMLElement | null>(null);
      return <main><PageAction ref={setFoot} />{button && <InPageAction slot={foot}><BottomAction words="Pick a kit" /></InPageAction>}</main>;
    };
    const { container, rerender } = render(<Page button={false} />);
    const bar = container.querySelector('[data-page-action]')!;
    expect(bar).toBeEmptyDOMElement();
    expect(bar.className).toMatch(/(^| )empty:hidden( |$)/);
    // Right after it, the room at the page's end; gone once the bar is there.
    expect(bar.nextElementSibling).toHaveAttribute('data-page-end');
    expect(bar.nextElementSibling!.className).toContain('peer-[:not(:empty)]:hidden');
    rerender(<Page button />);
    expect(bar).toContainElement(screen.getByRole('button', { name: 'Pick a kit' }));
  });

  it('at the foot of the page, with what it is about over it', () => {
    render(<PageAction><BottomAction words="Prepare" about="Tech Summit" onClick={() => {}} /></PageAction>);
    const foot = screen.getByRole('button', { name: /Prepare/ }).closest('[data-page-action]')!;
    expect(foot.className).toMatch(/\bsticky\b/);
    expect(foot.className).toMatch(/\bbottom-0\b/);
    expect(foot.textContent).toContain('Tech Summit');
  });
});

describe('nothing here yet: one look', () => {
  it('is plain text for a screen reader', () => {
    const { rerender } = render(<EmptyState title="No kits yet">Bundle the gear you take.</EmptyState>);
    expect(screen.queryByRole('status')).toBeNull();
    rerender(<EmptyState>No notes yet.</EmptyState>);
    expect(screen.queryByRole('status')).toBeNull();
  });

  const none = (over: Partial<React.ComponentProps<typeof NoMatch>> = {}) => <NoMatch read when query=" zither " onClear={() => {}} {...over} />;

  it('a search with no match is read out: its place is there, empty, before it says it', () => {
    const { rerender } = render(none({ when: false }));
    const place = screen.getByRole('status');
    expect(place).toBeEmptyDOMElement();
    // Out of sight, not out of the page: `hidden` would take it from the reader too.
    expect(place.className).toContain('empty:sr-only');
    rerender(none());
    expect(screen.getByRole('status')).toBe(place);
    expect(within(place).getByRole('heading', { name: 'No match for “zither”' })).toBeTruthy();
  });

  it('a list not read never says no match: what stands there instead does', () => {
    render(none({ read: false, unread: <p>Couldn’t load your songs</p> }));
    expect(screen.queryByText(/No match/)).toBeNull();
    expect(screen.getByText('Couldn’t load your songs')).toBeTruthy();
  });

  it('Clear empties the search and keeps the place; a filter is named, and has its own way out', () => {
    const onClear = vi.fn();
    const filter = { name: 'Learning', onClear: vi.fn() };
    const { rerender } = render(none({ onClear }));
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Clear']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole('status'));
    // Typed under a filter: it may be there without it.
    rerender(none({ filter }));
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Clear', 'Clear filter']);
    // The filter alone: nobody searched anything.
    rerender(none({ query: ' ', onClear, filter }));
    expect(screen.getByRole('heading', { name: 'Nothing in “Learning”' })).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Clear filter']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
    expect(filter.onClear).toHaveBeenCalledTimes(1);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('every search says it that way: no words of its own', () => {
    const own = sources.flatMap(([path, text]) =>
      path.endsWith('ui/EmptyState.tsx') ? [] : [...text.matchAll(/\bt\((['"`])(No (?:one |gig |songs? |quotes |chats |documents |setlists |events )?(?:[a-z ]+ )?match(?:es|ing)?\b(?:(?!\1).)*|No matches(?:(?!\1).)*|Nothing here with that name)\1/g)].map((m) => `${path.split('/').pop()}: ${m[2]}`));
    expect(own).toEqual([]);
    expect(sources.filter(([, text]) => /<NoMatch\s/.test(text)).length).toBeGreaterThanOrEqual(15);
  });

  it('no centred card made by hand', () => {
    const made = sources.filter(([, src]) => /<Card[^>]*className="[^"]*items-center[^"]*text-center/.test(src)).map(([path]) => path);
    expect(made).toEqual([]);
  });
  it('a page says what goes here under a heading; a part of a page says it in one sentence; neither has a lime button', () => {
    const { rerender } = render(<EmptyState title="No kits yet" actions={[{ label: 'Import', onClick: () => {} }]}>Bundle the gear.</EmptyState>);
    expect(screen.getByRole('heading', { name: 'No kits yet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import' }).getAttribute('data-variant')).toBe('outline');
    rerender(<EmptyState>Nothing for you right now.</EmptyState>);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(document.querySelector('[data-empty-state="part"]')).toBeTruthy();
  });
});

describe('page headers', () => {
  /** Each <ScreenHeader …> tag, braces and all. */
  const headers = sources.flatMap(([path, src]) =>
    [...src.matchAll(/<ScreenHeader\b/g)].map((m) => {
      let i = m.index!, depth = 0;
      for (; i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') depth--;
        else if (src[i] === '>' && depth === 0) break;
      }
      return { path, tag: src.slice(m.index!, i) };
    }),
  );
  it('over a large title: the band’s name or nothing, never words of the app', () => {
    expect(headers.length).toBeGreaterThan(20);
    const wrong = headers.filter(({ tag }) => !/titleSize="h1"/.test(tag) && !/title=\{null\}/.test(tag) && /overline=\{t\(/.test(tag));
    expect(wrong.map(({ path }) => path)).toEqual([]);
  });
  it.each(['Equipment & assets', 'What the venue needs to know', 'Ready for every gig', 'Kit · from inventory', 'For each gig and rehearsal'])('the line "%s" is gone', (words) => {
    expect(it_).not.toContain(`"${words}":`);
  });
});
