import React from 'react';
import { Check, ChevronDown, FileMusic, FileText, Loader2, Trash2, Upload } from '@/app/components/icons';
import { FormSheet, PillButton, useConfirm } from '@/app/components/bw';
import { PartName } from '@/app/components/ui/Accidentals';
import { drawnPitches } from '@/lib/accidentalShapes';
import { cn } from '@/app/components/ui/utils';
import { useMemberNames } from '@/app/components/ui/VoiceParts';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useSongBand } from '@/lib/songBand';
import { useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { byMember, byPart, type DigitalDraft } from '@/lib/score/draft';
import { scoreProblemText } from '@/lib/score/problem';
import { carryPlayers, suggestPlayers } from '@/lib/score/players';
import type { ScorePart, SongScore } from '@/lib/score/parts';
import { assignParts, readScoreFile, removeScore, saveScore, type readScoreText, type ScoreFile, type ScorePlayers, type ScoreProblem, type ScoreSource } from '@/lib/services/songScores';
import { updateSong, type Song, type SongChanges } from '@/lib/services/songs';
import { SONG_SAVED } from '@/lib/songEdit';
import { readScoreShift } from '@/lib/score/useScoreShift';

/** In the song's editor: it is handed over, and goes up with Save. */
export interface PartsDraft {
  value: Pick<DigitalDraft, 'file' | 'players'> | null;
  set: (file: ScoreFile | null, players: ScorePlayers) => void;
  remove: () => void;
}

/**
 * A song's digital score, for the band's admins: choose the file, check who
 * plays what (filled in from each member's instrument), share. The same sheet
 * changes the players later, puts a corrected file in its place, or removes it.
 */
export const ScorePartsSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  song: Song;
  score: SongScore | null;
  /** The song took its tempo or time signature from the score. */
  onSongChanged?: (song: Song) => void;
  onAdded?: () => void;
  /** Only a PDF or paper: to where the song's own PDF is added. */
  onAddPdf?: () => void;
  /** A file read already (Import): who plays what is the first thing seen. */
  start?: ScoreFile | null;
  /** The song's editor: nothing is saved here. */
  waiting?: PartsDraft;
}> = ({ open, onClose, song, score, onSongChanged, onAdded, onAddPdf, start, waiting }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id ?? null;
  const members = useSongBand()?.selectedBand?.members;
  const names = useMemberNames();
  const people = React.useMemo(
    () => (members ?? []).filter((m) => names.has(m.user_id)).map((m) => ({ userId: m.user_id, name: names.get(m.user_id)!, instrument: m.instrument || m.profile?.instrument || null })),
    [members, names],
  );
  const input = React.useRef<HTMLInputElement>(null);
  const [file, setFile] = React.useState<ScoreFile | null>(null);
  const [source, setSource] = React.useState<ScoreSource>('file');
  const [players, setPlayers] = React.useState<Record<string, string>>({});
  const [choosing, setChoosing] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<'reading' | 'saving' | 'removing' | null>(null);
  const [problem, setProblem] = React.useState<ScoreProblem | null>(null);
  const [confirmNode, confirm] = useConfirm();

  // Opened: what the song has now, nothing left from last time.
  React.useEffect(() => {
    if (!open) return;
    const ready = start ?? waiting?.value?.file ?? null;
    setFile(null);
    setPlayers(score?.players ?? {});
    setChoosing(null);
    setProblem(null);
    if (ready) take({ file: ready, problem: null }, 'file');
    if (!start && waiting?.value) setPlayers(byMember(waiting.value.players));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when it opens
  }, [open]);

  const parts: ScorePart[] = file?.parts ?? score?.parts ?? [];

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy('reading');
    setProblem(null);
    take(await readScoreFile(f), 'file');
    setBusy(null);
  };

  /** A score read from a file: its parts, and who may play them. */
  const take = (read: ReturnType<typeof readScoreText>, from: ScoreSource) => {
    if (!read.file) {
      setProblem(read.problem);
      return;
    }
    setFile(read.file);
    setSource(from);
    // Who plays a part it still has keeps it (someone who left the band doesn't); the others are a guess from the instruments, to check here.
    const kept = Object.fromEntries(Object.entries(score ? carryPlayers(score, read.file.parts) : {}).filter(([user]) => names.has(user)));
    const taken = new Set(Object.values(kept));
    const guess = suggestPlayers(
      read.file.parts.filter((p) => !taken.has(p.id)),
      people.filter((p) => !kept[p.userId]),
    );
    setPlayers({ ...kept, ...Object.fromEntries(Object.entries(guess).map(([part, user]) => [user, part])) });
    setChoosing(null);
  };

  /** One part per person: tapped on another part, they move to it. */
  const toggle = (user: string, part: string) =>
    setPlayers((now) => {
      const { [user]: had, ...rest } = now;
      return had === part ? rest : { ...rest, [user]: part };
    });

  /** Another file, or none: the database moved the song's number (346), and the page takes it. */
  const shiftNow = async (): Promise<Partial<Song>> => {
    if (song.score_shift === undefined) return {};
    const n = await readScoreShift(song.id);
    if (n === undefined || n === song.score_shift) return {};
    window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: song.id, patch: { score_shift: n } } }));
    return { score_shift: n };
  };

  const save = async () => {
    if (busy) return;
    if (!file && !score) {
      input.current?.click();
      return;
    }
    if (waiting) {
      waiting.set(file, byPart(players));
      return onClose();
    }
    setBusy('saving');
    setProblem(null);
    const saved = file
      ? await saveScore(userId, song.band_id, song.id, file, { source, players: byPart(players) })
      : await assignParts(userId, score!, byPart(players));
    if (saved.problem) {
      setBusy(null);
      setProblem(saved.problem);
      return;
    }
    if (file) {
      const moved = await shiftNow();
      // Live follows the song's own tempo and time signature: a song without them takes the score's.
      const { bpm, time } = file.form.chart;
      const fill: SongChanges = { ...(!song.bpm && bpm ? { bpm: Math.round(bpm) } : {}), ...(!song.time_signature && time ? { time_signature: time } : {}) };
      let filled = false;
      if (Object.keys(fill).length) {
        const { data } = await updateSong(song.id, fill);
        filled = !!data;
      }
      if (filled || 'score_shift' in moved) onSongChanged?.({ ...song, ...(filled ? (fill as Partial<Song>) : {}), ...moved });
      if (!score) onAdded?.();
    }
    setBusy(null);
    onClose();
  };

  const remove = async () => {
    if (waiting) {
      waiting.remove();
      return onClose();
    }
    if (!score) return;
    const ok = await confirm({
      title: t('Remove the digital score?'),
      body: t('Everyone in the band loses their part of this song. It can’t be undone.'),
      confirmLabel: t('Remove the score'),
      destructive: true,
      zIndex: 130,
    });
    if (!ok) return;
    setBusy('removing');
    const p = await removeScore(userId, score);
    const moved = p ? {} : await shiftNow();
    if ('score_shift' in moved) onSongChanged?.({ ...song, ...moved });
    setBusy(null);
    if (p) setProblem(p);
    else onClose();
  };

  const without = people.filter((m) => !parts.some((p) => p.id === players[m.userId]));
  const empty = parts.filter((p) => !Object.values(players).includes(p.id)).length;
  const title = !parts.length
    ? t('Add a digital score')
    : file
      ? parts.length === 1
        ? t('1 part found')
        : t('{n} parts found', { n: parts.length })
      : t('Who plays what');
  return (
    <>
      <FormSheet
        open={open}
        onClose={onClose}
        overline={song.title}
        title={title}
        tone="light"
        zIndex={120}
        primary={{
          label: !parts.length ? t('Choose a file') : file ? (waiting ? t('Add to the song') : t('Share the parts')) : waiting ? t('Done') : t('Save'),
          icon: !parts.length ? <Upload /> : undefined,
          onClick: () => void save(),
          loading: busy === 'saving' || busy === 'reading',
          disabled: busy === 'removing',
        }}
      >
        <input
          ref={input}
          type="file"
          className="hidden"
          data-testid="score-file"
          // No `accept`: phones grey out files whose type they can't map (.mxl). Any file is offered, and checked once read.
          onChange={(e) => void pick(e)}
        />
        <div className="flex flex-col gap-4" data-testid="score-parts">
          {!parts.length ? (
            <div className="flex flex-col gap-5">
              <p className="bw-body-lg">{t('Each player gets their own part, big enough to read on stage, and it follows the band bar by bar.')}</p>
              <section className="flex flex-col gap-1">
                <h3 className="bw-body-lg font-medium">{t('The file you need')}</h3>
                <p className="bw-body-md text-muted-foreground">
                  {t('A MusicXML file (.musicxml or .mxl). Open the score in MuseScore, Sibelius, Finale, or Dorico and export it as MusicXML. The app’s own files (.mscz, .sib) don’t work here.')}
                </p>
              </section>
              <section className="flex flex-col gap-1">
                <h3 className="bw-body-lg font-medium">{t('Only a PDF or paper?')}</h3>
                <p className="bw-body-md text-muted-foreground">
                  {t('Add it to the song as a PDF: the band opens it there and in Live. It isn’t split into parts and doesn’t follow the band. For paper, scan the pages into one PDF first.')}
                </p>
                {onAddPdf && !song.chart_url && (
                  <PillButton size="md" variant="outline" fullWidth={false} className="self-start mt-2 text-foreground border-foreground/40" icon={<FileText className="w-4 h-4" />} onClick={onAddPdf}>
                    {t('Add a PDF')}
                  </PillButton>
                )}
              </section>
              {busy === 'reading' && (
                <p role="status" className="flex items-center gap-2 bw-body-md">
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
                  {t('Reading the score…')}
                </p>
              )}
            </div>
          ) : (
            <>
              <p className="bw-body-md text-muted-foreground">
                {file
                  ? t('Check who plays what. We filled it in from each member’s instrument.')
                  : t('Tap a part to change who plays it. More than one person can share a part.')}
              </p>
              <ul className="flex flex-col gap-2" aria-label={t('Parts')}>
                {parts.map((p) => {
                  const who = people.filter((m) => players[m.userId] === p.id);
                  const on = choosing === p.id;
                  return (
                    <li key={p.id} className="rounded-[16px] bg-card">
                      <button
                        type="button"
                        aria-expanded={on}
                        onClick={() => setChoosing(on ? null : p.id)}
                        className="w-full min-h-14 flex items-center gap-3 px-4 py-2 text-left"
                      >
                        <FileMusic className="w-5 h-5 shrink-0" aria-hidden />
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="bw-body-lg font-medium truncate"><PartName name={p.name} /></span>
                          <span className={cn('bw-body-sm truncate', who.length ? 'text-muted-foreground' : 'text-primary')}>
                            {who.length ? who.map((m) => m.name).join(', ') : t('Choose a player')}
                          </span>
                        </span>
                        <ChevronDown className={cn('w-5 h-5 shrink-0 transition-transform', on && 'rotate-180')} aria-hidden />
                      </button>
                      {on && (
                        <div role="group" aria-label={t('Who plays {part}', { part: drawnPitches(p.name) })} className="flex flex-wrap gap-2 px-4 pb-4 pt-1">
                          {people.map((m) => {
                            const here = players[m.userId] === p.id;
                            return (
                              <button
                                key={m.userId}
                                type="button"
                                aria-pressed={here}
                                onClick={() => toggle(m.userId, p.id)}
                                className={cn(
                                  'min-h-11 max-w-full inline-flex items-center gap-2 px-4 rounded-full bw-label-md normal-case',
                                  here ? 'bg-primary text-primary-foreground' : 'border border-foreground/30',
                                )}
                              >
                                {here && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                                <span className="truncate">{m.instrument ? `${m.name} · ${instrumentText(m.instrument)}` : m.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {empty > 0 && (
                <p className="bw-body-sm text-muted-foreground" role="status">
                  {empty === 1 ? t('1 part has no player yet. Anyone can still open it.') : t('{n} parts have no player yet. Anyone can still open them.', { n: empty })}
                </p>
              )}
              {without.length > 0 && <p className="bw-body-sm text-muted-foreground">{t('No part yet: {names}', { names: without.map((m) => m.name).join(', ') })}</p>}
              <div className="flex flex-wrap gap-2">
                <PillButton size="md" variant="outline" fullWidth={false} className="text-foreground border-foreground/40" icon={<Upload className="w-4 h-4" />} loading={busy === 'reading'} onClick={() => input.current?.click()}>
                  {file && !score && !waiting?.value ? t('Choose another file') : t('Replace the file')}
                </PillButton>
                {score && !file && (
                  <PillButton size="md" variant="danger" fullWidth={false} icon={<Trash2 className="w-4 h-4" />} loading={busy === 'removing'} onClick={() => void remove()}>
                    {t('Remove the score')}
                  </PillButton>
                )}
              </div>
            </>
          )}
          {problem && (
            <p role="alert" className="bw-body-md text-destructive">
              {scoreProblemText(problem, t)}
            </p>
          )}
        </div>
      </FormSheet>
      {confirmNode}
    </>
  );
};
