import { describe, expect, it } from 'vitest';

describe('the inbox decline choice belongs to one invite (Codex audit 12-17 #12)', () => {
  it('is cleared whenever the RSVP sheet closes (answered, sent or dismissed)', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    expect(src).toMatch(/useEffect\(\(\) => \{\s*if \(!rsvpNotification\) setRsvpPreset\(undefined\);\s*\}, \[rsvpNotification\]\);/);
  });
});
