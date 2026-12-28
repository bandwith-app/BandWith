import React, { useMemo, useState } from 'react';
import { PillField, Selector } from '@/app/components/bw/Form';
import { KeyValueRow } from '@/app/components/event/parts';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { cn } from '@/app/components/ui/utils';
import { ON_SITE, dressWords, gearWord, pickSets, totalMinutes, usualDressCodes, type ForBandValues } from '@/lib/forBand';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';

/**
 * "For the band": what who plays needs to know. The same fields in New gig and
 * in the editor on the gig's page, and the card that shows them there.
 */

export const PICKER_FIELD =
  'h-[52px] px-4 pb-0 gap-3 rounded-full bg-field border border-border text-foreground text-lg font-medium hover:border-foreground focus:border-2 focus:border-foreground';
export const AREA =
  'w-full rounded-[24px] bg-field border border-border p-4 bw-body-md text-foreground placeholder:text-muted-foreground/60 resize-none focus:outline-none focus:border-2 focus:border-foreground';

const Group: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div role="group" aria-label={label} className="flex flex-col gap-2">
    <span className="bw-label-sm text-muted-foreground">{label}</span>
    {children}
  </div>
);
const Chips: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="flex flex-wrap gap-2">{children}</div>;

export const ForBandFields: React.FC<{
  value: ForBandValues;
  onChange: (next: ForBandValues) => void;
  /** As it opened: a length saved before the sets stays the whole length when they are chosen. */
  saved?: ForBandValues;
  /** The band's gigs, for the dress codes it uses most. */
  gigs?: readonly { dressCode?: string; date?: string }[];
  /** On the gig's page: the guests are here too (New gig asks them with the kind of gig). */
  withGuests?: boolean;
  /** Minutes from start to end. */
  window?: number | null;
}> = ({ value: v, onChange, saved, gigs, withGuests, window: evening }) => {
  const t = useT();
  const set = (p: Partial<ForBandValues>) => onChange({ ...v, ...p });
  // The four stay put while the form is open.
  const [codes] = useState(() => usualDressCodes(gigs ?? []));
  const isCode = (word: string) => codes.some((d) => d.toLocaleLowerCase() === word.trim().toLocaleLowerCase());
  // Typed by hand: it stays in the field, also while it reads like one of the four.
  const [own, setOwn] = useState(() => !!v.dress.trim() && !isCode(v.dress));
  const total = totalMinutes(v);
  const counts = useMemo(() => [1, 2, 3, 4, ...((saved?.sets ?? 0) > 4 ? [saved!.sets] : [])], [saved]);
  const notesId = React.useId();
  return (
    <div className="flex flex-col gap-6">
      <Group label={t('Sets')}>
        <Chips>
          {counts.map((n) => (
            <Selector key={n} size="md" ariaLabel={n === 1 ? t('{count} set', { count: n }) : t('{count} sets', { count: n })} selected={v.sets === n} onClick={() => onChange(pickSets(v, v.sets === n ? 0 : n, saved))}>
              {String(n)}
            </Selector>
          ))}
        </Chips>
        <PillField
          label={v.sets > 1 ? t('Minutes for each set') : t('Minutes you play')}
          hideLabel
          type="number"
          inputMode="numeric"
          min={0}
          step={5}
          data-testid="set-minutes"
          value={v.minutes}
          placeholder={v.sets > 1 ? t('Length of each') : t('Length')}
          onChange={(e) => set({ minutes: e.target.value })}
          trailing={<span className="bw-label-sm text-muted-foreground">{v.sets > 1 ? t('min each') : t('min')}</span>}
          hint={
            total != null && evening != null && total > evening
              ? t('Longer than the time from start to end ({window}).', { window: durationLabel(evening, t) })
              : total != null && v.sets > 1
                ? t('{length} in all', { length: durationLabel(total, t) })
                : undefined
          }
        />
      </Group>
      <Group label={t('Dress code')}>
        <Chips>
          {codes.map((d) => {
            const on = !own && v.dress.trim().toLocaleLowerCase() === d.toLocaleLowerCase();
            return (
              <Selector key={d} size="md" selected={on} onClick={() => { setOwn(false); set({ dress: on ? '' : d }); }}>
                {dressWords(d, t)}
              </Selector>
            );
          })}
        </Chips>
        <PillField
          label={t('Dress code, in your words')}
          hideLabel
          value={own ? v.dress : ''}
          maxLength={100}
          placeholder={t('Or in your words')}
          onChange={(e) => { setOwn(e.target.value !== ''); set({ dress: e.target.value }); }}
        />
      </Group>
      <Group label={t('Meal')}>
        <Chips>
          {([['yes', t('Included', { context: 'meal' })], ['no', t('Not included', { context: 'meal' })]] as const).map(([k, word]) => (
            <Selector key={k} size="md" selected={v.meal === k} onClick={() => set({ meal: v.meal === k ? '' : k })}>{word}</Selector>
          ))}
        </Chips>
        {v.meal === 'yes' && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,128px),1fr))] gap-2">
            <TimePicker value={v.mealTime} allowEmpty emptyLabel={t('Time')} onChange={(x) => set({ mealTime: x })} textSize="text-lg" className={PICKER_FIELD} overline={t('Meal')} />
            <PillField label={t('Where')} hideLabel value={v.mealPlace} maxLength={100} placeholder={t('Where')} onChange={(e) => set({ mealPlace: e.target.value })} />
          </div>
        )}
      </Group>
      <PillField label={t('Parking and entrance')} value={v.arrival} maxLength={300} placeholder={t('e.g. Lot behind, side door')} onChange={(e) => set({ arrival: e.target.value })} />
      <Group label={t('Already there')}>
        <Chips>
          {ON_SITE.map(([k, word]) => (
            <Selector key={k} size="md" selected={v.onSite.includes(k)} onClick={() => set({ onSite: v.onSite.includes(k) ? v.onSite.filter((x) => x !== k) : [...v.onSite, k] })}>{gearWord(word, t)}</Selector>
          ))}
        </Chips>
        <PillField label={t('Something else already there')} hideLabel value={v.onSiteOther} maxLength={200} placeholder={t('Something else')} onChange={(e) => set({ onSiteOther: e.target.value })} />
      </Group>
      {withGuests && (
        <PillField label={t('Guests')} type="number" inputMode="numeric" min={0} value={v.guests} placeholder={t('Not set')} onChange={(e) => set({ guests: e.target.value })} />
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor={notesId} className="bw-label-sm text-muted-foreground">{t('Notes for the band')}</label>
        <textarea id={notesId} rows={3} value={v.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={t('Anything else they should know')} className={AREA} />
      </div>
    </div>
  );
};

/** A card of facts on the gig's page: a long one goes under its name, never cut. Extra attributes go on the card. */
export const FactsCard: React.FC<React.HTMLAttributes<HTMLDivElement> & {
  rows: { key: string; label: string; value: string; href?: string }[];
  /** Written under the rows. */
  text?: React.ReactNode;
  /** Said when there is nothing to show; without it the card is only drawn with something in it. */
  none?: string;
}> = ({ rows, text, none, className, ...rest }) => (
  <div {...rest} className={cn('bg-card rounded-[16px] p-4 flex flex-col gap-4 select-text', className)}>
    {rows.length === 0 && !text && <p className="bw-body-md text-muted-foreground">{none}</p>}
    {rows.map(({ key, label, value, href }) => {
      const shown = href ? <a href={href} className="underline underline-offset-2 inline-flex items-center min-h-11 -my-3 [overflow-wrap:anywhere]">{value}</a> : value;
      // Under its label when the two don't fit one line of a phone: a label is never cut.
      return value.length > 22 || label.length + value.length > 36 ? (
        <div key={key} className="flex flex-col gap-1">
          <span className="bw-body-md text-muted-foreground">{label}</span>
          <span className="bw-body-md [overflow-wrap:anywhere]">{shown}</span>
        </div>
      ) : (
        <KeyValueRow key={key} label={label} value={shown} muted />
      );
    })}
    {text && <p className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>}
  </div>
);
