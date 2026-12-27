/**
 * The Duo as a laptop is one page over the fold and under it (12-26): the gigs and the ways without one stopped
 * at 544 px of its 669, with the left half full and the right one empty.
 */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => pose.laptop }));

import { ContractGigPicker, type PickableGig } from '../ContractGigPicker';

afterEach(cleanup);

const gig = { id: 'g1', title: 'Hudson Valley Wedding', event_date: '2026-12-31', has: false, quoted: false, unfinished: false } as unknown as PickableGig;
const none = () => {};
/** What is held narrower than the page, from this one up to it. */
const held = (el: HTMLElement) => {
  const page = screen.getByTestId('contract-gig-picker');
  const out: string[] = [];
  for (let e: HTMLElement | null = el; e && e !== page; e = e.parentElement) out.push(...[...e.classList].filter((c) => c.startsWith('max-w-') && c !== 'max-w-full'));
  return out;
};

it.each([
  ['the Duo as a laptop: as wide as the page', true, 0],
  ['elsewhere a line stays short enough to read', false, 1],
])('%s', (_what, laptop, many) => {
  pose.laptop = laptop;
  render(<ContractGigPicker kind="contract" gigs={[gig]} loading={false} failed={false} onRetry={none} drafts={[]} onDraft={none} onPick={none} onNoGig={none} onRider={none} onBlank={none} onBack={none} />);
  expect(held(screen.getByText('Hudson Valley Wedding'))).toHaveLength(many);
  expect(held(screen.getByRole('button', { name: 'Without a gig' }))).toHaveLength(many);
});
