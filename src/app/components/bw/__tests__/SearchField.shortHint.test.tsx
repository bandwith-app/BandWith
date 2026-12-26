// @vitest-environment jsdom
// The Band page's search in German at 200% on a narrow phone read "Tool oder Einstellung": a hint that doesn't fit
// gives way to the short one; its name for screen readers stays the whole one.
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SearchField } from '@/app/components/bw';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const draw = (words: number, field: number, shortHint?: string) => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(words);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(field);
  render(<SearchField inline value="" onChange={() => {}} label="Find a tool or a setting" placeholder="Find a tool or a setting" shortHint={shortHint} />);
  return screen.getByRole('searchbox', { name: 'Find a tool or a setting' });
};

describe('a search hint is never cut', () => {
  it('too long for its field: the short one', () => {
    expect(draw(380, 210, 'Search')).toHaveAttribute('placeholder', 'Search');
  });
  it('with room: the whole one', () => {
    expect(draw(200, 210, 'Search')).toHaveAttribute('placeholder', 'Find a tool or a setting');
  });
  it('a field with no short hint measures nothing', () => {
    expect(draw(380, 210)).toHaveAttribute('placeholder', 'Find a tool or a setting');
  });
});
