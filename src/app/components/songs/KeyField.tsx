import React from 'react';
import { ChevronDown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { parseKey } from '@/lib/transpose';

/*
 * A song's key, picked from the 24 keys a band plays in (UX review 12-15):
 * the onboarding offered C to B with no flats or sharps (no Bb, Eb, F#…), and
 * the song form took free text ("C maj", "b flat"), so keys came in every
 * spelling. One picker for both, with the spellings bands use on charts.
 */

/** Major keys by pitch class, as written on charts (flats except F#). */
const MAJORS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
/** Minor keys by pitch class (C#m, F#m and G#m are the usual names). */
const MINORS = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'] as const;

/** Every key the picker offers, majors first. */
export const SONG_KEYS: readonly string[] = [...MAJORS, ...MINORS];

/**
 * The picker's own spelling of a stored key ("C maj" → "C", "A min" → "Am",
 * "D#" → "Eb"), or null when it isn't a plain major or minor key ("C7", "Dorian").
 */
export function canonicalKey(value: string | null | undefined): string | null {
  const k = parseKey(value);
  if (!k) return null;
  const rest = k.rest.trim().toLowerCase();
  if (!/^(|m|-|min|minor|maj|major)$/.test(rest)) return null;
  return k.minor ? MINORS[k.pc] : MAJORS[k.pc];
}

export interface KeyFieldProps {
  label: string;
  value: string;
  onChange: (key: string) => void;
  id?: string;
  className?: string;
  /** The onboarding sheet: the select on its dark surface. */
  tone?: 'default' | 'sheet';
}

/** Label in micro caps above a 52pt pill select (the PillField look). */
export const KeyField: React.FC<KeyFieldProps> = ({ label, value, onChange, id, className, tone = 'default' }) => {
  const t = useT();
  const autoId = React.useId();
  const fieldId = id ?? autoId;
  const canonical = canonicalKey(value);
  // A key saved in another spelling than the list ("C7", "Dorian") stays as it is.
  const custom = value.trim() && !canonical ? value.trim() : null;
  const shown = canonical ?? custom ?? '';
  const sheet = tone === 'sheet';
  const name = (k: string) => (k.endsWith('m') ? t('{note} minor', { note: k.slice(0, -1) }) : t('{note} major', { note: k }));
  return (
    <div className={cn('flex flex-col gap-2 w-full', className)}>
      <label htmlFor={fieldId} className={cn('bw-label-sm', sheet ? 'text-white/70' : 'text-muted-foreground')}>
        {label}
      </label>
      <div className="relative">
        <select
          id={fieldId}
          value={shown}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            'w-full h-[52px] pl-4 pr-10 rounded-full border text-[18px] font-medium outline-none appearance-none',
            sheet
              ? 'bg-white/10 border-white/20 text-white focus:border-2 focus:border-white'
              : 'bg-field border-border text-foreground focus:border-2 focus:border-foreground',
          )}
        >
          <option value="">{t('Select key')}</option>
          {custom && <option value={custom}>{custom}</option>}
          <optgroup label={t('Major')}>
            {MAJORS.map((k) => (
              <option key={k} value={k}>
                {name(k)}
              </option>
            ))}
          </optgroup>
          <optgroup label={t('Minor')}>
            {MINORS.map((k) => (
              <option key={k} value={k}>
                {name(k)}
              </option>
            ))}
          </optgroup>
        </select>
        <ChevronDown
          className={cn('pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5', sheet ? 'text-white/70' : 'text-muted-foreground')}
          aria-hidden
        />
      </div>
    </div>
  );
};
