import React from 'react';
import { Copy, MoreHorizontal, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { ChordToken } from '@/app/components/ui/MusicSymbol';
import { voiceClass } from '@/app/components/ui/VoiceParts';
import { useFlag } from '@/lib/appFlags';
import { boxInset } from '@/lib/boxInset';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useT } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';
import { chartSectionChords, copySectionChords, matchChartSection, normalizeLyrics, parseLine, proposeChordsFromChart, sectionLabel, textSections, type TextSection } from '@/lib/songFormat';
import { sameMarks, signsNow, tidy as tidyMarks, tintsNow, withSigns, withTints, type BandMarks, type SignMark } from '@/lib/songPage/bandMarks';
import { chartSigns, said, signAt, signsOf, signToks, withSign, type ChartSign, type Sign } from '@/lib/songPage/bandSigns';
import { inkVar, tintAt, tintsOf, tintToks, withTint, type Ink } from '@/lib/songPage/inks';
import { caretAt, emptyName, hide, isName as isHead, settle } from '@/lib/songPage/shownWords';
import { signText } from '@/lib/songPage/signWords';
import { change, compose, open, ownLines, paste, placed, section, taken, voicesOf, type Edited, type Model, type Tok } from '@/lib/songPage/words';
import { setWordChordAt } from '@/lib/songFormat';
import { setLineVoice, type VoicePart, type VoiceTag } from '@/lib/voiceParts';
import type { ChordPlacer } from '../ChordEditor';
import { SIGN } from '@/app/components/ui/SongOver';
import { tapRoom } from './tapRoom';
import { watchSize } from '@/lib/watchSize';

/*
 * Lyrics & chords (Repertoire 2.0, block 4): the words are written in a plain
 * text box, the chords and the voices are drawn over it and follow their words
 * (lib/songPage/words). Two layers with the same words in the same place: the
 * drawn one is seen, the text box above it is transparent and holds the caret.
 */

/** A place in the words: a line of the text and a word of it (-1: the line's end). */
interface Spot {
  line: number;
  word: number;
}
interface Box extends Spot {
  key: string;
  /** sign: what the band wrote on a word, or on a section's name (word -1). chord: tapped and dragged. word, row (a chord of a line of chords), add (one more there): tapped while a chord is placed. head: a section's name. */
  kind: 'chord' | 'word' | 'row' | 'add' | 'head' | 'sign' | 'bar';
  /** Which chord of the word, or of the line. */
  n: number;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** row: where a finger touches it, wider than it is drawn. */
  tap?: { x: number; w: number };
}
const LINE = 42;
export const NAMES = ['Verse', 'Chorus', 'Pre-chorus', 'Bridge', 'Intro', 'Solo', 'Outro'] as const;
/** The chords copied or cut here with their words, for the paste that brings the same words back. */
let clip: { plain: string; text: string; over: Tok[] } | null = null;
onDeviceAccountLeaves(() => {
  clip = null;
});
/** How far down the screen this letter is drawn. */
const letterTop = (el: HTMLElement | null, at: number): number | null => {
  if (!el) return null;
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let from = 0;
  while (walk.nextNode()) {
    const n = walk.currentNode as Text;
    if (at < from + n.length) {
      const r = document.createRange();
      r.setStart(n, at - from);
      r.setEnd(n, at - from + 1);
      return r.getBoundingClientRect?.().top ?? null;
    }
    from += n.length;
  }
  return null;
};
const oneEnd = (s: string) => s.replace(/\r\n?/g, '\n');
/** The words with what sits on them: chords, voices, the band's signs and colors. */
const load = (text: string, marks: BandMarks | null | undefined): Model => {
  const m = open(text);
  if (!marks?.signs && !marks?.tints) return m;
  return { ...m, toks: [...m.toks, ...signToks(m.plain, signsNow(marks, text).signs), ...tintToks(m.plain, tintsNow(marks, text).tints)] };
};
/** What the band wrote, on the words as they are now. The ones that had lost their word before stay so. */
const marksOn = (m: Model, text: string, marks: BandMarks | null, lost: BandMarks | null): BandMarks | null => {
  const at = placed(m);
  return withTints(withSigns(marks, text, signsOf(m, at), lost?.signs), text, tintsOf(m, at), lost?.tints);
};
const lostOf = (text: string, marks: BandMarks | null | undefined): BandMarks => ({ signs: signsNow(marks, text).lost, tints: tintsNow(marks, text).lost });
/** The signs and the colors of a selection: they go where its words are pasted. */
const overIn = (m: Model, a: number, b: number): Tok[] => placed(m).filter((k) => (k.sign || k.tint) && k.o >= a && k.o < b).map((k) => ({ ...k, o: k.o - a }));

export interface WordsBox {
  /** The written line worked on: the word or the section picked, else the caret's (blank ones not counted). */
  line: number;
  /** The box itself, for the page. */
  box: React.ReactNode;
  /** The chord under the finger: drawn outside anything that contains `fixed`. */
  ghost: React.ReactNode;
  /** The caret is in the words. */
  focused: boolean;
  /** A chord is being placed (a word is picked), or a section's chords are being chosen. */
  placing: boolean;
  /** The section whose chords are being chosen. */
  head: { section: TextSection; name: string; sources: { key: string; name: string; use: () => void }[] } | null;
  /** The first lines have no name, no chords, and could take another section's. */
  bareStart: (() => void) | null;
  hasWords: boolean;
  hasChords: boolean;
  /** Chords and signs whose word was deleted: gone, unless another word is typed there. */
  lost: string[];
  /** Whole words are selected: a voice can be put on them. */
  selected: boolean;
  /** The voice all of them have. */
  voice: VoicePart | null;
  setVoice: (v: VoiceTag) => void;
  /** The color of the words selected; null: none is. `now` undefined: none, or not the same on all. */
  ink: { now?: Ink; set: (ink?: Ink) => void } | null;
  /** The color of the chord picked, and of all the song's chords; null: no chord is picked. */
  chordInk: { one?: Ink; all?: Ink; /** Absent in a line of chords: they are colored together. */ setOne?: (ink?: Ink) => void; setAll: (ink?: Ink) => void } | null;
  /** Selects the caret's line, or the section from its name. */
  selectHere: () => void;
  addSection: (name: string) => void;
  sectionNames: readonly string[];
  /** Places a chord, from the word at the caret; pressed again, back to writing. */
  toggleChord: () => void;
  /** The signs' pad, on the word at the caret (or the one picked); pressed again, back to writing. */
  toggleSigns: () => void;
  /** Where that sign would go. */
  signsAt: () => { nth: number; word: number } | null;
  /** The song's chords, one tap from the word at the caret; `on`: the one it has. `put` null: no word there. */
  chords: { list: string[]; on: string | null; put: ((chord: string) => void) | null };
  /** What the picked word, or section, can say to the band; null: a place with no words. */
  sign: SignPlace | null;
  /** The signs' pad is open, not the chords'. */
  signing: boolean;
  setSigning: (on: boolean) => void;
  /** Signs whose word isn't in the song any more (it changed elsewhere): not shown, kept until someone decides. */
  strays: SignMark[];
  /** One of them being put back: which word it goes on is being picked. */
  returning: SignMark | null;
  putBack: () => void;
  /** On the word picked. */
  putHere: () => void;
  dropStrays: () => void;
  /** Ends placing. `write`: back in the words, where the chord was, if it started there. */
  stop: (write?: boolean) => void;
  /** Leaves the words: the keys go down. */
  done: () => void;
}

