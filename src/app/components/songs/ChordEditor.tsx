import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ScreenHeader, IconButton, Card } from '@/app/components/bw/Screen';
import { FormError, PillButton } from '@/app/components/bw';
import { SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { AlertTriangle, Check, CheckCircle2, Copy, Music2, Plus, RotateCcw, Sparkles, Trash2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { supabase } from '@/lib/supabase';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { useSystemBack } from '@/lib/backStack';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { closeLyrics, isChordToken } from '@/lib/lyrics';
import { asSongChart, chordLabel, keyLabel, type SongChart } from '@/lib/ireal';
import { ChordToken } from '@/app/components/ui/MusicSymbol';
import { notifySongUpdated } from '@/lib/services/setlistNotify';
import { newsBefore } from '@/lib/tellBand';
import { openSongSection } from '@/lib/songEdit';
import { saveSongLyricsIfUnchanged, type Song } from '@/lib/services/songs';
import { showAppToast } from '@/lib/appToast';
import { deviceAccount } from '@/lib/deviceAccount';
import { isKeepable } from '@/lib/offline/keptActions';
import { readScoreShift } from '@/lib/score/useScoreShift';
import { keptOnPhoneText, saveSongEditOrQueue } from '@/lib/offline/repertoireQueue';
import { keptSongCopy, withWaitingEdit } from '@/lib/offline/songEditKept';
import { asEdited, draftOf } from '@/lib/songDraft';
import {
  applyKeyFix,
  chartChords,
  checkKey,
  chordsMissingFromChart,
  copySectionChords,
  editableLyrics,
  matchChartSection,
  normalizeLyrics,
  parseLine,
  proposeChordsFromChart,
  sectionLabel,
  serializeLine,
  setWordChord,
  setWordChordAt,
  songChords,
  textSections,
  type TextSection,
} from '@/lib/songFormat';
import { applyVoiceSuggestions, setLineVoice, suggestVoiceParts, VOICE_PARTS, wordVoices, type VoicePart } from '@/lib/voiceParts';
import { voiceClass, voiceLabelClass, voicePartLabel } from '@/app/components/ui/VoiceParts';
import { useFlag } from '@/lib/appFlags';
import { SideRow } from './editor/parts';
import { NoteText } from '@/app/components/ui/Accidentals';

/**
 * Chords on the words of a band song (`songs.lyrics`): tap a word and pick a
 * chord from the song's palette, drag a chord to another word, copy a verse's
 * chords onto another, or take them from the matching iReal section. Checks
 * flag chords the chart doesn't play and a key that doesn't match. The Voice
 * row marks a line, or a few words of it, as second voice, backing, all or
 * spoken (src/lib/voiceParts.ts).
 *
 * Two homes (Dec 20 feedback, cases 34, 37):
 *  - `useChordPlacer`: the song editor's "Lyrics and chords" (Easy) and its
 *    Chords tab (Expert) place chords in the editor's one draft.
 *  - `ChordEditor`: the stand-alone screen, opened with openChordEditor(songId)
 *    from a reader that has no song page behind it. Its Save is always there,
 *    also while a word is picked, and says "Chords saved".
 * openChordEditor(songId) with the song's page open (Practice from the page)
 * closes the reader and opens the page's editor on Chords: one layer.
 */

// ── Store ──
let openId: string | null = null;
let openBand: string | null = null;
const listeners = new Set<() => void>();
/** `bandId`: its band, to find the song on this device when there is no signal. */
export const openChordEditor = (songId: string, bandId?: string | null) => {
  // The song's page is behind the reader: its editor places the chords (no screen over screen).
  if (openSongSection({ id: songId, step: 'chords' })) {
    closeLyrics();
    return;
  }
  openId = songId;
  openBand = bandId ?? null;
  listeners.forEach((l) => l());
};
export const closeChordEditor = () => {
  openId = null;
  listeners.forEach((l) => l());
};
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(closeChordEditor);
const useOpenId = () =>
  React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => openId,
    () => openId,
  );

/** Fired after a song's lyrics are saved here: lists and readers refresh. */
export const SONG_SAVED = 'bw:song-saved';

interface EditedSong {
  id: string;
  band_id: string;
  title: string;
  key: string | null;
  /** The text as the editor opened it (the baseline for "changed"). */
  lyrics: string;
  /** songs.lyrics exactly as stored when loaded: a save is written only over this (189). */
  stored: string | null;
  chart: SongChart | null;
  /** The whole song: what a save with no signal is kept from. */
  row: Song;
}

type Pos = { line: number; word: number };
const samePos = (a: Pos | null, b: Pos | null) => !!a && !!b && a.line === b.line && a.word === b.word;

export interface ChordPlacer {
  /** The checks (tidy, voices, chart, key) and the lines to tap. */
  body: React.ReactNode;
  /** The chord picker for the word picked (null when none is). */
  picker: React.ReactNode | null;
  /** The chord being dragged, drawn under the finger. */
  ghost: React.ReactNode;
  undo: () => void;
  canUndo: boolean;
  /** The song's chords: on its words, then the chart's. */
  palette: string[];
  /** A word or a line end is picked. */
  picking: boolean;
  /** Where: its data-line and data-word (null when none, or while copying chords). */
  picked: { line: number; word: number; chord?: number } | null;
  /** Pick a word (-1: the line's end), and which of its chords, from a page that draws its own lines. */
  pick: (line: number, word: number, chord?: number) => void;
  /** A chord dropped on another word there. */
  move: (from: { line: number; word: number }, chord: number, to: { line: number; word: number }) => void;
  /** Unpick (Back closes the picker first). */
  unpick: () => void;
  /** Forget the undo steps and the pick (the text was replaced from outside). */
  reset: () => void;
}

/**
 * The chord placer on a text it does not own: every change goes to
 * `onChange` (the screen's draft); Undo walks back the changes made here.
 */
export function useChordPlacer({
  text,
  onChange,
  songKey,
  chart,
  empty,
  hint = true,
  voices: withVoices = true,
  signOf,
  onSection,
  sectionPicked,
  side,
  ofChord,
  beside,
  fade,
}: {
  text: string;
  onChange: (next: string) => void;
  songKey: string | null;
  chart: SongChart | null;
  /** Shown when there are no words to place chords on. */
  empty?: React.ReactNode;
  /** The one-line "Tap a word…" hint above the lines. */
  hint?: boolean;
  /** Voice parts have a tab of their own: nothing about them here. */
  voices?: boolean;
  /** The band's sign on a word, or on a heading (word -1), drawn over it. */
  signOf?: (line: number, word: number) => React.ReactNode;
  /** A section's name was tapped (its heading line). */
  onSection?: (line: number) => void;
  sectionPicked?: number | null;
  /** Next to "Chord on …": what else this word can take. */
  side?: React.ReactNode;
  /** Under the song's chords: what the one picked can take. */
  ofChord?: (chord: string) => React.ReactNode;
  /** A phone on its side: that goes in the row of the chords, the tools no taller. */
  beside?: boolean;
  /** The song's chords fade where the row goes on. */
  fade?: boolean;
}): ChordPlacer {
  const t = useT();
  const Chords = fade ? SideRow : 'div';
  const [history, setHistory] = React.useState<string[]>([]);
  const [selected, setSelected] = React.useState<Pos | null>(null);
  const [newChord, setNewChord] = React.useState('');
  const [copyTo, setCopyTo] = React.useState<number | null>(null);
  // Voice parts: the whole line of the selected word, or "just these words" (tap more words of that line).
  const [wordsMode, setWordsMode] = React.useState(false);
  // Voice parts off with the kill switch (docs/flags.md): no Voice row, no hint, words drawn plain (the markers stay in the text).
  const voicesOn = useFlag('voice_parts') && withVoices;
  const [rangeEnd, setRangeEnd] = React.useState<number | null>(null);
  const [drag, setDrag] = React.useState<{ from: Pos; idx: number; chord: string; x: number; y: number; moved: boolean } | null>(null);
  // Which chord of the selected word an edit changes (a word can hold several: "[C][D]Hello").
  const [selIdx, setSelIdx] = React.useState(0);
  // The click that ends a drag lands on whatever word is under it: ignore it.
  const dropClick = React.useRef(false);
  const textRef = React.useRef(text);
  textRef.current = text;
  const tapWord = (pos: Pos, isSel: boolean) => {
    if (dropClick.current) return;
    if (voicesOn && wordsMode && selected && pos.word >= 0 && selected.word >= 0 && pos.line === selected.line && !isSel) {
      setRangeEnd(pos.word);
      return;
    }
    setRangeEnd(null);
    setSelIdx(0);
    setSelected(isSel ? null : pos);
  };
  /** A chord of a line of chords only (or one past its last: add a chord). */
  const pickRowChord = (line: number, idx: number) => {
    if (dropClick.current) return;
    setRangeEnd(null);
    // Select only (a tap also ends a chip's pointer press, which selects it too): Back closes the picker.
    setSelIdx(idx);
    setSelected({ line, word: -1 });
  };


  const edit = (next: string) => {
    if (next === textRef.current) return;
    const was = textRef.current;
    setHistory((h) => [...h.slice(-49), was]);
    textRef.current = next;
    onChange(next);
  };
  const undo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    textRef.current = prev;
    setHistory(history.slice(0, -1));
    onChange(prev);
  };
  const reset = React.useCallback(() => {
    setHistory([]);
    setSelected(null);
    setCopyTo(null);
  }, []);

  const lines = React.useMemo(() => text.split('\n'), [text]);
  const sections = React.useMemo(() => textSections(text), [text]);
  const palette = React.useMemo(() => {
    const out = songChords(text);
    for (const c of chartChords(chart)) if (!out.includes(c)) out.push(c);
    return out;
  }, [text, chart]);
  const missing = React.useMemo(() => chordsMissingFromChart(text, chart), [text, chart]);
  const keyFix = React.useMemo(() => checkKey(text, songKey, chart?.key), [text, songKey, chart?.key]);
  const tidy = React.useMemo(() => normalizeLyrics(text), [text]);
  const canTidy = !!text.trim() && tidy !== text.trim();
  // Lines in parentheses → backing, "All:" → all: proposed, applied only on a tap.
  const voiceHints = React.useMemo(() => (voicesOn ? suggestVoiceParts(text) : []), [text, voicesOn]);

  // Only the chord picked changes; the word's other chords stay.
  const putChord = (pos: Pos, chord: string | null) => {
    const next = [...lines];
    // A line of chords only changes just the chord picked; other lines add to (or clear) their end.
    const row = pos.word < 0 && !!parseLine(next[pos.line]).row;
    next[pos.line] = pos.word < 0 && !row ? setWordChord(next[pos.line], pos.word, chord) : setWordChordAt(next[pos.line], pos.word, selIdx, chord);
    edit(next.join('\n'));
    if (!chord) setSelIdx(0);
  };
  const moveChord = (from: Pos, idx: number, to: Pos, toIdx = 0) => {
    if (samePos(from, to)) return;
    const next = [...lines];
    const src = parseLine(next[from.line]);
    const chord = from.word < 0 ? src.tail[src.row ? idx : 0] : src.words[from.word]?.chords[idx]?.chord;
    if (!chord) return;
    if (from.word < 0 && src.row) next[from.line] = setWordChordAt(next[from.line], -1, idx, null);
    else {
      if (from.word < 0) src.tail = src.tail.slice(1);
      else src.words[from.word].chords = src.words[from.word].chords.filter((_, k) => k !== idx);
      next[from.line] = serializeLine(src);
    }
    // On the target word it takes the place of its first chord (the others stay);
    // on a line of chords only, the place of the chord it was dropped on.
    next[to.line] = setWordChordAt(next[to.line], to.word, to.word < 0 && parseLine(next[to.line]).row ? toIdx : 0, chord);
    edit(next.join('\n'));
    setSelIdx(0);
    setSelected(to);
  };

  const addNewChord = () => {
    const c = newChord.trim().replace(/^\[|\]$/g, '');
    if (!c || !isChordToken(c) || !selected) return;
    putChord(selected, c);
    setNewChord('');
  };

  // Drag a chord chip onto another word (pointer events: touch, pen and mouse alike).
  const onChipDown = (e: React.PointerEvent, from: Pos, idx: number, chord: string) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({ from, idx, chord, x: e.clientX, y: e.clientY, moved: false });
  };
  const onChipMove = (e: React.PointerEvent) => {
    setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, moved: d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 } : d));
  };
  const onChipUp = (e: React.PointerEvent) => {
    const d = drag;
    setDrag(null);
    if (!d) return;
    if (!d.moved) {
      setSelIdx(d.idx);
      setSelected(d.from);
      return;
    }
    dropClick.current = true;
    setTimeout(() => (dropClick.current = false), 0);
    const target = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-word]');
    if (!target) return;
    moveChord(d.from, d.idx, { line: Number(target.dataset.line), word: Number(target.dataset.word) }, Number(target.dataset.chord ?? 0));
  };

  const selWord = selected ? parseLine(lines[selected.line] || '').words[selected.word] : null;
  const range = selected && selected.word >= 0 ? (voicesOn && wordsMode ? { from: Math.min(selected.word, rangeEnd ?? selected.word), to: Math.max(selected.word, rangeEnd ?? selected.word) } : null) : null;
  const selVoices = selected && selected.word >= 0 ? wordVoices(lines[selected.line] || '') : [];
  const shownVoices = range ? selVoices.slice(range.from, range.to + 1) : selVoices;
  const selVoice: VoicePart | null = shownVoices.length && shownVoices.every((v) => v === shownVoices[0]) ? shownVoices[0] : null;
  const putVoice = (v: VoicePart) => {
    if (!selected || selected.word < 0) return;
    const next = [...lines];
    next[selected.line] = setLineVoice(next[selected.line], v, range ?? undefined);
    edit(next.join('\n'));
  };
  const selModel = selected && selected.word < 0 ? parseLine(lines[selected.line] || '') : null;
  const selChord = selected ? (selModel ? (selModel.tail[selModel.row ? selIdx : 0] ?? null) : (selWord?.chords[selIdx]?.chord ?? null)) : null;

  /** A line of chords only: each chord its own target, bar lines and "x2" drawn but not tappable. */
  const renderRow = (li: number, row: NonNullable<ReturnType<typeof parseLine>['row']>) => {
    const lineSel = selected?.line === li && selected.word < 0;
    let k = -1;
    const count = row.filter((p) => p.kind === 'chord').length;
    return (
      <div key={li} role="group" aria-label={t('Line of chords')} className="flex flex-wrap items-center gap-x-1 gap-y-1 min-h-11">
        {row.map((p, i) => {
          if (p.kind === 'bar') return <span key={i} data-bar aria-hidden className="w-px h-6 mx-1 shrink-0 bg-foreground/50" />;
          if (p.kind === 'gap') return <span key={i} aria-hidden className="w-2 shrink-0" />;
          if (p.kind === 'note') return <span key={i} className="bw-label-sm normal-case text-muted-foreground px-1">{p.text}</span>;
          const idx = ++k;
          const sel = lineSel && selIdx === idx;
          return (
            <button
              key={i}
              type="button"
              data-word={-1}
              data-line={li}
              data-chord={idx}
              aria-pressed={sel}
              aria-label={p.chord}
              onPointerDown={(e) => onChipDown(e, { line: li, word: -1 }, idx, p.chord)}
              onPointerMove={onChipMove}
              onPointerUp={onChipUp}
              onPointerCancel={() => setDrag(null)}
              onClick={() => pickRowChord(li, idx)}
              className={cn(
                'inline-flex items-center min-h-11 px-1 rounded-lg touch-none',
                sel ? 'bg-surface-inverse text-surface-inverse-foreground' : 'hover:bg-foreground/5',
                drag && drag.from.line === li && drag.from.word < 0 && drag.idx === idx && drag.moved && 'opacity-30',
              )}
            >
              <span className={cn('px-1.5 rounded-md bw-label-sm normal-case font-bold leading-5', sel ? 'bg-background text-foreground' : 'bg-foreground text-background')}>
                <ChordToken token={p.chord} />
              </span>
            </button>
          );
        })}
        <button
          type="button"
          aria-label={t('Add a chord to this line')}
          aria-pressed={lineSel && selIdx === count}
          onClick={() => pickRowChord(li, count)}
          className={cn(
            'inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg',
            lineSel && selIdx === count ? 'bg-surface-inverse text-surface-inverse-foreground' : 'hover:bg-foreground/5',
          )}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    );
  };

  const renderLine = (li: number) => {
    const model = parseLine(lines[li]);
    if (model.row) return renderRow(li, model.row);
    const voices = voicesOn ? wordVoices(lines[li]) : [];
    return (
      <div key={li} className="flex flex-wrap items-end gap-x-[0.3em] gap-y-1 font-mono text-[17px] leading-6">
        {model.words.map((w, wi) => {
          const pos = { line: li, word: wi };
          const chords = w.chords.map((c) => c.chord);
          const isSel = samePos(selected, pos);
          const inRange = !isSel && !!range && selected?.line === li && wi >= range.from && wi <= range.to;
          return (
            <span
              key={wi}
              role="button"
              tabIndex={0}
              data-word={wi}
              data-line={li}
              aria-pressed={isSel}
              aria-label={
                chords.length > 1
                  ? t('{word}, chords {chords}', { word: w.text, chords: chords.join(', ') })
                  : chords.length
                    ? t('{word}, chord {chord}', { word: w.text, chord: chords[0] })
                    : w.text
              }
              onClick={() => tapWord(pos, isSel)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  // A newly picked word starts from its first chord, as a tap does.
                  setSelIdx(0);
                  setSelected(isSel ? null : pos);
                }
              }}
              className={cn(
                'inline-flex flex-col items-start rounded-lg px-1 -mx-0.5 min-h-11 justify-end cursor-pointer select-none',
                isSel ? 'bg-surface-inverse text-surface-inverse-foreground' : inRange ? 'bg-foreground/15' : 'hover:bg-foreground/5',
                drag?.moved && 'outline-dashed outline-1 outline-foreground/20',
              )}
            >
              {signOf?.(li, wi)}
              {chords.length ? (
                <span className="inline-flex gap-0.5">
                  {chords.map((chord, k) => (
                    <span
                      key={k}
                      onPointerDown={(e) => onChipDown(e, pos, k, chord)}
                      onPointerMove={onChipMove}
                      onPointerUp={onChipUp}
                      onPointerCancel={() => setDrag(null)}
                      onClick={(e) => e.stopPropagation()}
                      className={cn(
                        'px-1.5 rounded-md bw-label-sm normal-case font-bold leading-5 touch-none',
                        isSel ? (k === selIdx && chords.length > 1 ? 'bg-background text-foreground' : 'bg-background/30') : 'bg-foreground text-background',
                        drag && samePos(drag.from, pos) && drag.idx === k && drag.moved && 'opacity-30',
                      )}
                    >
                      <ChordToken token={chord} />
                    </span>
                  ))}
                </span>
              ) : (
                <span className="h-5" aria-hidden />
              )}
              <span
                className={voices[wi] ? voiceClass(voices[wi]) : undefined}
                data-voice={!voices[wi] || voices[wi] === 'lead' ? undefined : voices[wi]}
                data-voice-cont={voices[wi] && voices[wi] !== 'lead' && wi > 0 && voices[wi - 1] === voices[wi] ? 'true' : undefined}
              >
                {w.text}
              </span>
            </span>
          );
        })}
        {(model.tail.length > 0 || model.words.length === 0) && (
          <span
            role="button"
            tabIndex={0}
            data-word={-1}
            data-line={li}
            onClick={() => tapWord({ line: li, word: -1 }, false)}
            className={cn(
              'inline-flex items-end gap-1 rounded-lg px-1 min-h-11 cursor-pointer',
              samePos(selected, { line: li, word: -1 }) ? 'bg-surface-inverse text-surface-inverse-foreground' : 'hover:bg-foreground/5',
            )}
            aria-label={t('Chords at the end of the line')}
          >
            {model.tail.length ? (
              model.tail.map((c, k) => (
                <span key={k} className="px-1.5 rounded-md bg-foreground text-background bw-label-sm normal-case font-bold leading-5">
                  <ChordToken token={c} />
                </span>
              ))
            ) : (
              <Plus className="w-4 h-4 mb-1" />
            )}
          </span>
        )}
      </div>
    );
  };

  const sectionsWithChords = sections.filter((s) => s.lines.some((li) => /\[[A-G]/.test(lines[li])));

  const renderSection = (s: TextSection, si: number) => {
    const chartSection = matchChartSection(chart, s.name);
    const sources = sectionsWithChords.filter((x) => x !== s);
    return (
      <section key={si} className="flex flex-col gap-2">
        {(s.name || sources.length > 0 || chartSection) && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {onSection && s.name && s.heading >= 0 ? (
              <h3 className="basis-full flex">
                <button
                  type="button"
                  data-heading={s.heading}
                  aria-pressed={sectionPicked === s.heading}
                  onClick={() => onSection(s.heading)}
                  className={cn('min-h-9 -mx-2 px-2 rounded-lg inline-flex items-center gap-2 bw-label-md uppercase', sectionPicked === s.heading ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground')}
                >
                  {sectionLabel(s.name, t)}
                  {signOf?.(s.heading, -1)}
                </button>
              </h3>
            ) : (
              <h3 className="bw-label-md uppercase text-muted-foreground basis-full"><NoteText text={s.name ? sectionLabel(s.name, t) : t('Untitled section')} /></h3>
            )}
            {sources.length > 0 && (
              <PillButton size="sm" variant="outline" fullWidth={false} icon={<Copy className="w-4 h-4" />} onClick={() => setCopyTo(copyTo === si ? null : si)} aria-expanded={copyTo === si}>
                {t('Copy chords from…')}
              </PillButton>
            )}
            {chartSection && (
              <PillButton
                size="sm"
                variant="outline"
                fullWidth={false}
                icon={<Sparkles className="w-4 h-4" />}
                onClick={() => edit(proposeChordsFromChart(text, s, chartSection))}
              >
                {t('From iReal ({section})', { section: chartSection.label || '' })}
              </PillButton>
            )}
          </div>
        )}
        {copyTo === si && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('Copy chords from…')}>
            {sources.map((src, k) => (
              <PillButton
                key={k}
                size="sm"
                variant="dark"
                fullWidth={false}
                onClick={() => {
                  edit(copySectionChords(text, src, s));
                  setCopyTo(null);
                }}
              >
                {src.name ? sectionLabel(src.name, t) : t('Untitled section')}
              </PillButton>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-1">{s.lines.map(renderLine)}</div>
      </section>
    );
  };

  const body = (
    <div className="flex flex-col gap-3">
      {hint && !!text.trim() && <p className="bw-body-sm text-muted-foreground">{t('Tap a word to add a chord or mark who sings it. Drag a chord to move it to another word.')}</p>}
                  {canTidy && (
                    <Card className="flex flex-col gap-2">
                      <p className="bw-body-md">{t('Section names and chords can be put in the band’s format.')}</p>
                      <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<Sparkles className="w-4 h-4" />} onClick={() => edit(tidy)}>
                        {t('Tidy the format')}
                      </PillButton>
                    </Card>
                  )}
                  {voiceHints.length > 0 && (
                    <Card className="flex flex-col gap-2">
                      <p className="bw-body-md">
                        {voiceHints.length === 1
                          ? t('1 line looks like backing vocals or all together.')
                          : t('{n} lines look like backing vocals or all together.', { n: voiceHints.length })}
                      </p>
                      <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" icon={<Sparkles className="w-4 h-4" />} onClick={() => edit(applyVoiceSuggestions(text, voiceHints))}>
                        {t('Mark the voice parts')}
                      </PillButton>
                    </Card>
                  )}
                  {missing.length > 0 && (
                    <Card role="status">
                      <p className="bw-body-md flex gap-3 items-start">
                        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                        {t('Not in the iReal chart: {chords}', { chords: missing.map(chordLabel).join(', ') })}
                      </p>
                    </Card>
                  )}
                  {keyFix && (
                    <Card className="flex flex-col gap-2" role="status">
                      <p className="bw-body-md flex gap-3 items-start">
                        <Music2 className="w-5 h-5 shrink-0 mt-0.5" />
                        {t('The chords sound in {found}, the song is in {expected}.', {
                          found: keyFix.found,
                          expected: songKey || keyLabel(chart?.key) || keyFix.expected,
                        })}
                      </p>
                      <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" onClick={() => edit(applyKeyFix(text, keyFix))}>
                        {keyFix.semitones > 0
                          ? t('Transpose up {n} semitones', { n: keyFix.semitones })
                          : t('Transpose down {n} semitones', { n: -keyFix.semitones })}
                      </PillButton>
                    </Card>
                  )}

      {!text.trim() ? empty ?? null : sections.map(renderSection)}
    </div>
  );

  const picker = selected ? (
                <>
                  {voicesOn && selected.word >= 0 && (
                    <div className="flex flex-col gap-2" role="group" aria-label={t('Voice')}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="bw-label-sm text-muted-foreground">{t('Voice')}</span>
                        {([false, true] as const).map((words) => (
                          <button
                            key={String(words)}
                            type="button"
                            aria-pressed={wordsMode === words}
                            onClick={() => {
                              setWordsMode(words);
                              setRangeEnd(null);
                            }}
                            className={cn('min-h-9 px-3 rounded-full bw-label-sm border border-border', wordsMode === words && 'bg-foreground text-background border-foreground')}
                          >
                            {words ? t('Just these words') : t('Whole line')}
                          </button>
                        ))}
                        <AcademyHelpButton article="mark-voice-parts" size="sm" className="ml-auto" />
                      </div>
                      {wordsMode && <p className="bw-body-sm text-muted-foreground">{t('Tap more words of this line to add them.')}</p>}
                      <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4">
                        {VOICE_PARTS.map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => putVoice(v)}
                            aria-pressed={selVoice === v}
                            className={cn(
                              'h-11 px-3 rounded-full bw-label-md normal-case shrink-0 border-[1.5px] border-foreground',
                              selVoice === v && 'bg-foreground text-background',
                            )}
                          >
                            <span className={selVoice === v ? 'font-sans normal-case tracking-normal text-[15px]' : voiceLabelClass(v)}>{voicePartLabel(v, t)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {side ? (
                    <div className="flex items-center gap-2">
                      <p data-chord-on className="flex-1 min-w-0 line-clamp-2 [overflow-wrap:anywhere] bw-label-sm text-muted-foreground">
                        {selWord ? t('Chord on “{word}”', { word: selWord.text }) : selModel?.row ? t('Line of chords') : t('Chords at the end of the line')}
                      </p>
                      {selected.word >= 0 && side}
                    </div>
                  ) : (
                    <p className="bw-label-sm text-muted-foreground">
                      {selWord ? t('Chord on “{word}”', { word: selWord.text }) : selModel?.row ? t('Line of chords') : t('Chords at the end of the line')}
                    </p>
                  )}
                  {selWord && selWord.chords.length > 1 && (
                    // Several chords on this word: which one the next tap changes.
                    <div className="flex flex-wrap gap-2" role="group" aria-label={t('Chords on “{word}”', { word: selWord.text })}>
                      {selWord.chords.map((c, k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setSelIdx(k)}
                          aria-pressed={k === selIdx}
                          className={cn(
                            'h-11 min-w-11 px-3 rounded-full bw-label-md normal-case shrink-0 border-[1.5px] border-foreground',
                            k === selIdx ? 'bg-foreground text-background' : '',
                          )}
                        >
                          <ChordToken token={c.chord} />
                        </button>
                      ))}
                    </div>
                  )}
                  <div data-chord-row className={beside ? 'flex items-center gap-3' : 'contents'}>
                    <Chords className={cn('flex gap-2 overflow-x-auto scrollbar-hide -ml-4 pl-4', beside ? 'flex-1 min-w-0' : '-mr-4 pr-4')} role="group" aria-label={t('Chords of the song')}>
                      {palette.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => putChord(selected, c)}
                          aria-pressed={selChord === c}
                          className={cn(
                            'h-11 min-w-11 px-3 rounded-full bw-label-md normal-case shrink-0 border-[1.5px] border-foreground',
                            selChord === c ? 'bg-foreground text-background' : '',
                          )}
                        >
                          <ChordToken token={c} />
                        </button>
                      ))}
                      {selChord && (
                        <button type="button" onClick={() => putChord(selected, null)} className={cn('h-11 px-3 rounded-full bw-label-sm shrink-0', fade ? 'inline-flex items-center gap-1.5 border border-border' : 'text-destructive')}>
                          {fade && <Trash2 className="w-4 h-4" aria-hidden />}
                          {t('No chord')}
                        </button>
                      )}
                    </Chords>
                    {selChord && ofChord?.(selChord)}
                  </div>
                  <form
                    data-done-row
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addNewChord();
                    }}
                  >
                    <input
                      value={newChord}
                      onChange={(e) => setNewChord(e.target.value)}
                      placeholder={t('New chord, e.g. F#m7')}
                      aria-label={t('New chord')}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      className="flex-1 min-w-0 h-11 px-4 rounded-full bg-field border border-border bw-body-md outline-none focus:border-foreground"
                    />
                    <PillButton type="submit" size="md" variant="dark" fullWidth={false} icon={<Plus className="w-4 h-4" />} disabled={!isChordToken(newChord.trim())}>
                      {t('Add')}
                    </PillButton>
                    <PillButton size="md" variant="outline" fullWidth={false} onClick={() => setSelected(null)}>
                      {t('Done')}
                    </PillButton>
                  </form>
                </>

  ) : null;

  const ghost = drag?.moved ? (
    <span
      className="fixed z-[200] pointer-events-none px-2 py-1 rounded-md bg-foreground text-background bw-label-md normal-case shadow-lg"
      style={{ left: drag.x, top: drag.y, transform: 'translate(-50%, -130%)' }}
      aria-hidden
    >
      <ChordToken token={drag.chord} />
    </span>
  ) : null;

  return {
    body,
    picker,
    ghost,
    undo,
    canUndo: history.length > 0,
    picking: !!selected || copyTo !== null,
    palette,
    picked: selected && { ...selected, chord: selIdx },
    pick: (line, word, chord = 0) => {
      setCopyTo(null);
      setRangeEnd(null);
      setSelIdx(chord);
      setSelected({ line, word });
    },
    move: moveChord,
    unpick: () => {
      if (copyTo !== null) setCopyTo(null);
      else setSelected(null);
    },
    reset,
  };
}

