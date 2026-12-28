import React from 'react';
import { FileMusic } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { ScorePartsSheet } from '@/app/components/score/ScorePartsSheet';
import { useMemberNames } from '@/app/components/ui/VoiceParts';
import { useBandFlag } from '@/lib/flags';
import { useT } from '@/lib/i18n';
import { byMember, withDigital, type DigitalDraft } from '@/lib/score/draft';
import { useOnlyMine, useSongBand } from '@/lib/songBand';
import { anchorOf } from '@/lib/score/move';
import { followedForm } from '@/lib/score/stage';
import { useSongScore } from '@/lib/score/store';
import type { ScoreFile } from '@/lib/services/songScores';
import type { SongEdit } from '../useSongEdit';
import { EditorNote, HasRow, OpenRow } from './parts';

export interface ScoreParts {
  /** The song has a score with parts, saved or waiting. */
  has: boolean;
  /** From Import: the file is read, who plays what comes next. */
  open: (file?: ScoreFile) => void;
  row: React.ReactNode;
  sheet: React.ReactNode;
}

const same = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

/**
 * The digital score in the editor: a part for each player, from a MusicXML
 * file. The same sheet as on the song's page; here what it changes is in the
 * draft and goes with Save. Null: this band, or this person, doesn't have it.
 */
export function useScoreParts({ edit }: { edit: SongEdit }): ScoreParts | null {
  const t = useT();
  const { draft, setDraft, loaded } = edit;
  const isAdmin = !!useSongBand()?.isAdmin;
  const mine = useOnlyMine();
  const on = useBandFlag(loaded.band_id, 'digital_scores');
  const score = useSongScore(loaded.band_id, loaded.id || undefined);
  const names = useMemberNames();
  const [open, setOpen] = React.useState(false);
  const [start, setStart] = React.useState<ScoreFile | null>(null);
  const digital = draft.digital ?? null;
  if (!isAdmin || (!on && !score)) return null;

  const gone = !!digital?.gone;
  const parts = digital?.file?.parts ?? (gone ? null : (score?.parts ?? null));
  const players = digital ? byMember(digital.players) : (score?.players ?? {});
  const taken = new Set(Object.entries(players).flatMap(([user, part]) => ((!names.size || names.has(user)) && parts?.some((p) => p.id === part) ? [part] : [])));
  const form = digital?.file?.form ?? (gone ? null : (score?.form ?? null));
  const put = (next: DigitalDraft | null) => setDraft((d) => withDigital(d, next));
  const made = { on: score?.path ?? null };
  const show = (file: ScoreFile | null = null) => {
    setStart(file);
    setOpen(true);
  };

  return {
    has: !!parts,
    open: show,
    row: parts ? (
      <>
        <HasRow
          testId="score-parts-row"
          icon={<FileMusic />}
          name={t('Digital score')}
          use={[parts.length === 1 ? t('1 part') : t('{n} parts', { n: parts.length }), t('{n} of {total} with a player', { n: taken.size, total: parts.length })].join(' · ')}
          act={{ text: t('Parts'), label: t('Who plays what'), onClick: () => show() }}
          onRemove={() => put(score ? { file: null, players: {}, gone: true, ...made } : null)}
          removeLabel={t('Remove the digital score')}
        />
        {form && !followedForm({ form }, draft) && (
          <p role="status" className="bw-body-sm text-muted-foreground">
            {t('This score stays still while you play: its bars aren’t the ones the song follows.')}
          </p>
        )}
      </>
    ) : gone ? (
      // It can't be brought back after Save: said here, with the way back.
      <EditorNote
        icon={<FileMusic />}
        action={
          <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => put(null)}>
            {t('Keep it')}
          </PillButton>
        }
      >
        {mine ? t('When you save, the digital score goes, with its parts.') : t('When you save, the digital score goes: everyone in the band loses their part.')}
      </EditorNote>
    ) : (
      <OpenRow icon={<FileMusic />} label={t('Add a digital score')} hint={t('MusicXML · each player gets their own part')} onClick={() => show()} />
    ),
    sheet: (
      <ScorePartsSheet
        open={open}
        onClose={() => setOpen(false)}
        song={{ ...loaded, title: draft.title.trim() || loaded.title || t('New song') }}
        score={score}
        start={start}
        waiting={{
          value: gone ? null : digital,
          // The same players again: nothing changed.
          set: (file, to) => put(!file && !digital?.file && same(byMember(to), score?.players ?? {}) ? null : { file, players: to, ...made, ...(file ? { anchor: file === digital?.file ? digital.anchor : anchorOf(draft) } : {}) }),
          remove: () => put(score ? { file: null, players: {}, gone: true, ...made } : null),
        }}
        onAddPdf={() => {
          setOpen(false);
          edit.pick('score');
        }}
      />
    ),
  };
}
