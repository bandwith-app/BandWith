/**
 * An answer given on a row (Home's Your turn, the inbox), with Undo.
 *
 * One tap answers. The answer is held here for the 10 s of Undo and then sent
 * (lib/deferredDelete's own clock and rules): undone, nobody was told anything.
 * It is sent at once when the app goes to the background, on sign-out, on a
 * band switch, and when the page it is about opens. One answer per event, so
 * Home and the inbox always say the same thing about it.
 *
 * After it is sent the row stays off the lists until they are read again
 * (`sent`): it never comes back for a moment as still to answer. Not saved: the
 * row is as it was, and `send` has said why.
 */
import { useSyncExternalStore } from 'react';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { flushDelete, isDeleting, scheduleDelete, undoDelete, UNDO_MS } from '@/lib/deferredDelete';

export type RowAnswer = 'yes' | 'no';

export interface GivenAnswer {
  answer: RowAnswer;
  /** waiting: Undo is offered; sending: on its way; sent: saved, the lists don't know yet. */
  state: 'waiting' | 'sending' | 'sent';
  /** Date.now() when it is sent. */
  dueAt: number;
}

/** How long a sent answer keeps its row off a list not read again yet. */
const SETTLE_MS = 20_000;
const NONE: Readonly<Record<string, GivenAnswer>> = {};
let given: Readonly<Record<string, GivenAnswer>> = NONE;
const listeners = new Set<() => void>();

const keyOf = (eventId: string) => `answer:${eventId}`;

function put(eventId: string, next: GivenAnswer | null) {
  const rest = { ...given };
  delete rest[eventId];
  given = next ? { ...rest, [eventId]: next } : rest;
  listeners.forEach((l) => l());
}

/** Answers for an event. `send` saves it, says what went wrong and rejects when nothing was saved. */
export function giveAnswer(eventId: string, answer: RowAnswer, send: () => Promise<void>): void {
  if (isDeleting(keyOf(eventId))) return;
  const mine: GivenAnswer = { answer, state: 'waiting', dueAt: Date.now() + UNDO_MS };
  put(eventId, mine);
  scheduleDelete({
    key: keyOf(eventId),
    label: '',
    quiet: true,
    run: async () => {
      put(eventId, { ...mine, state: 'sending' });
      try {
        await send();
      } catch {
        put(eventId, null);
        return { error: null };
      }
      const sent: GivenAnswer = { ...mine, state: 'sent' };
      put(eventId, sent);
      setTimeout(() => {
        if (given[eventId] === sent) put(eventId, null);
      }, SETTLE_MS);
      return { error: null };
    },
    restore: () => put(eventId, null),
  });
}

/** Takes it back: true when it had not been sent. */
export const undoAnswer = (eventId: string): boolean => undoDelete(keyOf(eventId));

/** Sends it now: the page it is about is opening. */
export const sendAnswerNow = (eventId: string): Promise<void> => flushDelete(keyOf(eventId));

export const givenAnswers = (): Readonly<Record<string, GivenAnswer>> => given;

/** The answers given on rows, by event id. */
export const useGivenAnswers = (): Readonly<Record<string, GivenAnswer>> =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    givenAnswers,
    givenAnswers,
  );

/** Forgets everything (another account, tests). */
export function resetRowAnswers(): void {
  given = NONE;
  listeners.forEach((l) => l());
}
onDeviceAccountLeaves(resetRowAnswers);
