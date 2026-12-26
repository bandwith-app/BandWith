import React from 'react';
import { BwSheet } from '@/app/components/bw';
import { Check } from '@/app/components/icons';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { cn } from '@/app/components/ui/utils';
import { canMarkOk, type RehearsalNote } from '@/lib/rehearsalNotes';
import { PractiseNoteRow } from './ToPractiseCard';

/** Open notes from earlier rehearsals, and what to do with them (plan A3). */
export interface EarlierNotes {
  notes: RehearsalNote[];
  userId?: string;
  isAdmin: boolean;
  practised: (id: string, value: boolean) => void;
  ok: (id: string, value: boolean) => void;
}

/**
 * A note from last time with Done for whoever may close it. Done closes it for the whole band: the
 * row says so and offers Undo, in its place, until the page is left.
 */
export const EarlierRow: React.FC<{ note: RehearsalNote; earlier: EarlierNotes; dark?: boolean }> = ({ note, earlier, dark }) => {
  const t = useT();
  const done = note.status === 'ok';
  const pill = cn('flex items-center gap-1.5 min-h-11 px-3 rounded-full bw-label-sm whitespace-nowrap border shrink-0', dark ? 'border-foreground/40 text-foreground' : 'border-border');
  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="flex-1 min-w-0">
        <ul className={cn(done && 'line-through opacity-60')}>
          <PractiseNoteRow note={note} userId={earlier.userId} onPractised={done ? undefined : earlier.practised} />
        </ul>
        {done && <span role="status" className="block pb-1 bw-label-xs">{t('Done for the whole band')}</span>}
      </div>
      {canMarkOk(note, earlier.userId, earlier.isAdmin) && (
        <button
          type="button"
          aria-label={done ? undefined : t('Done: closes this note for the whole band')}
          onClick={() => {
            haptic.confirm();
            earlier.ok(note.id, !done);
          }}
          className={pill}
        >
          {done ? t('Undo') : (
            <>
              <Check className="w-4 h-4" aria-hidden /> {t('Done', { context: 'note' })}
            </>
          )}
        </button>
      )}
    </div>
  );
};

/** Live mode: a song's notes from last time (its badge opens it), to mark OK or keep. */
export const EarlierNotesSheet: React.FC<{
  songId: string | null;
  title: string;
  earlier: EarlierNotes;
  onClose: () => void;
}> = ({ songId, title, earlier, onClose }) => {
  const t = useT();
  const list = songId ? earlier.notes.filter((n) => n.songId === songId) : [];
  return (
    <BwSheet open={!!songId} onClose={onClose} closeLabel={t('Close sheet')} overline={t('From last time')} title={title}>
      <div className="flex flex-col divide-y divide-border">
        {list.map((n) => (
          <EarlierRow key={n.id} note={n} earlier={earlier} />
        ))}
      </div>
    </BwSheet>
  );
};
