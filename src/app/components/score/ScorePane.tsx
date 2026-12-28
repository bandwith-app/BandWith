import React from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, FileText, FileMusic, Loader2, Users } from '@/app/components/icons';
import { ActionSheet, PillButton, type SheetAction } from '@/app/components/bw';
import { AccText, PartName } from '@/app/components/ui/Accidentals';
import { drawnKey, drawnPitches } from '@/lib/accidentalShapes';
import { cn } from '@/app/components/ui/utils';
import { ScoreView } from '@/app/components/ui/ScoreView';
import { useTranspose } from '@/app/components/ui/Transpose';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useSheetTone } from '@/lib/onStage';
import { useT } from '@/lib/i18n';
import { followedForm } from '@/lib/score/stage';
import { foldSemitones, prefersFlats, transposeChart, transposeChord, transposeKey } from '@/lib/transpose';
import { partXml } from '@/lib/score/parts';
import { fileCells, link } from '@/lib/songPage/score';
import { scoreText, type SongScore } from '@/lib/score/store';
import type { SongContent } from '@/lib/songFormat';
import { ScoreJumpContext, ScoreJumpSheet, ScoreWordsContext } from './ScoreJump';
import { DressedScore } from './DressedScore';
import { ScoreSheet, type Box, type NoteBox } from './ScoreSheet';
import { ScoreMarks } from '@/app/components/songs/pencil/MyMarks';

/** What the Score view shows: a part's id, the whole score, or the PDF or picture the song also has. */
const FULL = '*full';
const UPLOADED = '*uploaded';
const pickKey = (songId: string) => `bw-score-part:${songId}`;

const readPick = (songId: string): string | null => {
  try {
    return localStorage.getItem(pickKey(songId));
  } catch {
    return null;
  }
};

/**
 * A song's digital score, on the reader's own part: the one the band gave
 * them, else the one they picked here, else they are asked which. Any other
 * part and the full score are one tap away.
 */
/** The menu's place and the page's; `onTouch`: a finger on the menu's; `onSheet`: a list opened from the row is there. */
export interface ScoreHeads {
  menu: HTMLElement | null;
  page: HTMLElement | null;
  onTouch: () => void;
  onSheet: (open: boolean) => void;
}

