import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { TellSubButtons } from '@/app/components/band/TellSubButtons';
import { deputyReplyUrl, listDeputies, type Deputy } from '@/lib/services/deputies';
import type { InvitedSub } from '@/lib/services/rehearsalSubs';
import { useT } from '@/lib/i18n';

/**
 * After "Create and invite": the subs with no account who were not emailed
 * (292's gate said no, or there is no address). Never a silent miss: the
 * invitation is ready, with the sub's own reply link, for the admin to send.
 * Why it was not emailed is never said.
 */
export const RehearsalSubsToTellSheet: React.FC<{
  bandId: string;
  bandName: string;
  gigTitle: string;
  whenLabel: string;
  invited: InvitedSub[];
  onClose: () => void;
}> = ({ bandId, bandName, gigTitle, whenLabel, invited, onClose }) => {
  const t = useT();
  const toTell = invited.filter((i) => i.channel === 'link');
  const open = toTell.length > 0;
  const [deputies, setDeputies] = useState<Deputy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    setDeputies(null);
    listDeputies(bandId)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) setFailed(true);
        else setDeputies(data);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, bandId, tick]);

  if (!open) return null;

  return (
    <BwSheet
      open
      onClose={onClose}
      overline={[gigTitle, whenLabel].filter(Boolean).join(' · ')}
      title={toTell.length === 1 ? t('Tell {name}', { name: toTell[0].name }) : t('Tell the booked subs')}
      zIndex={120}
      footer={
        <PillButton variant="white" onClick={onClose}>
          {t('Done')}
        </PillButton>
      }
    >
      {failed ? (
        <div className="flex items-center gap-2 flex-wrap">
          <p className="bw-body-md text-sheet-foreground">{t('Couldn’t load the gig’s subs.')}</p>
          <PillButton variant="white" size="sm" fullWidth={false} onClick={() => setTick((n) => n + 1)}>
            {t('Try again')}
          </PillButton>
        </div>
      ) : deputies === null ? (
        <p className="bw-body-md text-sheet-foreground">{t('Loading…')}</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t('Subs to tell')}>
          {toTell.map((sub) => {
            const deputy = deputies.find((d) => d.id === sub.deputy_id);
            return (
              <li key={sub.request_id} className="rounded-[16px] bg-sheet-foreground/[0.08] p-3 flex flex-col gap-3">
                <p className="bw-body-md text-sheet-foreground">
                  {t('{name} was not emailed. Send them the rehearsal yourself.', { name: sub.name })}
                </p>
                <TellSubButtons
                  name={sub.name}
                  phone={deputy?.phone}
                  email={deputy?.email}
                  subject={t('{band}: rehearsal for {gig}', { band: bandName, gig: gigTitle })}
                  text={[
                    t("Hi {name}, it's {band}.", { name: sub.name.split(/\s+/)[0], band: bandName }),
                    t('We are rehearsing for {gig}: {date}. Can you make it? Answer here: {link}', {
                      gig: gigTitle,
                      date: whenLabel,
                      link: deputyReplyUrl(sub.token),
                    }),
                  ].join('\n')}
                />
              </li>
            );
          })}
        </ul>
      )}
    </BwSheet>
  );
};
