import { useEffect, useRef } from 'react';

/**
 * A long form keeps a draft on the device while it is being typed (Dec 20
 * feedback: 24 reload, 147 reply to the client, 164 contract, 226 chat
 * message): a reload, the app being closed by the phone, or leaving and
 * coming back finds the text as it was left.
 *
 * Drafts live in localStorage under `bw:form-draft:v1:<key>`; the key names
 * the form and what it edits, and should include the user and band
 * (`formDraftKey('chat', userId, chatId)`), so another account on the same
 * device never sees them. Sign-out clears every `bw:` key (clearOfflineCache), so the
 * drafts go with it.
 *
 * A device that can't store one (full or blocked storage): the text stays in memory until the app
 * closes, and the writer is told (`writeFormDraft` false), so "Save draft" never claims it.
 *
 * New gig keeps its own drafts (wizardDrafts.ts), listed on Home.
 */
const PREFIX = 'bw:form-draft:v1:';
const CHANGED = 'bw:form-drafts-changed';
/** Drafts older than this are dropped when read. */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** What the device could not store, by key: newer than the copy it may still hold. */
const unstored = new Map<string, string>();

/** The text of a "Save draft" the device could not keep (`userMessage` says it in words). */
export const DRAFT_NOT_STORED = 'BW_DRAFT_NOT_STORED';

export interface FormDraft<T> {
  value: T;
  savedAt: string;
}

/** `formDraftKey('quote-reply', userId, quoteId)` → "quote-reply:<user>:<quote>". */
export function formDraftKey(form: string, ...parts: Array<string | number | null | undefined>): string | null {
  if (parts.some((p) => p === null || p === undefined || p === '')) return null;
  return [form, ...parts].join(':');
}

const notify = () => {
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    /* no window (tests) */
  }
};

export function readFormDraft<T>(key: string | null | undefined): FormDraft<T> | null {
  if (!key) return null;
  try {
    const raw = unstored.get(key) ?? localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const d = JSON.parse(raw) as FormDraft<T>;
    if (!d || typeof d.savedAt !== 'string') return null;
    if (Date.now() - Date.parse(d.savedAt) > MAX_AGE_MS) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

/**
 * False: not stored on the device (no key, or its storage is full or blocked).
 * `savedAt`: when it was typed, for a draft written again; now if left out.
 */
export function writeFormDraft<T>(key: string | null | undefined, value: T, savedAt = new Date().toISOString()): boolean {
  if (!key) return false;
  const raw = JSON.stringify({ value, savedAt } satisfies FormDraft<T>);
  let stored = true;
  try {
    localStorage.setItem(PREFIX + key, raw);
    unstored.delete(key);
  } catch {
    unstored.set(key, raw);
    stored = false;
  }
  notify();
  return stored;
}

/** A form's "Save draft": throws when the draft is not stored, so the form stays open and says it. */
export function keepFormDraft<T>(key: string | null | undefined, value: T): void {
  if (!writeFormDraft(key, value)) throw new Error(DRAFT_NOT_STORED);
}

/** Moves a draft to another key, with the date it was written. False: nothing moved. */
export function moveFormDraft(from: string, to: string): boolean {
  // The stored copy is older than what was typed: moved, the typing would be lost.
  if (unstored.has(from)) return false;
  try {
    const raw = localStorage.getItem(PREFIX + from);
    if (raw === null) return false;
    localStorage.setItem(PREFIX + to, raw);
    // An earlier one the device could not store there would hide it.
    unstored.delete(to);
    localStorage.removeItem(PREFIX + from);
  } catch {
    return false;
  }
  notify();
  return true;
}

export function clearFormDraft(key: string | null | undefined): void {
  if (!key) return;
  const held = unstored.delete(key);
  try {
    if (localStorage.getItem(PREFIX + key) === null && !held) return;
    localStorage.removeItem(PREFIX + key);
  } catch {
    return;
  }
  notify();
}

/** Keys (without the prefix) of the drafts that start with `form:` (e.g. every chat with a draft). */
export function listFormDraftKeys(form: string): string[] {
  const out = [...unstored.keys()].filter((k) => k.startsWith(`${form}:`));
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`${PREFIX}${form}:`) && !unstored.has(k.slice(PREFIX.length))) out.push(k.slice(PREFIX.length));
    }
  } catch {
    /* blocked storage */
  }
  return out;
}

export const FORM_DRAFTS_CHANGED = CHANGED;

/**
 * Saves `value` as the draft of `key` while `dirty`, a moment after the last
 * change and at once when the page is hidden or unloaded (reload, app sent
 * to the background). Clean (`dirty` false) does not clear the draft: call
 * the returned `clear()` after a successful save or a Discard (it also stops
 * the pending write and the write on close until the value changes again).
 * `moveTo(key)` writes what is typed now, moves the draft to that key and stops writing the
 * same way; false: nothing moved, the draft goes on where it was.
 * `back`: the form is open and `dirty` false means what is in it is what it opened with: a change made and
 * undone then takes its draft away, so it isn't offered again later. Leave it out where closing the form also ends `dirty`.
 * `store()` writes what is typed now (`evenUntouched`: also a form saved as it opened); false: the device can't store it.
 */
export function useFormDraft<T>(key: string | null | undefined, value: T, dirty: boolean, delayMs = 500, back = false): { clear: () => void; moveTo: (key: string) => boolean; store: (evenUntouched?: boolean) => boolean } {
  const latest = useRef({ key, value, dirty });
  latest.current = { key, value, dirty };
  // The value as it was when the draft was cleared: no write until it changes.
  // Compared by content: a form usually passes a fresh object each render.
  const clearedAt = useRef<{ value: string } | null>(null);
  const writable = () => {
    const c = clearedAt.current;
    if (!c) return true;
    if (c.value === JSON.stringify(latest.current.value)) return false;
    clearedAt.current = null;
    return true;
  };

  useEffect(() => {
    if (!key || !dirty || !writable()) return;
    // Asked again when the time comes: a save in the meantime has cleared it (walk D9).
    const timer = setTimeout(() => writable() && writeFormDraft(key, value), delayMs);
    return () => clearTimeout(timer);
  }, [key, value, dirty, delayMs]);

  const clearRef = useRef(() => {
    clearedAt.current = { value: JSON.stringify(latest.current.value) };
    clearFormDraft(latest.current.key);
  });
  const last = useRef({ key, dirty });
  useEffect(() => {
    const was = last.current;
    last.current = { key, dirty };
    if (back && was.key === key && was.dirty && !dirty) clearRef.current();
  }, [key, dirty, back]);
  const storeRef = useRef((evenUntouched = false): boolean => {
    const { key: k, value: v, dirty: d } = latest.current;
    return (!d && !evenUntouched) || !writable() || writeFormDraft(k, v);
  });
  const moveRef = useRef((to: string): boolean => {
    const { key: from, value: v } = latest.current;
    if (!from) return false;
    if (!storeRef.current() || !moveFormDraft(from, to)) return false;
    clearedAt.current = { value: JSON.stringify(v) };
    return true;
  });

  useEffect(() => {
    const flush = () => {
      const { key: k, value: v, dirty: d } = latest.current;
      if (k && d && writable()) writeFormDraft(k, v);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      // Unmounting with changes (the form closed by something that did not
      // ask, e.g. the app tearing the screen down): keep what was typed.
      flush();
    };
  }, []);

  return { clear: clearRef.current, moveTo: moveRef.current, store: storeRef.current };
}
