/**
 * What an item of gear can say besides its name: the same fields when it is added (all of them
 * filled in already, under Details) and when it is changed. Dark on the sheet, light in the pane.
 */
import React, { useId, useState } from 'react';
import { Minus, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { IconButton } from '@/app/components/bw/Screen';
import { PillField } from '@/app/components/bw/Form';
import { CUSTOM_CATEGORY_MAX, INVENTORY_CATEGORIES, customCategories, sameCategory, type InventoryInput, type InventoryItem } from '@/lib/services/inventory';
import { useT } from '@/lib/i18n';
import { gearCategoryLabel, gearStatusLabel } from './KitParts';

export type SetGearField = <K extends keyof InventoryInput>(key: K, value: InventoryInput[K]) => void;

const STATUSES = ['available', 'in_use', 'maintenance', 'lost'] as const;
export const BUILT_IN_CATEGORIES: string[] = INVENTORY_CATEGORIES.filter((c) => c !== 'Other');

/** Choice chip on the dark sheet or the light pane (the shared Selector is built for light surfaces only). 44 px to tap. */
const Chip: React.FC<{ selected: boolean; onClick: () => void; children: React.ReactNode; light: boolean }> = ({ selected, onClick, children, light }) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    className={cn(
      "relative inline-flex items-center min-h-9 px-4 py-1.5 rounded-[20px] bw-label-sm text-left max-w-full after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
      'active:scale-[var(--press-scale,0.97)] transition-[transform,background-color]',
      light
        ? selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/50 text-foreground'
        : selected ? 'bg-sheet-foreground text-sheet' : 'border border-sheet-foreground/50 text-sheet-foreground',
    )}
  >
    <span className="min-w-0 inline-flex items-center [overflow-wrap:anywhere]">{children}</span>
  </button>
);

const legendClass = (light: boolean) => cn('bw-label-sm mb-2', light ? 'text-muted-foreground' : 'text-sheet-foreground/70');

