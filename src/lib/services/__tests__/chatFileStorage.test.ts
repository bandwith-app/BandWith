import { describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ body: null as Blob | null, opts: null as Record<string, unknown> | null }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: async (_path: string, body: Blob, opts: Record<string, unknown>) => {
          sent.body = body;
          sent.opts = opts;
          return { error: null };
        },
      }),
    },
  },
}));

import { uploadChatFile } from '../chatFileStorage';
import { checkChatFile } from '@/lib/chatFiles';

/**
 * Feedback 12-20 #223 (review of #726): Storage checks a File's own type,
 * not the contentType option, so a file the device gave no type (or another
 * name for it) goes up under the type the chat checked, or the bucket
 * refuses it every time.
 */
describe('uploadChatFile', () => {
  it('sends a file with no type under the type its name says', async () => {
    const file = new File(['x'], 'Stage plan.pptx', { type: '' });
    const check = checkChatFile(file);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    await uploadChatFile('c1/me/a.pptx', file, check.mime);
    expect(sent.body?.type).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
    expect((sent.body as File).name).toBe('Stage plan.pptx');
    expect(sent.opts?.upsert).toBe(false);
  });

  it('keeps a file already typed as checked', async () => {
    const file = new File(['x'], 'Rider.pdf', { type: 'application/pdf' });
    await uploadChatFile('c1/me/b.pdf', file, 'application/pdf');
    expect(sent.body).toBe(file);
  });

  it('another name for a type (audio/vnd.wave) goes as the bucket’s', async () => {
    const file = new File(['x'], 'Take 2.wav', { type: 'audio/vnd.wave' });
    await uploadChatFile('c1/me/c.wav', file, 'audio/wav');
    expect(sent.body?.type).toBe('audio/wav');
  });
});
