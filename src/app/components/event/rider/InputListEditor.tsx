import React, { useState, useRef } from 'react';
import { HintField } from '@/app/components/bw/HintField';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, GripVertical, Pencil, Plus, Trash2, Users, X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { SuggestInput } from '@/app/components/bw/SuggestInput';
import { useFocusTrap } from '@/lib/focusTrap';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { useRailBack } from '@/lib/railActions';
import { useSystemBack } from '@/lib/backStack';
import { springs } from '@/styles/motion';
import { channelLabel, handEdited, moveInput, newId, LIMITS, type InputChannel } from '@/lib/stagePlot';

/** The mic most vocal and instrument channels use: offered, never filled in. */
const MIC_SUGGESTION = 'SM58';
import {
  detailOf,
  withInputDetail,
  MIC_STANDS,
  NOTES_MAX,
  type EffectiveDetail,
  type InputDetail,
  type InputDetails,
  type MicStand,
} from '@/lib/inputDetails';

/**
 * Input list editor (Figma "Phone Next / Rider & stage – Edit input list"):
 * one row per channel, drag the grip to reorder, tap the pencil to edit the
 * source, mic and who plays it. Canvas editing of the plot stays on tablets.
 * Plan R2: stand, 48 V and a note per channel, saved apart (input_details).
 */