export const ChordEditor: React.FC = () => {
  const t = useT();
  const id = useOpenId();
  const [song, setSong] = React.useState<EditedSong | null>(null);
  const [text, setText] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  /** The song is the copy kept on this device, from then (no signal). */
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  const [saving, setSaving] = React.useState(false);
  /** "Chords saved": shown next to Save until the next change (case 37). */
  const [savedNote, setSavedNote] = React.useState(false);
  // Someone else saved these lyrics while this editor was open: what is stored now.
  const [conflict, setConflict] = React.useState<{ stored: string | null } | null>(null);
  // Closing with chord changes not saved asks first (the app's sheet, not a native confirm).
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  // Leaving through the tab bar with changes: ask, then go where the user tapped.
  const pendingLeave = React.useRef<(() => void) | null>(null);
  const pendingCancel = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    setLeaveOpen(false);
    pendingLeave.current = null;
  }, [id]);
  /** "Add the lyrics" found no song page open: say where they go. */
  const [noPage, setNoPage] = React.useState(false);
  React.useEffect(() => setNoPage(false), [id]);

  const placer = useChordPlacer({
    text,
    onChange: (next) => {
      setText(next);
      setSavedNote(false);
    },
    songKey: song?.key ?? null,
    chart: song?.chart ?? null,
    empty: song ? (
      <div className="flex flex-col items-start gap-3">
        <p className="bw-body-md text-muted-foreground">
          {noPage ? t('Add them on the song’s page, in its Editor, then come back for the chords.') : t('This song has no lyrics yet.')}
        </p>
        {!noPage && (
          <PillButton
            size="md"
            variant="dark"
            fullWidth={false}
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              // The song page opens its editor on the lyrics.
              if (openSongSection({ id: song.id, step: 'lyrics' })) closeChordEditor();
              else setNoPage(true);
            }}
          >
            {t('Add the lyrics')}
          </PillButton>
        )}
      </div>
    ) : null,
  });
  const { reset } = placer;

  React.useEffect(() => {
    setSong(null);
    reset();
    setError(null);
    setConflict(null);
    setSavedNote(false);
    if (!id) return;
    let alive = true;
    void (async () => {
      const { data, error: e } = await supabase.from('songs').select('*').eq('id', id).single();
      // No answer: the song this device kept, edited here and sent later.
      const kept = !data && e && isKeepable(e) ? await keptSongCopy(id, openBand) : null;
      const found = (data as Song | null) ?? kept?.song ?? null;
      const row = found && (await withWaitingEdit(found));
      if (!alive) return;
      if (!row) {
        setError(userMessage(e, t('Could not load the song.')));
        return;
      }
      const lyrics = editableLyrics(row.lyrics ?? null);
      setSavedAt(kept?.savedAt ?? null);
      setSong({ id: row.id, band_id: row.band_id, title: row.title, key: row.key ?? null, lyrics, stored: row.lyrics ?? null, chart: asSongChart(row.chord_chart), row });
      setText(lyrics);
    })();
    return () => {
      alive = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = !!song && text !== song.lyrics;
  useUnsavedGuard(!!id && dirty, (proceed, cancel) => {
    pendingCancel.current?.();
    pendingCancel.current = cancel;
    pendingLeave.current = proceed;
    setLeaveOpen(true);
  });
  const close = () => {
    if (saving) return;
    if (dirty) {
      setLeaveOpen(true);
      return;
    }
    closeChordEditor();
  };
  useSystemBack(!!id, () => {
    // The chord picker for a word is the top layer: Back closes just that.
    if (placer.picking) {
      placer.unpick();
      return true;
    }
    close();
    return true;
  });

  /** Save; `leaving`: the question's Save, which then goes where the user was going. */
  const save = async (over: string | null = song?.stored ?? null, leaving = false) => {
    if (!song || saving) return;
    setSaving(true);
    setError(null);
    // Written only over the lyrics this editor loaded (audit 09 #6): a
    // bandmate's save meanwhile is never erased; the draft stays here.
    const loaded = asEdited(song.row);
    let e: Error | null = null;
    let storedNow: string | null | undefined;
    let waits: { timedOut?: true } | null = null;
    const news: { held?: ReturnType<typeof newsBefore> } = {};
    try {
      const sent = await saveSongEditOrQueue({
        loaded,
        draft: { ...draftOf(loaded), lyrics: text },
        owner: deviceAccount() ?? undefined,
        send: async () => {
          // Closed before its answer: the band still hears of it, if it was saved.
          if (loaded.updated_at) news.held = newsBefore({ what: 'song', songId: song.id, fields: ['chords'], seen: loaded.updated_at });
          const res = await saveSongLyricsIfUnchanged(song.id, text, over);
          if (res.error && isKeepable(res.error)) throw res.error;
          return res;
        },
      });
      if ('queued' in sent) waits = sent;
      else ({ error: e, conflict: storedNow } = sent.sent);
    } catch (error) {
      e = error as Error;
    }
    // Told below, in this same step.
    news.held?.done();
    setSaving(false);
    if (e) {
      setError(userMessage(e, t('Not saved. Nothing is lost.')));
      return;
    }
    if (storedNow !== undefined) {
      setLeaveOpen(false);
      pendingLeave.current = null;
      pendingCancel.current?.();
      pendingCancel.current = null;
      setConflict({ stored: storedNow });
      return;
    }
    setConflict(null);
    // Kept here: the band is told when it is sent.
    if (waits) showAppToast(keptOnPhoneText(t, !!waits.timedOut), 'info');
    else void notifySongUpdated(song.id, ['chords']);
    // With no key the database moves the score's number with the chords (346): the lists get it too.
    const shift = waits || song.row.key || loaded.score_shift === undefined ? undefined : await readScoreShift(song.id);
    try {
      window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: song.id, lyrics: text, ...(shift === undefined ? {} : { patch: { score_shift: shift } }) } }));
    } catch {
      /* no window */
    }
    setSong({ ...song, lyrics: text, stored: text, row: { ...song.row, lyrics: text } });
    // Saved: it says so, and the editor stays (case 37). Leaving through the question goes on.
    setSavedNote(!waits);
    if (leaving || pendingLeave.current) {
      setLeaveOpen(false);
      pendingCancel.current = null;
      closeChordEditor();
      const next = pendingLeave.current;
      pendingLeave.current = null;
      next?.();
    }
  };

  // The latest version replaces the draft; "mine instead" saves the draft over it.
  // The song is read again too, so its key and iReal chart are the latest
  // (the checks below use them); unreadable, the lyrics from the conflict.
  const loadLatest = async () => {
    if (!song || !conflict) return;
    const id = song.id;
    let latest: { stored: string | null; key: string | null; chart: SongChart | null } = { stored: conflict.stored, key: song.key, chart: song.chart };
    try {
      const { data } = await supabase.from('songs').select('id, band_id, title, key, lyrics, chord_chart').eq('id', id).single();
      const row = data as { key: string | null; lyrics: string | null; chord_chart: unknown } | null;
      if (row) latest = { stored: row.lyrics ?? null, key: row.key, chart: asSongChart(row.chord_chart) };
    } catch {
      /* offline: the lyrics the conflict brought */
    }
    // Another song was opened (or the editor closed) meanwhile: its text,
    // undo steps and conflict are not this song's to replace.
    if (openId !== id) return;
    const lyrics = editableLyrics(latest.stored);
    setSong((cur) => (cur && cur.id === id ? { ...cur, lyrics, stored: latest.stored, key: latest.key, chart: latest.chart, row: { ...cur.row, lyrics: latest.stored ?? undefined } as Song } : cur));
    setText(lyrics);
    reset();
    setConflict(null);
  };
  const saveMineInstead = () => {
    if (!conflict) return;
    void save(conflict.stored);
  };

  return createPortal(
    <>
      <AnimatePresence>
        {id && (
          <motion.div
            key="chord-editor"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
            className="bw-pane-detail fixed inset-0 z-[155] bg-background text-foreground flex flex-col"
            role="dialog"
            aria-label={t('Edit chords')}
          >
            {/* Laptop pose: the scroller is a `.bw-fold-form` that scrolls as one: its header holds
                the Display and the lines scroll on the Deck, so no word rests across the fold. */}
            <div className="bw-fold-form flex-1 min-h-0 overflow-y-auto overflow-x-hidden" style={{ touchAction: 'pan-y' }}>
              <ScreenHeader
                pane
                onBack={close}
                backLabel={t('Close')}
                overline={t('Edit chords')}
                title={song?.title || ''}
                titleSize="h1"
                actions={<IconButton label={t('Undo')} icon={<RotateCcw />} onClick={placer.undo} disabled={!placer.canUndo} />}
              />
              <div className="flex flex-col gap-3 px-4 pt-2 pb-6">
                {!song && !error && <p className="bw-body-md text-muted-foreground">{t('Loading…')}</p>}
                {song && placer.body}
                {!song && error && <FormError>{error}</FormError>}
              </div>
            </div>

            {song && (
              <div className="shrink-0 border-t border-border bg-background px-4 pt-3 flex flex-col gap-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}>
                {placer.picker}
                {conflict ? (
                  <div className="flex flex-col gap-3">
                    <p role="alert" className="bw-body-md flex gap-3 items-start">
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                      <span className="min-w-0">{t('Someone else changed these lyrics while you were editing. Your changes are still here, not saved yet.')}</span>
                    </p>
                    <p className="bw-body-sm text-muted-foreground">{t('Load the latest version to see their changes (yours are dropped), or save yours over theirs.')}</p>
                    <div className="flex flex-wrap gap-2">
                      <PillButton size="md" variant="outline" fullWidth={false} onClick={() => void loadLatest()} disabled={saving}>
                        {t('Load the latest version')}
                      </PillButton>
                      <PillButton size="md" variant="dark" fullWidth={false} onClick={saveMineInstead} loading={saving}>
                        {t('Save mine instead')}
                      </PillButton>
                    </div>
                  </div>
                ) : (
                  <>
                    <SavedCopyLine savedAt={savedAt} />
                    {/* The reason sits right above Save, with Try again (case 42). */}
                    {error && !leaveOpen && (
                      <div role="alert" className="flex flex-col gap-2 p-3 rounded-[16px] border-2 border-destructive text-destructive">
                        <p className="bw-body-sm">{error}</p>
                        <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" onClick={() => void save()} loading={saving}>
                          {t('Try again')}
                        </PillButton>
                      </div>
                    )}
                    {savedNote && !dirty && (
                      <p role="status" className="flex items-center gap-2 bw-label-sm text-success">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        {t('Chords saved')}
                      </p>
                    )}
                    {/* Always here, also while a word is picked (case 37). */}
                    <PillButton spoken={t('Save chords')} icon={<Check className="w-4 h-4" />} onClick={() => void save()} loading={saving} disabled={!dirty}>
                      {t('Save')}
                    </PillButton>
                  </>
                )}
              </div>
            )}
            {placer.ghost}
          </motion.div>
        )}
      </AnimatePresence>
      <UnsavedChangesSheet
        open={!!id && leaveOpen}
        title={t('Save your changes?')}
        saving={saving}
        error={leaveOpen ? error : null}
        onKeepEditing={() => {
          pendingLeave.current = null;
          setLeaveOpen(false);
          pendingCancel.current?.();
          pendingCancel.current = null;
        }}
        onDiscard={() => {
          pendingCancel.current = null;
          setLeaveOpen(false);
          closeChordEditor();
          const next = pendingLeave.current;
          pendingLeave.current = null;
          next?.();
        }}
        onSave={() => {
          // Success closes the editor; an error stays on the sheet.
          void save(undefined, true);
        }}
      />
    </>,
    document.body,
  );
};
