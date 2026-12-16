import React, { useEffect, useState } from 'react';
import { FormSheet } from '@/app/components/bw';
import { Crown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { handOverAdmin, type HandOverCandidate } from '@/lib/services/handOver';

/**
 * Hand the band over (UX audit 12-15, E-1): pick who becomes the admin; the
 * viewer becomes a member. Opened from Member detail (one member, fixed), the
 * Leave band notice and the delete-account check (a pick when there are more).
 */
export const HandOverSheet: React.FC<{
  open: boolean;
  bandId: string;
  bandName?: string | null;
  candidates: HandOverCandidate[];
  /** Why it opened (leave, delete): one line above the pick. */
  lead?: string;
  onClose: () => void;
  onDone: (to: HandOverCandidate) => void;
  zIndex?: number;
}> = ({ open, bandId, bandName, candidates, lead, onClose, onDone, zIndex }) => {
  const t = useT();
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPick(candidates.length === 1 ? candidates[0].userId : null);
    setBusy(false);
    setError(null);
  }, [open, candidates]);

  const chosen = candidates.find((c) => c.userId === pick) ?? null;
  const submit = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await handOverAdmin(bandId, chosen.userId);
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    onDone(chosen);
  };

  return (
    <FormSheet
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      title={t('Hand over the band')}
      overline={bandName || undefined}
      tone="light"
      zIndex={zIndex}
      primary={{
        label: chosen ? t('Make {name} the admin', { name: chosen.name }) : t('Hand over'),
        onClick: () => void submit(),
        disabled: !chosen,
        loading: busy,
        icon: <Crown className="w-[18px] h-[18px]" />,
      }}
    >
      <div className="flex flex-col gap-3">
        {lead && <p className="bw-body-md text-sheet-foreground">{lead}</p>}
        {candidates.length > 1 && (
          <div role="radiogroup" aria-label={t('New admin')} className="flex flex-col gap-1.5">
            {candidates.map((c) => (
              <button
                key={c.userId}
                type="button"
                role="radio"
                aria-checked={pick === c.userId}
                onClick={() => setPick(c.userId)}
                className={cn(
                  'min-h-[48px] w-full rounded-xl border px-4 text-left bw-body-md transition-colors',
                  pick === c.userId ? 'border-foreground bg-foreground/5 font-semibold' : 'border-border',
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
        <p className="bw-body-sm text-muted-foreground">
          {chosen
            ? t('Make {name} the admin and become a member. You can leave the band after that.', { name: chosen.name })
            : t('Pick who becomes the admin. You become a member and can leave the band after that.')}
        </p>
        {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
      </div>
    </FormSheet>
  );
};
