/** "Open the quote" on the accepted card: closing the quote goes back where the person was. */
import { describe, expect, it } from 'vitest';
import { navigateToNotificationTarget } from '../notificationRouting';

const sent = (back?: boolean) => {
  let detail: Record<string, unknown> = {};
  const on = (e: Event) => { detail = (e as CustomEvent).detail; };
  window.addEventListener('push-navigate', on);
  navigateToNotificationTarget({ screen: 'quotes', quoteId: 'q1' }, 'b1', 'n1', back);
  window.removeEventListener('push-navigate', on);
  return detail;
};

describe('a card asking for one thing', () => {
  it('says the way back is where the person is', () => {
    expect(sent(true)).toMatchObject({ screen: 'quotes', quoteId: 'q1', back: true });
  });
  it('a push or an inbox row says nothing', () => {
    expect(sent()).not.toHaveProperty('back');
  });
});
