/**
 * 12-22 (Duo hand check): a gig's Options and Live came back in the bar over
 * its Stage mode once the bar had left and returned (full screen hides the
 * phone's clock, and the bar with it). The entries keep the order their
 * screens opened in.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const rail = vi.hoisted(() => ({ on: true, listeners: new Set<() => void>() }));
vi.mock('../deviceRegions', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useRailLayout: () => ({
      rail: useSyncExternalStore((l: () => void) => (rail.listeners.add(l), () => rail.listeners.delete(l)), () => rail.on),
    }),
  };
});

import { RailCover, useRailAction, useRailBack, useRailHost, useRailSearch, useRailSnapshot } from '../railActions';

const showRail = (on: boolean) =>
  act(async () => {
    rail.on = on;
    rail.listeners.forEach((l) => l());
  });

let bar: ReturnType<typeof useRailSnapshot>;
const Host = () => {
  useRailHost();
  bar = useRailSnapshot();
  return null;
};
const Action = ({ label, on = true }: { label: string; on?: boolean }) => {
  useRailAction(on ? () => {} : undefined, { label, icon: null, pane: true });
  return null;
};
const Live = () => (
  <>
    <RailCover pane />
    <Action label="Exit Live" />
  </>
);
const Gig = ({ live, options = true }: { live: boolean; options?: boolean }) => {
  useRailBack(() => {}, 'Back to gigs', true, true);
  useRailAction(options ? () => {} : undefined, { label: 'Options', icon: null, pane: true });
  return live ? <Live /> : null;
};
const App = (p: React.ComponentProps<typeof Gig>) => (
  <>
    <Host />
    <Gig {...p} />
  </>
);
const labels = () => bar.actions.map((a) => a.label);
const draw = async (ui: React.ReactElement) => {
  let r!: ReturnType<typeof render>;
  await act(async () => {
    r = render(ui);
  });
  return (next: React.ReactElement) => act(async () => r.rerender(next));
};

beforeEach(() => {
  rail.on = true;
});
afterEach(cleanup);

describe('the bar leaves and comes back with a layer open', () => {
  it("shows the layer's buttons only, not the screen's under it", async () => {
    const redraw = await draw(<App live={false} />);
    expect(labels()).toEqual(['Options']);
    await redraw(<App live />);
    expect(labels()).toEqual(['Exit Live']);
    expect(bar.back).toBeNull();

    await showRail(false);
    await showRail(true);
    expect(labels()).toEqual(['Exit Live']);
    expect(bar.back).toBeNull();

    await redraw(<App live={false} />);
    expect(labels()).toEqual(['Options']);
    expect(bar.back?.label).toBe('Back to gigs');
  });

  it('the same when the screens opened before the bar was there', async () => {
    rail.on = false;
    const redraw = await draw(<App live={false} />);
    await redraw(<App live />);
    await showRail(true);
    expect(labels()).toEqual(['Exit Live']);
    await redraw(<App live={false} />);
    expect(labels()).toEqual(['Options']);
  });

  it('a Back and a search under a layer stay under it', async () => {
    const Layer = () => {
      useRailBack(() => {}, 'Close layer');
      return null;
    };
    const List = ({ open }: { open: boolean }) => {
      useRailBack(() => {}, 'Back to list');
      useRailSearch({ label: 'Search', value: '', onChange: () => {} });
      return open ? <Layer /> : null;
    };
    const redraw = await draw(<><Host /><List open={false} /></>);
    expect(bar.search).toBeTruthy();
    await redraw(<><Host /><List open /></>);
    await showRail(false);
    await showRail(true);
    expect(bar.back?.label).toBe('Close layer');
    expect(bar.search).toBeNull();
  });

  it('a layer that closes and opens again still comes on top', async () => {
    const Toggled = ({ on }: { on: boolean }) => {
      useRailBack(on ? () => {} : undefined, 'First');
      return null;
    };
    const Second = () => {
      useRailBack(() => {}, 'Second');
      return null;
    };
    const redraw = await draw(<><Host /><Toggled on /><Second /></>);
    expect(bar.back?.label).toBe('Second');
    await redraw(<><Host /><Toggled on={false} /><Second /></>);
    await redraw(<><Host /><Toggled on /><Second /></>);
    expect(bar.back?.label).toBe('First');
  });
});
