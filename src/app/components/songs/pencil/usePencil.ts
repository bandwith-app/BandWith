import React from 'react';
import { MARKS_MAX, TEXT_MAX, undone, type Kind, type PencilMark } from '@/lib/songPage/pencil';
import { marksOf, sendAgain, sendMarks, useMyMarks, useOnlyHere, writeMarks } from '@/lib/songPage/myMarks';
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
const UNDO_MAX = 50;
/** The marks with the words being typed, or the one being moved, already in their place. */
export function withTyped(marks: PencilMark[], ask: Asked | null | undefined, typed: string | undefined, shift: PencilMark | null): PencilMark[] {
  if (shift) return marks.map((m) => (m.id === shift.id ? shift : m));
  if (!ask) return marks;
  const t = `${typed ?? ''}|`;
  return ask.was ? marks.map((m) => (m.id === ask.was!.id ? { ...m, t } : m)) : [...marks, { ...ask.m, t }];
}

/** The pencil in hand on a song's page: which tool, what was done with it, what is being typed. */
export function usePencil(songId: string, start: Kind) {
  const marks = useMyMarks(songId);
  const onlyHere = useOnlyHere(songId);
  const [on, setOn] = React.useState(false);
  const [tool, setTool] = React.useState<Kind>(start);
  const [rub, setRub] = React.useState(false);
  const [color, setColor] = React.useState<Color>('y');
  /** On a score: the whole bar, seen on the chart and by every part of mine. */
  const [whole, setWhole] = React.useState(false);
  const [past, setPast] = React.useState<{ before: PencilMark[]; after: PencilMark[] }[]>([]);
  const [ask, setAsk] = React.useState<Asked | null>(null);
  const [typed, setTyped] = React.useState('');
  const [under, setUnder] = React.useState<Under | null>(null);
  const [no, setNo] = React.useState<'full' | 'many' | null>(null);

  const put = (next: PencilMark[]): PencilMark[] | null => {
    if (next.length > MARKS_MAX && next.length > marksOf(songId).length) {
      setNo('many');
      return null;
    }
    const kept = writeMarks(songId, next);
    setNo(kept ? null : 'full');
    return kept || null;
  };
  const change = (next: PencilMark[]) => {
    const before = marksOf(songId);
    const after = put(next);
    if (after) setPast((p) => [...p.slice(1 - UNDO_MAX), { before, after }]);
    return !!after;
  };
  const undo = () => {
    const last = past[past.length - 1];
    if (last && put(undone(marksOf(songId), last))) setPast(past.slice(0, -1));
  };
  const askFor = (m: PencilMark, was: PencilMark | null) => {
    setTyped(was?.t ?? '');
    setAsk({ m, was });
  };
  /** False: it couldn't be kept, and what was typed is still there. */
  const write = (): boolean => {
    if (!ask) return true;
    const t = typed.trim().slice(0, TEXT_MAX);
    const { m, was } = ask;
    const now = marksOf(songId);
    if (t !== (was?.t ?? '') && !change(!t ? now.filter((x) => x.id !== was?.id) : was ? now.map((x) => (x.id === was.id ? { ...x, t } : x)) : [...now, { ...m, t }])) return false;
    setAsk(null);
    return true;
  };
  const putDown = () => {
    setAsk(null);
    setOn(false);
    setRub(false);
    setPast([]);
    setNo(null);
  };
  // Another song: it is put down, and what was written on this one goes.
  React.useEffect(
    () => () => {
      putDown();
      void sendMarks();
    },
    [songId],
  );
  return {
    songId,
    on,
    marks,
    /** Not taken by the account: they stay on this device, drawn as the others. */
    onlyHere,
    again: () => sendAgain(songId),
    start: () => {
      setTool(start);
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
