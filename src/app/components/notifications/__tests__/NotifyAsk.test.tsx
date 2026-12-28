// @vitest-environment jsdom
/** Walk L5: the system asked for notifications on the first signed-in screen, with no word on why. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let status = 'prompt';
const ask = vi.fn(async (_id: string) => {});
vi.mock('@/lib/services/pushNotifications', () => ({
  isNative: () => true,
  checkPushPermissions: async () => status,
  askNotificationPermission: (id: string) => ask(id),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import { noteNotifyMoment, notifyAskDue, notifyNotNow } from '@/lib/notifyAsk';
import { NotifyAsk } from '../NotifyAsk';

beforeEach(() => {
  localStorage.clear();
  status = 'prompt';
  ask.mockClear();
});
afterEach(cleanup);
const tick = () => act(async () => {});
const sheet = () => screen.queryByTestId('notify-ask');

describe('when the permission is asked', () => {
  it('not on the first signed-in screen; on the second day', async () => {
    render(<NotifyAsk />);
    await tick();
    expect(sheet()).toBeNull();
    expect(notifyAskDue('2999-01-01')).toBe('day');
  });

  it('after a gig is made, with a line on why; the system only after "Turn on"', async () => {
    render(<NotifyAsk />);
    await tick();
    act(() => noteNotifyMoment());
    await tick();
    expect(screen.getByText('So you hear when you’re called for a gig.')).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(ask).toHaveBeenCalledWith('u1');
  });

  it('"Not now": again only at the next moment, twice at most', () => {
    notifyAskDue('2027-01-01');
    noteNotifyMoment();
    notifyNotNow();
    expect(notifyAskDue('2027-01-09')).toBeNull();
    noteNotifyMoment();
    expect(notifyAskDue('2027-01-09')).toBe('moment');
    notifyNotNow();
    noteNotifyMoment();
    expect(notifyAskDue('2027-01-09')).toBeNull();
  });

  it('never for who already answered the system', async () => {
    status = 'granted';
    noteNotifyMoment();
    render(<NotifyAsk />);
    await tick();
    expect(sheet()).toBeNull();
  });
});
