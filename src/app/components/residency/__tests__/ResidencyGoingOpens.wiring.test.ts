import { describe, it, expect } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';

// Codex 12-18 F7: Going on a residency with a night already declined opened the invite's first
// night, still declined ("You can't make it" right after Going). A residency answer opens the
// residency's page, every night with its own answer; any other invite opens its event.
describe('RSVP sheet: after Going on a residency', () => {
  const handler = (() => {
    const at = app.indexOf('onAccept={async (_note, shown) => {');
    expect(at).toBeGreaterThan(-1);
    return app.slice(at, app.indexOf('onDecline={', at));
  })();

  it('opens the residency page, not the invite\'s first night', () => {
    expect(handler).toMatch(/setOpenResidency\(\{\s*seriesId: openSeries\.seriesId/);
    const residencyAt = handler.indexOf('setOpenResidency(');
    const eventAt = handler.indexOf('navigateToEvent(navId)');
    expect(eventAt).toBeGreaterThan(residencyAt);
    expect(handler.slice(residencyAt, eventAt)).toMatch(/else if \(navId\)/);
  });
});
