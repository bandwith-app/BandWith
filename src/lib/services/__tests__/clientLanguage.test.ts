/** Dec 26: a reminder to a client with no accepted quote went out in the admin's language. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ own: null as unknown, pages: [] as unknown[], fail: false }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => {
      if (db.fail) throw new Error('offline');
      const q: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'neq', 'order']) q[k] = () => q;
      q.maybeSingle = async () => ({ data: db.own, error: null });
      q.limit = async () => ({ data: db.pages, error: null });
      return q;
    },
  },
}));

import { rememberDocLanguage } from '@/lib/i18n/docLanguage';
import { clientLanguage } from '../clientLanguage';

const nora = { bandId: 'b1', email: 'nora@example.com', name: 'Nora Patel' };
const page = (lang: string, name: string, email: string | null) => ({ lang, recipient_name: name, recipient_email: email });

describe('clientLanguage', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.assign(db, { own: null, pages: [], fail: false });
  });

  it('the quote’s first, then the last one used with them, on this device or in the band', async () => {
    db.pages = [page('de', 'Ana Ruiz', 'ana@example.com'), page('fr', 'Nora Patel', 'NORA@example.com'), page('it', 'Nora Patel', 'nora@example.com')];
    expect(await clientLanguage(nora)).toBe('fr');
    rememberDocLanguage('nora@example.com', 'pt');
    expect(await clientLanguage(nora)).toBe('pt');
    db.own = { lang: 'es' };
    expect(await clientLanguage({ ...nora, quoteId: 'q1' })).toBe('es');
  });

  it('the same name with another email is somebody else', async () => {
    db.pages = [page('fr', 'Nora Patel', 'other@example.com')];
    expect(await clientLanguage(nora)).toBeNull();
    expect(await clientLanguage({ ...nora, email: '' })).toBe('fr');
  });

  it('nobody has said, or it can’t be read: null, never the app’s', async () => {
    expect(await clientLanguage(nora)).toBeNull();
    db.fail = true;
    expect(await clientLanguage({ ...nora, quoteId: 'q1' })).toBeNull();
  });
});
