/**
 * A band being made, the same on first arrival ("Your band") and later ("New band"): its name and what
 * you play in it, with the photo and the currency folded under them. The city and the bio are in the
 * band's own page, once it exists.
 */
import React, { useRef, useState } from 'react';
import { Camera, ChevronDown, InstrumentIcon, X } from '@/app/components/icons';
import { INSTRUMENTS } from '@/lib/instrumentChoices';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { CurrencyPicker } from '@/app/components/bw/CurrencyPicker';
import { cn } from '@/app/components/ui/utils';
import { placeCurrency, type CurrencyCode } from '@/lib/currency';
import { brandingImageError } from '@/lib/brandingImageError';
import { resizeImageToDataUrl } from '@/lib/imageResize';
import { useT } from '@/lib/i18n';

export type BandFormGap = 'band' | 'instrument' | null;

/** "Guitar, Banjo" as the form holds it: its own ids, and other instruments as they were written. */
export const playsOf = (instrument: string | null | undefined): string[] =>
  (instrument ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => INSTRUMENTS.find((i) => i.id !== 'other' && [i.id, i.label.toLowerCase()].includes(x.toLowerCase()))?.id ?? x);

export function useBandForm(from: { name?: string; photo?: string; currency?: CurrencyCode; plays?: string[] } = {}) {
  const [first] = useState(from);
  const [name, setName] = useState(from.name ?? '');
  const [photo, setPhoto] = useState(from.photo ?? '');
  const [currency, setCurrency] = useState<CurrencyCode>(() => from.currency ?? placeCurrency());
  const [plays, setPlays] = useState<string[]>(from.plays ?? []);
  /** What is typed after "Other…"; null while it is closed. */
  const [other, setOther] = useState<string | null>(null);
  const [missing, setMissing] = useState<BandFormGap>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const playsRef = useRef<HTMLDivElement>(null);
  /** What was typed after "Other…" counts, with or without Add. */
  const allPlays = () => {
    const typed = other?.trim();
    return typed && !plays.includes(typed) ? [...plays, typed] : plays;
  };
  return {
    name, setName, photo, setPhoto, currency, setCurrency, plays, setPlays, other, setOther, missing, setMissing, nameRef, playsRef, allPlays,
    /** Something of it was changed by hand. */
    dirty: name.trim() !== (first.name ?? '').trim() || photo !== (first.photo ?? '') || !!other?.trim() || plays.join() !== (first.plays ?? []).join(),
    /** What is still missing. */
    gap: (): BandFormGap => (name.trim().length < 2 ? 'band' : !allPlays().length ? 'instrument' : null),
    /** The button always answers: it says what is missing and takes you there. */
    show: (gap: BandFormGap) => {
      setMissing(gap);
      if (gap === 'band') nameRef.current?.focus();
      else if (gap === 'instrument') playsRef.current?.querySelector('button')?.focus();
    },
  };
}

export type BandFormState = ReturnType<typeof useBandForm>;

