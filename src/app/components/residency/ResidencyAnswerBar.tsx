/**
 * A member's answer to a residency invite (250), once for every night: "I'm in
 * for all nights", or tick the nights they can't make. Those nights become
 * "can't make it" on the gig, which shows admins "Find a deputy" as for any gig.
 */
import React, { useState } from 'react';
import { Check } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { BwSheet } from '@/app/components/bw/Screen';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { dateName, useT } from '@/lib/i18n';
import { todayLocal } from '@/lib/dates';
import { bandToday, residencyErrorText } from '@/lib/residency';
import { answerResidency, loadResidency, type ResidencyNightRow } from '@/lib/services/residency';

export interface ResidencyAnswerBarProps {
  seriesId: string;
  currentUserId?: string | null;
  onAnswered: (r: { in: number; out: number; cant: string[] }) => void;
  /** Overrides today (tests). */
  today?: string;
}

const day = (s: string) => new Date(`${s}T00:00:00`);

export const ResidencyAnswerBar: React.FC<ResidencyAnswerBarProps> = ({ seriesId, currentUserId, onAnswered, today: todayProp }) => {
  const t = useT();
  const today = todayProp ?? todayLocal();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [nights, setNights] = useState<ResidencyNightRow[] | null>(null);
  const [cant, setCant] = useState<Set<string>>(() => new Set());

  const send = async (ids: string[]) => {
    setBusy(true);
    setError(null);
    const r = await answerResidency(seriesId, ids, today);
    setBusy(false);
    if (r.error || !r.data) return setError(residencyErrorText(r.error?.message));
    setPicking(false);
    onAnswered({ in: r.data.in, out: r.data.out, cant: ids });
  };

  const openPicker = async () => {
    setPicking(true);
    if (nights) return;
    const r = await loadResidency(seriesId, { admin: false, userId: currentUserId });
    if (r.error || !r.data) return setError(residencyErrorText(r.error?.message));
    // Codex round 6 (#701): from the band's today, as the server answers (263).
    const from = todayProp ?? bandToday(r.data.time_zone);
    const mine = r.data.nights.filter(
      (n) => n.date >= from && !['cancelled', 'canceled'].includes(String(n.status || '').toLowerCase()) && n.lineup.some((l) => l.user_id === currentUserId),
    );
    setNights(mine);
  };

  const toggle = (id: string) =>
    setCant((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="flex flex-col gap-2.5" data-testid="residency-answer">
      <h2 className="bw-label-md">{t('Are you in for the residency?')}</h2>
      <p className="bw-body-sm opacity-80">{t('Answer once for every night. You can still change a single night later.')}</p>
      <div className="grid grid-cols-2 gap-2">
        <PillButton variant="primary" size="md" onClick={() => send([])} disabled={busy}>
          <Check className="w-4 h-4" />
          {t("I'm in for all nights")}
        </PillButton>
        <PillButton variant="white" size="md" onClick={openPicker} disabled={busy}>
          {t("Some nights I can't")}
        </PillButton>
      </div>
      {error && !picking && (
        <p role="alert" className="bw-body-sm text-destructive">
          {error}
        </p>
      )}
      {picking && (
        <BwSheet open onClose={() => setPicking(false)} title={t("Which nights can't you make?")} tone="light">
          <div className="flex flex-col gap-4">
            <p className="bw-body-md text-muted-foreground">{t('Tick them: the band finds a sub for those. You play all the others.')}</p>
            {nights === null && !error ? (
              <p className="bw-body-md text-muted-foreground">{t('Loading…')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {(nights ?? []).map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => toggle(n.id)} className="w-full min-h-[52px] flex items-center gap-3 text-left" aria-pressed={cant.has(n.id)}>
                      <DotCheckbox checked={cant.has(n.id)} inactiveColor="var(--dot-mid)" />
                      <span className="bw-label-md">{dateName(day(n.date), { weekday: 'long', month: 'short', day: 'numeric' })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && (
              <p role="alert" className="bw-body-sm text-destructive">
                {error}
              </p>
            )}
            <PillButton loading={busy} disabled={!nights} onClick={() => send([...cant])}>
              {cant.size === 0
                ? t("I'm in for all nights")
                : cant.size === 1
                  ? t("Save: I can't make 1 night")
                  : t("Save: I can't make {n} nights", { n: cant.size })}
            </PillButton>
          </div>
        </BwSheet>
      )}
    </div>
  );
};
