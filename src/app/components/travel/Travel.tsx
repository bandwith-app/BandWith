import React, { useState } from 'react';
import { BwSheet, PillButton } from '@/app/components/bw';
import { Navigation } from '@/app/components/icons';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import type { VenuePlace } from '@/lib/services/location';
import { setTravelStart, useTravel, useTravelStart, type TravelStart } from '@/lib/travel';

const FIELD =
  'w-full h-[52px] px-4 rounded-full bg-field border border-border text-foreground text-base font-medium placeholder:text-muted-foreground/60 focus:outline-none focus:border-2 focus:border-foreground';

/** Where you start from: the same form in the sheet and in Settings. */
export const TravelStartForm: React.FC<{ onDone?: () => void }> = ({ onDone }) => {
  const t = useT();
  const { start } = useTravelStart();
  const id = React.useId();
  const [text, setText] = useState(start?.label ?? '');
  const [picked, setPicked] = useState<TravelStart | null>(null);
  const label = text.trim();
  const save = (next: TravelStart | null) => {
    setTravelStart(next);
    if (!next) setText('');
    onDone?.();
  };
  const pick = (p: VenuePlace) => {
    const words = p.fullAddress || [p.name, p.address, p.city].filter((x, i, all) => x && all.indexOf(x) === i).join(', ');
    setText(words);
    setPicked({ label: words, ...(typeof p.latitude === 'number' && typeof p.longitude === 'number' ? { lat: p.latitude, lng: p.longitude } : {}) });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="bw-label-sm text-muted-foreground">{t('Address')}</label>
        <VenueAutocomplete
          inputId={id}
          ownAddress
          value={text}
          heading={t('Addresses')}
          placeholder={t('Your street and city')}
          className={FIELD}
          onChange={(v) => {
            setText(v);
            setPicked(null);
          }}
          onSelect={pick}
        />
      </div>
      <p className="bw-body-sm text-muted-foreground">{t('Saved on this device only: your band never sees it. To work out the route it goes to Google or OpenStreetMap. The time is by car, without traffic.')}</p>
      <div className="flex flex-col gap-2">
        <PillButton onClick={() => save(picked && picked.label === text ? picked : { label })} disabled={label.length < 3 || label === start?.label}>
          {t('Save')}
        </PillButton>
        {start && (
          <PillButton variant="outline" onClick={() => save(null)}>
            {t('Remove')}
          </PillButton>
        )}
      </div>
    </div>
  );
};

export const TravelStartSheet: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const t = useT();
  return (
    <BwSheet open={open} onClose={onClose} title={t('Where you start from')} tone="light">
      {open && <TravelStartForm onDone={onClose} />}
    </BwSheet>
  );
};

/**
 * Beside "Are you in?": how long it takes to get there, or the way to know it.
 * A tap says, or changes, where you start from. Nothing where the place isn't known.
 */
export const TravelLine: React.FC<{ to: string; className?: string; /** The facts are in the row already: only the question, while there is no start. */ askOnly?: boolean }> = ({ to, className, askOnly }) => {
  const t = useT();
  const { start, signedIn } = useTravelStart();
  const words = useTravel(to);
  const [open, setOpen] = useState(false);
  const shown = !!to && signedIn && (start ? !!words && !askOnly : true);
  return (
    // The row it is in opens the gig with a tap: this one is its own.
    <div className="contents" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {shown && (
        <button
          type="button"
          data-testid="travel-line"
          onClick={() => setOpen(true)}
          aria-label={start ? `${words}. ${t('Change where you start from')}` : undefined}
          className={cn('self-start min-h-11 max-w-full inline-flex items-center gap-1.5 text-left bw-body-sm rounded-[12px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground', className)}
        >
          <Navigation className="w-4 h-4 shrink-0" aria-hidden />
          <span className={cn('min-w-0 [overflow-wrap:anywhere]', !start && 'underline underline-offset-2')}>{start ? words : t('How far is it?')}</span>
        </button>
      )}
      <TravelStartSheet open={open} onClose={() => setOpen(false)} />
    </div>
  );
};
