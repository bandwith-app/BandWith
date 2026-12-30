/**
 * Writes a phrase on the bar picked (3.28): a length, then notes. On a big
 * screen on the staff itself (touch or keys), on a phone from a small piano.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { PillButton } from '@/app/components/bw/Form';
import { BwSheet } from '@/app/components/bw/Screen';
import { ChevronDown, FileMusic, Minus, Pause, Play, Plus, Trash2, Upload } from '@/app/components/icons';
import { PhraseStaff, type Drawn } from '@/app/components/score/PhraseStaff';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';
import { musicXmlText } from '@/lib/musicxml';
import { alterOf, barLen, canTriplet, carried, clear, fitTo, free, keyAlter, LENGTHS, MAX_BARS, midi, moveNotes, pitchName, place, QUARTER, readPhrase, roomAt, snap, soundOf, spell, total, toXml, tripletOf, type Note, type Phrase, type Staff } from '@/lib/phrase';
import { clefOf, PLAYERS, playerName, soundsLow, staffAt } from '@/lib/songPage/barMusic';
import { Dot, Glyph, Key, KEYS, RestSign, sound } from './musicKeys';
import { TakeSheet } from './TakeSheet';
import { songFileTooLarge } from '@/lib/songImport';
import { pickerAccept } from '@/lib/filePick';
import { playThroughSilentSwitch } from '@/lib/playbackSession';

const LENGTH_NAMES: Record<number, string> = { 48: 'Whole', 24: 'Half', 12: 'Quarter', 6: 'Eighth', 3: 'Sixteenth' };
/** The same in the middle of a sentence. */
const SAID: Record<number, string> = { 48: 'whole', 24: 'half', 12: 'quarter', 6: 'eighth', 3: 'sixteenth' };

/** A phone offers every file (filePick.ts): what is inside says whether it is a score, not its name. */
const scoreOnly = (xml: string) => {
  if (!/<score-(partwise|timewise)\b/.test(xml)) throw new Error('not-musicxml');
  return xml;
};

export interface PhraseBoxProps {
  chart: SongChart;
  /** The bar that carries the phrase, or will. */
  at: [number, number];
  /** The song's digital score, to take bars from. */
  score?: () => Promise<string>;
  /** How far the band plays the song from that score's file (lib/score/move.ts). */
  scoreShift?: number;
  /** The measure of the score this bar is. */
  measure?: number;
  bpm?: number;
  wide: boolean;
  /** False: the chart has no room for it. */
  onChange: (p?: Phrase) => boolean;
  /** The instrument it was last written for. */
  player: string;
  onPlayer: (x: string) => void;
  /** Where the line that says what comes next goes (a phone: beside Done, so the piano keeps the room). */
  lineAt?: HTMLElement | null;
}

/** Where the next note goes: the first empty place, or the end. */
const nextFree = (notes: Note[], staff: Staff) => { for (let b = 0; b < staff.bars; b++) { const x = free(notes, staff, b); if (x != null) return x; } return total(staff); };

