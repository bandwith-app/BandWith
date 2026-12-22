import { describe, it, expect, beforeEach } from 'vitest';

// Case 317: songs and setlists made offline carry an id made on the phone and
// may be sent twice (a reply lost). Like the real primary key, the demo
// refuses a row id it already has (23505), so the e2e proves one row each.

import { createDemoClient } from '../demoClient';

beforeEach(() => localStorage.clear());

const ID = '7d3a4c1e-0f5b-4a8e-9a61-3c2b1d0e9f47';

describe('demo: a second insert with the same row id is refused like the database', () => {
  it('songs', async () => {
    const client = createDemoClient() as any;
    const { data: bands } = await client.from('bands').select('id');
    const row = { id: ID, band_id: bands[0].id, title: 'Hudson River Waltz', status: 'ready' };
    const first = await client.from('songs').insert(row).select().single();
    expect(first.error).toBeNull();
    const again = await client.from('songs').insert(row).select().single();
    expect(again.error?.code).toBe('23505');
    const { data } = await client.from('songs').select('id').eq('id', ID);
    expect(data).toHaveLength(1);
  });

  it('setlists', async () => {
    const client = createDemoClient() as any;
    const { data: bands } = await client.from('bands').select('id');
    const row = { id: ID, band_id: bands[0].id, name: 'Asbury Park Friday', is_template: false };
    expect((await client.from('setlists').insert(row).select().single()).error).toBeNull();
    expect((await client.from('setlists').insert(row).select().single()).error?.code).toBe('23505');
    const { data } = await client.from('setlists').select('id').eq('id', ID);
    expect(data).toHaveLength(1);
  });

  // Final audit M6: a new note is inserted first, so one sent twice must meet itself.
  it('rehearsal notes', async () => {
    const client = createDemoClient() as any;
    const { data: events } = await client.from('events').select('id, band_id, date').eq('event_type', 'rehearsal');
    const row = { id: ID, band_id: events[0].band_id, event_id: events[0].id, occurrence_date: events[0].date, body: 'Slower intro', scope: 'band', status: 'open' };
    expect((await client.from('rehearsal_notes').insert(row)).error).toBeNull();
    expect((await client.from('rehearsal_notes').insert(row)).error?.code).toBe('23505');
    const { data } = await client.from('rehearsal_notes').select('id').eq('id', ID);
    expect(data).toHaveLength(1);
  });
});
