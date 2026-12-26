import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HubRow } from '@/app/components/band/hub/HubGroup';
import { KitCard } from '@/app/components/gear/KitParts';
import { RiderStatusCard, VenueAgreedTag } from '@/app/components/event/rider/RiderParts';
import { BandTools, type BandTool } from '@/app/components/home/BandTools';
import type { EventRider } from '@/lib/services/eventStage';
import type { KitSummary } from '@/lib/gearKits';

/** The look of 2.0 (ASPETTO.md 4, 5, 6): facts are plain words, wrong has a mark and words, one arrow per row. */
const pills = (el: HTMLElement) => [...el.querySelectorAll('[class*="rounded-full"]')].filter((n) => n.textContent?.trim() && n.tagName !== 'BUTTON');

describe('band tools: words, not pills', () => {
  it('a row that needs a look has a mark beside words that say it, and one arrow', () => {
    const { container, rerender } = render(<HubRow title="Gear" line="16 items · 1 in repair" attention onClick={vi.fn()} />);
    expect(container.querySelector('svg[data-attention]')).toBeTruthy();
    expect(container.querySelector('[class*="bg-destructive"]')).toBeNull();
    rerender(<HubRow title="Gear" line="16 items" onClick={vi.fn()} />);
    expect(container.querySelector('svg[data-attention]')).toBeNull();
    expect(container.querySelectorAll('svg').length).toBe(1);
  });

  it('Home: a tool that needs a look says what, with the mark, as a row and as a tile', () => {
    const tools: BandTool[] = [
      { key: 'gear', label: 'Gear', icon: () => <i />, state: 'filled', line: '16 items · 1 in repair', attention: '1 in repair', onOpen: vi.fn() },
      { key: 'songs', label: 'Repertoire', icon: () => <i />, state: 'filled', line: '19 songs', onOpen: vi.fn() },
    ];
    const { container, rerender } = render(<BandTools title="Band tools" tools={tools} canSetUp compact />);
    expect(screen.getByText('1 in repair')).toBeTruthy();
    expect(container.querySelectorAll('svg[data-attention]').length).toBe(1);
    rerender(<BandTools title="Band tools" tools={tools} canSetUp />);
    expect(screen.getByText('16 items · 1 in repair')).toBeTruthy();
    expect(container.querySelectorAll('svg[data-attention]').length).toBe(1);
    expect(container.querySelector('[class*="bg-destructive"]')).toBeNull();
  });

  it('a kit says what is broken in words', () => {
    const summary = { items: [], total: 3, cases: 0, ready: 2, repair: 1, nextGig: null } as unknown as KitSummary;
    const { container } = render(<ul><KitCard name="Rooftop kit" summary={summary} onOpen={vi.fn()} /></ul>);
    expect(screen.getByText('1 repair')).toBeTruthy();
    expect(pills(container)).toEqual([]);
  });

  it('the rider says how it stands on one line, without a pill', () => {
    const rider = (over: object) => ({ version: 2, sentAt: '2026-11-06T15:00:00Z', answer: null, ...over }) as unknown as EventRider;
    const { container, rerender } = render(<RiderStatusCard rider={rider({ answer: { answer: 'ok', name: 'Dana W.', at: '2026-11-07T15:00:00Z', note: null } })} />);
    expect(screen.getByText('SENT NOV 6 · LOOKS GOOD')).toBeTruthy();
    expect(screen.getByText('Approved by Dana W., Nov 7')).toBeTruthy();
    expect(container.querySelector('svg[data-attention]')).toBeNull();
    rerender(<RiderStatusCard rider={rider({ answer: { answer: 'changes', name: 'Dana W.', at: '2026-11-07T15:00:00Z', note: 'No haze' } })} />);
    expect(screen.getByText('SENT NOV 6 · NEEDS CHANGES')).toBeTruthy();
    expect(container.querySelector('svg[data-attention]')).toBeTruthy();
    rerender(<RiderStatusCard rider={rider({ sentAt: null })} />);
    expect(screen.getByText('NOT SENT YET')).toBeTruthy();
    expect(pills(container)).toEqual([]);
    rerender(<VenueAgreedTag agreed />);
    expect(pills(container)).toEqual([]);
  });
});
