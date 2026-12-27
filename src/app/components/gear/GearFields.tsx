/**
 * What an item of gear can say besides its name: the same fields when it is added (all of them
 * filled in already, under Details) and when it is changed.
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

/** Choice chip. 44 px to tap. */
const Chip: React.FC<{ selected: boolean; onClick: () => void; children: React.ReactNode }> = ({ selected, onClick, children }) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    className={cn(
      "relative inline-flex items-center min-h-9 px-4 py-1.5 rounded-[20px] bw-label-sm text-left max-w-full after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
      'active:scale-[var(--press-scale,0.97)] transition-[transform,background-color]',
      selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/50 text-foreground',
    )}
  >
    <span className="min-w-0 inline-flex items-center [overflow-wrap:anywhere]">{children}</span>
  </button>
);

const LEGEND = 'bw-label-sm mb-2 text-muted-foreground';

export const GearStatusField: React.FC<{ value: string; onChange: (status: string) => void }> = ({ value, onChange }) => {
  const t = useT();
  const choices: readonly string[] = (STATUSES as readonly string[]).includes(value) ? STATUSES : [...STATUSES, value];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={LEGEND}>{t('Status')}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((s) => (
          <Chip key={s} selected={value === s} onClick={() => onChange(s)}>
            {gearStatusLabel(s)}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
};

export const GearFields: React.FC<{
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
}> = ({ form, set, items, canEdit, myId, otherOwner, minQuantity, showPrivate, shared }) => {
  const t = useT();
  const id = useId();
  const categories = [...BUILT_IN_CATEGORIES, ...customCategories(items), 'Other'];
  // "Custom": the category is typed in a field instead of picked. Drawn again (a foldable closed, a tablet turned),
  // what was typed there is no chip of the list: its field is there again, and doesn't take the keyboard by itself.
  const [typedBefore] = useState(() => !categories.some((c) => sameCategory(form.category, c)));
  const [custom, setCustom] = useState(typedBefore);
  return (
    <>
      {canEdit ? (
        <fieldset className="flex flex-col gap-2">
          <legend className={LEGEND}>{t('Belongs to')}</legend>
          <div className="flex flex-wrap gap-2">
            <Chip selected={!form.ownerId} onClick={() => set('ownerId', null)}>
              {t('The band')}
            </Chip>
            <Chip selected={!!myId && form.ownerId === myId} onClick={() => set('ownerId', myId)}>
              {t('Me (personal)')}
            </Chip>
            {/* A member's own gear, opened by an admin: it stays theirs unless changed here. */}
            {otherOwner && (
              <Chip selected={form.ownerId === otherOwner.id} onClick={() => set('ownerId', otherOwner.id)}>
                {otherOwner.name}
              </Chip>
            )}
          </div>
        </fieldset>
      ) : (
        <p className="bw-body-sm text-muted-foreground">{t('Personal gear: the band sees it, only you and the admins can change it.')}</p>
      )}

      {!shared && (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className={LEGEND}>{t('Category')}</legend>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <Chip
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
                  label={t('Category name')}
                  placeholder={t('e.g. Keys, In-ear monitors')}
                  maxLength={CUSTOM_CATEGORY_MAX}
                  autoFocus={!typedBefore}
                  value={form.category}
                  onChange={(e) => set('category', e.target.value)}
                />
              </div>
            )}
          </fieldset>

          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-qty`} className="bw-label-sm text-muted-foreground">
              {t('Quantity')}
            </label>
            <div className="flex items-center gap-3">
              <IconButton
                label={t('Decrease quantity')}
                variant="outline"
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
                  'w-20 h-[52px] px-1 rounded-full text-center bw-num outline-none focus:border-2 bg-card border border-border text-foreground focus:border-foreground',
                  '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
                )}
              />
              <IconButton label={t('Increase quantity')} variant="outline" icon={<Plus />} onClick={() => set('quantity', form.quantity + 1)} />
            </div>
          </div>
        </>
      )}

      <PillField
        label={t('Location / who has it')}
        placeholder={t('Alex’s van')}
        value={form.location}
        onChange={(e) => set('location', e.target.value)}
      />

      {!shared && showPrivate && (
        <>
          <PillField label={t('Serial number')} placeholder={t('Optional')} value={form.serialNumber} onChange={(e) => set('serialNumber', e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <PillField label={t('Purchase date')} type="date" value={form.purchaseDate} onChange={(e) => set('purchaseDate', e.target.value)} />
            <PillField label={t('Purchase price')} inputMode="decimal" placeholder="0.00" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} />
          </div>
        </>
      )}

      {!shared && (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-notes`} className="bw-label-sm text-muted-foreground">
            {t('Notes')}
          </label>
          <textarea
            id={`${id}-notes`}
            rows={3}
            placeholder={t('Condition, spare parts, who to ask…')}
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            className="w-full px-4 py-3.5 rounded-[24px] text-[18px] font-medium outline-none focus:border-2 resize-none bg-card border border-border text-foreground placeholder:text-muted-foreground focus:border-foreground"
          />
        </div>
      )}
    </>
  );
};
