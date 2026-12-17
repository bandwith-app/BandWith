import { describe, expect, it } from 'vitest';
import { markMessageErased } from '@/lib/chatMessages';
import type { Message } from '@/lib/services/chats';

const msg = (id: string, content: string, extra: Partial<Message> = {}): Message =>
  ({ id, chat_id: 'c', sender_id: 'u', content, created_at: '2026-12-17T10:00:00Z', deleted: false, ...extra }) as Message;

describe('a message deleted for everyone (Codex audit 12-17 #4)', () => {
  it('goes from its bubble and from every reply that quotes it', () => {
    const original = msg('m1', 'confidential fee is $900');
    const reply = msg('m2', 'ok', { reply_to_id: 'm1', reply_to: original });
    const other = msg('m3', 'hi', { reply_to_id: 'm9', reply_to: msg('m9', 'keep me') });
    const out = markMessageErased([original, reply, other], 'm1');
    expect(out[0]).toMatchObject({ deleted: true, content: '' });
    expect(out[1].reply_to).toMatchObject({ deleted: true, content: '' });
    expect(out[1].content).toBe('ok');
    expect(out[2].reply_to?.content).toBe('keep me');
    expect(JSON.stringify(out)).not.toContain('confidential');
  });

  it('the quote of a deleted message says so instead of disappearing', async () => {
    const src = (await import('@/app/components/chat/ChatDetailModal.tsx?raw')).default;
    expect(src).toMatch(/replyTo\.deleted \? t\('Message deleted'\) : replyTo\.content/);
    expect(src).toMatch(/markMessageErased\(prev, id\)/);
  });
});
