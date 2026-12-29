// Ninth walk F1: a wedding, bar or festival gig (its kind is its event_type) was missing from
// Riders & stage and from "For a gig", because the lists asked for event_type 'gig' only.
import { describe, expect, it, vi } from 'vitest';

const rows = [
  ['g', 'gig'], ['w', 'wedding'], ['b', 'bar'], ['f', 'festival'], ['r', 'rehearsal'], ['q', 'quote'],
].map(([id, event_type]) => ({ id, title: id, event_type, status: 'confirmed', event_date: '2099-06-12', date: '2099-06-12' }));

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let out: Record<string, unknown>[] = rows;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') return (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve({ data: out, error: null }).then(ok, no);
        if (prop === 'eq') return (col: string, v: unknown) => ((col === 'event_type' && (out = out.filter((r) => r.event_type === v))), b);
        if (prop === 'neq') return (col: string, v: unknown) => ((col === 'event_type' && (out = out.filter((r) => r.event_type !== v))), b);
        return () => b;
      },
    });
    return b;
  };
  return { supabase: { from: () => builder() }, isDemoMode: false };
});
vi.mock('@/lib/services/eventStage', () => ({ getEventRider: async () => ({ data: null, error: null }) }));

import { listRiderGigs } from '@/lib/services/bandRiders';
import { listUpcomingGigs } from '@/lib/services/rehearsalSubs';
import { yourTurn } from '@/lib/yourTurn';

const GIGS = ['b', 'f', 'g', 'w'];

describe('a gig with a kind is a gig', () => {
  it('is in Riders & stage', async () => expect((await listRiderGigs('band')).data.map((g) => g.id).sort()).toEqual(GIGS));
  it('is in "For a gig" of a new rehearsal', async () => expect((await listUpcomingGigs('band')).data.map((g) => g.id).sort()).toEqual(GIGS));
});

// The guard: event_type holds the gig's kind, so asking for 'gig' alone forgets most gigs.
// Ask isGigType (lib/gigKind), or leave out 'rehearsal' and 'quote'.
const ONLY_GIG = [/\.(eq|in)\(\s*["']event_type["']\s*,\s*\[?\s*["']gig["']/, /event_?[tT]ype\b[^\n;=!]{0,30}(===|!==|==|!=)\s*["']gig["']/];
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '/supabase/functions/**/*.ts', '!**/__tests__/**', '!**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
// Not the column: the app's own four (gig, rehearsal, quote, draft), read from the status or typed in the wizard.
const APP_KIND = new Set(['EventDetail.tsx', 'CreateEventModal.tsx', 'liveMode.ts']);

describe('nothing asks for event_type "gig" alone', () => {
  it('in the app and the edge functions', () => {
    expect(Object.keys(SOURCES).some((f) => f.startsWith('/supabase/functions/'))).toBe(true);
    const found = Object.entries(SOURCES).flatMap(([f, src]) =>
      APP_KIND.has(f.split('/').pop()!) ? [] : src.split('\n').flatMap((line, i) => (ONLY_GIG.some((r) => r.test(line)) ? [`${f}:${i + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });
});

// Home: a wedding is a gig, with a place to go.
describe('Your turn', () => {
  it('a gig with a kind is a gig', () => {
    const items = yourTurn({ today: '2099-06-01', userId: 'me', isAdmin: false, events: [{ id: 'w', title: 'Wedding', event_type: 'wedding', status: 'confirmed', event_date: '2099-06-12', band_id: 'b', venue_name: 'Glenwood Manor', venue_city: 'Rhinebeck' }], lineups: { w: [{ name: 'Me', userId: 'me', status: 'pending' }] } });
    const rsvp = items.find((i) => i.kind === 'rsvp') as { event: { type: string } } | undefined;
    expect(rsvp?.event.type).toBe('gig');
  });
});
