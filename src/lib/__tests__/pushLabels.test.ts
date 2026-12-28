import { describe, it, expect } from 'vitest';
import { apnsExpiration, localizePushLabel, pushLanguage, pushCollapseId, pushKeepSeconds, pushThreadId, withBandName } from '../pushLabels';
import sendPush from '../../../supabase/functions/send-push/index.ts?raw';

describe('push labels', () => {
  it('reads the reader language from the profile', () => {
    expect(pushLanguage('it')).toBe('it');
    expect(pushLanguage('pt-BR')).toBe('pt');
    expect(pushLanguage('en')).toBeNull();
    expect(pushLanguage(null)).toBeNull();
  });

  it('translates the label and keeps the event title', () => {
    expect(localizePushLabel('Gig Alert · Summer Fest', 'it')).toBe('Avviso gig · Summer Fest');
    expect(localizePushLabel('Private Message', 'de')).toBe('Private Nachricht');
    expect(localizePushLabel('Band Chat', 'fr')).toBe('Discussion du groupe');
  });

  it('leaves band names, unknown labels and English as they are', () => {
    expect(localizePushLabel('Velvet Static', 'es')).toBe('Velvet Static');
    expect(localizePushLabel('Gig Alert · Summer Fest', null)).toBe('Gig Alert · Summer Fest');
    expect(localizePushLabel(undefined, 'it')).toBeUndefined();
  });

  it("collapses duplicate invites, a burst of a gig's changes and a poll's notices (b8 12-20 #279 #287)", () => {
    expect(pushCollapseId('event_invite', { event_id: 'e1' })).toBe('invite:e1');
    // "Gig confirmed" (351): one per gig. A musician's "yes", the same type, stays on its own.
    expect(pushCollapseId('event_confirmed', { event_id: 'e1', gig_confirmed: true })).toBe('confirmed:e1');
    expect(pushCollapseId('event_confirmed', { event_id: 'e1', response: 'confirmed' })).toBeUndefined();
    // The second change within two minutes is sent again with both: it replaces the first on the phone.
    for (const [type, data] of [['event_update', { event_id: 'e1' }], ['deputy_gig_changed', { deputy_request_id: 'r1', kind: 'changed' }]] as const) {
      const first = pushCollapseId(type, { ...data, notification_id: 'n1' });
      expect(first).toBeTruthy();
      expect(pushCollapseId(type, { ...data, notification_id: 'n2', replaces: ['n1'], push_key: 'n1' })).toBe(first);
      expect(pushCollapseId(type, { ...data, notification_id: 'n3', replaces: ['n2'], push_key: 'n1' })).toBe(first);
      // A change hours later is another one: the first, unread, stays on the phone.
      expect(pushCollapseId(type, { ...data, notification_id: 'n9' })).not.toBe(first);
      expect(pushCollapseId(type, data)).toBeUndefined();
    }
    // Put back as planned: it takes the place of the question, on the phone too.
    expect(pushCollapseId('event_update', { event_id: 'e1', was_question: true, push_key: 'n1', notification_id: 'n2' })).toBe('invite:e1');
    // Who said no is only told where the gig is now (258): the last one is the true one.
    expect(pushCollapseId('event_update', { event_id: 'e1', kind: 'date_changed_declined', notification_id: 'n1' })).toBe('declined:e1');
    expect(pushCollapseId('event_update', { event_id: 'e1', kind: 'date_changed_declined', notification_id: 'n2' })).toBe('declined:e1');
    // "Poll cancelled" or "Rehearsal confirmed" replaces "Vote".
    expect(pushCollapseId('rehearsal_poll', { poll_id: 'p1' })).toBe('poll:p1');
    expect(pushCollapseId('rehearsal_poll_cancelled', { poll_id: 'p1' })).toBe('poll:p1');
    expect(pushCollapseId('rehearsal_poll_finalized', { poll_id: 'p1' })).toBe('poll:p1');
    expect(pushCollapseId('event_update', {})).toBeUndefined();
    expect(pushCollapseId('chat_message', { chat_id: 'c1', tag: 'Direct Message' })).toBeUndefined();
    expect(pushCollapseId('member_dropped_out', { event_id: 'e1', tag: 'Gig Alert' })).toBeUndefined();
  });

  it('an iPhone that is off gets the push later: Apple keeps it (b8 12-20 #281)', () => {
    const now = Date.UTC(2026, 11, 21, 15, 0, 0);
    expect(apnsExpiration('event_update', now)).toBe(String(now / 1000 + 72 * 3600));
    expect(apnsExpiration('event_cancelled', now)).toBe(String(now / 1000 + 72 * 3600));
    expect(apnsExpiration('chat_message', now)).toBe(String(now / 1000 + 24 * 3600));
    expect(apnsExpiration('event_reminder', now)).toBe(String(now / 1000 + 12 * 3600));
    expect(pushKeepSeconds(undefined)).toBe(72 * 3600);
    // send-push sends it, never 0 (tried once, dropped when the phone is off).
    expect(sendPush).not.toMatch(/'apns-expiration': '0'/);
    expect(sendPush).toMatch(/'apns-expiration': expiration/);
    expect(sendPush).toMatch(/apnsExpiration\(notificationType\)/);
  });

  it('groups by chat, then by event', () => {
    expect(pushThreadId({ chat_id: 'c1', event_id: 'e1' })).toBe('chat:c1');
    expect(pushThreadId({ event_id: 'e1' })).toBe('event:e1');
    expect(pushThreadId({})).toBeUndefined();
  });

  it('names the band on a push that is not a chat (more than one band: which one?)', () => {
    expect(withBandName('Rehearsal · Weekly rehearsal', 'Hudson Horns')).toBe('Hudson Horns · Rehearsal · Weekly rehearsal');
    expect(withBandName(undefined, 'Hudson Horns')).toBe('Hudson Horns');
    expect(withBandName('Prova · Weekly rehearsal', '  ')).toBe('Prova · Weekly rehearsal');
    expect(withBandName('Rehearsal', null)).toBe('Rehearsal');
    // Already there (a chat subtitle is the band name): never twice.
    expect(withBandName('Hudson Horns', 'Hudson Horns')).toBe('Hudson Horns');
    expect(withBandName('Gig Alert · hudson horns', 'Hudson Horns')).toBe('Gig Alert · hudson horns');
  });

  it('stacks a band\'s notices together; a chat keeps its own stack', () => {
    expect(pushThreadId({ band_id: 'b1', event_id: 'e1' })).toBe('band:b1');
    expect(pushThreadId({ band_id: 'b1', chat_id: 'c1' })).toBe('chat:c1');
  });

  it('send-push puts the band name on every push that is not a chat', () => {
    expect(sendPush).toMatch(/withBandName\(\s*localizePushLabel\(/);
    expect(sendPush).toMatch(/from\('bands'\)\s*\.select\('name'\)/);
  });
});

