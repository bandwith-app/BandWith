import { describe, expect, it } from 'vitest';
import src from '../AuthenticatedApp.tsx?raw';

/**
 * Review of #743, R3-3: a whole series is deleted after its subs are read, so the admin may have
 * opened another event by then. The delete closes the page of the event it deleted, never another.
 */
const start = src.indexOf('const handleEventDelete = async');
const body = src.slice(start, src.indexOf('\n  };\n', start));

describe('handleEventDelete closes only the event it deleted', () => {
  it('every close goes through the check that it is still the open one', () => {
    expect(start).toBeGreaterThan(0);
    expect(body).toMatch(/const deletedId = selectedEvent\.eventId;/);
    expect(body).toMatch(/if \(!isOpenEvent\(deletedId\)\) return;\s+closeEveryCopy\(nav, 'event', \(e\) => \(e as EventData\)\.eventId === deletedId\);/);
    expect(body).not.toMatch(/setSelectedEvent\(null\)/);
    expect(body.match(/closeDeleted\(\);/g)).toHaveLength(3);
  });
});
