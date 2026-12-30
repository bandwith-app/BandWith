import React from 'react';
import { clearFormDraft, formDraftKey, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { deviceAccount } from '@/lib/deviceAccount';
import { MARKS_MAX, TEXT_MAX, undone, type Kind, type PencilMark } from '@/lib/songPage/pencil';
import { bandMarksOf, marksOf, readBandMarks, sendAgain, sendMarks, useBandPencil, useMyMarks, useOnlyHere, writeMarks } from '@/lib/songPage/myMarks';
import type { Color } from './ink';

/** What the page under the pencil says back: the bar's words come from it. */
export interface Under {
  /** Marks on this view, and notes: something to rub out. */
  drawn: number;
  lost: PencilMark[];
  once: number;
  moved: number;
  /** `pages`: a PDF's or photos, where a mark goes anywhere. */
  on: 'words' | 'bars' | 'score' | 'pages';
  /** What there is to write on: a score has its notes, and its bars when they are the song's. */
  places: boolean;
  notes: boolean;
}
export interface Asked {
  m: PencilMark;
  was: PencilMark | null;
}
/** What was being typed, as the device keeps it. */
type Draft = Asked & { typed: string; forBand: boolean };
const UNDO_MAX = 50;
/** The marks with the words being typed, or the one being moved, already in their place. */
export function withTyped(marks: PencilMark[], ask: Asked | null | undefined, typed: string | undefined, shift: PencilMark | null): PencilMark[] {
  if (shift) return marks.map((m) => (m.id === shift.id ? shift : m));
  if (!ask) return marks;
  const t = `${typed ?? ''}|`;
  return ask.was ? marks.map((m) => (m.id === ask.was!.id ? { ...m, t } : m)) : [...marks, { ...ask.m, t }];
}

/** Who sees what is written: the whole band (its admins only), or the person alone. */
export type Who = 'band' | 'me';
type Step = { before: PencilMark[]; after: PencilMark[] };
const NO_STEPS: Record<Who, Step[]> = { band: [], me: [] };

/**
 * The pencil in hand on a song's page: which tool, what was done with it, what is being typed.
 * `canBand`: the person writes for the band too. Everything here (marks, eraser, Undo) is then the chosen list alone.
 */
export function usePencil(songId: string, start: Kind, canBand = false) {
  const mine = useMyMarks(songId);
  const bands = useBandPencil(songId);
  const [chosen, setChosen] = React.useState<Who>('band');
  const [on, setOn] = React.useState(false);
  /** Picked up as an admin. Made one with the pencil in hand, what I am writing stays mine until it is picked up again. */
  const [held, setHeld] = React.useState(false);
  const forAll = canBand && (!on || held);
  const who: Who = forAll ? chosen : 'me';
  const forBand = who === 'band';
  const marks = forBand ? bands : mine;
  const onlyMine = useOnlyHere(songId);
  const onlyBands = useOnlyHere(songId, true);
  const onlyHere = forBand ? onlyBands : onlyMine;
  const read = (): PencilMark[] => (forBand ? bandMarksOf(songId) : marksOf(songId));
  const [tool, setTool] = React.useState<Kind>(start);
  const [rub, setRub] = React.useState(false);
  const [color, setColor] = React.useState<Color>('y');
  /** On a score: the whole bar, seen on the chart and by every part of mine. */
  const [whole, setWhole] = React.useState(false);
  const [steps, setSteps] = React.useState(NO_STEPS);
  const past = steps[who];
  const setPast = (f: (p: Step[]) => Step[]) => setSteps((all) => ({ ...all, [who]: f(all[who]) }));
  const [ask, setAsk] = React.useState<Asked | null>(null);
  const [typed, setTyped] = React.useState('');
  const [under, setUnder] = React.useState<Under | null>(null);
  const [no, setNo] = React.useState<'full' | 'many' | null>(null);

  const put = (next: PencilMark[]): PencilMark[] | null => {
    if (next.length > MARKS_MAX && next.length > read().length) {
      setNo('many');
      return null;
    }
    const kept = writeMarks(songId, next, forBand);
    setNo(kept ? null : 'full');
    return kept || null;
  };
  const change = (next: PencilMark[]) => {
    const before = read();
    const after = put(next);
    if (after) setPast((p) => [...p.slice(1 - UNDO_MAX), { before, after }]);
    return !!after;
  };
  const undo = () => {
    const last = past[past.length - 1];
    if (last && put(undone(read(), last))) setPast((p) => p.slice(0, -1));
  };
  const askFor = (m: PencilMark, was: PencilMark | null) => {
    setTyped(was?.t ?? '');
    // Drawn as what it will be while it is typed.
    setAsk({ m: forBand ? { ...m, band: true } : m, was });
  };
  /** False: it couldn't be kept, and what was typed is still there. */
  const write = (): boolean => {
    if (!ask) return true;
    const t = typed.trim().slice(0, TEXT_MAX);
    const { m, was } = ask;
    const now = read();
    if (t !== (was?.t ?? '') && !change(!t ? now.filter((x) => x.id !== was?.id) : was ? now.map((x) => (x.id === was.id ? { ...x, t } : x)) : [...now, { ...m, t }])) return false;
    setAsk(null);
    return true;
  };
  const putDown = () => {
    setAsk(null);
    setOn(false);
    setRub(false);
    setSteps(NO_STEPS);
    setNo(null);
  };
  // The words being typed are kept on the device as other half-written things are: the app closed under them, they are back.
  const draftKey = formDraftKey('pencil', deviceAccount(), songId);
  const dirty = !!ask && typed.trim() !== (ask.was?.t ?? '');
  useFormDraft<Draft | null>(draftKey, ask && { ...ask, typed, forBand }, dirty, 0, true);
  // Another song, or the page gone under it (the editor, another song in the list): the word being typed is kept,
  // it is put down, and what was written on this one goes.
  const keep = React.useRef<() => void>(undefined);
  React.useEffect(
    () => () => {
      keep.current?.();
      putDown();
      setChosen('band');
      void sendMarks();
    },
    [songId],
  );
  // After the one above: there, this still holds the render before, with the song the word was typed on.
  React.useEffect(() => {
    // Written now, it is no draft any more.
    keep.current = () => void (ask && write() && clearFormDraft(draftKey));
  });
  // What the band wrote since the app opened is read as the song opens.
  React.useEffect(() => void readBandMarks(30_000), [songId]);
  return {
    songId,
    canBand: forAll,
    who,
    forBand,
    /** The words being typed go to the list they were begun on. */
    setWho: (v: Who) => {
      if (v === who || !write()) return;
      setRub(false);
      setNo(null);
      setChosen(v);
    },
    on,
    marks,
    /** Of each list, whatever is chosen: Options and My setup say what the song has. */
    counts: { mine: mine.length, band: bands.length, onlyHere: onlyMine + onlyBands },
    /** Not taken by the account: they stay on this device, drawn as the others. */
    onlyHere,
    again: () => sendAgain(songId, forBand),
    start: () => {
      setTool(start);
      // Asked for again from Options while in hand: as it was.
      if (!on) {
        setHeld(canBand);
        const left = readFormDraft<Draft>(draftKey)?.value;
        if (left) {
          // For whom it was begun; the band's only while I still write for it.
          const band = left.forBand && canBand;
          setChosen(band ? 'band' : 'me');
          const was = (band ? bandMarksOf(songId) : marksOf(songId)).find((x) => x.id === left.was?.id) ?? null;
          setAsk({ m: { ...left.m, band: band || undefined }, was });
          setTyped(left.typed);
        }
      }
      setOn(true);
    },
    /** What is on the page while it is typed is meant to stay. */
    stop: () => {
      if (!write()) return;
      putDown();
      void sendMarks();
    },
    tool,
    pick: (k: Kind) => {
      if (!write()) return;
      setRub(false);
      setTool(k);
    },
    rub,
    setRub: (v: boolean) => {
      if (write()) setRub(v);
    },
    color,
    setColor,
    whole,
    setWhole,
    ask,
    askFor,
    dropAsk: () => setAsk(null),
    typed,
    setTyped,
    write,
    change,
    undo,
    canUndo: past.length > 0,
    under,
    setUnder,
    no,
  };
}
export type Pencil = ReturnType<typeof usePencil>;
/** The song page's pencil, for what is drawn over the song. Null where a song is only read. */
export const PencilContext = React.createContext<Pencil | null>(null);
