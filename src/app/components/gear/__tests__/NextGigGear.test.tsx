/** Gear › Next gig (2.0): what of the gig's kit is broken comes before the kit, the rest after. */
import React from 'react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/app/components/event/GigKitSection', () => ({
  GigKitSection: ({ foot }: { foot?: HTMLElement | null }) => <><p>the kit</p><input aria-label="In the kit" defaultValue="" />{foot && createPortal(<button>Pick a kit</button>, foot)}</>,
}));

import { NextGigGear } from '../NextGigGear';
import { elementUnderScrim } from '@/app/components/bw/HubLayout';
import type { InventoryItem } from '@/lib/services/inventory';

const item = (id: string, name: string) => ({ id, name, status: 'maintenance', owner_id: null, location: null }) as unknown as InventoryItem;
const props = (linked: string[]) => ({
  bandId: 'b1',
  canEdit: true,
  gigs: [{ id: 'g1', title: 'Winter Gala', date: '2099-01-10' } as never],
  uses: [{ kit_id: 'k1', event_id: 'g1' }],
  links: linked.map((inventory_id, position) => ({ kit_id: 'k1', inventory_id, position }) as never),
  loading: false,
  failed: false,
  onRetry: () => {},
  onKits: () => {},
  needsLook: [item('i1', 'Bass amp'), item('i2', 'Spare mic')],
  ownerName: () => '',
  foot: null,
  onOpenItem: () => {},
});
const show = (linked: string[], display?: HTMLElement, more?: Partial<React.ComponentProps<typeof NextGigGear>>) =>
  render(<NextGigGear {...props(linked)} display={display} {...more} />);
afterEach(cleanup);

describe('Next gig', () => {
  it('broken and in this kit: first, before the kit; the other one last', () => {
    show(['i1']);
    const first = screen.getByRole('group', { name: 'Fix before this gig' });
    expect(within(first).getByText('Bass amp')).toBeTruthy();
    expect(within(first).queryByText('Spare mic')).toBeNull();
    expect(first.compareDocumentPosition(screen.getByText('the kit')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Also broken or missing' })).getByText('Spare mic')).toBeTruthy();
  });
  it('nothing broken in the kit: one list, after it', () => {
    show([]);
    expect(screen.queryByRole('group', { name: 'Fix before this gig' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Broken or missing' })).getAllByRole('button')).toHaveLength(2);
  });
  it('upright with an item open: one tap on the dimmed list opens the gig, a coming one and each broken item', () => {
    const [onOpenGig, onOpenItem, onPickGig] = [vi.fn(), vi.fn(), vi.fn()];
    const gigs = [{ id: 'g1', title: 'Winter Gala', date: '2099-01-10' }, { id: 'g2', title: 'Pier Party', date: '2099-01-17' }] as never;
    const view = render(<div className="bw-hub-list"><button data-testid="scrim" /></div>);
    const list = view.container.querySelector<HTMLElement>('.bw-hub-list')!;
    render(<NextGigGear {...props(['i1'])} {...{ gigs, onOpenGig, onOpenItem, onPickGig }} openItemId="i9" />, { container: list.appendChild(document.createElement('div')) });
    const tap = (name: string) => {
      (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => screen.getByText(name);
      elementUnderScrim(screen.getByTestId('scrim'), 1, 1)?.click();
    };
    tap('Winter Gala');
    expect(onOpenGig).toHaveBeenCalledWith('g1');
    tap('Pier Party');
    expect(onPickGig).toHaveBeenCalledTimes(1);
    tap('Bass amp');
    tap('Spare mic');
    expect(onOpenItem.mock.calls.map(([i]) => i.name)).toEqual(['Bass amp', 'Spare mic']);
    // The round "Open gig" is the head of the page beside the list: never under the dimmed one.
    expect(screen.queryByRole('button', { name: 'Open gig' })).toBeNull();
    cleanup();
    show([], undefined, { onOpenGig, beside: true });
    expect(screen.getByRole('button', { name: 'Open gig' }).closest('[data-bw-beside]')).toBeTruthy();
    delete (document as unknown as { elementFromPoint?: unknown }).elementFromPoint;
  });
  it('beside the list or in it, the kit section is the same one: a new kit being written there stays', () => {
    const view = show([], undefined, { beside: true });
    const field = screen.getByLabelText('In the kit');
    fireEvent.change(field, { target: { value: 'Club night' } });
    view.rerender(<NextGigGear {...props([])} />);
    expect(screen.getByLabelText('In the kit')).toBe(field);
    expect(field).toHaveValue('Club night');
    expect(screen.getByTestId('next-gig-gear').contains(field)).toBe(true);
  });
  it('iPhone Duo as a laptop: the gig’s name goes up on the Display, once', () => {
    const display = document.body.appendChild(document.createElement('div'));
    show([], display);
    expect(within(display).getByText('Winter Gala')).toBeTruthy();
    expect(screen.getAllByText('Winter Gala')).toHaveLength(1);
    display.remove();
  });
  it('two columns: the kit’s button is at the foot of the gig beside the list, not of the list', () => {
    const list = document.body.appendChild(document.createElement('div'));
    show([], undefined, { beside: true, foot: list });
    const pick = screen.getByRole('button', { name: 'Pick a kit' });
    expect(pick.closest('[data-page-action]')!.closest('[data-bw-beside]')?.getAttribute('aria-label')).toBe('Winter Gala');
    cleanup();
    show([], undefined, { foot: list });
    expect(list).toContainElement(screen.getByRole('button', { name: 'Pick a kit' }));
    // Folded and opened: the button goes to the foot of the page that is there.
    cleanup();
    const view = show([], undefined, { foot: list });
    view.rerender(<NextGigGear {...props([])} beside foot={list} />);
    expect(screen.getByRole('button', { name: 'Pick a kit' }).closest('[data-bw-beside]')).toBeTruthy();
    view.rerender(<NextGigGear {...props([])} foot={list} />);
    expect(list).toContainElement(screen.getByRole('button', { name: 'Pick a kit' }));
    list.remove();
  });
});