/** "What do you play?". */
export const BandFormPlays: React.FC<{ form: BandFormState }> = ({ form }) => {
  const t = useT();
  const ids = React.useId();
  const { plays, setPlays, other, setOther, missing, setMissing } = form;

  const labels: Record<string, string> = {
    guitar: t('Guitar'),
    bass: t('Bass'),
    drums: t('Drums'),
    vocals: t('Vocals'),
    keys: t('Keys'),
    saxophone: t('Saxophone'),
    trumpet: t('Trumpet'),
    violin: t('Violin'),
  };
  const toggle = (id: string) => {
    if (missing === 'instrument') setMissing(null);
    setPlays((all) => (all.includes(id) ? all.filter((i) => i !== id) : [...all, id]));
  };
  const addOther = () => {
    setPlays(form.allPlays());
    setOther(null);
  };
  return (
    <div className="flex flex-col gap-3">
      <p id={`${ids}-play`} className="bw-label-sm text-muted-foreground">
        {t('What do you play?')}
      </p>
      <div ref={form.playsRef} role="group" aria-labelledby={`${ids}-play`} className="flex flex-wrap gap-2">
        {INSTRUMENTS.map((i) => (
          <Selector
            key={i.id}
            size="md"
            selected={i.id === 'other' ? other !== null : plays.includes(i.id)}
            icon={plays.includes(i.id) ? undefined : <InstrumentIcon instrumentId={i.id} className="w-4 h-4" aria-hidden />}
            onClick={() => (i.id === 'other' ? setOther((o) => (o === null ? '' : null)) : toggle(i.id))}
          >
            {i.id === 'other' ? t('Other…') : labels[i.id] ?? i.label}
          </Selector>
        ))}
        {plays
          .filter((p) => !INSTRUMENTS.some((i) => i.id === p))
          .map((p) => (
            <Selector key={p} size="md" action ariaLabel={t('Remove {name}', { name: p })} icon={<X className="w-3.5 h-3.5" />} onClick={() => toggle(p)}>
              {p}
            </Selector>
          ))}
      </div>
      {other !== null && (
        <div className="flex items-end gap-2">
          <PillField
            label={t('Other instrument')}
            hideLabel
            type="text"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            placeholder={t('Enter instrument…')}
            className="flex-1 min-w-0"
            autoFocus
            enterKeyHint="done"
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              addOther();
            }}
          />
          <PillButton variant="dark" size="md" fullWidth={false} className="h-[52px]" onClick={addOther} disabled={!other.trim()}>
            {t('Add')}
          </PillButton>
        </div>
      )}
      {missing === 'instrument' && (
        <p role="alert" className="text-destructive text-[14px] leading-[1.4]">
          {t('Pick at least one, so your band knows who plays what.')}
        </p>
      )}
    </div>
  );
};

/** `children`: what only one of the two asks, after the band's name. `after`: what comes before the folded part.
 *  `playsApart`: the page has BandFormPlays elsewhere. */
export const BandFormFields: React.FC<{ form: BandFormState; busy?: boolean; playsApart?: boolean; children?: React.ReactNode; after?: React.ReactNode }> = ({ form, busy, playsApart, children, after }) => {
  const t = useT();
  const ids = React.useId();
  const [more, setMore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { name, setName, photo, setPhoto, currency, setCurrency, missing, setMissing } = form;

  const [photoError, setPhotoError] = useState<string | null>(null);
  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setPhotoError(null);
    try {
      setPhoto(await resizeImageToDataUrl(file, 256));
    } catch (err) {
      // What was there stays.
      setPhotoError(brandingImageError(err, t('This picture can’t be opened. Choose a JPG or PNG.')));
    }
  };

  return (
    <>
      <PillField
        ref={form.nameRef}
        label={t('Band name')}
        type="text"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          if (missing === 'band') setMissing(null);
        }}
        placeholder={t('The name on the poster')}
        maxLength={50}
        autoCapitalize="words"
        enterKeyHint="done"
        error={missing === 'band' ? t('Give your band a name: at least 2 characters.') : null}
      />

      {children}

      {!playsApart && <BandFormPlays form={form} />}

      {after}

      <div className="flex flex-col gap-4">
        <button
          type="button"
          aria-expanded={more}
          aria-controls={`${ids}-more`}
          onClick={() => setMore((m) => !m)}
          className="self-start min-h-11 inline-flex items-center gap-2 bw-label-sm text-foreground rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('Photo and currency')} · {currency}
          <ChevronDown className={cn('w-4 h-4 transition-transform', more && 'rotate-180')} aria-hidden />
        </button>
        {more && (
          <div id={`${ids}-more`} className="flex flex-col gap-5">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label={photo ? t('Change band avatar') : t('Add band avatar photo')}
                className="w-20 h-20 shrink-0 rounded-[24px] border-[1.5px] border-dashed border-foreground text-foreground flex items-center justify-center overflow-hidden active:scale-[var(--press-scale,0.97)] transition-transform"
              >
                {photo ? <img src={photo} alt={t('Band avatar')} className="w-full h-full object-cover" /> : <Camera className="w-6 h-6" />}
              </button>
              {photoError ? (
                <p role="alert" className="bw-body-sm max-w-[220px]">{photoError}</p>
              ) : (
                <p className="bw-body-sm text-muted-foreground max-w-[220px]">{t('The band’s photo or logo. You can add it later too.')}</p>
              )}
              <input ref={fileRef} type="file" accept="image/*" onChange={(e) => void pickPhoto(e)} className="hidden" />
            </div>
            <CurrencyPicker value={currency} onChange={setCurrency} disabled={busy} />
          </div>
        )}
      </div>
    </>
  );
};
