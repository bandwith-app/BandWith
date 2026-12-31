import React from 'react';
import { PillField } from '@/app/components/bw';
import { StickyNote } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { detailsChanges } from '@/lib/songDetailsSuggestion';
import { BPM_IN_ROW, BpmField } from '../BpmField';
import { DurationField } from '../DurationField';
import { KeyField } from '../KeyField';
import { SongDetailsChange } from '../SongDetailsChange';
import type { SongEdit } from '../useSongEdit';
import { Group } from './parts';
import type { SuggestNotes } from './suggesting';

/** Details, to suggest: the three numbers of the song, a note for everyone, a word to the admins. */
export const SuggestDetails: React.FC<{ edit: SongEdit; suggest: SuggestNotes }> = ({ edit, suggest }) => {
  const t = useT();
  const { draft, set, loaded } = edit;
  const changed = React.useMemo(() => detailsChanges(loaded, { key: draft.key, bpm: draft.bpm, durationSeconds: draft.durationSeconds || undefined }), [loaded, draft.key, draft.bpm, draft.durationSeconds]);
  return (
    // In two parts like the band's own Details: on the Duo half folded each has its half, nothing on the fold.
    <div data-suggest-details data-editor-columns className="flex flex-col gap-7 max-w-3xl pb-6">
      <div data-editor-left className="flex flex-col gap-7 min-w-0">
        <p className="bw-body-md text-muted-foreground max-w-[52ch]">{t('The band’s song stays the same for everyone until the admins accept your suggestion.')}</p>
        <Group title={t('Key, tempo or length')}>
          <div data-numbers className="grid grid-cols-3 gap-x-2 gap-y-2 items-start">
            <KeyField label={t('Key')} value={draft.key} onChange={(v) => set('key', v)} />
            <BpmField className={BPM_IN_ROW} value={draft.bpm} onChange={(v) => set('bpm', v)} />
            <DurationField label={t('Length')} seconds={draft.durationSeconds || undefined} onChange={(v) => set('durationSeconds', v ?? 0)} />
          </div>
          {/* As the admin will read it. */}
          {changed && <SongDetailsChange song={loaded} proposed={changed} />}
        </Group>
      </div>
      <div data-editor-right className="flex flex-col gap-7 min-w-0">
        <Group title={t('Note for the band')} id="notes">
          <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
            <span className="flex items-center gap-2 bw-label-sm text-muted-foreground">
              <StickyNote className="w-4 h-4" aria-hidden />
              {t('Note for the whole band')}
            </span>
            <textarea
              value={suggest.note}
              onChange={(e) => suggest.setNote(e.target.value)}
              placeholder={t('e.g. We end on the chorus twice')}
              rows={3}
              maxLength={2000}
              className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[72px] resize-none"
            />
          </label>
        </Group>
        <div data-editor-step="message">
          <PillField
            label={t('Message for the admins (optional)')}
            value={suggest.message}
            onChange={(e) => suggest.setMessage(e.target.value)}
            maxLength={500}
            placeholder={t('e.g. Lena sings the second verse')}
          />
        </div>
      </div>
    </div>
  );
};
