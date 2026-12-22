/**
 * Dec 20 feedback 21 (review): with two panes, closing the hub also closes the
 * profile beside it, which lost a typed name. Every way out of the hub that
 * takes the profile with it goes through runGuarded (#738's navigation closes
 * them together).
 */
import { describe, it, expect } from 'vitest';
import source from '../AuthenticatedApp.tsx?raw';

const hub = source.slice(source.indexOf('<IdentityHub'), source.indexOf('/>', source.indexOf('onOpenDeputyGigs={')));

describe('leaving the hub with the profile pane open (21)', () => {
  it('its close and its pages ask first', () => {
    expect(hub).toMatch(/onClose=\{\(\) => runGuarded\(closeIdentity\)\}/);
    expect(hub).toMatch(/onEntityDetailClick=\{\(l\) => runGuarded\(/);
    expect(hub).toMatch(/onEditBand=\{\(\) => runGuarded\(/);
    expect(hub).toMatch(/onOpenDeputyGigs=\{\(\) => runGuarded\(/);
    // Settings goes through handleGridNav, which asks.
    expect(hub).toMatch(/handleGridNav\(section/);
    expect(source).toMatch(/const handleGridNav = \(item: string\) => runGuarded\(/);
  });

  it('rates and band branding open over it, so the profile beside it stays as typed', () => {
    expect(hub).toMatch(/onOpenBandSettings=\{\(\) => withBand\(\(\) => openPricingOver\('branding'\)\)\}/);
    expect(hub).toMatch(/onOpenPricing=\{\(\) => withBand\(\(\) => openPricingOver\('rates'\)\)\}/);
  });

  // Re-review: callers already inside runGuarded must not ask a second time.
  it('closeIdentity itself never asks (no double question from the rail or a notification)', () => {
    const start = source.indexOf('const closeIdentity = () =>');
    const line = source.slice(start, source.indexOf('\n', start));
    expect(line).not.toMatch(/runGuarded/);
  });
});

describe('an invitation push (203)', () => {
  it('says why when the invite is gone (openInviteNotice), not a plain Home', () => {
    const start = source.indexOf('d.screen === "invites") {');
    expect(source.slice(start, source.indexOf('} else if', start))).toMatch(/openInviteNotice\(d\.bandId\)/);
  });
});
