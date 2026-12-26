import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DetailTile } from '../DetailTiles';
import { LineupStatusTag } from '../LineupSoFar';
import { MemberRow, type ResolvedMember } from '../parts';
import { GearStatus } from '@/app/components/gear/KitParts';

afterEach(cleanup);

/** No orange (12-25): what the color alone said is said by a word and a shape. */
describe('what waits is told without its color', () => {
  it.each(['pending', 'maybe'] as const)('an answer still open (%s) has an empty ring and its word, a yes a full dot', (status) => {
    const { container, rerender } = render(<LineupStatusTag status={status} />);
    expect(container.querySelector('[data-status="wait"].border-current')).toBeTruthy();
    expect(container.textContent).toBe(status === 'maybe' ? 'Maybe' : 'Pending');
    rerender(<LineupStatusTag status="in" />);
    expect(container.querySelector('[data-status="wait"].border-current')).toBeNull();
    expect(container.textContent).toBe('In');
  });

  it('the gig’s lineup: the same', () => {
    const member = { id: 'm1', name: 'June', role: 'Bass', initials: 'J', status: 'pending' } as unknown as ResolvedMember;
    const { container, rerender } = render(<MemberRow member={member} />);
    expect(container.querySelector('[data-status="wait"].border-current')).toBeTruthy();
    expect(screen.getByText('PENDING')).toBeTruthy();
    rerender(<MemberRow member={{ ...member, status: 'confirmed' }} />);
    expect(container.querySelector('[data-status="wait"].border-current')).toBeNull();
  });

  it('a tile with something wrong has its icon; one in order has none', () => {
    const { container, rerender } = render(<DetailTile label="Gear kit" value="1 needs a look" warn onOpen={() => {}} />);
    const icons = () => container.querySelectorAll('svg').length;
    expect(icons()).toBe(2);
    expect(screen.getByRole('button').textContent).toBe('Gear kit1 needs a look');
    rerender(<DetailTile label="Gear kit" value="3 of 3 packed" onOpen={() => {}} />);
    expect(icons()).toBe(1);
  });

  it('gear: what is broken or missing has its mark, in use is a plain word', () => {
    const { container, rerender } = render(<GearStatus status="in_use" />);
    expect(screen.getByText('In use')).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
    rerender(<GearStatus status="maintenance" />);
    expect(screen.getByText('In repair')).toBeTruthy();
    expect(container.querySelector('svg')).toBeTruthy();
  });
});