export const GearStatusField: React.FC<{ light: boolean; value: string; onChange: (status: string) => void }> = ({ light, value, onChange }) => {
  const t = useT();
  const choices: readonly string[] = (STATUSES as readonly string[]).includes(value) ? STATUSES : [...STATUSES, value];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={legendClass(light)}>{t('Status')}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((s) => (
          <Chip light={light} key={s} selected={value === s} onClick={() => onChange(s)}>
            {gearStatusLabel(s)}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
};

export const GearFields: React.FC<{
  light: boolean;
  form: InventoryInput;
  set: SetGearField;
  /** The band's gear: its own categories are offered too. */
  items: InventoryItem[];
  canEdit: boolean;
  myId: string | null;
  /** The member an item already belongs to, when it is somebody else's. */
  otherOwner?: { id: string; name: string } | null;
  minQuantity: number;
  showPrivate: boolean;
  /** For a whole list: only what the items have in common (whose they are, where). */
  shared?: boolean;
}> = ({ light, form, set, items, canEdit, myId, otherOwner, minQuantity, showPrivate, shared }) => {
  const t = useT();
  const id = useId();
  const tone = light ? 'default' : 'sheet';
  const sub = light ? 'text-muted-foreground' : 'text-sheet-foreground/70';
  const categories = [...BUILT_IN_CATEGORIES, ...customCategories(items), 'Other'];
  // "Custom": the category is typed in a field instead of picked.
  const [custom, setCustom] = useState(false);
  return (
    <>
      {canEdit ? (
        <fieldset className="flex flex-col gap-2">
          <legend className={legendClass(light)}>{t('Belongs to')}</legend>
          <div className="flex flex-wrap gap-2">
            <Chip light={light} selected={!form.ownerId} onClick={() => set('ownerId', null)}>
              {t('The band')}
            </Chip>
            <Chip light={light} selected={!!myId && form.ownerId === myId} onClick={() => set('ownerId', myId)}>
              {t('Me (personal)')}
            </Chip>
            {/* A member's own gear, opened by an admin: it stays theirs unless changed here. */}
            {otherOwner && (
              <Chip light={light} selected={form.ownerId === otherOwner.id} onClick={() => set('ownerId', otherOwner.id)}>
                {otherOwner.name}
              </Chip>
            )}
          </div>
        </fieldset>
      ) : (
        <p className={cn('bw-body-sm', light ? 'text-muted-foreground' : 'text-sheet-foreground/80')}>{t('Personal gear: the band sees it, only you and the admins can change it.')}</p>
      )}

      {!shared && (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className={legendClass(light)}>{t('Category')}</legend>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <Chip
                  light={light}
                  key={c}
                  selected={!custom && sameCategory(form.category, c)}
                  onClick={() => {
                    setCustom(false);
                    set('category', c);
                  }}
                >
                  {gearCategoryLabel(c)}
                </Chip>
              ))}
              <Chip
                light={light}
                selected={custom}
                onClick={() => {
                  setCustom(true);
                  set('category', '');
                }}
              >
                <Plus className="w-4 h-4 -ml-1 mr-1 shrink-0" />
                {t('Custom', { context: 'category' })}
              </Chip>
            </div>
            {custom && (
              <div className="mt-2">
                <PillField
                  tone={tone}
                  label={t('Category name')}
                  placeholder={t('e.g. Keys, In-ear monitors')}
                  maxLength={CUSTOM_CATEGORY_MAX}
                  autoFocus
                  value={form.category}
                  onChange={(e) => set('category', e.target.value)}
                />
              </div>
            )}
          </fieldset>

          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-qty`} className={cn('bw-label-sm', sub)}>
              {t('Quantity')}
            </label>
            <div className="flex items-center gap-3">
              <IconButton
                label={t('Decrease quantity')}
                variant={light ? 'outline' : 'sheet'}
                icon={<Minus />}
                onClick={() => set('quantity', Math.max(minQuantity, form.quantity - 1))}
                disabled={form.quantity <= minQuantity}
              />
              <input
                id={`${id}-qty`}
                type="number"
                min={minQuantity}
                inputMode="numeric"
                value={form.quantity}
                onChange={(e) => set('quantity', Math.max(minQuantity, parseInt(e.target.value) || minQuantity))}
                className={cn(
                  'w-20 h-[52px] px-1 rounded-full text-center bw-num outline-none focus:border-2',
                  light ? 'bg-card border border-border text-foreground focus:border-foreground' : 'bg-white/10 border border-white/20 text-sheet-foreground focus:border-white',
                  '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
                )}
              />
              <IconButton label={t('Increase quantity')} variant={light ? 'outline' : 'sheet'} icon={<Plus />} onClick={() => set('quantity', form.quantity + 1)} />
            </div>
          </div>
        </>
      )}

      <PillField
        tone={tone}
        label={t('Location / who has it')}
        placeholder={t("Rehearsal room, Alex's van…")}
        value={form.location}
        onChange={(e) => set('location', e.target.value)}
      />

      {!shared && showPrivate && (
        <>
          <PillField tone={tone} label={t('Serial number')} placeholder={t('Optional')} value={form.serialNumber} onChange={(e) => set('serialNumber', e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <PillField tone={tone} label={t('Purchase date')} type="date" value={form.purchaseDate} onChange={(e) => set('purchaseDate', e.target.value)} />
            <PillField tone={tone} label={t('Purchase price')} inputMode="decimal" placeholder="0.00" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} />
          </div>
        </>
      )}

      {!shared && (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-notes`} className={cn('bw-label-sm', sub)}>
            {t('Notes')}
          </label>
          <textarea
            id={`${id}-notes`}
            rows={3}
            placeholder={t('Condition, spare parts, who to ask…')}
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            className={cn(
              'w-full px-4 py-3.5 rounded-[24px] text-[18px] font-medium outline-none focus:border-2 resize-none',
              light
                ? 'bg-card border border-border text-foreground placeholder:text-muted-foreground focus:border-foreground'
                : 'bg-white/10 border border-white/20 text-white placeholder:text-white/40 focus:border-white',
            )}
          />
        </div>
      )}
    </>
  );
};
