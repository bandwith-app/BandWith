import React from 'react';
import { ChevronDown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { parseKey } from '@/lib/transpose';
import { SONG_KEY_ROOTS, writtenKey } from '@/lib/songFields';

/*
 * A song's key (UX review 12-15, then the song editor redesign): the one
 * picker of the song info sheet, the quick add, the onboarding and a member's
 * suggested change. The 12 roots × major / minor, the black keys in both
 * spellings ("A#" and "Bb"), shown as written: a band that writes A# keeps
 * A#. A key stored another way ("C maj") shows as its entry; a key the list
 * doesn't have ("C7", "Dorian") stays as it is.
 *
 * canonicalKey and SONG_KEYS give one spelling per key (charts' usual
 * names), for imports that bring keys in every spelling.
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
  hideLabel?: boolean;
  /** The onboarding sheet: the select on its dark surface. */
  tone?: 'default' | 'sheet';
}

export const KeyField: React.FC<KeyFieldProps> = ({ label, value, onChange, id, className, hideLabel, tone = 'default' }) => {
  const t = useT();
  const autoId = React.useId();
  const fieldId = id ?? autoId;
  const written = writtenKey(value);
  const custom = value.trim() && !written ? value.trim() : null;
  const shown = written ?? custom ?? '';
  const sheet = tone === 'sheet';
  return (
    <div className={cn('flex flex-col gap-2 w-full min-w-0', className)}>
      <label htmlFor={fieldId} className={cn('bw-label-sm', sheet ? 'text-white/70' : 'text-muted-foreground', hideLabel && 'sr-only')}>
        {label}
      </label>
      <div className="relative">
        <select
          id={fieldId}
          value={shown}
          onChange={(e) => onChange(e.target.value)}
          data-key-picker
          className={cn(
            // normal-case: "Bb" and "Dm" never read as "BB" and "DM".
            'w-full h-[52px] pl-4 pr-9 rounded-full border text-[18px] font-medium outline-none appearance-none normal-case',
            sheet
              ? 'bg-white/10 border-white/20 text-white focus:border-2 focus:border-white'
              : 'bg-field border-border text-foreground focus:border-2 focus:border-foreground',
            !shown && (sheet ? 'text-white/40' : 'text-muted-foreground'),
          )}
        >
          {/* The label above already says "Key": saying it again was cut on a small phone ("Tonalité"). */}
          <option value="">{hideLabel ? t('Key') : '–'}</option>
          {custom && <option value={custom}>{custom}</option>}
          <optgroup label={t('Major')}>
            {SONG_KEY_ROOTS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </optgroup>
          <optgroup label={t('Minor')}>
            {SONG_KEY_ROOTS.map((k) => (
              <option key={`${k}m`} value={`${k}m`}>
                {`${k}m`}
              </option>
            ))}
          </optgroup>
        </select>
        <ChevronDown
          className={cn('pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5', sheet ? 'text-white/70' : 'text-muted-foreground')}
          aria-hidden
        />
      </div>
    </div>
  );
};
