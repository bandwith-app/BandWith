import { useCallback, useEffect, useRef, useState } from 'react';
import type { EventMember } from '@/lib/services/events';

/** The user's own answer to one gig or rehearsal, as its page shows it. */
export interface PageAnswer {
  /** Their row in the lineup; null: they aren't in it. */
  membership: EventMember | null;
  /** An answer given with no signal, still waiting on this phone (C-14). */
  waiting: 'confirmed' | 'declined' | null;
}

/**
 * The answer of every gig page open, the one on screen and those waiting beneath it, each under its own
 * event: a page in front that closes takes nothing from the one Back returns to, and a late reply can't
 * land on another gig.
 *
 * - `openId`: the event of the gig on screen (null: none). Its answer is read when it opens and each
 *   time it comes back; until then it shows what was known before.
 * - `isOpen`: is this event's page open, on screen or beneath? The others are forgotten.
 * - `read`: the answer now, given the one shown so far.
 */
export function usePageAnswers({ openId, userId, isOpen, read }: {
  openId: string | null;
  userId: string | null;
  isOpen: (eventId: string) => boolean;
  read: (eventId: string, userId: string, known: PageAnswer | undefined) => Promise<PageAnswer>;
}) {
  const answers = useRef<Record<string, PageAnswer>>({});
  const [, render] = useState(0);
  // What the page shows changed (an answer, a newer read): a read asked for before it is old.
  const turns = useRef<Record<string, number>>({});
  const sending = useRef<string | null>(null);
  const latest = useRef({ isOpen, read, userId });
  latest.current = { isOpen, read, userId };

  const put = useCallback((eventId: string, next: PageAnswer) => {
    answers.current = { ...answers.current, [eventId]: next };
    render((n) => n + 1);
  }, []);

  const reload = useCallback(async (eventId: string): Promise<void> => {
    const me = latest.current.userId;
    if (!me) return;
    const turn = (turns.current[eventId] ?? 0) + 1;
    turns.current[eventId] = turn;
    const next = await latest.current.read(eventId, me, answers.current[eventId]);
    if (turns.current[eventId] !== turn || latest.current.userId !== me || !latest.current.isOpen(eventId)) return;
    // On its way to the server: the answer given stands until it is saved or refused
    // (closed and opened again meanwhile, the page has none to keep).
    if (sending.current === eventId && answers.current[eventId]) return;
    put(eventId, next);
  }, [put]);

  /** The answer of a gig already read changes, on screen or beneath (nothing to change before its first read). */
  const change = useCallback((eventId: string | null | undefined, to: (cur: PageAnswer) => PageAnswer) => {
    const cur = eventId ? answers.current[eventId] : undefined;
    if (!eventId || !cur) return;
    const next = to(cur);
    if (next === cur) return;
    turns.current[eventId] = (turns.current[eventId] ?? 0) + 1;
    put(eventId, next);
  }, [put]);

  // Another account: nothing of the one before.
  const owner = useRef(userId);
  if (owner.current !== userId) {
    owner.current = userId;
    answers.current = {};
  }

  useEffect(() => {
    for (const id of Object.keys(answers.current)) {
      // Not its turns: a read of the page closed must stay older than those of the page opened again.
      if (!latest.current.isOpen(id)) delete answers.current[id];
    }
    if (openId && userId) void reload(openId);
  }, [openId, userId, reload]);

  return { answer: openId ? answers.current[openId] : undefined, known: answers, reload, change, sending };
}
