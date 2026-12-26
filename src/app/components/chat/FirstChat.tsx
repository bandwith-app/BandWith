import React from 'react';
import type { ChatItem } from '@/app/data/chats';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { useT } from '@/lib/i18n';

/**
 * iPhone Duo as a laptop: the chat to read first stands large on the Display, over the list on the Deck,
 * as the first to-do and the first notice do. Only to read: its row, to open it, is in the list.
 */
export const FirstChat: React.FC<{ chats: ChatItem[] }> = ({ chats }) => {
  const t = useT();
  const laptop = useLaptopPose();
  const chat = chats.find((c) => c.unread > 0) ?? chats[0];
  if (!laptop || !chat) return null;
  return (
    <div aria-hidden data-testid="first-chat" className="mt-auto pt-3 flex flex-col gap-2 min-w-0" style={{ paddingBottom: 'calc(var(--bw-deck-top) - var(--bw-display-h))' }}>
      <span className="bw-label-sm text-muted-foreground">
        {[chat.unread > 0 ? t('{count} unread', { count: chat.unread }) : null, chat.time].filter(Boolean).join(' · ')}
      </span>
      <span className="bw-display-lg line-clamp-2 [overflow-wrap:anywhere]">{chat.name}</span>
      <span className="text-[22px] leading-[1.3] tracking-[-0.01em] line-clamp-3 [overflow-wrap:anywhere]">{chat.lastMessage || t('No messages yet')}</span>
    </div>
  );
};
