import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DayLineup, type DayPerson } from '../HomeDay';

afterEach(cleanup);

const people = [
  { name: 'Jonah R.', userId: 'j', status: 'confirmed' },
  { name: 'Marta C.', userId: 'm', status: 'confirmed' },
];
const show = (lineup: DayPerson[], unread?: 'waiting' | 'failed') =>
  render(<DayLineup lineup={lineup} canFindSub unread={unread} onRetry={() => {}} onOpen={() => {}} />).container.textContent ?? '';

describe('Home’s right side: a lineup that couldn’t be read', () => {
  it('the names from before are said to be a saved copy, above them, and never "Everyone is in"', () => {
    const text = show(people, 'failed');
    expect(text).toContain('This is a saved copy');
    expect(text.indexOf('This is a saved copy')).toBeLessThan(text.indexOf('Jonah'));
    expect(text).not.toContain('Everyone is in');
    expect(text).not.toContain('2 of 2');
    expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
  });

  it('with no names it only says it couldn’t be read, not that nobody is on it', () => {
    const text = show([], 'failed');
    expect(text).toContain('Couldn’t load the lineup');
    expect(text).not.toContain('No musicians on the lineup yet');
  });

  it('read now: everyone is in, nothing about a copy', () => {
    const text = show(people);
    expect(text).toContain('Everyone is in');
    expect(text).not.toContain('saved copy');
  });

  it('a sub plays for who can’t: their name, for whom, and the place counts; nothing left to find', () => {
    const text = show([...people, { name: 'Gian Ferro', userId: 'g', status: 'declined', coveredBy: { name: 'Sam Oduya', role: 'Piano' } }]);
    expect(text).toContain('3 of 3 in');
    expect(text).toContain('Sam Oduya');
    expect(text).toContain('plays for Gian Ferro');
    expect(text).not.toContain('Find a sub');
  });
});
