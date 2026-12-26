import React from 'react';
import { FileMusic } from '@/app/components/icons';
import { useConfirm } from '@/app/components/bw';
import { ScorePartsSheet, type PartsToAdd } from '@/app/components/score/ScorePartsSheet';
import { useMemberNames } from '@/app/components/ui/VoiceParts';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useBandFlag } from '@/lib/flags';
import { useT } from '@/lib/i18n';
import { useSongBand } from '@/lib/songBand';
import { followedForm } from '@/lib/score/stage';
import { useSongScore } from '@/lib/score/store';
import { removeScore, type ScoreFile } from '@/lib/services/songScores';
import type { Song } from '@/lib/services/songs';
import { asEdited, draftOf } from '@/lib/songDraft';
import type { SongEdit } from '../useSongEdit';
import { HasRow, OpenRow } from './parts';

/** The parts of a song that isn't added yet: they go up with it. */
export interface WaitingParts {
  value: PartsToAdd | null;
  set: (parts: PartsToAdd | null) => void;
}

export interface ScoreParts {
  /** The song has a score with parts, saved or waiting. */
  has: boolean;
  /** From Import: the file is read, who plays what comes next. */
  open: (file?: ScoreFile) => void;
  row: React.ReactNode;
  sheet: React.ReactNode;
}

/**
 * The digital score in the editor: a part for each player, from a MusicXML
 * file. The same sheet as on the song's page, which saves what it changes; a
 * new song's parts wait for the song. Null: this band, or this person, doesn't
 * have it.
 */
export function useScoreParts({ edit, waiting, onSaved }: { edit: SongEdit; waiting?: WaitingParts; onSaved: (song: Song) => void }): ScoreParts | null {
  const t = useT();
  const { draft, setDraft, loaded, setLoaded } = edit;
  const userId = useOptionalAuth()?.user?.id;
  const isAdmin = !!useSongBand()?.isAdmin;
  const on = useBandFlag(loaded.band_id, 'digital_scores');
  const score = useSongScore(loaded.band_id, loaded.id || undefined);
  const names = useMemberNames();
  const [open, setOpen] = React.useState(false);
  const [start, setStart] = React.useState<ScoreFile | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [confirmNode, confirm] = useConfirm();
  if (!isAdmin || (!on && !score) || (!loaded.id && !waiting)) return null;

  const parts = score?.parts ?? waiting?.value?.file.parts ?? null;
  const taken = new Set(
    score
      ? Object.entries(score.players).flatMap(([user, part]) => (!names.size || names.has(user) ? [part] : []))
      : Object.entries(waiting?.value?.players ?? {}).flatMap(([part, users]) => (users.length ? [part] : [])),
  );
  const form = score?.form ?? waiting?.value?.file.form ?? null;
  const show = (file: ScoreFile | null = null) => {
    setFailed(false);
    setStart(file);
    setOpen(true);
  };
  /** The song took its tempo or time signature from the score: the draft follows, where nothing was typed. */
  const follow = (song: Song) => {
    const patch = { bpm: song.bpm, time_signature: song.time_signature } as Partial<Song>;
    const next = asEdited({ ...loaded, ...patch } as Song);
    const [was, now] = [draftOf(loaded), draftOf(next)];
    setLoaded((l) => asEdited({ ...l, ...patch } as Song));
    setDraft((d) => ({ ...d, ...(d.bpm === was.bpm ? { bpm: now.bpm } : {}), ...(d.timeSignature === was.timeSignature ? { timeSignature: now.timeSignature } : {}) }));
    onSaved({ ...loaded, ...patch } as Song);
  };
  const remove = async () => {
    if (!score) return waiting?.set(null);
    const ok = await confirm({
      title: t('Remove the digital score?'),
      body: t('Everyone in the band loses their part of this song. It can’t be undone.'),
      confirmLabel: t('Remove the score'),
      destructive: true,
      zIndex: 130,
    });
    if (ok) setFailed(!!(await removeScore(userId, score)));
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
          onRemove={() => void remove()}
          removeLabel={t('Remove the digital score')}
        />
        {form && !followedForm({ form }, draft) && (
          <p role="status" className="bw-body-sm text-muted-foreground">
            {t('In Live this score stays still: its bars aren’t the ones the song follows.')}
          </p>
        )}
        {failed && (
          <p role="alert" className="bw-body-sm text-destructive">
            {t('It didn’t save. Try again.')}
          </p>
        )}
      </>
    ) : (
      <OpenRow icon={<FileMusic />} label={t('Add a digital score')} hint={t('MusicXML · each player gets their own part')} onClick={() => show()} />
    ),
    sheet: (
      <>
        <ScorePartsSheet
          open={open}
          onClose={() => setOpen(false)}
          song={{ ...loaded, title: draft.title.trim() || loaded.title || t('New song') }}
          score={score}
          start={start}
          waiting={score ? undefined : loaded.id ? undefined : waiting}
          onSongChanged={follow}
          onAddPdf={() => {
            setOpen(false);
            edit.pick('score');
          }}
        />
        {confirmNode}
      </>
    ),
  };
}