export const ScorePane: React.FC<{
  song: SongContent & { digital: SongScore };
  size: number;
  muted: string;
  songId?: string | null;
  title?: string;
  /**
   * The song's page (2.0): the notes on the song's own repeats, chords, parts and signs. `bars`: how
   * many the song plays (null: not known). `chords`: the ones over its words, by bar, when it has no
   * chart (null: their bars aren't known). `full`: every bar in playing order, no repeat signs.
   */
  page?: { bars: number | null; full: boolean; chords?: string[][] | null };
  /**
   * Where the row of this part goes, out of what scrolls: whoever is halfway down the score still has it at the
   * top. Two places that lie one over the other: the page's menu and its start. None: over the score.
   */
  heads?: ScoreHeads;
}> = ({ song, size, muted, songId, title, page, heads }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id ?? null;
  const { digital } = song;
  const { semitones: mineBy } = useTranspose();
  /** The notes are the file's: moved by what the band moved the song (bandScore) and by the reader's own. */
  const shift = digital.shift ?? 0;
  const semitones = foldSemitones(mineBy + shift);
  const [open, setOpen] = React.useState(false);
  const tone = useSheetTone();
  const jump = React.useContext(ScoreJumpContext);
  const [jumping, setJumping] = React.useState(false);
  const openWords = React.useContext(ScoreWordsContext);
  /** A look at another part lasts as long as this song's page; only who has none of their own keeps the pick. */
  const [look, setLook] = React.useState<{ songId: string; what: string } | null>(null);
  const mine = userId ? digital.players[userId] : undefined;
  const valid = (what: string | null | undefined) =>
    !!what && (what === FULL || (what === UPLOADED && !!song.score) || digital.parts.some((p) => p.id === what)) ? what : null;
  const shown =
    valid(look?.songId === digital.songId ? look.what : null) ??
    valid(mine) ??
    valid(readPick(digital.songId)) ??
    (digital.parts.length === 1 ? digital.parts[0].id : null);
  const pick = (what: string) => {
    setLook({ songId: digital.songId, what });
    if (mine) return;
    try {
      localStorage.setItem(pickKey(digital.songId), what);
    } catch {
      /* kept for this visit only */
    }
  };

  const [xml, setXml] = React.useState<{ path: string; text: string | null } | null>(null);
  const [again, setAgain] = React.useState(0);
  const needsFile = !!shown && shown !== UPLOADED;
  React.useEffect(() => {
    if (!needsFile) return;
    let live = true;
    scoreText(userId, digital.path).then(
      (text) => live && setXml({ path: digital.path, text }),
      () => live && setXml({ path: digital.path, text: null }),
    );
    return () => {
      live = false;
    };
  }, [needsFile, userId, digital.path, again]);
  // Back online: tried again without a tap.
  const failed = xml?.path === digital.path && xml.text === null;
  React.useEffect(() => {
    if (!failed) return;
    const on = () => setAgain((n) => n + 1);
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [failed]);
  const text = xml?.path === digital.path ? xml.text : null;
  const drawn = React.useMemo(() => (!text || !shown ? null : shown === FULL ? text : partXml(text, shown)), [text, shown]);
  const form = React.useMemo(() => followedForm(digital, song), [digital, song]);
  /** What the song runs on: its chart, or the score's own when it has nothing else. */
  const own = song.chart ?? (song.lyrics?.trim() ? null : (digital.form?.chart ?? null));
  const paged = !!page;
  const plays = page?.bars ?? null;
  const said = page?.chords ?? null;
  // Chords are written on the file in its own key: the song's are in the band's, and everything is moved once, as drawn.
  const written = digital.form?.chart.key;
  const linked = React.useMemo(() => {
    if (!paged || !text) return null;
    // Spelled as the file's key is written.
    const flats = prefersFlats(written, -shift);
    return link(text, own && shift ? transposeChart(own, -shift) : own, plays ?? 0, said && shift ? said.map((bar) => bar.map((c) => transposeChord(c, -shift, flats))) : said, digital.ownChords);
  }, [paged, text, own, plays, said, shift, written, digital.ownChords]);
  const whole = React.useMemo(() => (linked?.follows ? fileCells(linked) : undefined), [linked]);

  // My pencil, on the song's page: on the notes of one part, or on the bars of the whole score.
  const follows = !!linked?.follows;
  const partIds = digital.parts.map((p) => p.id).join('\n');
  const mineOn = (one: string | null) => (boxes: Box[], host: HTMLElement, notes: NoteBox[], cells: string[]) => <ScoreMarks host={host} boxes={boxes} notes={notes} cells={cells} follows={follows} part={one} parts={partIds.split('\n')} />;
  const onPart = React.useCallback(mineOn(shown), [shown, follows, partIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const onWhole = React.useCallback((boxes: Box[], host: HTMLElement, notes: NoteBox[]) => mineOn(null)(boxes, host, notes, whole ?? []), [whole, follows, partIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const gone = (
    // The file no longer has this part.
    <p role="alert" className="bw-body-md py-4">
      {t('This part isn’t in the score any more. Choose another one.')}
    </p>
  );
  const part = digital.parts.find((p) => p.id === shown);
  const name = shown === FULL ? t('Full score') : shown === UPLOADED ? t('Uploaded score') : (part?.name ?? t('Choose a part'));
  const check = (what: string) => (shown === what ? <Check /> : undefined);
  const actions: SheetAction[] = [
    ...digital.parts.map((p) => ({
      key: p.id,
      label: <PartName name={p.name} />,
      hint: p.id === mine ? t('Your part') : undefined,
      icon: check(p.id) ?? <FileMusic />,
      onSelect: () => pick(p.id),
    })),
    ...(digital.parts.length > 1 ? [{ key: FULL, label: t('Full score'), icon: check(FULL) ?? <Users />, onSelect: () => pick(FULL) }] : []),
    ...(song.score ? [{ key: UPLOADED, label: t('Uploaded score'), hint: t('PDF or picture'), icon: check(UPLOADED) ?? <FileText />, onSelect: () => pick(UPLOADED) }] : []),
  ];

  const sheetUp = open || jumping;
  const onSheet = heads?.onSheet;
  React.useEffect(() => {
    if (!sheetUp || !onSheet) return;
    onSheet(true);
    return () => onSheet(false);
  }, [sheetUp, onSheet]);
  const still = (e: React.SyntheticEvent) => e.stopPropagation();
  const choose = actions.length > 1 && !!shown;
  const takeAll = !!jump && !!form && !!drawn;
  /** The notes on screen aren't in the key the song is read in: said beside their part, never silently. */
  const inKey = digital.notesIn && shown && shown !== UPLOADED ? drawnKey(transposeKey(digital.notesIn, mineBy)) : null;
  /** A part that transposes is written in another key signature: the key named is then the concert one. */
  const concert = !!inKey && (shown === FULL ? digital.parts : digital.parts.filter((p) => p.id === shown)).some((p) => p.transpose % 12);
  const sounding = !inKey ? '' : semitones
    ? concert ? t('Notes in concert {key}', { key: inKey }) : t('Notes in {key}', { key: inKey })
    : concert ? t('Notes in concert {key}, as in the file', { key: inKey }) : t('Notes in {key}, as in the file', { key: inKey });
  /** Which part this is: a tap changes it. */
  const row = (choose || takeAll || inKey) && (
    <div data-score-head className="flex flex-wrap items-center gap-2">
      {choose && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label={t('Part: {name}. Change', { name: part ? drawnPitches(name) : name })}
          className="self-start min-h-11 max-w-full inline-flex items-center gap-2 px-4 rounded-full border border-current/30 bw-label-md normal-case"
        >
          <span className="truncate">{part ? <PartName name={name} /> : name}</span>
          {part && part.id === mine && <span className={cn('shrink-0', muted)}>{t('Your part')}</span>}
          <ChevronDown className="w-4 h-4 shrink-0" aria-hidden />
        </button>
      )}
      {/* Whoever leads: "From B!", and everyone's part is there. */}
      {takeAll && (
        <button type="button" onClick={() => setJumping(true)} aria-haspopup="dialog" className="min-h-11 px-4 rounded-full border border-current/30 bw-label-md normal-case">
          {t('Take everyone to…')}
        </button>
      )}
      {inKey && (
        <p data-notes-key className={cn('bw-body-sm whitespace-nowrap', muted)}>
          <AccText text={sounding} />
        </p>
      )}
    </div>
  );

  return (
    <div data-testid="score-pane" data-part={shown ?? ''} className="w-full flex flex-col gap-3 pt-1">
      {!heads && row}
      {/* What is drawn there still answers to this pane: a touch on the menu's row is the menu's, not the page's (which puts the menu away, or turns the song). */}
      {heads?.menu && row && createPortal(
        <div onPointerDown={(e) => { e.stopPropagation(); heads.onTouch(); }} onTouchStart={still} onTouchMove={still} onClick={still}>
          {row}
        </div>,
        heads.menu,
        'menu',
      )}
      {heads?.page && row && createPortal(row, heads.page, 'page')}
      {/* The score's bars don't light while the song has words and no chart (followedForm): said here. */}
      {linked && !linked.follows && plays && shown !== UPLOADED ? (
        <p className={cn('bw-body-sm', muted)}>{t('{bars} bars, the song plays {song}: this score doesn’t follow Play.', { bars: linked.bars, song: plays })}</p>
      ) : null}
      {openWords && shown && shown !== UPLOADED && digital.form && !song.chart && !!song.lyrics?.trim() && (
        <p className={cn('bw-body-sm flex flex-wrap items-center gap-x-3 gap-y-1', muted)}>
          {t('The score doesn’t follow on this song. The words do.')}
          <button type="button" onClick={openWords} className="min-h-11 bw-label-md normal-case underline underline-offset-4">
            {t('Open the words')}
          </button>
        </p>
      )}
      {!shown ? (
        <section aria-label={t('Which part do you play?')} className="flex flex-col gap-3 pt-2">
          <h3 className="bw-h3">{t('Which part do you play?')}</h3>
          <ul className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <li key={a.key} className="max-w-full">
                <button type="button" onClick={a.onSelect} className="min-h-12 max-w-full px-4 rounded-full border border-current/30 bw-label-md normal-case truncate">
                  {a.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : shown === UPLOADED && song.score ? (
        <ScoreView score={song.score} songId={songId} title={title} song={song} />
      ) : drawn && linked && shown !== FULL ? (
        <DressedScore
          xml={text!}
          linked={linked}
          part={shown}
          size={size}
          semitones={semitones}
          full={!!page?.full}
          follows={linked.follows}
          label={(bars) => t('Score: {title}, {part}, {bars} bars', { title: title ?? digital.fileName ?? '', part: name, bars })}
          muted={muted}
          mine={onPart}
          gone={gone}
        />
      ) : drawn ? (
        <ScoreSheet
          xml={drawn}
          label={t('Score: {title}, {part}, {bars} bars', { title: title ?? digital.fileName ?? '', part: name, bars: part?.bars ?? digital.parts[0]?.bars ?? 0 })}
          size={shown === FULL ? size * 0.65 : size}
          names={shown === FULL}
          semitones={semitones}
          form={linked ? null : form}
          cells={linked ? whole : undefined}
          page={paged}
          over={paged ? onWhole : undefined}
          muted={muted}
        />
      ) : text ? (
        gone
      ) : failed ? (
        <div role="alert" className="flex flex-col items-start gap-3 py-4">
          <p className="bw-body-md">{t('This score isn’t on this device yet. It opens as soon as you’re online.')}</p>
          {/* Never lime: beside it there is Play, the first thing on the page. */}
          <PillButton size="md" variant="outline" fullWidth={false} onClick={() => setAgain((n) => n + 1)}>
            {t('Try again')}
          </PillButton>
        </div>
      ) : (
        <div className="flex items-center justify-center py-16" role="status" aria-label={t('Loading score…')}>
          <Loader2 className={cn('w-6 h-6 animate-spin', muted)} />
        </div>
      )}
      {form && digital.form && text && <ScoreJumpSheet open={jumping && !!jump} onClose={() => setJumping(false)} title={title} score={digital.form} form={form} xml={text} jump={jump ?? (() => false)} />}
      <ActionSheet open={open} onClose={() => setOpen(false)} title={t('Parts')} overline={title} actions={actions} tone={tone} zIndex={140} />
    </div>
  );
};