export interface SignPlace {
  /** The line of the text, and its word (-1: the section's name). `nth`: the line as the signs count it, without the empty ones. */
  line: number;
  nth: number;
  word: number;
  /** The word, or the section's name. */
  name: string;
  t?: string;
  hold?: boolean;
  set: (to: Partial<Sign>) => void;
}

export function useWordsBox({
  text,
  marks = null,
  onChange,
  placer,
  chart,
  shown,
  onUndo,
  onChartSign,
  signsRead = false,
}: {
  text: string;
  /** What the band wrote on the words (songs.band_marks). */
  marks?: BandMarks | null;
  /** `typing`: letters; those close together are one Undo step. `marks`: given when the band wrote something. */
  onChange: (next: string, typing?: boolean, marks?: BandMarks | null) => void;
  placer: ChordPlacer;
  chart: SongChart | null;
  /** Its page is on screen. */
  shown: boolean;
  /** The phone's own Undo (a shake, the Edit menu): the editor's, which knows the chords. */
  onUndo?: () => void;
  /** A sign of the chart tapped among the words: they are changed on its bar. */
  onChartSign?: (at: ChartSign['at']) => void;
  /** The signs on the words are only read: they aren't this person's to change. */
  signsRead?: boolean;
}): WordsBox {
  const t = useT();
  const voicesOn = useFlag('voice_parts');
  const area = React.useRef<HTMLTextAreaElement>(null);
  const drawn = React.useRef<HTMLDivElement>(null);
  const layer = React.useRef<HTMLDivElement>(null);
  const session = React.useRef<{ text: string; marks: BandMarks | null; m: Model } | null>(null);
  const caret = React.useRef<number | null>(null);
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const [focused, setFocused] = React.useState(false);
  const [sel, setSel] = React.useState<[number, number]>([0, 0]);
  /** What the keyboard is composing, when it isn't what the box would show: not touched under its hands. */
  const [held, setHeld] = React.useState<string | null>(null);
  const [headAt, setHeadAt] = React.useState<number | null>(null);

  if (!session.current || session.current.text !== text || session.current.marks !== marks) {
    // Another text (Undo, a paste, a chord placed): the caret goes where it changed.
    const m = load(text, marks);
    const was = session.current?.m.plain;
    if (was !== undefined && was !== m.plain && focused) {
      let s = 0;
      while (s < Math.min(was.length, m.plain.length) && was[was.length - 1 - s] === m.plain[m.plain.length - 1 - s]) s++;
      caret.current = m.plain.length - s;
    }
    session.current = { text, marks, m };
  }
  const { m } = session.current;
  const lines = React.useMemo(() => m.plain.split('\n'), [m.plain]);
  const starts = React.useMemo(() => {
    let at = 0;
    return lines.map((l) => {
      const from = at;
      at += l.length + 1;
      return from;
    });
  }, [lines]);
  /** Its letters start where the drawn ones do, whatever this phone's text box adds at its sides. */
  const [inset] = React.useState(boxInset);
  /** As the box shows it: the same places, without the signs of the names. */
  const visible = React.useMemo(() => hide(m.plain), [m.plain]);
  const raw = React.useMemo(() => text.split('\n'), [text]);
  const parsed = React.useMemo(() => raw.map((l, i) => (lines[i] === undefined || isHead(lines[i]) ? null : parseLine(l))), [raw, lines]);
  const chords = placed(m).filter((k) => k.c);
  const voices = React.useMemo(() => (voicesOn ? voicesOf(m) : []), [m, voicesOn]);
  const sections = React.useMemo(() => textSections(oneEnd(text)), [text]);
  const hasWords = parsed.some((p) => p && (p.words.length > 0 || p.row));
  const hasChords = chords.length > 0 || parsed.some((p) => p?.row);
  const signs = placed(m).filter((k) => k.sign);
  /** With a chart the signs live on its bars: here they are only read, never part of the words. */
  const onBars = React.useMemo(() => (chart ? chartSigns(chart, text) : []), [chart, text]);

  const take = (r: Edited, { typing = false, keepLost = true } = {}) => {
    const next: Model = { plain: r.plain, toks: keepLost ? r.toks : r.toks.filter((k) => !k.lost) };
    const out = compose(text, m, next);
    const wrote = marks?.signs || marks?.tints || next.toks.some((k) => k.sign || k.tint);
    const found = wrote ? marksOn(next, out, marks, lostOf(text, marks)) : marks;
    const over = sameMarks(found, marks) ? marks : found;
    session.current = { text: out, marks: over, m: next };
    if (out === text && over === marks) redraw();
    else onChange(out, typing, wrote ? over : undefined);
  };
  React.useLayoutEffect(() => {
    if (caret.current == null) return;
    const at = caret.current;
    caret.current = null;
    area.current?.setSelectionRange(at, at);
    setSel([at, at]);
  });
  // The caret and the phone's selection handles.
  const stood = React.useRef(0);
  const lookAt = React.useRef((_a: HTMLTextAreaElement) => {});
  lookAt.current = (a) => {
    if (a.selectionStart === a.selectionEnd && a.value === visible) {
      const to = caretAt(visible, a.selectionStart, stood.current);
      if (to !== a.selectionStart) a.setSelectionRange(to, to);
    }
    stood.current = a.selectionStart;
    setSel((s) => (s[0] === a.selectionStart && s[1] === a.selectionEnd ? s : [a.selectionStart, a.selectionEnd]));
  };
  React.useEffect(() => {
    const see = () => {
      const a = area.current;
      if (a && document.activeElement === a) lookAt.current(a);
    };
    document.addEventListener('selectionchange', see);
    return () => document.removeEventListener('selectionchange', see);
  }, []);

  const undo = React.useRef(onUndo);
  undo.current = onUndo;
  React.useEffect(() => {
    const a = area.current;
    if (!shown || !a) return;
    const before = (e: InputEvent) => {
      if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') return;
      e.preventDefault();
      if (e.inputType === 'historyUndo') undo.current?.();
    };
    a.addEventListener('beforeinput', before);
    // The keys come up, the bar over them too: the line being written stays in sight.
    const page = a.closest<HTMLElement>('[data-editor-body]');
    let ro: ResizeObserver | null = null;
    if (page && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        // Its tools opened, or are taller now: what was picked isn't left under them.
        if (a.readOnly) return layer.current?.querySelector('[data-place][aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest' });
        if (document.activeElement !== a) return;
        const y = letterTop(drawn.current, a.selectionEnd);
        if (y == null) return;
        const p = page.getBoundingClientRect();
        if (y + 40 > p.bottom) page.scrollTop += y + 40 - p.bottom;
        else if (y - 24 < p.top) page.scrollTop -= p.top - (y - 24);
      });
      ro.observe(page);
    }
    return () => {
      a.removeEventListener('beforeinput', before);
      ro?.disconnect();
    };
  }, [shown]);

  const wordAt = (i: number) => [...(lines[i] ?? '').matchAll(/\S+/g)].map((w) => ({ s: starts[i] + w.index!, e: starts[i] + w.index! + w[0].length, text: w[0] }));
  const lineAt = (o: number) => {
    let i = starts.length - 1;
    while (i > 0 && starts[i] > o) i--;
    return i;
  };

  // ── The section whose chords are chosen ──
  const bare = (s: TextSection) => !s.lines.some((li) => parsed[li] && (parsed[li]!.tail.length || parsed[li]!.words.some((w) => w.chords.length)));
  const withWords = (s: TextSection) => s.lines.some((li) => parsed[li]?.words.length);
  // As it is written on the page: "Verse 2" here is "Verse 2" there, in every language.
  const nameOf = (s: TextSection) => (s.name ? sectionLabel(s.name, t) : t('Untitled section'));
  const sourcesOf = (s: TextSection) => {
    const own = oneEnd(text);
    const from = matchChartSection(chart, s.name);
    const go = (next: string) => onChange(next);
    return [
      ...(from && chartSectionChords(from).some((b) => b.length) ? [{ key: 'chart', name: t('The chart'), use: () => go(proposeChordsFromChart(own, s, from)) }] : []),
      ...sections.filter((x) => x.heading !== s.heading && !bare(x)).map((x) => ({ key: String(x.heading), name: nameOf(x), use: () => go(copySectionChords(own, x, s)) })),
    ];
  };
  const headed = headAt == null ? undefined : sections.find((s) => s.heading === headAt);
  const head = headed ? { section: headed, name: nameOf(headed), sources: sourcesOf(headed) } : null;
  const placing = !!placer.picked || !!head;

  // ── Placing ──
  /** It started from the words: Done goes back to them. */
  const wrote = React.useRef(false);
  const pick = (b: { kind: Box['kind']; line: number; word: number; n: number }, from: 'words' | 'chord' = 'chord') => {
    if (!placing) wrote.current = from === 'words';
    if (b.kind === 'head') {
      placer.unpick();
      setHeadAt(b.line);
      return;
    }
    setHeadAt(null);
    placer.pick(b.line, b.word, b.n);
  };
  /** The word being written: the caret is in it, or right after it; past the last one, that one. */
  const here = (() => {
    const line = lineAt(sel[0]);
    const all = parsed[line] && !parsed[line]!.row ? wordAt(line) : [];
    if (!all.length) return null;
    const at = all.findIndex((w) => w.e >= sel[0]);
    const word = at < 0 ? all.length - 1 : at;
    return { line, word, chord: parsed[line]!.words[word]?.chords[0]?.chord ?? null };
  })();
  /** On it, without leaving the words: the caret and the keys stay. */
  const putHereChord = (chord: string) => {
    if (!here || here.chord === chord) return;
    const next = ownLines(text);
    next[here.line] = setWordChordAt(next[here.line], here.word, 0, chord);
    onChange(next.join('\n'));
  };
  const last = React.useRef<Spot | null>(null);
  const quiet = React.useRef(false);
  const [signing, setSigning] = React.useState(false);
  const [returning, setReturning] = React.useState<SignMark | null>(null);
  const stop = (write = true) => {
    setReturning(null);
    if (!placing) return;
    setSigning(false);
    quiet.current = !write;
    setHeadAt(null);
    placer.unpick();
  };
  /** Where it starts: the word at the caret, or its section's name. A line of chords takes no sign. */
  type Place = Spot & { kind: 'head' | 'row' | 'word'; n: number; e: number };
  const startAt = (signs = false): Place | null => {
    const i = lineAt(sel[0]);
    if (isHead(lines[i])) return { kind: 'head', line: i, word: -1, n: 0, e: 0 };
    const all = lines.flatMap((_, k): Place[] => {
      const p = parsed[k];
      if (!p) return [];
      if (p.row) return signs ? [] : [{ kind: 'row', line: k, word: -1, n: 0, e: starts[k] + lines[k].length }];
      return wordAt(k).map((w, n) => ({ kind: 'word' as const, line: k, word: n, n: 0, e: w.e }));
    });
    return all.find((x) => x.line >= i && x.e >= sel[0]) ?? all[all.length - 1] ?? null;
  };
  const toggleChord = () => {
    // From the signs of a word to its chords, and back.
    if (signing && sign) return setSigning(false);
    if (placing) return stop();
    const to = startAt();
    if (to) pick(to, 'words');
  };
  const signsAt = () => {
    const to = sign ?? startAt(true);
    return to && { nth: nth(to.line), word: to.word };
  };
  const toggleSigns = () => {
    if (signing && sign) return stop();
    const to = sign ? null : startAt(true);
    if (to) pick(to, 'words');
    if (to || sign) setSigning(true);
  };

  // ── The band's signs ──
  const nth = (i: number) => lines.slice(0, i).filter((l) => l.trim()).length;
  const now = React.useMemo(() => signsNow(marks, text), [marks, text]);
  const putSign = (line: number, word: number, to: Partial<Sign>, lost = now.lost) => onChange(text, false, withSigns(marks, text, withSign(now.signs, nth(line), word, to), lost));
  const signPlace = (line: number, word: number, name: string): SignPlace => {
    const at = signAt(now.signs, nth(line), word);
    return { line, nth: nth(line), word, name, t: at?.t, hold: at?.hold, set: (to) => putSign(line, word, to) };
  };
  const onWord = placer.picked && placer.picked.word >= 0 && !parsed[placer.picked.line]?.row ? placer.picked : null;
  const sign = onWord
    ? signPlace(onWord.line, onWord.word, wordAt(onWord.line)[onWord.word]?.text ?? '')
    : headed && headed.heading >= 0
      ? signPlace(headed.heading, -1, nameOf(headed))
      : null;
  /** The nearest word to where a sign was. */
  const putBack = () => {
    const s = now.lost[0];
    if (!s) return;
    const all = lines.flatMap((l, i) => (parsed[i] && !parsed[i]!.row && wordAt(i).length ? [i] : []));
    if (!all.length) return;
    const near = all.reduce((a, b) => (Math.abs(nth(b) - (s.l ?? 0)) < Math.abs(nth(a) - (s.l ?? 0)) ? b : a));
    setReturning(s);
    pick({ kind: 'word', line: near, word: 0, n: 0 });
  };
  const putHere = () => {
    if (!returning || !sign) return;
    const left = now.lost.filter((x) => JSON.stringify(x) !== JSON.stringify(returning));
    // A word that says something already: both, as they are read.
    const both = sign.t && returning.t && sign.t !== returning.t ? `${sign.t} · ${returning.t}` : (returning.t ?? sign.t);
    putSign(sign.line, sign.word, { ...(both ? { t: both } : {}), ...(returning.hold || sign.hold ? { hold: true } : {}) }, left);
    if (left.length) setReturning(left[0]);
    else stop(false);
  };

  const pickedLine = placer.picked?.line ?? head?.section.heading ?? null;
  const pickedWord = placer.picked?.word ?? null;
  React.useEffect(() => {
    if (pickedLine != null) {
      last.current = { line: pickedLine, word: pickedWord ?? -1 };
      return;
    }
    const was = last.current;
    last.current = null;
    const a = area.current;
    const back = wrote.current && !quiet.current;
    quiet.current = false;
    if (!was || !a) return;
    if (!back) {
      // It started from a chord: the focus stays there, and the keys stay down.
      if (layer.current?.contains(document.activeElement) || document.activeElement === document.body)
        (layer.current?.querySelector<HTMLElement>(`[data-chord^="${was.line}:${was.word}:"]`) ?? layer.current)?.focus({ preventScroll: true });
      return;
    }
    const at = was.word >= 0 ? wordAt(was.line)[was.word]?.e : undefined;
    const to = at ?? (starts[was.line] ?? 0) + (lines[was.line]?.length ?? 0);
    a.focus({ preventScroll: true });
    a.setSelectionRange(to, to);
    setSel([to, to]);
    // Only when the picking ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedLine, pickedWord]);

  // ── The voices ──
  const wordsIn = ([a, z]: [number, number]) =>
    z > a
      ? lines.flatMap((l, i) => {
          if (!parsed[i] || parsed[i]!.row || !l.trim() || starts[i] + l.length <= a || starts[i] >= z) return [];
          const on = wordAt(i).flatMap((w, k) => (w.s < z && w.e > a ? [k] : []));
          if (!on.length) return [];
          const [from, to] = [on[0], on[on.length - 1]];
          return [{ i, from, to, now: wordAt(i).slice(from, to + 1).map((_, k) => voices[i]?.[from + k] ?? 'lead') }];
        })
      : [];
  const picks = wordsIn(sel);
  const voiceOf = (all: typeof picks) => (all.length && all.every((p) => p.now.every((v) => v === all[0].now[0])) ? all[0].now[0] : null);
  const voice = voiceOf(picks);
  const setVoice = (v: VoiceTag) => {
    // Nothing selected: the line, or the section from its name, as Mark does.
    const on = picks.length ? picks : wordsIn(selectHere());
    const to: VoicePart = voiceOf(on) === v ? 'lead' : v;
    const next = ownLines(text);
    for (const p of on) next[p.i] = setLineVoice(next[p.i], to, { from: p.from, to: p.to });
    onChange(next.join('\n'));
  };
  // ── The band's colors ──
  const tints = React.useMemo(() => tintsNow(marks, text), [marks, text]);
  const putTints = (at: { l: number; w: number }[], what: 'c' | 'k', ink?: Ink) => onChange(text, false, withTints(marks, text, withTint(tints.tints, at, what, ink), tints.lost));
  const inked = picks.flatMap((p) => p.now.map((_, k) => ({ l: nth(p.i), w: p.from + k })));
  const inksThere = new Set(inked.map((x) => tintAt(tints.tints, x.l, x.w)?.c));
  const ink = inked.length ? { now: inksThere.size === 1 ? [...inksThere][0] : undefined, set: (to?: Ink) => putTints(inked, 'c', to) } : null;
  const chordAt = placer.picked && parsed[placer.picked.line] ? placer.picked : null;
  const onRow = !!chordAt && !!parsed[chordAt.line]!.row;
  const its = chordAt && !onRow && chordAt.word >= 0 && parsed[chordAt.line]!.words[chordAt.word]?.chords.length ? { l: nth(chordAt.line), w: chordAt.word } : null;
  const chordInk = its || onRow
    ? {
        one: its ? tintAt(tints.tints, its.l, its.w)?.k : undefined,
        all: marks?.inks?.chords,
        ...(its ? { setOne: (to?: Ink) => putTints([its], 'k', to) } : {}),
        // All means all: the ones colored on their own take it too.
        setAll: (to?: Ink) => {
          const bare = withTints(marks, text, tints.tints.flatMap(({ k: _k, ...x }) => (x.c ? [x] : [])), tints.lost.flatMap(({ k: _k, ...x }) => (x.c ? [x] : [])));
          onChange(text, false, tidyMarks({ ...bare, inks: { ...bare?.inks, chords: to } }));
        },
      }
    : null;
  const selectHere = (): [number, number] => {
    const i = lineAt(sel[0]);
    let from = i;
    let to = i;
    if (isHead(lines[i])) {
      while (to + 1 < lines.length && !isHead(lines[to + 1])) to++;
      while (to > i && !lines[to].trim()) to--;
      if (to > i) from = i + 1;
    }
    const range: [number, number] = [starts[from], starts[to] + lines[to].length];
    area.current?.focus({ preventScroll: true });
    area.current?.setSelectionRange(...range);
    setSel(range);
    return range;
  };
  const addSection = (name: string) => {
    const a = area.current;
    const r = section(m.plain, a?.selectionStart ?? m.plain.length, name);
    take(change(m, r.next, r.caret));
    caret.current = r.caret;
    a?.focus();
  };

  // ── Where everything is ──
  const [boxes, setBoxes] = React.useState<Box[]>([]);
  const [rev, moved] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const el = drawn.current;
    if (!shown || !el) return;
    let live = true;
    const stop = watchSize(el, moved);
    void document.fonts?.ready.then(() => live && moved());
    return () => {
      live = false;
      stop();
    };
  }, [shown]);
  const chordKey = [...chords.map((k) => `${k.o}${k.c}`), ...signs.map((k) => `${k.o}${said(k.sign!)}`), ...onBars.map((k) => `${k.l}:${k.w}${said(k)}`)].join();
  React.useLayoutEffect(() => {
    const el = drawn.current;
    if (!shown || !el || typeof document.createRange !== 'function' || !('getClientRects' in Range.prototype)) return;
    const o = el.getBoundingClientRect();
    const nodes: { n: Text; a: number }[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let at = 0;
    while (walk.nextNode()) {
      const n = walk.currentNode as Text;
      nodes.push({ n, a: at });
      at += n.length;
    }
    let k = 0;
    const find = (x: number) => {
      while (k > 0 && nodes[k].a > x) k--;
      while (k + 1 < nodes.length && nodes[k + 1].a <= x) k++;
      return { n: nodes[k].n, o: Math.min(x - nodes[k].a, nodes[k].n.length) };
    };
    /** Where these letters are drawn (the first row of them, when they wrap). */
    const rect = (s: number, e: number) => {
      const r = document.createRange();
      const [a, b] = [find(s), find(e)];
      r.setStart(a.n, a.o);
      r.setEnd(b.n, b.o);
      const all = [...r.getClientRects()].filter((q) => q.width > 0);
      if (!all.length) return null;
      const row = all.filter((q) => Math.abs(q.top - all[0].top) < 6);
      return { x: all[0].left - o.left, y: all[0].top - o.top, r: Math.max(...row.map((q) => q.right)) - o.left, b: all[0].bottom - o.top };
    };
    const out: Box[] = [];
    if (nodes.length) {
      let c = 0;
      const counted = lines.map((_, i) => nth(i));
      lines.forEach((l, i) => {
        const p = parsed[i];
        const end = starts[i] + l.length;
        const words = wordAt(i);
        const box = (kind: Box['kind'], word: number, n: number, label: string, s: number, e: number) => {
          const q = rect(s, e);
          if (q) out.push({ key: `${kind}${i}:${word}:${n}`, kind, line: i, word, n, label, x: q.x - 3, y: q.b - LINE + 2, w: q.r - q.x + 6, h: LINE + 2 });
        };
        if (isHead(l)) box('head', -1, 0, l.replace(/^\s*#+\s*|^\[|\]$/g, ''), starts[i], end);
        else if (p?.row) {
          let n = 0;
          const row: { b: Box; at: [number, number] }[] = [];
          for (const x of l.matchAll(/\[([^\]\s]+)\]/g)) {
            const was = out[out.length - 1];
            box('row', -1, n++, x[1], starts[i] + x.index!, starts[i] + x.index! + x[0].length);
            const now = out[out.length - 1];
            // Two chords share the room between them: neither lies over the other.
            if (was?.kind === 'row' && now !== was && was.line === i && was.y === now.y && was.x + was.w > now.x) {
              const over = (was.x + was.w - now.x) / 2;
              was.w -= over;
              now.x += over;
              now.w -= over;
            }
            const drawnAt = now !== was ? rect(starts[i] + x.index! + 1, starts[i] + x.index! + 1 + x[1].length) : null;
            if (drawnAt) row.push({ b: now, at: [drawnAt.x, drawnAt.r] });
          }
          if (placing) {
            const q = l.trim() ? rect(starts[i] + l.trimEnd().length - 1, starts[i] + l.trimEnd().length) : null;
            if (q) out.push({ key: `add${i}`, kind: 'add', line: i, word: -1, n, label: '', x: Math.min(q.r + 4, o.width - 44), y: q.b - LINE + 2, w: 44, h: LINE + 2 });
          }
          // Each drawn row on its own (a long line wraps).
          for (const y of new Set(row.map((r) => r.b.y))) {
            const same = row.filter((r) => r.b.y === y);
            const plus = out.find((b) => b.key === `add${i}` && Math.abs(b.y - y) < 6);
            const rooms = tapRoom(same.map((r) => r.at), 0, Math.max(plus ? plus.x : o.width, same[same.length - 1].at[1]));
            same.forEach((r, k) => (r.b.tap = rooms[k]));
          }
        } else if (p && placing) {
          words.forEach((w, n) => box('word', n, 0, [w.text, ...(p.words[n]?.chords.map((x) => x.chord) ?? [])].join(', '), w.s, w.e));
        }
        // Its chords, in the order the song reads them: each word's, then the ones at the end of the line.
        const owners = p && !p.row ? [...p.words.flatMap((w, n) => w.chords.map((x, q) => ({ word: n, n: q, at: x.at }))), ...p.tail.map((_, q) => ({ word: -1, n: q, at: 0 }))] : [];
        let nth = 0;
        while (c < chords.length && chords[c].o <= end) {
          const own = owners[nth++] ?? { word: -1, n: 0, at: 0 };
          const w = own.word >= 0 ? words[own.word] : undefined;
          const from = w ? Math.min(w.s + own.at, w.e - 1) : -1;
          const q = w ? rect(from, from + 1) : l.trimEnd() ? rect(starts[i] + l.trimEnd().length - 1, starts[i] + l.trimEnd().length) : null;
          if (q) out.push({ key: `chord${i}:${own.word}:${own.n}`, kind: 'chord', line: i, word: own.word, n: own.n, label: chords[c].c, x: w ? q.x : q.r + 6, y: q.y - 25, w: 0, h: 28 });
          c++;
        }
        for (const k of signs) {
          if (k.o < starts[i] || k.o > end || !l.trim()) continue;
          const w = isHead(l) ? -1 : Math.max(0, words.findIndex((x) => k.o < x.e));
          const q = w < 0 ? rect(starts[i], end) : words[w] ? rect(words[w].s, words[w].e) : null;
          if (q) out.push({ key: `sign${i}:${w}`, kind: 'sign', line: i, word: w, n: 0, label: signText(said(k.sign!), t), x: w < 0 ? q.r + 6 : q.x, y: w < 0 ? q.y - 2 : q.y - 25, w: 0, h: 28 });
        }
        if (l.trim()) onBars.forEach((k, n) => {
          if (k.l !== counted[i]) return;
          const q = k.w < 0 ? rect(starts[i], end) : words[k.w] ? rect(words[k.w].s, words[k.w].e) : null;
          if (q) out.push({ key: `bar${i}:${k.w}`, kind: 'bar', line: i, word: k.w, n, label: signText(said(k), t), x: k.w < 0 ? q.r + 6 : q.x, y: k.w < 0 ? q.y - 2 : q.y - 25, w: 0, h: 28 });
        });
      });
    }
    setBoxes((was) => (JSON.stringify(was) === JSON.stringify(out) ? was : out));
    // `lines`, `starts`, `parsed` follow the text; `chordKey` the chords.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, text, m.plain, chordKey, placing, rev]);
  // Two chords closer than their names are long: the second steps aside, never over the first.
  React.useLayoutEffect(() => {
    const L = layer.current;
    if (!L) return;
    const els = [...L.querySelectorAll<HTMLElement>('[data-chord], [data-sign], [data-chart-sign]')].map((el) => ({ el, x: Number(el.dataset.x), y: Number(el.dataset.y), w: el.offsetWidth })).sort((a, b) => a.y - b.y);
    const max = L.offsetWidth;
    for (let i = 0; i < els.length; ) {
      let j = i;
      while (j < els.length && Math.abs(els[j].y - els[i].y) < 6) j++;
      const row = els.slice(i, j).sort((a, b) => a.x - b.x);
      let right = -Infinity;
      for (const c of row) {
        c.x = Math.max(c.x, right);
        right = c.x + c.w;
      }
      let left = max;
      for (const c of [...row].reverse()) {
        c.x = Math.max(-4, Math.min(c.x, left - c.w));
        left = c.x;
      }
      for (const c of row) c.el.style.left = `${c.x}px`;
      i = j;
    }
    // Also when its tab comes back (the names are drawn anew, in the same places) and when its width changes.
  }, [boxes, shown, rev]);
  const isPicked = (b: Box) => (b.kind === 'head' ? headAt === b.line : b.kind !== 'chord' && !!placer.picked && placer.picked.line === b.line && placer.picked.word === b.word && (b.kind === 'word' || (placer.picked.chord ?? 0) === b.n));
  const seen = React.useRef('');
  React.useEffect(() => {
    if (!placing) {
      seen.current = '';
      return;
    }
    // Once for each word picked: a chord just put on it leaves the focus on its key.
    const key = `${pickedLine}:${pickedWord}:${placer.picked?.chord ?? 0}`;
    if (seen.current === key) return;
    const el = layer.current?.querySelector<HTMLElement>('[data-place][aria-pressed="true"]');
    if (!el) return;
    seen.current = key;
    el.scrollIntoView?.({ block: 'nearest' });
    // The keys go down, and the arrows walk the words. Not while a chord's name is typed.
    if (!(document.activeElement instanceof HTMLInputElement)) el.focus({ preventScroll: true });
  }, [placing, pickedLine, pickedWord, placer.picked?.chord, boxes]);

  // ── A chord dragged to another word ──
  const [drag, setDrag] = React.useState<{ from: Box; x: number; y: number; x0: number; y0: number; moved: boolean } | null>(null);
  const dropped = React.useRef(false);
  const drop = (d: NonNullable<typeof drag>) => {
    const el = drawn.current;
    if (!el) return;
    const o = el.getBoundingClientRect();
    const [x, y] = [d.x - o.left, d.y - o.top];
    let best: { line: number; word: number; far: number } | null = null;
    const r = document.createRange();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let at = 0;
    const all = lines.flatMap((_, i) => (parsed[i] && !parsed[i]!.row ? wordAt(i).map((w, word) => ({ ...w, line: i, word })) : []));
    let k = 0;
    while (walk.nextNode()) {
      const n = walk.currentNode as Text;
      while (k < all.length && all[k].s < at + n.length) {
        const w = all[k++];
        r.setStart(n, Math.max(0, w.s - at));
        r.setEnd(n, Math.min(n.length, w.e - at));
        for (const q of r.getClientRects()) {
          if (y < q.bottom - o.top - LINE - 2 || y > q.bottom - o.top + 6) continue;
          const far = Math.max(q.left - o.left - x, x - (q.right - o.left), 0);
          if (!best || far < best.far) best = { line: w.line, word: w.word, far };
        }
      }
      at += n.length;
    }
    if (!best || (best.line === d.from.line && best.word === d.from.word)) return;
    placer.move(d.from, d.from.n, best);
    // A drag is whole by itself: the chord keys stay only if they were there.
    if (!placing) {
      wrote.current = false;
      placer.unpick();
    }
  };

  // ── Drawing ──
  const caretLine = focused && !placing ? lineAt(sel[0]) : -1;
  const inkOf = (line: number, word: number) => tintAt(tints.tints, nth(line), word);
  const writingRow = parsed[caretLine]?.row ? caretLine : -1;
  const face = cn(
    'm-0 p-0 text-[20px] font-medium tracking-[-0.005em] whitespace-pre-wrap [overflow-wrap:break-word] [word-break:normal]',
    hasChords || signs.length || onBars.length || placing ? 'leading-[42px]' : 'leading-[32px]',
  );
  const words = React.useMemo(
    () =>
      lines.map((l, i) => {
        const colored = l.trim() ? tints.tints.filter((x) => x.l === nth(i)) : [];
        const v = voices[i] ?? (colored.some((x) => x.c) ? wordAt(i).map(() => 'lead' as const) : undefined);
        let bits: React.ReactNode = l;
        if (isHead(l)) {
          // Named as on every other screen, over the word written, which keeps its letters for the caret.
          const written = l.replace(/^\s*#+\s*|^\[|\]$/g, '').trim();
          const as = written && i !== caretLine ? sectionLabel(written, t) : written;
          bits = (
            <span className="text-muted-foreground" data-empty={emptyName(l) ? t('Section name') : undefined} data-as={as !== written ? as : undefined}>
              {visible.slice(starts[i], starts[i] + l.length)}
            </span>
          );
        }
        // A line of chords reads as on the page, C G Am F: its brackets show only while it is being written.
        else if (parsed[i]?.row) bits = <span className="bw-row-ink">{l.split(/([[\]♪]+)/).map((x, k) => (k % 2 ? <span key={k} data-quiet={i === writingRow || undefined} data-unseen={i !== writingRow || undefined}>{x}</span> : x))}</span>;
        else if (v) {
          const out: React.ReactNode[] = [];
          let at = 0;
          let run: { v: VoicePart; bits: React.ReactNode[]; from: number } | null = null;
          const close = () => {
            if (run) out.push(run.v === 'lead' ? <React.Fragment key={run.from}>{run.bits}</React.Fragment> : <span key={run.from} data-voice={run.v} data-inline={run.from > 0 || undefined} className={voiceClass(run.v)}>{run.bits}</span>);
            run = null;
          };
          [...l.matchAll(/\S+/g)].forEach((w, k) => {
            const gap = l.slice(at, w.index!);
            if (run?.v !== v[k]) {
              if (run) close();
              if (gap) out.push(gap);
              run = { v: v[k], bits: [], from: w.index! };
            } else if (gap) run.bits.push(gap);
            // The styled word lies over the plain one, which keeps the place the caret knows.
            const c = colored.find((x) => x.w === k)?.c;
            run.bits.push(<span key={w.index} data-w={w[0]} className={c && 'bw-ink'} style={c && ({ '--ink': inkVar(c) } as React.CSSProperties)}>{w[0]}</span>);
            at = w.index! + w[0].length;
          });
          close();
          if (at < l.length) out.push(l.slice(at));
          bits = out;
        }
        return (
          <React.Fragment key={i}>
            {i > 0 && visible[starts[i] - 1]}
            {bits}
          </React.Fragment>
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines, starts, voices, visible, parsed, writingRow, caretLine, tints, t],
  );
  const walkBoxes = (e: React.KeyboardEvent<HTMLButtonElement>, what: string) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    const all = [...(layer.current?.querySelectorAll<HTMLButtonElement>(what) ?? [])];
    const to = all[all.indexOf(e.currentTarget) + by];
    if (!to) return;
    e.preventDefault();
    to.focus();
    if (placing) to.click();
  };
  const firstChord = boxes.find((b) => b.kind === 'chord' || b.kind === 'row')?.key;
  const sectionOf = (line: number) => sections.find((s) => s.heading === line);
  const box = (
    <div className="bw-words relative min-h-[48vh] flex flex-col" data-words data-placing={placing || undefined}>
      {/* One face for both: the text box takes it from here (index.html gives every field 16 px). */}
      <div className={cn(face, 'w-full')}>
      <div ref={drawn} aria-hidden className="bw-words-drawn relative z-[1] pointer-events-none w-full">
        {m.plain ? (
          <>
            {words}
            {'\u200b'}
          </>
        ) : (
          <span className="text-muted-foreground/70">{t('Type or paste the words…')}</span>
        )}
      </div>
      <textarea
        ref={area}
        aria-label={t('Lyrics')}
        spellCheck={false}
        value={held ?? visible}
        readOnly={placing}
        tabIndex={placing ? -1 : undefined}
        className={cn('bw-words-typed m-0 p-0 absolute inset-0 w-full h-full block resize-none overflow-hidden bg-transparent outline-none border-0 rounded-none', placing && 'pointer-events-none')}
        style={inset ? { left: -inset, width: `calc(100% + ${inset * 2}px)` } : undefined}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          setFocused(false);
          setHeld(null);
          if (m.plain.includes('[')) take(change(m, m.plain, e.currentTarget.selectionStart));
        }}
        onSelect={(e) => lookAt.current(e.currentTarget)}
        onChange={(e) => {
          const { value, selectionStart } = e.target;
          const composing = !!(e.nativeEvent as InputEvent).isComposing;
          const now = settle(value, selectionStart, m.plain);
          const r = change(m, now.plain, now.caret, { composing });
          const same = hide(r.plain) === value;
          setHeld(composing && !same ? value : null);
          if (!same && !composing) caret.current = r.caret;
          else setSel([selectionStart, selectionStart]);
          stood.current = selectionStart;
          take(r, { typing: true });
        }}
        onCompositionEnd={(e) => {
          // A chord written while the keyboard was composing goes up on its word now.
          const { value, selectionStart } = e.currentTarget;
          const now = session.current!;
          const to = settle(value, selectionStart, now.m.plain);
          const r = change(now.m, to.plain, to.caret);
          setHeld(null);
          if (hide(r.plain) === value) return;
          caret.current = r.caret;
          take(r, { typing: true });
        }}
        onCopy={(e) => {
          const { selectionStart: a, selectionEnd: b } = e.currentTarget;
          if (b <= a) return;
          clip = { plain: m.plain.slice(a, b), text: taken(m, a, b), over: overIn(m, a, b) };
          e.clipboardData.setData('text/plain', clip.plain);
          e.preventDefault();
        }}
        onCut={(e) => {
          const { selectionStart: a, selectionEnd: b } = e.currentTarget;
          if (b <= a) return;
          clip = { plain: m.plain.slice(a, b), text: taken(m, a, b), over: overIn(m, a, b) };
          e.clipboardData.setData('text/plain', clip.plain);
          e.preventDefault();
          const r = change(m, m.plain.slice(0, a) + m.plain.slice(b), a);
          caret.current = r.caret;
          // The chords are on the clipboard with their words: nothing is lost.
          take(r, { keepLost: false });
        }}
        onPaste={(e) => {
          const got = oneEnd(e.clipboardData.getData('text/plain'));
          const own = clip?.plain === got ? clip : null;
          const same = own?.text ?? null;
          if (!got || (same === null && !/[\n[]/.test(got))) return;
          e.preventDefault();
          const { selectionStart: a, selectionEnd: b } = e.currentTarget;
          // Another place's format becomes the song's; the ends of its lines stay ends.
          const tidy = same ?? (got.includes('\n') ? `${normalizeLyrics(got)}${/\n\s*$/.test(got) ? '\n' : ''}` : got);
          const r = paste(m, a, b, tidy, own?.over);
          caret.current = r.caret;
          take(r);
        }}
      />
      </div>
      <div ref={layer} data-spots tabIndex={-1} className="absolute inset-0 z-[2] pointer-events-none outline-none">
        {boxes.map((b) => {
          if (b.kind === 'chord')
            return (
              <button
                key={b.key}
                type="button"
                data-chord={`${b.line}:${b.word}:${b.n}`}
                data-x={b.x - 4}
                data-y={b.y}
                aria-label={t('Chord {chord}', { chord: b.label })}
                tabIndex={!placing && b.key === firstChord ? 0 : -1}
                // 44 px wide to touch, under its neighbours (z -1): a chord close by keeps its own place. No taller:
                // above and under it are the words, which are tapped too.
                className={cn("absolute pointer-events-auto touch-none select-none before:absolute before:-z-[1] before:inset-y-0 before:-inset-x-2 before:content-['']", 'flex items-end min-w-[28px] h-7 px-1 pb-[3px] rounded-[6px] text-[13px] leading-none font-bold whitespace-nowrap hover:bg-foreground/10', drag?.moved && drag.from.key === b.key && 'opacity-30')}
                style={{ left: b.x - 4, top: b.y, color: inkVar(b.word >= 0 ? inkOf(b.line, b.word)?.k : undefined) ?? 'var(--chord-ink, inherit)' }}
                onKeyDown={(e) => walkBoxes(e, CHORDS)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setDrag({ from: b, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false });
                }}
                onPointerMove={(e) => {
                  const { clientX: x, clientY: y } = e;
                  setDrag((d) => d && { ...d, x, y, moved: d.moved || Math.hypot(x - d.x0, y - d.y0) > 6 });
                }}
                onPointerUp={() => {
                  if (drag?.moved) {
                    dropped.current = true;
                    setTimeout(() => (dropped.current = false), 0);
                    drop(drag);
                  }
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                onClick={() => {
                  if (dropped.current) return;
                  setSigning(false);
                  pick(b);
                }}
              >
                <ChordToken token={b.label} />
              </button>
            );
          if (b.kind === 'sign' && signsRead)
            return (
              <span key={b.key} data-sign={`${b.line}:${b.word}`} data-x={b.x} data-y={b.y} className={cn(SIGN_SPOT, 'pointer-events-none')} style={{ left: b.x, top: b.y }}>
                <span className={cn(SIGN, 'text-[12px] leading-[14px]')}>{b.label}</span>
              </span>
            );
          if (b.kind === 'sign')
            return (
              <button
                key={b.key}
                type="button"
                data-sign={`${b.line}:${b.word}`}
                data-x={b.x}
                data-y={b.y}
                aria-label={t('Sign: {sign}', { sign: b.label })}
                tabIndex={-1}
                className={SIGN_SPOT}
                style={{ left: b.x, top: b.y }}
                onClick={() => {
                  setSigning(true);
                  pick({ ...b, kind: b.word < 0 ? 'head' : 'word' });
                }}
              >
                {/* No taller than the row of the chords: never over the words, nor the line above. */}
                <span className={cn(SIGN, 'text-[12px] leading-[14px]')}>{b.label}</span>
              </button>
            );
          if (b.kind === 'bar')
            return (
              <button
                key={b.key}
                type="button"
                data-chart-sign={`${b.line}:${b.word}`}
                data-x={b.x}
                data-y={b.y}
                aria-label={t('Sign: {sign}. Change it on the chart', { sign: b.label })}
                tabIndex={-1}
                className={SIGN_SPOT}
                style={{ left: b.x, top: b.y }}
                onClick={() => onBars[b.n] && onChartSign?.(onBars[b.n].at)}
              >
                <span className={cn(SIGN, 'text-[12px] leading-[14px]')}>{b.label}</span>
              </button>
            );
          const on = isPicked(b);
          if (b.kind === 'head') {
            const s = sectionOf(b.line);
            const name = s ? nameOf(s) : b.label;
            const wants = !!s && bare(s) && withWords(s) && sourcesOf(s).length > 0;
            return (
              <React.Fragment key={b.key}>
                {placing && (
                  <button type="button" data-place aria-pressed={on} aria-label={name} tabIndex={on ? 0 : -1} onKeyDown={(e) => walkBoxes(e, '[data-place]')} onClick={() => pick(b)} className={cn(PLACE, on && ON)} style={{ left: b.x, top: b.y, width: b.w, height: b.h }} />
                )}
                {s && !!s.name && (
                  <button
                    type="button"
                    data-section-menu={b.line}
                    aria-label={wants ? t('Copy chords to {name}', { name }) : t('Chords and signs of {name}', { name })}
                    aria-expanded={headAt === b.line}
                    onPointerDown={(e) => e.preventDefault()}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => (headAt === b.line ? stop() : pick(b, focused ? 'words' : 'chord'))}
                    className="absolute right-0 pointer-events-auto h-11 min-w-11 flex items-center justify-end"
                    style={{ top: b.y + 9 }}
                  >
                    {wants ? (
                      <span className={cn('h-8 px-3 rounded-full border border-border bg-background bw-label-xs flex items-center gap-1.5', headAt === b.line && 'bg-foreground text-background border-foreground')}>
                        <Copy className="w-3.5 h-3.5" aria-hidden />
                        {t('Copy chords')}
                      </span>
                    ) : (
                      <span className={cn('w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground', headAt === b.line && 'bg-foreground text-background')}>
                        <MoreHorizontal className="w-5 h-5" aria-hidden />
                      </span>
                    )}
                  </button>
                )}
              </React.Fragment>
            );
          }
          return (
            <button
              key={b.key}
              type="button"
              data-place={`${b.line}:${b.word}`}
              data-row-chord={b.kind === 'row' ? b.n : undefined}
              aria-pressed={on}
              aria-label={b.kind === 'add' ? t('Add a chord to this line') : b.kind === 'row' ? t('Chord {chord}', { chord: b.label }) : b.label}
              tabIndex={on || (!placing && b.key === firstChord) ? 0 : -1}
              onKeyDown={(e) => walkBoxes(e, placing ? '[data-place]' : CHORDS)}
              onClick={() => pick(b)}
              className={cn(b.tap ? cn('absolute pointer-events-auto scroll-my-6 group', on && 'outline-none') : cn(PLACE, on && ON), b.kind === 'add' && 'flex items-end justify-center pb-2')}
              style={{ left: b.tap?.x ?? b.x, top: b.y, width: b.tap?.w ?? b.w, height: b.h }}
            >
              {/* The mark stays on the chord as it is drawn. */}
              {b.tap && <span aria-hidden className={cn('absolute inset-y-0 rounded-[8px] group-hover:bg-foreground/5', on && ON)} style={{ left: b.x - b.tap.x, width: b.w }} />}
              {b.kind === 'add' && <Plus className="w-4 h-4" aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
  const first = sections[0];
  const bareStart = first && first.heading < 0 && bare(first) && withWords(first) && sourcesOf(first).length > 0 ? () => pick({ kind: 'head', line: -1, word: -1, n: 0 }) : null;
  return {
    box,
    ghost: drag?.moved ? (
      <span aria-hidden className="fixed z-[200] pointer-events-none px-2 py-1 rounded-md bg-foreground text-background bw-label-md normal-case shadow-lg" style={{ left: drag.x, top: drag.y, transform: 'translate(-50%, -130%)' }}>
        <ChordToken token={drag.from.label} />
      </span>
    ) : null,
    focused,
    placing,
    line: nth(placer.picked?.line ?? headed?.heading ?? lineAt(sel[0])),
    head,
    bareStart,
    hasWords,
    hasChords,
    lost: m.toks.filter((k) => k.lost && (k.c || k.sign)).map((k) => k.c || signText(said(k.sign!), t)),
    sign,
    signing: signing && !!sign,
    setSigning,
    strays: now.lost,
    returning,
    putBack,
    putHere,
    dropStrays: () => onChange(text, false, withSigns(marks, text, now.signs)),
    selected: picks.length > 0,
    voice,
    setVoice,
    ink,
    chordInk,
    selectHere,
    addSection,
    sectionNames: NAMES,
    toggleChord,
    toggleSigns,
    signsAt,
    chords: { list: placer.palette, on: here?.chord ?? null, put: here && putHereChord },
    stop,
    done: () => area.current?.blur(),
  };
}
/** Every chord there is to tap while writing: over the words, and in a line of chords. */
const CHORDS = '[data-chord], [data-row-chord]';
const SIGN_SPOT = "absolute pointer-events-auto flex items-center h-7 px-0.5 whitespace-nowrap rounded-[6px] hover:bg-foreground/10 before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']";
const PLACE = 'absolute pointer-events-auto rounded-[8px] scroll-my-6 hover:bg-foreground/5';
// No frame: the words are too close for one.
const ON = 'outline-none bg-foreground/15 border-b-[3px] border-foreground rounded-b-[3px]';
