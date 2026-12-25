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
    expect(body).toMatch(/if \(!isOpenEvent\(deletedId\)\) return;\s+closeEveryCopy\(nav, 'event', \(e\) => \(e as EventData\)\.eventId === deletedId && \(!onlyDay \|\| \(e as EventData\)\.date === onlyDay\)\);/);
    expect(body).toMatch(/const onlyDay = scope === 'date' \? selectedEvent\.date : null;/);
    expect(body).not.toMatch(/setSelectedEvent\(null\)/);
    // One date, a delete kept for later (offline), a quote with work left, the delete itself.
    expect(body.match(/closeDeleted\(\);/g)).toHaveLength(4);
  });
});

/**
 * A notification can put a second copy of a gig in front of its residency's page: whatever
 * closes the gig closes both, or the old one comes back under the person's hands.
 */
describe('what closes a gig closes every copy of it', () => {
  const part = (from: string, to: string) => {
    const at = src.indexOf(from);
    expect(at).toBeGreaterThan(0);
    return src.slice(at, src.indexOf(to, at));
  };
  it.each([
    ['another band', 'const prevShownBandRef = useRef', '}, [shownBandId]);'],
    ['a gig that changed meanwhile', "if (outcome === 'changed') {", 'throw new UserError'],
    ['a declined invitation', 'const closeAnswered = () => {', 'showOwnAnswer('],
  ])('%s', (_name, from, to) => {
    const code = part(from, to);
    expect(code).toMatch(/closeEveryCopy\(nav, 'event'/);
    expect(code).not.toMatch(/setSelectedEvent\(null\)/);
  });
});
