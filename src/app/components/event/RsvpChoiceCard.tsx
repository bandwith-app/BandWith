import React, { useState } from 'react';
import { AboveButton } from '@/app/components/bw/AboveButton';
import { Check } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import type { RsvpStatus } from '@/app/components/notifications/EventRSVPSheet';
import { everyDateLine, oneDateLine } from '@/lib/everyDate';
import { useT } from '@/lib/i18n';
import { UserError } from '@/lib/userError';

export type RsvpAnswer = 'pending' | 'accepted' | 'maybe' | 'declined';

const toStatus: Record<RsvpAnswer, RsvpStatus | null> = {
  pending: null,
  accepted: 'confirmed',
  maybe: 'maybe',
  declined: 'declined',
};

/**
 * Rehearsal RSVP card (Figma 22:895): always shown to invited members, the
 * current answer selected, "I'm in" / "I can't" (the words of Home and the inbox). Once answered it shrinks to one
 * line ("I'm in ✓" + Change) so the event details move up. Maybe is no longer
 * offered: an older "maybe" answer shows as such and asks for a firm one.
 */
export const RsvpChoiceCard: React.FC<{
  title: string;
  current: RsvpAnswer;
  /** Resolves when saved; throws to keep the card as it was. */
  onChoose: (status: RsvpStatus) => Promise<void>;
  caption?: string;
  /**
   * `bar`: the unanswered state as a compact block for the event's fixed
   * answer bar (title on one line, no overline); the bar draws the surface.
   */
  variant?: 'card' | 'bar';
  /** The answer is still waiting on this phone: said so, never as a saved pill. */
  sending?: string | null;
  /** Opened by a "Change" somewhere else: the two answers at once, and this when one is saved. */
  onDone?: () => void;
  /** A repeating rehearsal: one answer for all its dates, said before it and after. */
  repeats?: boolean;
  /** This date is one I can't make, in for the others; and the way back. */
  nightOut?: { text: string; onIn?: () => void };
}> = ({ title, current, onChoose, caption, variant = 'card', sending, onDone, repeats, nightOut }) => {
  const t = useT();
  const [busy, setBusy] = useState<RsvpStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(!!onDone);
  const selected = toStatus[current];

  const choose = async (status: RsvpStatus) => {
    if (busy || status === selected) return;
    setBusy(status);
    setError(null);
    try {
      await onChoose(status);
      setEditing(false);
      onDone?.();
    } catch (e: any) {
      // Only words written for people (188, 316): anything else is the server's own.
      setError(e instanceof UserError ? e.message : t('Could not save your answer. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const options: { value: RsvpStatus; label: string }[] = [
    { value: 'confirmed', label: t("I'm in") },
    { value: 'declined', label: t("I can't") },
  ];

  const answered = options.find((o) => o.value === selected);
  if (nightOut) {
    return (
      <section className="bg-card rounded-[16px] pl-5 pr-3 py-3 flex flex-col gap-1" aria-label={t('Your RSVP')}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="bw-label-sm min-w-0">{t('Your answer')}</span>
          <span data-testid="rsvp-answer" className={sending ? 'bw-body-sm min-w-0' : 'bw-body-md font-semibold min-w-0'}>{sending ?? nightOut.text}</span>
          <span className="flex-1" />
          <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" onClick={nightOut.onIn}>{t('I can make it')}</PillButton>
        </div>
        <p className="bw-body-sm pr-2">{t('Only this date: you’re in for the others.')}</p>
      </section>
    );
  }
  if (answered && !editing && !busy && !error) {
    return (
      <section
        className="bg-card rounded-[16px] pl-5 pr-3 py-3 flex flex-col gap-1"
        aria-label={t('Your RSVP')}
      >
        <div className="flex items-center gap-3">
        <span className="bw-label-sm min-w-0">{t('Your answer')}</span>
        {sending ? (
          <span className="bw-body-sm min-w-0">{sending}</span>
        ) : (
          // Said, not a pill: only Change is a button here.
          <span data-testid="rsvp-answer" className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap bw-body-md font-semibold">
            {answered.value === 'confirmed' && <Check className="w-4 h-4" aria-hidden />}
            {answered.value === 'confirmed' ? t("I'm in") : t("I can't")}
          </span>
        )}
        <span className="flex-1" />
        <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" onClick={() => setEditing(true)}>
          {t('Change')}
        </PillButton>
        </div>
        {repeats && <p className="bw-body-sm pr-2">{answered.value === 'declined' ? everyDateLine() : oneDateLine()}</p>}
      </section>
    );
  }

  const bar = variant === 'bar';
  const Words = bar ? AboveButton : React.Fragment;
  return (
    <section
      className={bar ? 'flex flex-col gap-2.5' : 'bg-card rounded-[16px] p-5 flex flex-col gap-4'}
      aria-label={bar ? t('Your RSVP') : undefined}
    >
      {!bar && <span className="bw-label-sm">{t('Your RSVP')}</span>}
      <Words>
      <h2 className={bar ? 'bw-label-md' : 'bw-h1'}>{title}</h2>
      {selected === 'maybe' && (
        <p className="bw-body-sm text-muted-foreground">{t('Your answer was Maybe. Can you say yes or no now?')}</p>
      )}
      {repeats && <p className="bw-body-sm">{oneDateLine()}</p>}
      </Words>
      <div role="radiogroup" aria-label={t('Your RSVP')} className="grid grid-cols-2 gap-2">
        {options.map((o) => {
          const on = selected === o.value;
          return (
            <PillButton
              key={o.value}
              role="radio"
              aria-checked={on}
              // Not answered yet: the two buttons of Home, the inbox and a gig's page.
              variant={on || (!answered && o.value === 'confirmed') ? 'primary' : bar && !answered ? 'white' : 'outline'}
              size="md"
              className="px-2"
              onClick={() => choose(o.value)}
              loading={busy === o.value}
              disabled={!!busy && busy !== o.value}
              icon={on ? <Check className="w-4 h-4" /> : undefined}
            >
              {o.label}
            </PillButton>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="bw-body-sm text-destructive">
          {error}
        </p>
      )}
      {caption && <Words><p className="bw-body-sm text-muted-foreground">{caption}</p></Words>}
    </section>
  );
};
