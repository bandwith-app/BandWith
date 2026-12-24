/**
 * Codex #297 r7 M3: on a browser without crypto.randomUUID, "Only this date"
 * sent `${Date.now()}-${Math.random()}` to a Postgres uuid parameter, so every
 * move from that editor failed. One shared helper builds a real v4 from
 * crypto.getRandomValues; every request id of #297 uses it.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import overviewSheets from '@/app/components/event/edit/OverviewEditSheets.tsx?raw';
import wizard from '@/app/components/rehearsal/RehearsalCreationWizard.tsx?raw';
import skipService from '@/lib/services/rehearsalSkip.ts?raw';
import pollService from '@/lib/services/rehearsalPolls.ts?raw';
import app from '@/app/AuthenticatedApp.tsx?raw';
import personalGig from '@/app/components/modals/PersonalGigModal.tsx?raw';
import gigForm from '@/app/components/dashboard/CreateEventModal.tsx?raw';
import setlistSets from '@/lib/setlistSets.ts?raw';
import syncQueue from '@/lib/offline/syncQueue.ts?raw';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const real = globalThis.crypto;

afterEach(() => {
  Object.defineProperty(globalThis, 'crypto', { value: real, configurable: true, writable: true });
  vi.resetModules();
});

describe('newUuid', () => {
  it('without crypto.randomUUID: a v4 uuid from getRandomValues', async () => {
    const getRandomValues = vi.fn((a: Uint8Array) => { a.fill(0xab); return a; });
    Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues }, configurable: true, writable: true });
    const { newUuid } = await import('../uuid');
    const v = newUuid();
    expect(v).toMatch(V4);
    expect(getRandomValues).toHaveBeenCalled();
    expect(v).toBe('abababab-abab-4bab-abab-abababababab');
  });

  it('with no crypto at all: still a v4 uuid', async () => {
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
    const { newUuid } = await import('../uuid');
    expect(newUuid()).toMatch(V4);
  });

  it('the poll publish request id is one too', async () => {
    Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues: (a: Uint8Array) => a.fill(7) }, configurable: true, writable: true });
    const { newPublishRequestId } = await import('../services/rehearsalPolls');
    expect(newPublishRequestId()).toMatch(V4);
  });

  it('every request id of the move / delete / publish flows comes from it', () => {
    const files: Record<string, string> = { overviewSheets, wizard, skipService, pollService, app };
    for (const [f, src] of Object.entries(files)) {
      expect(src, f).toMatch(/from ['"]@\/lib\/uuid['"]/);
      expect(src, f).not.toMatch(/\$\{Date\.now\(\)\}-\$\{Math\.random\(\)\}/);
      expect(src, f).not.toMatch(/xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx/);
    }
  });
});

describe('newOfflineId (CodeQL js/insecure-randomness on #744)', () => {
  it.each([
    ['randomUUID', { randomUUID: vi.fn(() => '11111111-1111-4111-8111-111111111111') }],
    ['getRandomValues only (old WebViews)', { getRandomValues: vi.fn((a: Uint8Array) => a.fill(0xab)) }],
  ])('comes from crypto.%s, never from Math.random', async (_name, crypto) => {
    Object.defineProperty(globalThis, 'crypto', { value: crypto, configurable: true, writable: true });
    const random = vi.spyOn(Math, 'random');
    const { newOfflineId, newRowKey } = await import('../uuid');
    // The prefix is how the app and the queue know a row that is not on the server yet.
    expect(newOfflineId('offline_ev_')).toMatch(/^offline_ev_[0-9a-f-]{32,36}$/);
    expect(newOfflineId()).toMatch(/^offline_[0-9a-f-]{32,36}$/);
    expect(newRowKey('song')).toMatch(/^song-[0-9a-f-]{32,36}$/);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('every offline id is made there', () => {
    for (const [f, src] of Object.entries({ app, personalGig, syncQueue })) {
      expect(src, f).not.toMatch(/`offline_[^`]*Math\.random/);
      expect(src, f).toMatch(/newOfflineId\(/);
    }
  });

  it('the rows of the gig form get their keys there too', () => {
    expect(gigForm).not.toMatch(/Math\.random/);
    expect(gigForm.match(/newRowKey\(/g)).toHaveLength(3);
    expect(setlistSets).not.toMatch(/Math\.random/);
    expect(setlistSets).toMatch(/newRowKey\(/);
  });
});

/**
 * 1.1.0, Android with an old system WebView (before Chrome 92): adding a to-do on a gig's page
 * stopped with "crypto.randomUUID is not a function" (client_errors, 12-24).
 */
describe('nothing calls crypto.randomUUID without checking that it is there', () => {
  const sources = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

  it('every file that calls it checks for it first', () => {
    const bare = Object.entries(sources)
      .filter(([file]) => !file.includes('/__tests__/') && !file.startsWith('/src/test/'))
      .filter(([, code]) => /\bcrypto\.randomUUID\(\)/.test(code))
      .filter(([, code]) => !/'randomUUID' in crypto|typeof (crypto|c)\.randomUUID === 'function'/.test(code))
      .map(([file]) => file);
    // The venue search runs it in a try: without it, the search goes on with no session token.
    expect(bare).toEqual(['/src/app/components/ui/VenueAutocomplete.tsx']);
  });

  it('a gig\'s to-dos become a list on a WebView without it', async () => {
    Object.defineProperty(globalThis, 'crypto', { value: { getRandomValues: (a: Uint8Array) => a.fill(9) }, configurable: true, writable: true });
    const { listFromTodos } = await import('../services/taskTemplates');
    const [row] = listFromTodos([{ title: 'Pack the PA', due_date: null, required: false, assignee_ids: [] }], null);
    expect(row.id).toMatch(V4);
  });
});
