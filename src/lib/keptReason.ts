import React from 'react';
import { clearFormDraft, formDraftKey, readFormDraft, writeFormDraft } from '@/lib/formDraft';

/**
 * The reason an admin is writing on an answer, kept on the device like the other drafts: Back, another row
 * or the app closing don't lose it (walk A5). It goes once the answer is sent, or is emptied by hand.
 */
export function useKeptReason(form: string, userId: string | undefined, id: string) {
  const key = formDraftKey(form, userId, id);
  const read = () => ({ key, text: readFormDraft<string>(key)?.value ?? '' });
  const [held, setHeld] = React.useState(read);
  // Another answer in the same place: its own words.
  if (held.key !== key) setHeld(read());
  const setReason = React.useCallback(
    (text: string) => {
      setHeld({ key, text });
      if (text.trim()) writeFormDraft(key, text);
      else clearFormDraft(key);
    },
    [key],
  );
  /** Sent or discarded: nothing left to keep. */
  const drop = React.useCallback(() => clearFormDraft(key), [key]);
  return [held.key === key ? held.text : '', setReason, drop] as const;
}
