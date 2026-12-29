import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSystemBack } from '@/lib/backStack';
import { Plus, Trash2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import {
  LIMITS,
  PLOT_PRESETS,
  channelNumbers,
  mixBadge,
  mixBadgeSide,
  type MonitorMix,
  freeSpot,
  isExtraKind,
  moveItem,
  newId,
  presetItem,
  presetName,
  type InputChannel,
  type PlotItem,
  type PlotItemKind,
  type StagePlot,
} from '@/lib/stagePlot';
import { fromDisplayLength, lengthUnit, stageSizeIn, toDisplayLength, type StageUnits } from '@/lib/stageUnits';
import { placePlotText, type Letter, type PlotMarkBox, type PlotTextPlaces, type Rect } from '@/lib/plotText';
import { watchSize } from '@/lib/watchSize';
import { powerText, riserSize, riserText } from '@/lib/showSchedule';
import { cramped, roomOf, takesRoom } from '@/lib/stageLayout';
import { InstrumentIcon } from '@/app/components/icons/brand-icons';

/** Width / depth of the drawn stage: wider stages draw wider, never too flat or too tall. */
export function plotRatio(plot: StagePlot): number {
  return plot.widthM && plot.depthM ? Math.min(2.1, Math.max(1.3, plot.widthM / plot.depthM)) : 1.6;
}

/** How long a finger rests on the stage before an item lifts (or the add menu opens). */
const HOLD_MS = 320;
/** Finger travel (px) that turns a press into a page scroll. */
const SLOP = 8;

/** One finger (or mouse button) on the stage. `id` null = an empty spot. */
interface Press {
  id: string | null;
  pointerId: number;
  x0: number;
  y0: number;
  timer: number | null;
  lifted: boolean;
  moved: boolean;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Stage plot (Figma "iPad · 03 Rider & stage", "Phone · Next"): a dashed
 * stage seen from above, on white paper in every theme: musicians as circles
 * with their instrument's icon and its name under them, the room each one takes
 * as a shadow to scale (red when it isn't all theirs), wedges and the PA at
 * their real size, DI boxes; the audience is below. Read-only unless `editable`
 * (admins, every device): press and hold an item to lift it, drag, let go;
 * tap it to rename or remove it; press and hold an empty spot to add an item
 * right there. A quick swipe still scrolls the page.
 */
export const StagePlotView: React.FC<{
  plot: StagePlot;
  /** Smaller circles (Duo thumbnail, gig card). */
  size?: 'md' | 'sm' | 'xs';
  editable?: boolean;
  /** `dragged`: a finger or the mouse is moving an item (it lines up with the others). */
  onChange?: (plot: StagePlot, dragged?: boolean) => void;
  /** Caption under the stage ("AUDIENCE · stage 6 × 4 m" / "stage 24 × 16 ft"). */
  caption?: boolean;
  /** The band's stage units (src/lib/stageUnits.ts). */
  units?: StageUnits;
  /** The gig's input list: each musician and DI box shows its desk channels. */
  inputs?: InputChannel[];
  /** The gig's monitor mixes (plan R7): each wedge and IEM pack shows its mix, "M2". */
  mixes?: MonitorMix[];
  className?: string;
}> = ({ plot, size = 'md', editable = false, onChange, caption = true, units = 'metric', inputs, mixes, className }) => {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [liftedId, setLiftedId] = useState<string | null>(null);
  const [addAt, setAddAt] = useState<{ x: number; y: number } | null>(null);
  // The hold menu is the top layer: Back and Escape close just the menu.
  useSystemBack(!!addAt, () => setAddAt(null));
  // Above the spot low on the plot, below it high up; but a wide, short plot
  // (iPad in landscape) can push it off the screen: then it takes the side
  // that fits.
  const [menuSide, setMenuSide] = useState<'above' | 'below' | null>(null);
  useLayoutEffect(() => {
    setMenuSide(null);
  }, [addAt]);
  useLayoutEffect(() => {
    const el = menu.current;
    if (!addAt || !el || menuSide) return;
    const r = el.getBoundingClientRect();
    // --safe-top is a calc(): measure it (status bar, Duo hinge header).
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;height:var(--safe-top,0px);visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    const top = probe.getBoundingClientRect().height + 8;
    probe.remove();
    const side = addAt.y > 0.5 ? 'above' : 'below';
    const bottom = window.innerHeight - 8;
    if (r.top < top && side === 'above') setMenuSide('below');
    else if (r.bottom > bottom && side === 'below') setMenuSide('above');
    else if (r.top < top || r.bottom > bottom) {
      // No room on either side (the plot is at the screen's edge): bring the
      // menu into view, clear of the status bar.
      setMenuSide(side);
      el.style.scrollMarginTop = `${top}px`;
      el.style.scrollMarginBottom = '8px';
      el.scrollIntoView({ block: 'nearest' });
    }
  });
  const badgeOf = (item: PlotItem) =>
    inputs && (item.kind === 'player' || item.kind === 'di')
      ? channelNumbers(item.id, inputs)
      : item.kind === 'wedge' || item.kind === 'iem'
        ? mixBadge(item.id, mixes)
        : '';
  // The words around the marks, once the stage and a letter are measured: none over another, at any width and text size.
  const letters = useRef<HTMLSpanElement>(null);
  const heldLetters = useRef<HTMLSpanElement>(null);
  const [measured, setMeasured] = useState<{ width: number; height: number; letter: Letter; held: Letter } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const ruler = letters.current;
    const held = heldLetters.current;
    if (!el || !ruler || !held) return;
    return watchSize([el, ruler], () => {
      const letterOf = (e: HTMLElement): Letter => ({ width: e.offsetWidth / RULER.length, height: e.offsetHeight });
      const next = { width: el.clientWidth, height: el.clientHeight, letter: letterOf(ruler), held: letterOf(held) };
      if (!next.width || !next.letter.width) return;
      setMeasured((was) => (was && was.width === next.width && was.height === next.height && was.letter.width === next.letter.width ? was : next));
    });
  }, [size]);
  const places = useMemo<PlotTextPlaces | null>(
    () =>
      measured && size !== 'xs'
        ? placePlotText(
            plot.items.map(
              (item): PlotMarkBox => ({
                id: item.id,
                kind: item.kind,
                box: markBox(item, plot, size, measured),
                area: floorBox(item, plot, measured),
                badge: badgeOf(item) || undefined,
                side: item.kind === 'wedge' || item.kind === 'iem' ? mixBadgeSide(item) : undefined,
                caption: captionOf(item, units, t) || undefined,
              }),
            ),
            measured,
            measured.letter,
            measured.held,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- badgeOf reads inputs and mixes, listed
    [measured, size, plot, units, inputs, mixes, t],
  );
  // The musicians whose name or channels had no free place, under it: the icon, its name, its channels.
  const key = places ? plot.items.filter((i) => i.kind === 'player' && (places.captions[i.id] === null || places.badges[i.id] === null)) : [];
  const keyRows = [...new Set(key.map((i) => captionOf(i, units, t)))].map((label) => {
    const all = key.filter((i) => captionOf(i, units, t) === label);
    return { label, item: all[0], n: all.length, channels: all.filter((i) => places!.badges[i.id] === null).map(badgeOf).filter(Boolean).join(', ') };
  });
  // Any other mark in the same case: "DI 18, 19", "2 × Power drop (2 × 20 A)".
  const under = places
    ? counted(
        byKind(plot.items).flatMap((i) => {
          if (i.kind === 'player') return [];
          const words = places.captions[i.id] === null;
          const channels = places.badges[i.id] === null ? badgeOf(i) : '';
          return words || channels ? [[underWords(i, units, t, words), channels].filter(Boolean).join(' ')] : [];
        }),
      )
    : [];
  const size2 = stageSizeIn(plot, units);
  const ratio = plotRatio(plot);
  const canAdd = plot.items.length < LIMITS.items;

  // Musicians by instrument (code, caption and input channels filled in, all
  // editable), a generic one, then the gear.
  const instruments: [string, string][] = PLOT_PRESETS.map((k) => [k, presetName(k, t)]);
  const kinds: [PlotItemKind, string][] = [
    ['player', t('Other musician')],
    ['wedge', t('Wedge')],
    ['speaker', t('PA speaker')],
    ['di', t('DI box')],
    ['riser', t('Riser')],
    ['power', t('Power drop')],
    ['stand', t('Mic stand')],
    ['iem', t('IEM pack')],
  ];

  const rel = (clientX: number, clientY: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return { x: 0.5, y: 0.5 };
    return { x: clamp01((clientX - r.left) / r.width), y: clamp01((clientY - r.top) / r.height) };
  };

  const clearPress = () => {
    if (press.current?.timer) window.clearTimeout(press.current.timer);
    press.current = null;
    setLiftedId(null);
  };

  // While an item is lifted the finger drags it, not the page. iOS only stops
  // a scroll from a non-passive touchmove listener, so it is attached here.
  useEffect(() => {
    const el = box.current;
    if (!editable || !el) return;
    const stop = (e: TouchEvent) => {
      if (press.current?.lifted) e.preventDefault();
    };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, [editable]);

  // The add menu closes on a tap anywhere else, or Escape.
  useEffect(() => {
    if (!addAt) return;
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setAddAt(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAddAt(null);
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc);
    };
  }, [addAt]);

  // A pending hold never outlives the view.
  useEffect(() => () => {
    if (press.current?.timer) window.clearTimeout(press.current.timer);
  }, []);

  const startPress = (e: React.PointerEvent, id: string | null) => {
    if (!editable || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (press.current?.timer) window.clearTimeout(press.current.timer);
    const p: Press = { id, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, timer: null, lifted: false, moved: false };
    press.current = p;
    const lift = () => {
      if (press.current !== p) return;
      p.timer = null;
      if (id) {
        p.lifted = true;
        try {
          box.current?.setPointerCapture(p.pointerId);
        } catch {
          /* the finger already left */
        }
        setLiftedId(id);
        haptic.medium();
      } else if (canAdd) {
        press.current = null;
        setSelected(null);
        setAddAt(rel(p.x0, p.y0));
        haptic.medium();
      }
    };
    // A mouse picks an item up at once; a finger holds first, so swipes scroll.
    if (id && e.pointerType === 'mouse') lift();
    else p.timer = window.setTimeout(lift, HOLD_MS);
  };

  const onMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || e.pointerId !== p.pointerId) return;
    if (!p.lifted) {
      if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > SLOP) clearPress();
      return;
    }
    p.moved = true;
    const { x, y } = rel(e.clientX, e.clientY);
    onChange?.(moveItem(plot, p.id!, x, y), true);
  };

  // When a finger or the mouse last let go of an item: the click the browser
  // sends right after is that same tap, already handled.
  const pointerUpAt = useRef(0);
  const onUp = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || e.pointerId !== p.pointerId) return;
    pointerUpAt.current = Date.now();
    if (p.lifted) {
      if (p.moved) haptic.tap();
      else setSelected(p.id);
    } else if (p.timer) {
      // A tap: an item toggles its edit row, an empty spot clears it.
      setSelected(p.id && p.id !== selected ? p.id : null);
    }
    clearPress();
  };

  // Keyboard (web, iPad with a keyboard, screen readers): every item is a
  // control. Enter or Space selects it (rename, remove), arrows move it,
  // Shift + arrow in bigger steps, Escape lets it go.
  const hintId = React.useId();
  const markName = (item: PlotItem): string =>
    item.kind === 'player'
      ? captionOf(item, units, t) || t('Other musician')
      : item.kind === 'wedge'
        ? t('Wedge')
        : item.kind === 'speaker'
          ? t('PA speaker')
          : item.kind === 'di'
            ? t('DI box')
            : [kindName(item.kind, t), item.label].filter(Boolean).join(' · ');
  // A click with no pointer press before it (a screen reader activating the
  // button) selects the item like Enter.
  const onMarkClick = (item: PlotItem) => {
    if (Date.now() - pointerUpAt.current < 700) return;
    setSelected(selected === item.id ? null : item.id);
  };
  const onMarkKey = (e: React.KeyboardEvent, item: PlotItem) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelected(selected === item.id ? null : item.id);
      return;
    }
    if (e.key === 'Escape' && selected === item.id) {
      // Only the selection: the sheet or screen around stays open.
      e.preventDefault();
      setSelected(null);
      return;
    }
    // Alt/Ctrl/Meta with an arrow belong to the system (Alt+Left is Back).
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 0.1 : 0.02;
    const d =
      e.key === 'ArrowLeft' ? [-step, 0] : e.key === 'ArrowRight' ? [step, 0] : e.key === 'ArrowUp' ? [0, -step] : e.key === 'ArrowDown' ? [0, step] : null;
    if (!d) return;
    e.preventDefault();
    onChange?.(moveItem(plot, item.id, clamp01(item.x + d[0]), clamp01(item.y + d[1])));
  };

  const selectedItem = plot.items.find((i) => i.id === selected) || null;
  const update = (patch: Partial<PlotItem>) =>
    selectedItem && onChange?.({ ...plot, items: plot.items.map((i) => (i.id === selectedItem.id ? { ...i, ...patch } : i)) });
  const add = (kind: PlotItemKind, at?: { x: number; y: number }) => {
    if (!canAdd) return;
    const us = units === 'imperial';
    const home: Partial<Record<PlotItemKind, [number, number]>> = { speaker: [0.97, 0.8], wedge: [0.5, 0.9], riser: [0.5, 0.3], power: [0.5, 0.04], stand: [0.5, 0.7], iem: [0.5, 0.85] };
    const [hx, hy] = home[kind] ?? [0.5, 0.5];
    const item: PlotItem = {
      id: newId(),
      kind,
      x: at ? at.x : hx,
      y: at ? at.y : hy,
      // No code typed in for the user: "??" only shows as the field's placeholder (12-02 #6).
      ...(kind === 'player' ? { code: '', label: '' } : {}),
      // An 8 × 8 ft riser, 1 ft high (2 × 2 m, 40 cm elsewhere); two 20 A outlets (16 A elsewhere).
      ...(kind === 'riser' ? (us ? { widthM: 2.44, depthM: 2.44, heightM: 0.3 } : { widthM: 2, depthM: 2, heightM: 0.4 }) : {}),
      ...(kind === 'power' ? { count: 2, amps: us ? 20 : 16 } : {}),
    };
    // A riser goes where the drums usually are, under them, never nudged aside.
    place(item, !!at || kind === 'riser');
  };
  const addPreset = (key: string, at?: { x: number; y: number }) => {
    if (!canAdd) return;
    place(presetItem(key, t, at ?? undefined), !!at);
  };
  const place = (item: PlotItem, exact = false) => {
    // From the chip row: next to what is already there, never on top of it.
    if (!exact) {
      const width = box.current?.getBoundingClientRect().width || 0;
      // A circle (44 px) and 8 px of air, at the stage's drawn size.
      item = { ...item, ...freeSpot(plot.items, item, { ratio, gap: width ? 52 / width : undefined }) };
    }
    onChange?.({ ...plot, items: [...plot.items, item] });
    setSelected(item.id);
    setAddAt(null);
    haptic.tap();
  };

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div
        ref={box}
        // Editable: a group of controls (an image hides what is inside it).
        role={editable ? 'group' : 'img'}
        aria-label={t('Stage plot: {names}', {
          names:
            plot.items
              .filter((i) => i.kind === 'player')
              .map((i) => i.label || i.code)
              .filter(Boolean)
              .join(', ') || t('empty'),
        })}
        data-drawn
        className="relative w-full rounded-[16px] border-[1.5px] border-dashed border-foreground/25 bg-white bw-paper select-none"
        style={{ aspectRatio: String(ratio), ...(editable ? { WebkitTouchCallout: 'none' } : null) }}
        onPointerDown={editable ? (e) => e.target === box.current && startPress(e, null) : undefined}
        onPointerMove={editable ? onMove : undefined}
        onPointerUp={editable ? onUp : undefined}
        onPointerCancel={editable ? clearPress : undefined}
        onContextMenu={editable ? (e) => e.preventDefault() : undefined}
      >
        <span ref={letters} aria-hidden className="absolute invisible pointer-events-none whitespace-pre bw-label-xs normal-case">
          {RULER}
        </span>
        <span ref={heldLetters} aria-hidden data-held-size style={HELD} className="absolute invisible pointer-events-none whitespace-pre font-mono text-[12px] leading-[1.2]">
          {RULER}
        </span>
        <Rooms plot={plot} size={size} warn={editable} />
        {/* Risers first: they sit under the musicians on them. */}
        {byKind(plot.items).map((item) => (
          <PlotMark
            key={item.id}
            item={item}
            plot={plot}
            units={units}
            channels={badgeOf(item)}
            at={places && measured ? { from: markBox(item, plot, size, measured), badge: places.badges[item.id], caption: places.captions[item.id] } : undefined}
            size={size}
            selected={editable && selected === item.id}
            lifted={liftedId === item.id}
            name={editable ? markName(item) : undefined}
            describedBy={editable ? hintId : undefined}
            onKeyDown={editable ? (e) => onMarkKey(e, item) : undefined}
            onClick={editable ? () => onMarkClick(item) : undefined}
            onPointerDown={
              editable
                ? (e) => {
                    e.stopPropagation();
                    startPress(e, item.id);
                  }
                : undefined
            }
          />
        ))}
        {editable && (
          <span id={hintId} hidden>
            {t('Enter to edit, arrow keys to move.')}
          </span>
        )}
        {addAt && (
          <>
            <span
              aria-hidden
              className="absolute w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-black pointer-events-none"
              style={{ left: `${addAt.x * 100}%`, top: `${addAt.y * 100}%` }}
            />
            <div
              ref={menu}
              role="menu"
              aria-label={t('Add here')}
              className="absolute left-1/2 -translate-x-1/2 z-20 w-max max-w-[calc(100%-16px)] p-1 rounded-[20px] bg-white text-black border border-black/10 shadow-[0_10px_28px_rgba(0,0,0,0.35)] flex flex-wrap justify-center gap-0.5"
              style={(menuSide ?? (addAt.y > 0.5 ? 'above' : 'below')) === 'above' ? { bottom: `calc(${(1 - addAt.y) * 100}% + 16px)` } : { top: `calc(${addAt.y * 100}% + 16px)` }}
            >
              {instruments.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  onClick={() => addPreset(key, addAt)}
                  className="min-h-11 px-2.5 rounded-full bw-label-sm inline-flex items-center gap-1 cursor-pointer hover:bg-black/5 active:bg-black/10 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  {label}
                </button>
              ))}
              <span aria-hidden className="basis-full h-px my-0.5 bg-black/10" />
              {kinds.map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  role="menuitem"
                  onClick={() => add(kind, addAt)}
                  className="min-h-11 px-2.5 rounded-full bw-label-sm inline-flex items-center gap-1 cursor-pointer hover:bg-black/5 active:bg-black/10 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {caption && (
        <p className="bw-label-xs text-muted-foreground flex items-baseline gap-2">
          {/* Stage right is the performers' right: the audience's left. */}
          <span title={t('Stage right')}>{t('SR')}</span>
          <span className="flex-1 text-center">{[t('AUDIENCE'), size2 ? t('stage {size}', { size: size2 }) : ''].filter(Boolean).join(' · ')}</span>
          <span title={t('Stage left')}>{t('SL')}</span>
        </p>
      )}
      {keyRows.length > 0 && (
        <ul data-plot-key className="bw-body-sm flex flex-wrap gap-x-4 gap-y-1.5">
          {keyRows.map((r) => (
            <li key={r.label} className="inline-flex items-center gap-1.5">
              <InstrumentIcon instrumentId={r.item.instrument} size={20} aria-hidden />
              {r.n > 1 ? `${r.n} × ${r.label}` : r.label}
              {r.channels && <span className="bw-label-xs text-muted-foreground">{r.channels}</span>}
            </li>
          ))}
        </ul>
      )}
      {under.length > 0 && (
        <p data-plot-under className="bw-label-xs normal-case text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
          {under.map((words) => (
            <span key={words}>{words}</span>
          ))}
        </p>
      )}

      {editable && (
        <div className="flex flex-col gap-2">
          {/* What was tapped, right under the drawing it is in. */}
          {selectedItem ? (
            <div className="rounded-[16px] bg-background p-3 flex flex-wrap items-center gap-2">
              {selectedItem.kind === 'player' && (
                <>
                  <input
                    aria-label={t('Caption')}
                    placeholder={t('Caption')}
                    value={selectedItem.label ?? ''}
                    maxLength={40}
                    onChange={(e) => update({ label: e.target.value })}
                    className="flex-1 min-w-[120px] h-11 rounded-full bg-card px-3 bw-body-sm outline-none focus:ring-2 focus:ring-foreground"
                  />
                  <button
                    type="button"
                    aria-pressed={!!selectedItem.lead}
                    onClick={() => update({ lead: !selectedItem.lead || undefined })}
                    className={cn(
                      'min-h-11 min-w-11 px-3 rounded-full bw-label-sm cursor-pointer',
                      selectedItem.lead ? 'bg-foreground text-background' : 'border border-foreground/30',
                    )}
                  >
                    {t('Lead')}
                  </button>
                </>
              )}
              {isExtraKind(selectedItem.kind) && (
                <ExtraFields key={selectedItem.id} item={selectedItem} units={units} onPatch={update} />
              )}
              {takesRoom(selectedItem) && (
                <span key={`room-${selectedItem.id}-${units}`} className="inline-flex items-center gap-1.5">
                  <span className="bw-label-sm">{t('Space', { context: 'stage' })}</span>
                  {([['widthM', t('Space width ({unit})', { unit: lengthUnit(units) })], ['depthM', t('Space depth ({unit})', { unit: lengthUnit(units) })]] as const).map(([k, label], n) => (
                    <React.Fragment key={k}>
                      {n > 0 && <span className="bw-label-sm">×</span>}
                      <input
                        aria-label={label}
                        inputMode="decimal"
                        defaultValue={toDisplayLength(roomOf(selectedItem)[n], units)}
                        onChange={(e) => update({ [k]: fromDisplayLength(e.target.value, units) ?? undefined })}
                        className="w-16 h-11 rounded-full bg-card px-3 bw-body-sm text-center outline-none focus:ring-2 focus:ring-foreground"
                      />
                    </React.Fragment>
                  ))}
                  <span className="bw-label-sm">{lengthUnit(units)}</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  onChange?.({ ...plot, items: plot.items.filter((i) => i.id !== selectedItem.id) });
                  setSelected(null);
                }}
                className="min-h-11 px-3 rounded-full bw-label-sm text-destructive inline-flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <Trash2 className="w-4 h-4" />
                {t('Remove')}
              </button>
            </div>
          ) : (
            // One line: the rest (empty spots, channels at Save) is in the guide behind the "?".
            <div className="flex items-center justify-between gap-2">
              <p className="bw-body-sm text-muted-foreground min-w-0">{t('Hold and drag to move. Tap to edit.')}</p>
              <p className="sr-only">{t('With a keyboard: Tab to an item, Enter to edit it, arrow keys to move it.')}</p>
              <AcademyHelpButton article="rider-and-stage" variant="ghost" className="shrink-0" />
            </div>
          )}
          {canAdd && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Add a musician')}>
              {instruments.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => addPreset(key)}
                  className="min-h-11 px-3 rounded-full border border-foreground/30 bw-label-sm inline-flex items-center gap-1.5 cursor-pointer active:scale-[var(--press-scale)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          )}
          {canAdd && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Add gear')}>
              {kinds.map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => add(kind)}
                  className="min-h-11 px-3 rounded-full border border-foreground/30 bw-label-sm inline-flex items-center gap-1.5 cursor-pointer active:scale-[var(--press-scale)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const DIAMETER = { md: 44, sm: 34, xs: 18 } as const;

/** Risers first. */
const byKind = (items: PlotItem[]) => [...items].sort((a, b) => Number(b.kind === 'riser') - Number(a.kind === 'riser'));

/** An item of the list under the stage: what it is, with its own words when the drawing has no place for them. */
const underWords = (item: PlotItem, units: StageUnits, t: ReturnType<typeof useT>, words: boolean): string => {
  if (item.kind === 'riser') return [t('Riser'), riserSize(item, units)].filter(Boolean).join(' ');
  if (item.kind === 'power') return `${t('Power drop')} (${powerCaption(item)})`;
  const name = item.kind === 'iem' ? 'IEM' : item.kind === 'di' ? 'DI' : kindName(item.kind, t);
  return [name, words && item.label].filter(Boolean).join(' ');
};

/** Equal ones once, with how many they are. */
const counted = (words: string[]): string[] =>
  [...new Set(words)].map((w) => {
    const n = words.filter((x) => x === w).length;
    return n > 1 ? `${n} × ${w}` : w;
  });

const RULER = '0000000000';
/** Codes and numbers are part of the drawing: with large text they grow as far as it holds them, the words are read under it. */
const HELD = { '--held-size': '12px' } as React.CSSProperties;

/** Drawn to scale when both the stage and the riser have a size; centered on its point, never past the stage's edges. */
const riserBox = (item: PlotItem, plot: StagePlot): Rect => {
  const width = plot.widthM && item.widthM ? Math.min(1, item.widthM / plot.widthM) : 0.3;
  const height = plot.depthM && item.depthM ? Math.min(1, item.depthM / plot.depthM) : 0.3;
  return { width, height, left: Math.min(1 - width, Math.max(0, item.x - width / 2)), top: Math.min(1 - height, Math.max(0, item.y - height / 2)) };
};

/** A mark's drawn size in px (a riser is a share of the stage: riserBox). */
const markSize = (kind: PlotItemKind, size: 'md' | 'sm' | 'xs'): [number, number] => {
  const xs = size === 'xs';
  if (kind === 'power' || kind === 'stand') return xs ? [8, 8] : [18, 18];
  if (kind === 'iem') return xs ? [7, 7] : [28, 16];
  if (kind === 'di') return xs ? [6, 6] : [22, 16];
  if (kind === 'speaker') {
    const w = xs ? 4 : size === 'sm' ? 12 : 16;
    return [w, w * 2.8];
  }
  if (kind === 'wedge') {
    const w = xs ? 8 : size === 'sm' ? 22 : 30;
    return [w, Math.round(w * 0.45)];
  }
  return [DIAMETER[size], DIAMETER[size]];
};

/** A wedge and the PA at their real size on this stage, never too small to see. Null: the stage has no size. */
const LEAST: [number, number] = [20, 13];
const realSize = (item: PlotItem, plot: StagePlot, size: 'md' | 'sm' | 'xs', stage: { width: number; height: number }): [number, number] | null => {
  if ((item.kind !== 'wedge' && item.kind !== 'speaker') || size === 'xs' || !plot.widthM || !plot.depthM) return null;
  const [w, d] = roomOf(item);
  return [Math.max(LEAST[0], (w / plot.widthM) * stage.width), Math.max(LEAST[1], (d / plot.depthM) * stage.height)];
};

/**
 * The room each musician takes, gear included, to the stage's scale. `warn` (the editor, where words say why): red,
 * monitors and PA too, when it is not all theirs.
 */
const Rooms: React.FC<{ plot: StagePlot; size: 'md' | 'sm' | 'xs'; warn: boolean }> = ({ plot, size, warn }) => {
  if (size === 'xs' || !plot.widthM || !plot.depthM) return null;
  const tight = warn ? cramped(plot.items, plot.widthM, plot.depthM) : new Set<string>();
  return (
    <>
      {plot.items
        .filter((i) => i.kind === 'player' || tight.has(i.id))
        .map((i) => {
          const [w, d] = roomOf(i);
          return (
            <span
              key={i.id}
              aria-hidden
              data-room={tight.has(i.id) ? 'tight' : 'ok'}
              className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-[8px] border pointer-events-none', tight.has(i.id) ? 'border-[#C41414] bg-[#C41414]/10' : 'border-transparent bg-black/[0.08]')}
              style={{ left: `${i.x * 100}%`, top: `${i.y * 100}%`, width: `${(w / plot.widthM!) * 100}%`, height: `${(d / plot.depthM!) * 100}%` }}
            />
          );
        })}
    </>
  );
};

const markBox = (item: PlotItem, plot: StagePlot, size: 'md' | 'sm' | 'xs', stage: { width: number; height: number }): Rect => {
  if (item.kind === 'riser') {
    const r = riserBox(item, plot);
    return { left: r.left * stage.width, top: r.top * stage.height, width: r.width * stage.width, height: r.height * stage.height };
  }
  const [width, height] = realSize(item, plot, size, stage) ?? markSize(item.kind, size);
  return { left: item.x * stage.width - width / 2, top: item.y * stage.height - height / 2, width, height };
};

/** A musician's room as Rooms draws it. */
const floorBox = (item: PlotItem, plot: StagePlot, stage: { width: number; height: number }): Rect | undefined => {
  if (item.kind !== 'player' || !plot.widthM || !plot.depthM) return undefined;
  const [w, d] = roomOf(item);
  const [width, height] = [(w / plot.widthM) * stage.width, (d / plot.depthM) * stage.height];
  return { left: item.x * stage.width - width / 2, top: item.y * stage.height - height / 2, width, height };
};

const captionOf = (item: PlotItem, units: StageUnits, t: ReturnType<typeof useT>): string =>
  item.kind === 'riser' ? riserCaption(item, units, t) : item.kind === 'power' ? powerCaption(item) : item.kind === 'speaker' || item.kind === 'wedge' || item.kind === 'di' ? '' : item.label || (item.kind === 'player' && !item.instrument && item.code !== '??' ? item.code : '') || '';

/** Name of a riser, power drop, stand or IEM pack. */
const kindName = (kind: PlotItemKind, t: ReturnType<typeof useT>): string =>
  kind === 'riser' ? t('Riser') : kind === 'power' ? t('Power drop') : kind === 'stand' ? t('Mic stand') : kind === 'iem' ? t('IEM pack') : '';

/** "RISER 8 × 8 ft · 1 ft" (size and height in the band's units, when set). */
export const riserCaption = (item: PlotItem, units: StageUnits, t: ReturnType<typeof useT>): string => riserText(item, units, t);

/** "2 × 20 A" */
export const powerCaption = powerText;

/** Riser size, power outlets and amps, and a caption for the new kinds. */
const ExtraFields: React.FC<{ item: PlotItem; units: StageUnits; onPatch: (p: Partial<PlotItem>) => void }> = ({ item, units, onPatch }) => {
  const t = useT();
  const unit = lengthUnit(units);
  const field = 'h-11 rounded-full bg-card px-3 bw-body-sm outline-none focus:ring-2 focus:ring-foreground';
  const length = (key: 'widthM' | 'depthM' | 'heightM', label: string) => (
    <input
      aria-label={label}
      placeholder={label}
      inputMode="decimal"
      defaultValue={toDisplayLength(item[key], units)}
      onChange={(e) => onPatch({ [key]: fromDisplayLength(e.target.value, units) ?? undefined })}
      className={cn(field, 'w-16 text-center')}
    />
  );
  const int = (v: string, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && v.trim() ? Math.min(max, Math.max(min, n)) : undefined;
  };
  return (
    <>
      {item.kind === 'riser' && (
        <span className="inline-flex items-center gap-1.5">
          {length('widthM', t('Riser width ({unit})', { unit }))}
          <span className="bw-label-sm">×</span>
          {length('depthM', t('Riser depth ({unit})', { unit }))}
          <span className="bw-label-sm">{t('high')}</span>
          {length('heightM', t('Riser height ({unit})', { unit }))}
          <span className="bw-label-sm">{unit}</span>
        </span>
      )}
      {item.kind === 'power' && (
        <span className="inline-flex items-center gap-1.5">
          <input
            aria-label={t('Outlets')}
            inputMode="numeric"
            defaultValue={item.count ?? 1}
            onChange={(e) => onPatch({ count: int(e.target.value, 1, 12) ?? 1 })}
            className={cn(field, 'w-14 text-center')}
          />
          <span className="bw-label-sm">×</span>
          <input
            aria-label={t('Amps')}
            inputMode="numeric"
            defaultValue={item.amps ?? ''}
            onChange={(e) => {
              const a = int(e.target.value, 5, 100);
              onPatch({ amps: a !== undefined && a >= 5 ? a : undefined });
            }}
            className={cn(field, 'w-14 text-center')}
          />
          <span className="bw-label-sm">A</span>
        </span>
      )}
      <input
        aria-label={t('Caption')}
        placeholder={item.kind === 'iem' ? t('Who wears it') : t('Caption')}
        value={item.label ?? ''}
        maxLength={40}
        onChange={(e) => onPatch({ label: e.target.value || undefined })}
        className={cn(field, 'flex-1 min-w-[120px]')}
      />
    </>
  );
};

const PlotMark: React.FC<{
  item: PlotItem;
  plot: StagePlot;
  units: StageUnits;
  /** Its desk channels, "1–3", or a monitor's mix, "M2" ('' for none). */
  channels: string;
  size: 'md' | 'sm' | 'xs';
  selected?: boolean;
  /** Picked up by a long press: drawn a little bigger, with a shadow. */
  lifted?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  /** Editable: the item is a control with this name (keyboard, screen readers). */
  name?: string;
  describedBy?: string;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onClick?: () => void;
  /** Where its number and its words have a free place, measured from the stage's corner; without it, under and beside the mark. */
  at?: { from: Rect; badge?: Rect | null; caption?: Rect | null };
}> = ({ item, plot, units, channels, size, selected, lifted, onPointerDown, name, describedBy, onKeyDown, onClick, at }) => {
  const t = useT();
  const d = DIAMETER[size];
  const [markW, markH] = markSize(item.kind, size);
  /** From the mark's own corner (inside its border). */
  const put = (r: Rect | null | undefined, border = 0): React.CSSProperties | undefined =>
    at && r ? { left: r.left - at.from.left - border, top: r.top - at.from.top - border, right: 'auto', bottom: 'auto', margin: 0, transform: 'none', translate: 'none' } : undefined;
  const read = at?.caption !== null;
  const number = size !== 'xs' && at?.badge !== null ? channels : '';
  const control = name
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-label': name,
        'aria-pressed': !!selected,
        'aria-describedby': describedBy,
        onKeyDown,
        onClick,
      }
    : { 'aria-hidden': true as const };
  const focusRing = name ? 'outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-foreground focus-visible:ring-offset-white' : '';
  const style: React.CSSProperties = { left: `${item.x * 100}%`, top: `${item.y * 100}%` };
  const ring = selected ? 'ring-2 ring-offset-2 ring-foreground ring-offset-white' : '';
  // A monitor is small at its real size: a finger still finds it.
  const reach = onPointerDown ? "after:absolute after:-inset-3 after:content-['']" : '';
  const grab = cn(
    onPointerDown && 'cursor-grab active:cursor-grabbing transition-[scale,filter] duration-150',
    lifted && 'scale-[1.2] z-10 drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]',
  );
  const real = size !== 'xs' && plot.widthM && plot.depthM ? { width: `${(roomOf(item)[0] / plot.widthM) * 100}%`, height: `${(roomOf(item)[1] / plot.depthM) * 100}%`, minWidth: LEAST[0], minHeight: LEAST[1] } : { width: markW, height: markH };
  if (item.kind === 'player') {
    const words = captionOf(item, units, t);
    return (
      <div
        className={cn('absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 rounded-full', grab, focusRing)}
        style={{ ...style, width: d }}
        onPointerDown={onPointerDown}
        {...(name ? control : null)}
      >
        <span
          className={cn(
            'rounded-full flex items-center justify-center font-semibold shrink-0',
            item.lead ? 'bg-white text-black ring-2 ring-black' : 'bg-black text-white',
            ring,
          )}
          style={{ width: d, height: d }}
        >
          <InstrumentIcon instrumentId={item.instrument} size={size === 'xs' ? 12 : size === 'sm' ? 21 : 27} aria-hidden />
        </span>
        {words && size !== 'xs' && read && (
          <span className="absolute top-full mt-1 bw-label-xs text-muted-foreground whitespace-nowrap normal-case" style={put(at?.caption)}>
            {words}
          </span>
        )}
        {number && <ChannelBadge channels={number} style={put(at?.badge)} />}
      </div>
    );
  }
  // Under the mark, kept inside the stage near its sides.
  const caption = (text: string, border = 0) =>
    text && size !== 'xs' && read ? (
      <span
        style={put(at?.caption, border)}
        className={cn(
          'absolute top-full mt-0.5 bw-label-xs text-muted-foreground whitespace-nowrap normal-case pointer-events-none',
          item.x < 0.2 ? 'left-0' : item.x > 0.8 ? 'right-0' : 'left-1/2 -translate-x-1/2',
        )}
      >
        {text}
      </span>
    ) : null;
  if (item.kind === 'riser') {
    const { left, top, width: w, height: h } = riserBox(item, plot);
    return (
      <span
        className={cn('absolute rounded-[6px] bg-black/[0.07] border-[1.5px] border-black/45', ring, grab, focusRing)}
        style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}
        onPointerDown={onPointerDown}
        {...control}
      >
        {size !== 'xs' && read && (
          // On its top edge, like a tab: the musicians on the riser keep their own labels below.
          <span style={put(at?.caption, 1.5)} className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 px-1 rounded-[3px] bg-white bw-label-xs leading-[14px] text-black/60 whitespace-nowrap pointer-events-none">
            {riserCaption(item, units, t)}
          </span>
        )}
      </span>
    );
  }
  if (item.kind === 'power') {
    return (
      <span
        className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-[4px] bg-black text-white flex items-center justify-center', ring, grab, focusRing)}
        style={{ ...style, width: markW, height: markH }}
        onPointerDown={onPointerDown}
        {...control}
      >
        {size !== 'xs' && (
          <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden className="pointer-events-none">
            <path d="M7 0.5 2 7h3.4L4.6 11.5 10 4.8H6.5L7 0.5z" fill="currentColor" />
          </svg>
        )}
        {/* Where it is ("Back wall") is in its name and in the rider's power list. */}
        {caption(powerCaption(item))}
      </span>
    );
  }
  if (item.kind === 'stand') {
    return (
      <span
        className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center text-black', ring, grab, focusRing)}
        style={{ ...style, width: markW, height: markH }}
        onPointerDown={onPointerDown}
        {...control}
      >
        <svg viewBox="0 0 18 18" width={markW} height={markH} aria-hidden className="pointer-events-none">
          <circle cx="9" cy="9" r="7.5" fill="white" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="9" cy="9" r="2" fill="currentColor" />
          <path d="M9 9 15 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        {caption(item.label ?? '')}
      </span>
    );
  }
  if (item.kind === 'iem') {
    return (
      <span
        className={cn(
          'absolute -translate-x-1/2 -translate-y-1/2 rounded-[4px] border-[1.5px] border-black bg-white text-black flex items-center justify-center font-mono',
          ring,
          grab,
          focusRing,
        )}
        style={{ ...style, width: markW, height: markH, fontSize: 12, lineHeight: 1, ...HELD }}
        data-held-size
        onPointerDown={onPointerDown}
        {...control}
      >
        {size !== 'xs' && 'IEM'}
        {number && <ChannelBadge channels={number} side={mixBadgeSide(item)} style={put(at?.badge, 1.5)} />}
        {caption(item.label ?? '', 1.5)}
      </span>
    );
  }
  if (item.kind === 'speaker') {
    return (
      <span
        className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-[4px] bg-black text-white flex items-center justify-center font-semibold', ring, grab, focusRing, reach)}
        style={{ ...style, ...real, fontSize: 12, lineHeight: 1, ...HELD }}
        data-held-size
        onPointerDown={onPointerDown}
        {...control}
      >
        {size !== 'xs' && 'PA'}
      </span>
    );
  }
  if (item.kind === 'di') {
    return (
      <span
        className={cn(
          'absolute -translate-x-1/2 -translate-y-1/2 rounded-[3px] border-[1.5px] border-black text-black flex items-center justify-center font-mono',
          ring,
          grab,
          focusRing,
        )}
        style={{ ...style, width: markW, height: markH, fontSize: 12, lineHeight: 1, ...HELD }}
        data-held-size
        onPointerDown={onPointerDown}
        {...control}
      >
        {size !== 'xs' && 'DI'}
        {number && <ChannelBadge channels={number} style={put(at?.badge, 1.5)} />}
      </span>
    );
  }
  // Wedge monitor.
  return (
    <span
      className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-[5px] border-[1.5px] border-black bg-white', ring, grab, focusRing, reach)}
      style={{ ...style, ...real }}
      onPointerDown={onPointerDown}
      {...control}
    >
      {number && <ChannelBadge channels={number} side={mixBadgeSide(item)} style={put(at?.badge, 1.5)} />}
    </span>
  );
};

/**
 * Desk channels on a musician / DI box, hung off the mark's top-right corner.
 * A monitor's mix (`side` given, mixBadgeSide) hangs off its outer side and
 * barely overlaps it, so "IEM" stays readable.
 */
const ChannelBadge: React.FC<{ channels: string; side?: 'left' | 'right'; style?: React.CSSProperties }> = ({ channels, side, style }) => (
  <span
    data-held-size
    style={{ ...HELD, ...style }}
    className={cn(
      'absolute -top-2 px-1 rounded-full bg-white border border-black text-black font-mono text-[12px] leading-[1.2] whitespace-nowrap pointer-events-none',
      side === 'left' ? 'right-full -mr-1' : side === 'right' ? 'left-full -ml-1' : 'left-full -ml-2.5',
    )}
  >
    {channels}
  </span>
);
