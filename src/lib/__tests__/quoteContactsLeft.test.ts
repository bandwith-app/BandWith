import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: async () => ({ data: [{ private: {} }], error: null }) }));
import { contactsOverGig } from '../quoteContacts';
import { clearOfflineCache } from '../offline/storage';

beforeEach(() => localStorage.clear());

// A save that never reached its gig keeps the client's earlier contacts on the device: signing out takes them away.
it('the contacts kept for a quote go with the account', async () => {
  await contactsOverGig('gig-1', 'quote-1', { clientEmail: 'bob@example.com' }, { clientEmail: 'anna@example.com' });
  expect(localStorage.getItem('bw:quote-contacts:quote-1')).toContain('anna@example.com');
  await clearOfflineCache('bw:', { keepPendingWrites: true });
  expect(localStorage.length).toBe(0);
});
