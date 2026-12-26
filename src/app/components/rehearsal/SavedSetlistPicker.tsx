import React, { useState } from 'react';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { PillButton } from '@/app/components/bw';
import { Layers } from '@/app/components/icons';
import { t } from '@/lib/i18n';
import type { SetlistTemplate } from './types';

/**
 * 231 (block 4-5 H1): New rehearsal starts from a saved setlist. One tap on
 * a setlist puts its songs, in its order, into the rehearsal (before, the
 * "Setlist template" sheet only made a new template and the rehearsal kept
 * "No songs yet").
 */
export const SavedSetlistPicker: React.FC<{
  templates: SetlistTemplate[];
  onPick: (template: SetlistTemplate) => void;
}> = ({ templates, onPick }) => {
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
          <p className="bw-body-sm text-muted-foreground">{t('No saved setlists yet.')}</p>
        ) : (
          <ul className="flex flex-col gap-1" aria-label={t('Saved setlists')}>
            {templates.map((tpl) => (
              <li key={tpl.id}>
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
                    {tpl.songIds.length === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: tpl.songIds.length })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
};
