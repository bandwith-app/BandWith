/**
 * 12-20 #230: on the web (not the phone app) there is no push. The status says
 * only what works there; the phone app keeps its wording.
 */
import { describe, it, expect } from 'vitest';
import { notificationStatusText } from '../notificationStatus';

const t = (k: string) => k;

describe('notification status (#230)', () => {
  it('on the web: email only, whatever the push choice', () => {
    expect(notificationStatusText(t, { push: true, email: true, web: true })).toBe('Email on');
    expect(notificationStatusText(t, { push: false, email: true, web: true })).toBe('Email on');
    expect(notificationStatusText(t, { push: true, email: false, web: true })).toBe('Email off');
    expect(notificationStatusText(t, { push: false, email: false, web: true })).toBe('Email off');
  });

  it('in the phone app: unchanged', () => {
    expect(notificationStatusText(t, { push: true, email: true })).toBe('Push and email on');
    expect(notificationStatusText(t, { push: true, email: false })).toBe('Push on, email off');
    expect(notificationStatusText(t, { push: false, email: true })).toBe('Push off, email on');
    expect(notificationStatusText(t, { push: false, email: false })).toBe('Push and email off');
    expect(notificationStatusText(t, { push: true, email: true, pushBlocked: true })).toBe('Push off on this device, email on');
  });
});
