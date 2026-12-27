/** Gear › Next gig (2.0): what of the gig's kit is broken comes before the kit, the rest after. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/app/components/event/GigKitSection', () => ({ GigKitSection: () => <p>the kit</p> }));

import { NextGigGear } from '../NextGigGear';
import type { InventoryItem } from '@/lib/services/inventory';

const item = (id: string, name: string) => ({ id, name, status: 'maintenance', owner_id: null, location: null }) as unknown as InventoryItem;
const show = (linked: string[], display?: HTMLElement) =>
  render(
    <NextGigGear
      bandId="b1"
      canEdit
      gigs={[{ id: 'g1', title: 'Winter Gala', date: '2099-01-10' } as never]}
      uses={[{ kit_id: 'k1', event_id: 'g1' }]}
      links={linked.map((inventory_id, position) => ({ kit_id: 'k1', inventory_id, position }) as never)}
      loading={false}
      failed={false}
      onRetry={() => {}}
      onKits={() => {}}
      needsLook={[item('i1', 'Bass amp'), item('i2', 'Spare mic')]}
      ownerName={() => ''}
      onOpenItem={() => {}}
      display={display}
      foot={null}
    />,
  );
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
  it('iPhone Duo as a laptop: the gig’s name goes up on the Display, once', () => {
    const display = document.body.appendChild(document.createElement('div'));
    show([], display);
    expect(within(display).getByText('Winter Gala')).toBeTruthy();
    expect(screen.getAllByText('Winter Gala')).toHaveLength(1);
    display.remove();
  });
});
