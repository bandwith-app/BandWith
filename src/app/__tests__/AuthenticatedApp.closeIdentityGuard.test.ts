/**
 * Dec 20 feedback 21 (review): on open Duo, closing the hub also closed the
 * profile pane beside it without asking, losing a typed name. The close goes
 * through runGuarded whenever the profile pane is open.
 */
import { describe, it, expect } from 'vitest';
import source from '../AuthenticatedApp.tsx?raw';

describe('closing the hub with the profile pane open (21)', () => {
  it('asks the profile first (runGuarded) on open Duo', () => {
    const start = source.indexOf('const closeIdentity = () =>');
    expect(start).toBeGreaterThan(-1);
    const body = source.slice(start, source.indexOf('\n  };', start));
    expect(body).toMatch(/if \(twoPane && showEditProfile\) runGuarded\(close\)/);
  });
});