export const InputListEditor: React.FC<{
  eventTitle: string;
  inputs: InputChannel[];
  /** Stand / 48 V / notes per channel id (only what differs from the defaults). */
  details?: InputDetails;
  /** First names on the lineup, offered for WHO. */
  people: string[];
  /** The channels of the gig's lineup (absent when its instruments give none). */
  fromLineup?: () => { inputs: InputChannel[]; details: InputDetails };
  onCancel: () => void;
  onSave: (inputs: InputChannel[], details: InputDetails) => Promise<boolean>;
}> = ({ eventTitle, inputs: initial, details: initialDetails, people, fromLineup, onCancel, onSave }) => {
  const t = useT();
  const [list, setList] = useState<InputChannel[]>(initial);
  const [details, setDetails] = useState<InputDetails>(initialDetails ?? {});
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Leaving with changes asks first (Save / Discard / Keep editing).
  const [confirmLeave, setConfirmLeave] = useState(false);
  const dirty = JSON.stringify(list) !== JSON.stringify(initial) || JSON.stringify(details) !== JSON.stringify(initialDetails ?? {});
  const requestCancel = () => {
    if (dirty && !saving) setConfirmLeave(true);
    else onCancel();
  };
  const railBack = useRailBack(requestCancel, t('Close'), true, true);
  // Android Back and Escape close the editor, not the Rider & stage screen beneath.
  useSystemBack(true, requestCancel);
  // The focus comes in with it, on the tablet's tab too, where no other layer holds it (walk 8).
  const layer = useRef<HTMLDivElement>(null);
  useFocusTrap(layer, true);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = list.findIndex((c) => c.id === e.active.id);
    const to = list.findIndex((c) => c.id === e.over!.id);
    setList((l) => moveInput(l, from, to));
    haptic.tap();
  };
  // A channel changed by hand no longer counts as made from the lineup.
  const patch = (id: string, p: Partial<InputChannel>) => setList((l) => l.map((c) => (c.id === id ? { ...handEdited(c), ...p } : c)));
  const add = () => {
    // Empty: the mic is only offered (MIC_SUGGESTION), never typed in for the user (12-02 #6).
    const c: InputChannel = { id: newId(), source: '', mic: '', kind: 'mic', who: '' };
    setList((l) => [...l, c]);
    setEditing(c.id);
  };
  const save = async () => {
    setSaving(true);
    const kept = list.filter((c) => c.source.trim() || c.mic.trim());
    const ids = new Set(kept.map((c) => c.id));
    const keptDetails = Object.fromEntries(Object.entries(details).filter(([id]) => ids.has(id)));
    const ok = await onSave(kept, keptDetails);
    setSaving(false);
    if (ok) haptic.confirm();
  };

  // On <body>: inside the event's scroller (the iPad Rider tab) or a sheet
  // (new gig), iOS WebKit would clip this full-screen editor to that box.
  return createPortal(
    <motion.div
      ref={layer}
      tabIndex={-1}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={springs.smooth}
      className="bw-rail-sheet bw-picker fixed top-0 bottom-0 left-0 right-0 z-[130] bg-background text-foreground flex flex-col outline-none"
      data-state="open"
      role="dialog"
      aria-modal="true"
      aria-label={t('Edit input list')}
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div
          className="max-w-[640px] mx-auto w-full px-4 flex flex-col gap-4"
          style={{ paddingTop: 'calc(max(var(--safe-top), 44px) + 4px)', paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}
        >
          <div className="flex items-center justify-between h-11">
            {!railBack ? <IconButton label={t('Close')} icon={<X />} size="sm" variant="outline" onClick={requestCancel} /> : <span />}
            <button type="button" onClick={save} disabled={saving} className="bw-button-sm h-11 px-1 cursor-pointer disabled:opacity-50">
              {t('DONE')}
            </button>
          </div>
          <div className="flex flex-col gap-1">
            <span className="bw-label-sm text-muted-foreground truncate">
              {t('RIDER & STAGE · {event}', { event: eventTitle.toUpperCase() })}
            </span>
            <h1 className="bw-display-lg">{t('EDIT INPUT LIST')}</h1>
          </div>
          <div className="flex items-center justify-between bw-label-xs text-muted-foreground">
            <span>{list.length === 1 ? t('1 CHANNEL') : t('{count} CHANNELS', { count: list.length })}</span>
            <span>{t('DRAG TO REORDER')}</span>
          </div>

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={list.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <ul className="flex flex-col gap-2" aria-label={t('Channels')}>
                {list.map((c, i) => (
                  <ChannelRow
                    key={c.id}
                    channel={c}
                    index={i}
                    editing={editing === c.id}
                    people={people}
                    detail={detailOf(c, details)}
                    onDetail={(p) => setDetails((d) => withInputDetail(d, c, p))}
                    onEdit={() => setEditing(editing === c.id ? null : c.id)}
                    onChange={(p) => patch(c.id, p)}
                    onRemove={() => {
                      setList((l) => l.filter((x) => x.id !== c.id));
                      setEditing(null);
                    }}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>

          {list.length < LIMITS.inputs && (
            <button
              type="button"
              onClick={add}
              className="h-14 w-full rounded-full border-[1.5px] border-dashed border-foreground bw-button-sm inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[var(--press-scale)]"
            >
              <Plus className="w-4 h-4" />
              {t('ADD CHANNEL')}
            </button>
          )}
          {/* Replaces the list here only: nothing is saved until SAVE LIST, CANCEL keeps the old one. */}
          {fromLineup && (
            <button
              type="button"
              onClick={() => {
                const made = fromLineup();
                setList(made.inputs);
                setDetails(made.details);
                setEditing(null);
                haptic.tap();
              }}
              className="h-12 self-center px-4 bw-button-sm inline-flex items-center justify-center gap-2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Users className="w-4 h-4" />
              {t('BUILD FROM LINEUP')}
            </button>
          )}

          <div className="grid grid-cols-[1fr_1.4fr] gap-3 pt-2">
            <PillButton variant="outline" size="lg" onClick={requestCancel} disabled={saving}>
              {t('CANCEL')}
            </PillButton>
            <PillButton variant="primary" size="lg" onClick={save} loading={saving} icon={<Check className="w-[18px] h-[18px]" />}>
              {t('SAVE LIST')}
            </PillButton>
          </div>
        </div>
      </div>
      <UnsavedChangesSheet
        open={confirmLeave}
        title={t('Save your changes?')}
        saving={saving}
        onSave={() => {
          setConfirmLeave(false);
          void save();
        }}
        onDiscard={() => {
          setConfirmLeave(false);
          onCancel();
        }}
        onKeepEditing={() => setConfirmLeave(false)}
      />
    </motion.div>,
    document.body,
  );
};

const ChannelRow: React.FC<{
  channel: InputChannel;
  index: number;
  editing: boolean;
  people: string[];
  detail: EffectiveDetail;
  onDetail: (p: InputDetail) => void;
  onEdit: () => void;
  onChange: (p: Partial<InputChannel>) => void;
  onRemove: () => void;
}> = ({ channel: c, index, editing, people, detail, onDetail, onEdit, onChange, onRemove }) => {
  const t = useT();
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: c.id });
  const field = 'h-12 w-full rounded-full bg-card px-4 bw-body-md outline-none focus:ring-2 focus:ring-foreground';
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('rounded-[20px] bg-white dark:bg-card px-3 py-3 flex flex-col gap-3', isDragging && 'opacity-60 z-10 relative')}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={t('Reorder {title}', { title: c.source || channelLabel(index) })}
          className="relative after:absolute after:-inset-x-2.5 after:-inset-y-0.5 after:content-[''] w-6 h-10 -ml-1 flex items-center justify-center text-muted-foreground cursor-grab touch-none shrink-0"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="w-4 h-4" />
        </button>
        <span
          className={cn(
            'w-9 h-9 rounded-full flex items-center justify-center bw-label-sm shrink-0 tabular-nums',
            editing ? 'bg-black text-white' : 'bg-card dark:bg-background',
          )}
        >
          {channelLabel(index)}
        </span>
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="bw-h3 truncate normal-case">
            {editing ? t('Editing channel {n}', { n: index + 1 }) : c.source || t('New channel')}
          </span>
          {!editing && (
            <span className="bw-label-xs text-muted-foreground truncate">
              {[c.mic.toUpperCase(), c.who.toUpperCase(), detail.phantom ? '48V' : '', detail.notes].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
        {editing ? (
          <IconButton
            label={t('Remove channel')}
            icon={<Trash2 />}
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={onRemove}
          />
        ) : (
          <IconButton label={t('Edit channel {n}', { n: index + 1 })} icon={<Pencil />} size="sm" variant="ghost" onClick={onEdit} />
        )}
      </div>
      {editing && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1.5 min-w-0">
              <span className="bw-label-xs text-muted-foreground">{t('SOURCE')}</span>
              <input className={field} value={c.source} maxLength={40} autoFocus onChange={(e) => onChange({ source: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1.5 min-w-0">
              <span className="bw-label-xs text-muted-foreground">{t('MIC / DI')}</span>
              {/* The usual mic is a suggestion with an accept button on the right, never a value to delete. */}
              <SuggestInput
                inputClassName={field}
                value={c.mic}
                suggestion={c.kind === 'di' ? 'DI' : MIC_SUGGESTION}
                maxLength={30}
                onValueChange={(v) => onChange({ mic: v, kind: /^di\b/i.test(v) ? 'di' : c.kind })}
              />
            </label>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {(['mic', 'di'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={c.kind === k}
                onClick={() => onChange({ kind: k, ...(k === 'di' ? { mic: 'DI' } : c.mic === 'DI' ? { mic: '' } : {}) })}
                className={cn(
                  'min-h-11 px-4 rounded-full bw-label-sm cursor-pointer',
                  c.kind === k ? 'bg-black text-white' : 'border border-foreground/30',
                )}
              >
                {k === 'mic' ? t('MIC') : t('DI')}
              </button>
            ))}
            <label className="ml-auto flex items-center gap-2 bw-body-sm text-muted-foreground min-w-0">
              {t('Who')}
              <input
                list="bw-input-people"
                value={c.who}
                maxLength={30}
                onChange={(e) => onChange({ who: e.target.value })}
                className="w-28 h-11 rounded-full bg-card px-3 bw-body-sm text-foreground outline-none focus:ring-2 focus:ring-foreground"
              />
              <datalist id="bw-input-people">
                {people.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div role="group" aria-label={t('Stand')} className="flex items-center gap-1.5 flex-wrap">
              <span className="bw-label-xs text-muted-foreground mr-1" aria-hidden>
                {t('STAND')}
              </span>
              {MIC_STANDS.map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={detail.stand === st}
                  aria-label={standName(st, t)}
                  onClick={() => onDetail({ stand: st })}
                  className={cn(
                    'min-h-11 min-w-11 px-3 rounded-full bw-label-sm cursor-pointer',
                    detail.stand === st ? 'bg-black text-white' : 'border border-foreground/30',
                  )}
                >
                  {standName(st, t).toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={detail.phantom}
              aria-label={t('48V phantom power')}
              onClick={() => onDetail({ phantom: !detail.phantom })}
              className={cn(
                'ml-auto min-h-11 min-w-11 px-3 rounded-full bw-label-sm cursor-pointer inline-flex items-center gap-1.5',
                detail.phantom ? 'bg-black text-white' : 'border border-foreground/30',
              )}
            >
              {detail.phantom && <Check className="w-3.5 h-3.5" />}
              48V
            </button>
          </div>
          <label className="flex flex-col gap-1.5 min-w-0">
            <span className="bw-label-xs text-muted-foreground">{t('NOTES')}</span>
            <HintField hint={t('Inside the kick, boom low…')}>
            <input
              className={field}
              value={detail.notes}
              maxLength={NOTES_MAX}
              placeholder={t('Inside the kick, boom low…')}
              onChange={(e) => onDetail({ notes: e.target.value })}
            />
            </HintField>
          </label>
          <button type="button" onClick={onEdit} className="self-end bw-button-sm min-h-11 min-w-11 px-1 cursor-pointer">
            {t('DONE')}
          </button>
        </div>
      )}
    </li>
  );
};

/** "Tall", "Short", "Clip", "None" in the app language. */
export const standName = (st: MicStand, t: ReturnType<typeof useT>): string =>
  st === 'tall' ? t('Tall') : st === 'short' ? t('Short') : st === 'clip' ? t('Clip') : t('None', { context: 'stand' });
