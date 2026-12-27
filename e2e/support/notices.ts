import type { App } from '../fixtures';
import { SEED } from './flows';

export const NOTICE = 'We couldn’t email Noa B.';

/** "We couldn't email Noa" (292), the notice a push opens by itself. No invitation or poll waiting: the pop-up of the first one unread comes over any page, once after each start. */
export const withNotice = (app: App) =>
  app.editDb((db) => {
    const band = db.events.find((e) => e.title === SEED.wedding)!.band_id;
    db.notifications = (db.notifications ?? []).filter((n) => !['event_invite', 'rehearsal_poll', 'rehearsal_proposal'].includes(String(n.type)));
    db.notifications = [
      {
        id: '20000000-0000-4000-8000-000000000b10', user_id: db.band_members.find((m) => m.band_id === band && m.role === 'admin')!.user_id, band_id: band, type: 'system',
        title: NOTICE, body: 'Hudson Valley Wedding: send them a message.', read: false, priority: 'high', created_at: '2026-11-16T14:00:00.000Z',
        data: { kind: 'sub_not_emailed', server: true, email_kind: 'cancelled', event_id: db.events.find((e) => e.title === SEED.wedding)!.id, band_id: band, band_name: 'Velvet Static', deputy_name: 'Noa B.', email: null, phone: '+10000000002', event_title: SEED.wedding, event_date: '2026-11-21', role: 'Drums' },
      },
      ...db.notifications,
    ];
  });
