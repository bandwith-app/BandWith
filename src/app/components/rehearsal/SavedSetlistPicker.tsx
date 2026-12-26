import React, { useState } from 'react';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { PillButton } from '@/app/components/bw';
import { Layers } from '@/app/components/icons';
import { SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { updatedWhen } from '@/lib/lastSynced';
import { t } from '@/lib/i18n';
import type { SetlistTemplate } from './types';

/** Not read, and no copy here. */
export const unreadText = (what: 'setlist' | 'all') =>
  typeof navigator !== 'undefined' && navigator.onLine === false
    ? what === 'setlist'
      ? t('No signal. Open this setlist once with signal and it stays on this device.')
      : t('No signal. Open Repertoire once with signal and it stays on this device.')
    : t('Couldn’t load');

/** How many songs a saved setlist has; from an older copy, its day; not read, how to have them. */
export const setlistHint = (tpl: SetlistTemplate) => {
  if (tpl.unread) return unreadText('setlist');
  const count = tpl.songIds.length === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: tpl.songIds.length });
  return tpl.savedAt ? `${count} · ${t('Saved copy from {when}', { when: updatedWhen(tpl.savedAt) })}` : count;
};

/**
 * 231 (block 4-5 H1): New rehearsal starts from a saved setlist. One tap on
 * a setlist puts its songs, in its order, into the rehearsal (before, the
 * "Setlist template" sheet only made a new template and the rehearsal kept
 * "No songs yet").
 */
export const SavedSetlistPicker: React.FC<{
  templates: SetlistTemplate[];
  onPick: (template: SetlistTemplate) => void;
  /** From the copy on this device, made then. */
  savedAt?: number;
  /** Couldn't be read, and no copy here. */
  unread?: boolean;
}> = ({ templates, onPick, savedAt, unread }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <PillButton
        variant="outline"
        size="sm"
        fullWidth={false}
        icon={<Layers className="w-4 h-4" />}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {t('Start from a saved setlist')}
      </PillButton>
      {open && (
        templates.length === 0 ? (
          <p className="bw-body-sm text-muted-foreground">{unread ? unreadText('all') : t('No saved setlists yet.')}</p>
        ) : (
          <>
          <SavedCopyLine savedAt={savedAt} />
          <ul className="flex flex-col gap-1" aria-label={t('Saved setlists')}>
            {templates.map((tpl) => (
              <li key={tpl.id}>
                {tpl.unread ? (
                  <div className="flex flex-col gap-0.5 px-4 py-2">
                    <span className={LIST_TITLE}>{tpl.name}</span>
                    <span className="bw-body-sm text-muted-foreground">{setlistHint(tpl)}</span>
                  </div>
                ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onPick(tpl);
                  }}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-2 rounded-[16px] bg-field text-left cursor-pointer hover:bg-foreground/[0.06]"
                >
                  <span className={LIST_TITLE}>{tpl.name}</span>
                  <span className="bw-body-sm text-muted-foreground shrink-0">
                    {setlistHint(tpl)}
                  </span>
                </button>
                )}
              </li>
            ))}
          </ul>
          </>
        )
      )}
    </div>
  );
};
