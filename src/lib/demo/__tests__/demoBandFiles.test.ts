import { describe, expect, it, vi } from 'vitest';

// Codex re-review 2 of #705 (12-17, item 7): the demo's Storage remove()
// answered an empty list, so a band file deleted in the demo kept its row
// ("wasn't deleted") once deleteBandFile checked what Storage removed.
vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  return { supabase: createDemoClient() };
});

import { supabase } from '@/lib/supabase';
import { DEMO_USER } from '@/lib/demo/seed';
import { deleteBandFile, listBandFiles, uploadBandFile } from '@/lib/services/bandFiles';

const db = supabase as any;

describe('demo: band files', () => {
  it('Storage remove() names what it removed', async () => {
    const { data, error } = await db.storage.from('band-files').remove(['b1/a.pdf', 'b1/b.pdf']);
    expect(error).toBeNull();
    expect((data as Array<{ name: string }>).map((o) => o.name)).toEqual(['b1/a.pdf', 'b1/b.pdf']);
  });

  it('an admin uploads a file and deletes it', async () => {
    const { data: mine } = await db.from('band_members').select('band_id, user_id, role');
    const band = (mine as any[]).find((m) => m.user_id === DEMO_USER.id && m.role === 'admin').band_id as string;
    const up = await uploadBandFile(band, new File(['%PDF'], 'Load-in.pdf', { type: 'application/pdf' }), DEMO_USER.id);
    expect(up.error).toBeNull();
    expect(await deleteBandFile(up.file!)).toEqual({ error: null });
    expect((await listBandFiles(band)).files.some((f) => f.id === up.file!.id)).toBe(false);
  });
});
