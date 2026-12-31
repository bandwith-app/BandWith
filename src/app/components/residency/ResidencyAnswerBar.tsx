/**
 * A member's answer to a residency invite (250), once for every night: "I'm in
 * for all nights", or tick the nights they can't make. Those nights become
 * "can't make it" on the gig, which shows admins "Find a deputy" as for any gig.
 */
import React, { useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { AboveButton } from '@/app/components/bw/AboveButton';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { PillButton } from '@/app/components/bw/Form';
import { BwSheet } from '@/app/components/bw/Screen';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { dateName, useT } from '@/lib/i18n';
import { todayLocal } from '@/lib/dates';
import { bandToday, residencyErrorText } from '@/lib/residency';
import { answerResidency, answerResidencyInvite, loadResidency, type ResidencyMovedNight, type ResidencyNightRow } from '@/lib/services/residency';
import { cn } from '@/app/components/ui/utils';
import { tickWords } from '@/lib/tickWords';

export interface ResidencyAnswerBarProps {
  seriesId: string;
  currentUserId?: string | null;
  onAnswered: (r: { in: number; out: number; cant: string[] }) => void;
  /**
   * Case 103: the night on screen (the gig page's). Sent with the answer: moved since, nothing is
   * saved, the new day shows and the member answers again.
   */
  shownNight?: { id: string; date: string } | null;
  /** A night moved meanwhile: the page reads the event again. */
  onMoved?: () => void;
  /** Overrides today (tests). */
  today?: string;
}

const day = (s: string) => new Date(`${s}T00:00:00`);

export const ResidencyAnswerBar: React.FC<ResidencyAnswerBarProps> = ({ seriesId, currentUserId, onAnswered, shownNight, onMoved, today: todayProp }) => {
  const t = useT();
  const today = todayProp ?? todayLocal();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [nights, setNights] = useState<ResidencyNightRow[] | null>(null);
  const [cant, setCant] = useState<Set<string>>(() => new Set());
  // Case 103: nights found on another day when answering, as they are now.
  const [moved, setMoved] = useState<ResidencyMovedNight[]>([]);

  /** The day of every night on screen: the gig page's night, the picker's list, a moved night's new day. */
  const seenNow = (): Record<string, string> => {
    const seen: Record<string, string> = {};
    if (shownNight?.id && shownNight.date) seen[shownNight.id] = shownNight.date.slice(0, 10);
    if (picking) for (const n of nights ?? []) seen[n.id] = n.date;
    for (const m of moved) seen[m.id] = m.date;
    return seen;
  };

  const send = async (ids: string[]) => {
    setBusy(true);
    setError(null);
    const seen = seenNow();
    // From the list: only the nights listed, by id (one added meanwhile is left to answer).
    // Without it, "all nights" is every night.
    const r = picking && nights
      ? await answerResidencyInvite(seriesId, nights.map((n) => n.id), ids, today, seen)
      : Object.keys(seen).length > 0 ? await answerResidency(seriesId, ids, today, seen) : await answerResidency(seriesId, ids, today);
    setBusy(false);
    if (r.error || !r.data) return setError(residencyErrorText(r.error?.message));
    if (r.data.moved?.length) {
      // Nothing was saved: the new day shows, and the member answers again for it.
      setMoved(r.data.moved);
      setNights((list) => list?.map((n) => ({ ...n, date: r.data!.moved!.find((m) => m.id === n.id)?.date ?? n.date })) ?? list);
      onMoved?.();
      return;
    }
    setMoved([]);
    setPicking(false);
    onAnswered({ in: r.data.in, out: r.data.out, cant: ids });
  };
  const nightName = (d: string) => dateName(day(d), { weekday: 'short', month: 'short', day: 'numeric' });
  const movedNote = moved.length > 0 && (
    <div role="alert" data-testid="residency-moved" className="flex flex-col gap-1.5">
      {moved.map((m) => (
        <p key={m.id} className="bw-label-md">
          {nightName(m.date)} <span className="bw-body-sm opacity-80">· {t('Was {date}', { date: nightName(m.was) })}</span>
        </p>
      ))}
      <p className="bw-body-sm">{t('The date changed. Check it and answer again.')}</p>
    </div>
  );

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
    // A phone on its side has room for the words or the buttons, not both one above the other:
    // there they sit side by side, so the buttons are never cut by the edge (case 103).
    <div
      className="flex flex-col gap-2.5 [@media(max-height:480px)_and_(min-width:640px)]:flex-row [@media(max-height:480px)_and_(min-width:640px)]:items-center [@media(max-height:480px)_and_(min-width:640px)]:gap-5"
      data-testid="residency-answer"
    >
      <div className="flex flex-col gap-1.5 min-w-0 flex-1 empty:hidden">
        <AboveButton>
          <h2 className="bw-label-md">{t('Are you in for the residency?')}</h2>
          <p className="bw-body-sm opacity-80">{t('Answer once for every night. You can still change a single night later.')}</p>
        </AboveButton>
        {/* It answers the tap: beside the buttons at every text size. */}
        {!picking && movedNote}
      </div>
      {/* Side by side when both labels fit, else one above the other: never past the button's edge. */}
      <div className="flex flex-wrap gap-2 [@media(max-height:480px)_and_(min-width:640px)]:flex-col [@media(max-height:480px)_and_(min-width:640px)]:shrink-0">
        <PillButton variant="primary" size="md" fullWidth={false} className="flex-1 min-w-max [@media(max-height:480px)_and_(min-width:640px)]:flex-none" onClick={() => send([])} disabled={busy}>
          {t("I'm in for all nights")}
        </PillButton>
        <PillButton variant="white" size="md" fullWidth={false} className="flex-1 min-w-max [@media(max-height:480px)_and_(min-width:640px)]:flex-none" onClick={openPicker} disabled={busy}>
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
              <SkeletonRows look="plain" count={3} lead="box" />
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {(nights ?? []).map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => toggle(n.id)} className="w-full min-h-[52px] flex items-center gap-3 text-left" aria-pressed={cant.has(n.id)}>
                      <DotCheckbox checked={cant.has(n.id)} inactiveColor="var(--dot-mid)" />
                      <span className={cn('bw-label-md', tickWords(cant.has(n.id)))}>{dateName(day(n.date), { weekday: 'long', month: 'short', day: 'numeric' })}</span>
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
            {movedNote}
            <BottomAction words={cant.size === 0 ? t("I'm in") : t('Save')} about={cant.size === 0 ? t('For all the nights') : cant.size === 1 ? t("I can't make 1 night") : t("I can't make {n} nights", { n: cant.size })} spoken={cant.size === 0 ? t("I'm in for all nights") : cant.size === 1 ? t("Save: I can't make 1 night") : t("Save: I can't make {n} nights", { n: cant.size })} loading={busy} disabled={!nights?.length} onClick={() => send([...cant])} />
          </div>
        </BwSheet>
      )}
    </div>
  );
};
