// A rehearsal locked in from a poll, one toast with all of it: the songs not
// saved (119) and nobody told with Send it again (272) can happen together.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: toast }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { sayLockedIn } from '../rehearsalPolls';

const songs = { songs: 6, link: false };
const none = { songs: 0, link: false };

describe('sayLockedIn', () => {
  beforeEach(() => toast.mockReset());

  it('songs not saved and nobody told: both said, with Send it again', async () => {
    const show = vi.fn();
    const retry = vi.fn(async () => true);
    sayLockedIn({ unsaved: songs, unsent: { retry } }, 'Done!', show);
    expect(show).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledTimes(1);
    const [text, type, action] = toast.mock.calls[0];
    expect(text).toBe('Rehearsal confirmed, but its 6 songs weren’t saved. Open it to try again. The band wasn’t told.');
    expect(type).toBe('error');
    expect(action.label).toBe('Send it again');
    await action.onClick();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenLastCalledWith('The band is told.', 'success');
  });

  it('only one of them: that one; none: done', () => {
    const show = vi.fn();
    sayLockedIn({ unsaved: none, unsent: { retry: vi.fn() } }, 'Done!', show);
    expect(toast.mock.calls[0][0]).toBe('Rehearsal scheduled. The band wasn’t told.');
    sayLockedIn({ unsaved: songs }, 'Done!', show);
    expect(show).toHaveBeenLastCalledWith('Rehearsal confirmed, but its 6 songs weren’t saved. Open it to try again.', 'error');
    sayLockedIn({ unsaved: none }, 'Done!', show);
    expect(show).toHaveBeenLastCalledWith('Done!', 'success');
    expect(toast).toHaveBeenCalledTimes(1);
  });

  // Run 7, a phone on its side: "Open it to try again" stood over the very row to open.
  it('"Open it to try again" has the button that opens it; with nothing to try again, none', () => {
    const show = vi.fn();
    const open = vi.fn();
    sayLockedIn({ unsaved: songs }, 'Done!', show, open);
    const action = show.mock.lastCall![2];
    expect(action.label).toBe('Open');
    action.onClick();
    expect(open).toHaveBeenCalledTimes(1);
    sayLockedIn({ unsaved: { songs: 0, link: true } }, 'Done!', show, open);
    expect(show).toHaveBeenLastCalledWith('Rehearsal confirmed, but the poll couldn’t be linked to it.', 'error');
  });
});