export const PhraseBox: React.FC<PhraseBoxProps> = ({ chart, at, score, scoreShift, measure, bpm, wide, onChange, player, onPlayer, lineAt }) => {
  const t = useT();
  const bars = chart.sections[at[0]].bars, ph = bars[at[1]].phrase, room = Math.max(1, Math.min(MAX_BARS, roomAt(bars, at[1])));
  const [n0, setN0] = React.useState(() => Math.min(2, room));
  const name = ph?.name ?? player, count = ph?.bars ?? Math.min(n0, room), clef = clefOf(name);
  const [plain, setPlain] = React.useState(false);
  const read = React.useMemo(() => { const r = ph && readPhrase(ph.xml); return r ? { ...moveNotes(r.notes, r.staff, ph.up ?? 0), loses: r.loses } : null; }, [ph?.xml, ph?.up]);
  const fixed = !!ph && (!read || (read.loses && !plain));
  const staff: Staff = read?.staff ?? staffAt(chart, at[0], at[1], count, clef), notes = read?.notes ?? [], drums = staff.clef === 'drums';
  const [len, setLen] = React.useState(QUARTER), [dot, setDot] = React.useState(false), [tri, setTri] = React.useState(false);
  const [cur, setCur] = React.useState(() => nextFree(notes, staff));
  const [sel, setSel] = React.useState<number | null>(null), [last, setLast] = React.useState<number | null>(null), [told, setTold] = React.useState('');
  const [oct, setOct] = React.useState(clef === 'F' ? 2 : 4);
  const [who, setWho] = React.useState(false), [take, setTake] = React.useState<{ xml: string; name?: string } | null>(null), [bad, setBad] = React.useState('');
  const input = React.useRef<HTMLInputElement>(null), sheetRef = React.useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = React.useState<Drawn | null>(null), [ghost, setGhost] = React.useState<Note | null>(null), [now, setNow] = React.useState<number | null>(null);
  const stop = React.useRef<(() => void) | null>(null), roll = React.useRef<HTMLDivElement>(null);
  const picked = sel == null ? undefined : notes.find((n) => n.t === sel), heard = picked ?? (last == null ? undefined : notes.find((n) => n.t === last)), B = barLen(staff);
  const size = tri && canTriplet(staff, len) ? tripletOf(len) : dot && len > 3 ? len * 1.5 : len, next = cur < total(staff) ? snap(notes, staff, cur, size) : null;
  const tooBig = () => setTold(t('The chart has no room left. Take a phrase out, or write a shorter one.'));
  const put = (p?: Phrase) => { setTold(''); const ok = onChange(p); if (!ok) tooBig(); return ok; };
  const inKey = chart.key ? { key: chart.key } : {};
  const save = (l: Note[], s: Staff = staff, forWhom = name) => put(l.length ? { xml: toXml(l, s, forWhom), bars: s.bars, name: forWhom, ...inKey } : undefined);
  const low = soundsLow(name) && !drums;
  const hear = (n: Pick<Note, 'p' | 'a'>) => void sound([{ t: 0, d: 0.35, m: drums ? undefined : midi(n, staff.fifths) + (staff.tr ?? 0) }], low);
  const halt = () => { stop.current?.(); stop.current = null; setNow(null); };
  React.useEffect(() => () => stop.current?.(), []);
  React.useEffect(() => { if (wide) sheetRef.current?.focus({ preventScroll: true }); }, []);
  const play = () => {
    if (stop.current) return halt();
    if (!ph) return;
    playThroughSilentSwitch();
    const sp = 60 / (bpm || chart.bpm || 100), list = soundOf(ph).map((n) => ({ ...n, t: n.t * sp, d: n.d * sp })), off = sound(list, low), t0 = performance.now(), end = (total(staff) / QUARTER) * sp;
    const id = setInterval(() => { const x = (performance.now() - t0) / 1000 - 0.06; if (x >= end) halt(); else setNow(Math.max(0, (x / sp) * QUARTER)); }, 50);
    stop.current = () => { clearInterval(id); off(); };
  };
  /** Writes one note and goes on to the next place. */
  const add = (h: Pick<Note, 'p' | 'a'>, from = cur, l = size) => {
    const x = snap(notes, staff, from, l);
    if (x == null) return setTold(from >= total(staff) ? t('The phrase is full. Tap a note to change it.') : l === 8 ? t('Quarter triplets start on a strong beat, 1 or 3.') : t('That length doesn’t fit there. Pick a shorter one.'));
    if (!save(place(notes, staff, { t: x, len: l, p: h.p, ...(h.a != null ? { a: h.a } : {}) }))) return;
    hear(h); setCur(x + l); setLast(x); setSel(null);
  };
  const tidy = (n: Note): Note => { const { a, ...r } = n; return a == null || a === keyAlter(staff.fifths, n.p) ? r : n; };
  const swap = (n: Note, x: Partial<Note>) => { const m = tidy({ ...n, ...x }); if (save(notes.map((y) => (y === n ? m : y)))) hear(m); };
  const resize = (l: number) => {
    if (!picked) return;
    const x = snap(notes.filter((n) => n !== picked), staff, picked.t, l);
    if (x !== picked.t) return setTold(t('That length doesn’t fit there. Pick a shorter one.'));
    save(place(l < picked.len ? clear(notes, staff, picked.t, picked.t + picked.len) : notes, staff, { ...picked, len: l }));
    setCur(picked.t + l);
  };
  const length = (l: number, d = dot, r = tri) => {
    const k = r && canTriplet(staff, l) ? tripletOf(l) : d && l > 3 ? l * 1.5 : l;
    setLen(l); setDot(d && l > 3); setTri(r && canTriplet(staff, l)); setTold('');
    if (picked) resize(k);
  };
  const rest = () => {
    if (picked) { save(clear(notes, staff, picked.t, picked.t + picked.len, picked.len % 3 !== 0)); setCur(picked.t); setSel(null); setLast(null); return; }
    const x = cur < total(staff) ? snap(notes, staff, cur, size) : null;
    if (x == null) return setTold(cur >= total(staff) ? t('The phrase is full. Tap a note to change it.') : t('That length doesn’t fit there. Pick a shorter one.'));
    if (notes.some((n) => n.t < x + size && n.t + n.len > x)) save(clear(notes, staff, x, x + size, size % 3 !== 0));
    setCur(x + size); setLast(null);
  };
  const back = () => { if (picked) return rest(); const n = notes.filter((x) => x.t < cur).pop(); if (n) { save(notes.filter((x) => x !== n)); setCur(n.t); setLast(null); } };
  const bend = (a: number) => { if (heard) swap(heard, { a: alterOf(heard, staff.fifths) === a && a ? undefined : a }); };
  const pickNote = (n: Note) => {
    setSel(n.t); setLast(null); setTold('');
    const base = n.len % 3 ? n.len * 1.5 : LENGTHS.includes(n.len) ? n.len : (n.len * 2) / 3;
    if (LENGTHS.includes(base)) { setLen(base); setDot(n.len % 3 === 0 && base !== n.len); setTri(n.len % 3 !== 0); }
  };
  const resizeBars = (k: number) => {
    if (ph) { const s = { ...staff, bars: k }; if (!save(fitTo(notes, s), s)) return; }
    setN0(k); setCur(Math.min(cur, k * B)); setSel(null);
  };
  const setPlayer = (x: string) => {
    setWho(false); onPlayer(x);
    const c = clefOf(x);
    setOct(c === 'F' ? 2 : 4);
    if (ph && fixed) return put({ ...ph, name: x });
    if (!ph) return;
    // Between treble and bass the same letters go where that instrument reads them.
    const to = { ...staff, clef: c }, by = staff.clef === c || drums || c === 'drums' ? 0 : c === 'F' ? -14 : 14;
    save(notes.map((n) => (c === 'drums' ? { t: n.t, len: n.len, p: 30 } : drums ? { ...n, p: c === 'F' ? 20 : 32 } : { ...n, p: n.p + by })), to, x);
  };
  // Undo, or another key, can take the picked note away.
  React.useEffect(() => { if (sel != null && !notes.some((n) => n.t === sel)) setSel(null); if (cur > total(staff)) setCur(total(staff)); }, [notes, staff.bars]);

  const shown = ghost ? notes.map((n) => (n.t === ghost.t ? ghost : n)) : notes;
  const sheet = React.useMemo(() => (fixed ? ph!.xml : toXml(shown, staff, name)), [fixed, ph?.xml, JSON.stringify(shown), staff.bars, staff.clef, staff.fifths, staff.beats, staff.type, name]);
  const tick = (b: { measure: number; t: number }) => b.measure * B + Math.round(b.t * 48), bottom = staff.clef === 'F' ? 18 : 30;
  const owner = (x: number) => notes.find((n) => n.t <= x && n.t + n.len > x), column = (x: number) => { const l = drawn?.notes ?? []; return l.find((b) => tick(b) === x) ?? [...l].reverse().find((b) => tick(b) <= x); };
  const mark = !drawn || fixed ? null : now != null ? column(now) : picked ? column(picked.t) : null;
  const nextAt = !drawn || fixed || now != null || picked || next == null ? null : (() => { const b = drawn.notes.find((x) => tick(x) >= next); const empty = b && tick(b) === next && !owner(next); return b ? (empty ? b.x - 5 : b.x + b.w / 2) : drawn.width - 8; })();
  // Where the next note goes stays on the screen (7.6).
  React.useEffect(() => { const el = roll.current, x = mark ? mark.x : nextAt; if (el && x != null && (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 40)) el.scrollTo?.({ left: Math.max(0, x - el.clientWidth / 2), behavior: 'smooth' }); }, [mark?.x, nextAt]);

  // Fingers and pointers on the staff.
  const hold = React.useRef<{ n: Note; y: number; to: number } | null>(null), press = React.useRef<[number, number] | null>(null);
  const spot = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(), k = r.width / e.currentTarget.clientWidth || 1; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
  const height = (y: number) => { const l = drawn!.notes[0]?.lines ?? [0, 0]; return bottom + Math.round((l[1] - y) / (drawn!.gap / 2)); };
  const hit = (x: number, y: number) => { const b = drawn!.notes.map((c) => ({ b: c, d: Math.abs(c.x + c.w / 2 - x), n: owner(tick(c)) })).filter((z) => z.n && z.d < Math.max(z.b.w / 2 + 5, 11)).sort((a, c) => a.d - c.d)[0]; return b && { n: b.n!, near: drums || Math.abs(height(y) - b.n!.p) <= (wide ? 1 : 3) }; };
  const down = (e: React.PointerEvent) => { if (!drawn || fixed || e.button) return; const [x, y] = spot(e), h = hit(x, y); press.current = [e.clientX, e.clientY]; hold.current = h?.near ? { n: h.n, y, to: h.n.p } : null; if (h?.near) e.currentTarget.setPointerCapture?.(e.pointerId); };
  const moveTo = (e: React.PointerEvent) => { const h = hold.current; if (!h || drums) return; const p = Math.max(14, Math.min(49, h.n.p + Math.round((h.y - spot(e)[1]) / (drawn!.gap / 2)))); if (p !== h.to) { h.to = p; const g = tidy({ t: h.n.t, len: h.n.len, p, a: carried(notes, staff, h.n.t, p) }); setGhost(g); hear(g); } };
  const up = (e: React.PointerEvent) => {
    const h = hold.current, s = press.current; hold.current = null; press.current = null; if (!drawn || fixed || !s) return;
    if (h) { if (ghost && h.to !== h.n.p) save(notes.map((n) => (n === h.n ? ghost : n))); else if (picked === h.n) { setSel(null); setGhost(null); return; } setGhost(null); return pickNote(h.n); }
    if (Math.hypot(e.clientX - s[0], e.clientY - s[1]) > 8) return;
    const [x, y] = spot(e), over = hit(x, y), bar = drawn.boxes.find((b) => x < b.left + b.width)?.measure ?? staff.bars - 1;
    if (over) { if (!wide) return pickNote(over.n); const p = height(y); setSel(over.n.t); return swap(over.n, { p, a: carried(notes, staff, over.n.t, p) }); }
    const at_ = free(notes, staff, bar); if (at_ == null) return setTold(t('That bar is full. Tap a note to change it.'));
    // On a phone a finger is wider than the lines: it says where, the piano says what.
    if (!wide) { setCur(at_); setSel(null); setLast(null); return; }
    const p = drums ? 30 : Math.max(14, Math.min(49, height(y))); add({ p, a: drums ? undefined : carried(notes, staff, at_, p) }, at_);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (fixed || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase(), i = picked ? notes.indexOf(picked) : -1; let did = true;
    if (/^[a-g]$/.test(k) && !drums) { const near = heard?.p ?? notes.filter((n) => n.t < cur).pop()?.p ?? (staff.clef === 'F' ? 20 : 34), s = 'cdefgab'.indexOf(k), p = [-1, 0, 1].map((o) => (Math.floor(near / 7) + o) * 7 + s).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0]; if (picked) swap(picked, { p, a: carried(notes, staff, picked.t, p) }); else add({ p, a: next == null ? undefined : carried(notes, staff, next, p) }); }
    else if (drums && k === 'x') add({ p: 30 });
    else if (/^[1-5]$/.test(k)) length(LENGTHS[+k - 1]);
    else if (k === '.') length(len, !dot, false);
    else if (k === 'r' || k === '0') rest();
    else if (k === 'backspace' || k === 'delete') back();
    else if ((k === 'arrowup' || k === 'arrowdown') && heard && !drums) { const p = heard.p + (e.shiftKey ? 7 : 1) * (k === 'arrowup' ? 1 : -1); if (p >= 14 && p <= 49) swap(heard, { p, a: undefined }); }
    else if (k === 'arrowleft' && notes.length) pickNote(notes[i < 0 ? notes.length - 1 : Math.max(0, i - 1)]);
    else if (k === 'arrowright' && notes.length) { if (i < 0 || i === notes.length - 1) { setSel(null); if (picked) setCur(picked.t + picked.len); } else pickNote(notes[i + 1]); }
    // Space on a button presses that button.
    else if (k === ' ' && !(e.target as HTMLElement).closest('button')) play();
    else did = false;
    if (did) { e.preventDefault(); e.stopPropagation(); }
  };
  const where = (x: number) => ({ bar: at[1] + 1 + Math.floor(x / B), beat: +((x % B) / (48 / staff.type) + 1).toFixed(2) });
  const said = (l: number) => (l % 3 ? t('{note} triplet', { note: t(SAID[l * 1.5], { context: 'note' }) }) : SAID[l] ? t(SAID[l], { context: 'note' }) : SAID[(l * 2) / 3] ? t('dotted {note}', { note: t(SAID[(l * 2) / 3], { context: 'note' }) }) : t('{count} beats', { count: l / QUARTER }));
  const status = told || (picked
    ? t('{note}, {length}, bar {bar}, beat {beat}', { note: drums ? t('Hit') : pitchName(picked, staff.fifths), length: said(picked.len), ...where(picked.t) })
    : next != null ? t('Next: {length}, bar {bar}, beat {beat}', { length: said(size), ...where(next) })
      : cur >= total(staff) ? t('The phrase is full. Tap a note to change it.') : t('That length doesn’t fit there. Pick a shorter one.'));
  const line = <p role="status" data-status className="bw-body-sm text-muted-foreground">{status}</p>;
  const open = async (xml: () => Promise<string>, fileName?: string) => {
    try { setBad(''); setTake({ xml: await xml(), name: fileName }); }
    catch (e) { setBad(!fileName && e instanceof Error && e.message === 'offline' ? t('The score isn’t on this device yet. It comes when you’re back online.') : t('Couldn’t read that file. It takes MusicXML (.musicxml or .mxl).')); }
  };

  const tools = (
    <div className="flex flex-col gap-1.5">
      <div role="group" aria-label={t('Length')} className={KEYS}>
        {LENGTHS.map((l) => <Key key={l} label={t(LENGTH_NAMES[l], { context: 'note' })} on={len === l} onClick={() => length(l)}><Glyph len={l} /></Key>)}
        <Key label={t('Dotted')} on={dot} off={len === 3} onClick={() => length(len, !dot, false)}><Glyph len={len === 3 ? 12 : len} /><Dot /></Key>
        <Key label={t('Triplet')} on={tri} off={!canTriplet(staff, len)} onClick={() => length(len, false, !tri)}><span aria-hidden className="bw-label-md italic">3</span></Key>
      </div>
      <div className={KEYS}>
        <Key label={picked ? t('Make it a rest') : t('Rest')} onClick={rest}><RestSign /></Key>
        {!drums && ([[1, '♯', t('Sharp')], [-1, '♭', t('Flat')], [0, '♮', t('Natural')]] as const).map(([a, g, l]) => <Key key={a} label={l} on={!!heard && alterOf(heard, staff.fifths) === a && (a !== 0 || keyAlter(staff.fifths, heard.p) !== 0)} off={!heard} onClick={() => bend(a)}><span aria-hidden>{g}</span></Key>)}
        <Key label={t('Delete the note')} off={!notes.length} onClick={back}><Trash2 className="w-5 h-5" aria-hidden /></Key>
        {!drums && <>
          <Key label={t('Lower octave')} off={oct <= 1} onClick={() => setOct(oct - 1)}><Minus className="w-4 h-4" aria-hidden /></Key>
          <Key label={t('Higher octave')} off={oct >= 6} onClick={() => setOct(oct + 1)}><Plus className="w-4 h-4" aria-hidden /></Key>
          <span data-oct className="sr-only" aria-live="polite">C{oct}</span>
        </>}
      </div>
    </div>
  );
  // The piano: ten white keys, C to E.
  const whites = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16], blacks: [number, number][] = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6], [13, 8], [15, 9]];
  const tone = (m: number) => { const h = spell(m, staff.fifths); if (picked) swap(picked, h.a == null ? { p: h.p, a: undefined } : h); else add(h); };
  const flats = staff.fifths < 0 ? -1 : 1;
  const piano = drums ? <PillButton size="md" variant="outline" onClick={() => add({ p: 30 })}>{t('Hit')}</PillButton> : (
    <div role="group" aria-label={t('Piano')} data-piano className="relative shrink-0 w-full max-w-[520px] self-center flex h-[92px] rounded-[10px] overflow-hidden border-[1.5px] border-foreground touch-manipulation select-none">
      {whites.map((s, i) => { const m = 12 * (oct + 1) + s; return <button key={s} type="button" aria-label={pitchName({ t: 0, len: 0, ...spell(m, 0) }, 0)} onClick={() => tone(m)} className={cn('flex-1 min-w-0 flex items-end justify-center pb-1.5 bw-label-xs bg-white text-black active:bg-neutral-200', i && 'border-l border-black/40')}>{s % 12 === 0 ? `C${oct + s / 12}` : ''}</button>; })}
      {blacks.map(([s, i]) => { const m = 12 * (oct + 1) + s; return <button key={s} type="button" aria-label={pitchName({ t: 0, len: 0, ...spell(m, flats) }, flats)} onClick={() => tone(m)} style={{ left: `${i * 10 - 3.2}%` }} className="absolute top-0 h-[56px] w-[6.4%] rounded-b-[5px] bg-black active:opacity-70" />; })}
    </div>
  );
  const shownName = playerName(name, t);
  const barsSaid = count === 1 ? t('1 bar') : t('{count} bars', { count });
  return (
    <div data-phrasebox={fixed ? 'fixed' : 'edit'} className="flex flex-col gap-2" onKeyDown={keys}>
      <div className="flex items-center gap-1">
        <button type="button" aria-haspopup="dialog" aria-label={t('Who plays it: {name}', { name: shownName })} onClick={() => setWho(true)} className="h-11 pl-3 pr-2 rounded-full border-[1.5px] border-foreground bw-label-md normal-case inline-flex items-center gap-1 min-w-0"><span className="truncate">{shownName}</span><ChevronDown className="w-4 h-4 shrink-0" aria-hidden /></button>
        <div role="group" aria-label={t('Bars')} className="flex items-center shrink-0">
          <Key label={t('One bar less')} off={fixed || count <= 1} onClick={() => resizeBars(count - 1)} className="w-11 border-0"><Minus className="w-4 h-4" aria-hidden /></Key>
          <span className="bw-label-sm min-w-12 text-center whitespace-nowrap" aria-live="polite">{barsSaid}</span>
          <Key label={t('One bar more')} off={fixed || count >= room} onClick={() => resizeBars(count + 1)} className="w-11 border-0"><Plus className="w-4 h-4" aria-hidden /></Key>
        </div>
        <span className="flex-1" />
        <Key label={now == null ? t('Play the phrase') : t('Stop')} off={!ph} onClick={play} className="w-11 shrink-0">{now == null ? <Play className="w-5 h-5" aria-hidden /> : <Pause className="w-5 h-5" aria-hidden />}</Key>
      </div>
      <div ref={roll} data-roll className="shrink-0 overflow-x-auto scrollbar-hide -mx-4 px-4">
        <div ref={sheetRef} data-sheet tabIndex={fixed ? undefined : 0} role={fixed ? undefined : 'group'}
          aria-label={fixed ? undefined : drums ? t('Staff, {bars}. X writes a hit, 1 to 5 set the length, arrows move.', { bars: barsSaid }) : t('Staff, {bars}. Letters A to G write notes, 1 to 5 set the length, arrows move.', { bars: barsSaid })}
          className={cn('relative w-max min-w-full outline-none rounded-[8px] py-1.5 focus-visible:outline-2 focus-visible:outline-foreground', !fixed && 'cursor-crosshair touch-pan-x')}>
          <div className="relative" onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={() => { hold.current = null; press.current = null; setGhost(null); }}>
            {mark && <span aria-hidden data-on className="absolute rounded-[6px] bg-foreground/15" style={{ left: mark.x - 5, width: mark.w + 10, top: 0, bottom: 0 }} />}
            {nextAt != null && drawn && <span aria-hidden data-next className="absolute w-[2px] rounded-full bg-foreground opacity-45" style={{ left: nextAt - 1, top: (drawn.notes[0]?.lines[0] ?? 0) - 8, height: (drawn.notes[0] ? drawn.notes[0].lines[1] - drawn.notes[0].lines[0] : 40) + 16 }} />}
            <PhraseStaff grow time air={!wide ? 0.8 : window.innerHeight < 900 ? 1.2 : 3} xml={sheet} semitones={fixed ? ph!.up ?? 0 : 0} zoom={wide ? 1.25 : 1} label={notes.length === 1 ? t('{name}, 1 note', { name: shownName }) : t('{name}, {count} notes', { name: shownName, count: notes.length })} onDrawn={setDrawn} />
          </div>
        </div>
      </div>
      {fixed ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="bw-body-sm text-muted-foreground">{read ? t('From a file, with details this editor doesn’t write (slurs, words, dynamics). It’s shown and transposed as it is.') : t('From a file, with more than one line of notes. It’s shown and transposed as it is.')}</p>
          {read && <PillButton size="md" variant="outline" fullWidth={false} className="self-start" onClick={() => setPlain(true)}>{t('Edit only the notes')}</PillButton>}
        </div>
      ) : (
        <>
          {lineAt ? createPortal(line, lineAt) : line}
          {tools}
          {piano}
        </>
      )}
      <div className="flex items-center flex-wrap gap-2 pt-1">
        {ph ? (
          <PillButton size="md" variant="ghost" fullWidth={false} onClick={() => { halt(); put(undefined); setCur(0); setSel(null); setPlain(false); }}>{t('Remove the phrase')}</PillButton>
        ) : (
          <>
            {score && <PillButton size="md" variant="outline" fullWidth={false} icon={<FileMusic className="w-4 h-4" />} onClick={() => void open(score)}>{t('From the score')}</PillButton>}
            <PillButton size="md" variant="outline" fullWidth={false} icon={<Upload className="w-4 h-4" />} onClick={() => input.current?.click()}>{t('From a file')}</PillButton>
          </>
        )}
      </div>
      {bad && <p role="alert" className="bw-body-sm">{bad}</p>}
      <input ref={input} type="file" aria-label={t('Phrase file')} accept={pickerAccept('.musicxml,.mxl,.xml')} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && songFileTooLarge(f.name, f.size)) { setTake(null); setBad(t('This file is too large.')); } else if (f) void open(async () => scoreOnly(await musicXmlText(new Uint8Array(await f.arrayBuffer()))), f.name); }} />
      <BwSheet tone="light" zIndex={130} open={who} onClose={() => setWho(false)} overline={t('Phrase')} title={t('Who plays it')}>
        <div className="flex flex-wrap gap-2">
          {PLAYERS.map(([x]) => <button key={x} type="button" aria-pressed={x === name} onClick={() => setPlayer(x)} className={cn('h-11 px-4 rounded-full border-[1.5px] border-foreground bw-label-md normal-case', x === name && 'bg-foreground text-background')}>{playerName(x, t)}</button>)}
        </div>
      </BwSheet>
      {take && <TakeSheet from={take} chart={chart} at={at} room={room} count={count} measure={take.name ? undefined : measure} moved={take.name ? undefined : scoreShift} onClose={() => setTake(null)} onTake={(p) => { setTake(null); setPlain(false); const r = readPhrase(p.xml); if (put(p) && r) { setCur(nextFree(r.notes, r.staff)); setSel(null); setLast(null); } }} />}
    </div>
  );
};
