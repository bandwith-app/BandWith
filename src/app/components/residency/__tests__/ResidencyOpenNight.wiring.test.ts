import { describe, it, expect } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';

// Final total audit 12-18 #12: a night tapped on the residency page opens by its id, whatever
// the calendar shows (a type filter or a band pill hid it, and the tap only closed the page).
describe('Residency page: a night opens by its id', () => {
  const handler = (() => {
    const at = app.indexOf('onOpenNight={');
    expect(at).toBeGreaterThan(-1);
    return app.slice(at, app.indexOf('onNotify=', at));
  })();

  it('goes through navigateToEvent, never the filtered calendar list', () => {
    expect(handler).toMatch(/navigateToEvent\(eventId\)/);
    expect(handler).not.toMatch(/calendarEvents/);
  });

  it('the night it was opened from waits beneath it: the page closes and shows it', () => {
    expect(handler).toMatch(/if \(openEventLayer\?\.eventId === eventId\) \{ setOpenResidency\(null\); return; \}/);
  });
});
