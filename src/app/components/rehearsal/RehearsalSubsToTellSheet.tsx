import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { TellSubButtons } from '@/app/components/band/TellSubButtons';
import { deputyReplyUrl, listDeputies, type Deputy } from '@/lib/services/deputies';
import type { RehearsalTell } from '@/lib/rehearsalTell';
import { useT } from '@/lib/i18n';

/**
 * After "Create and invite", a date of a repeating rehearsal taken off, moved
 * or put back, a new poll, or a poll called off: the subs with no account who were not emailed (292's gate said no, or
 * there is no address). Never a silent miss: the message is ready, with the
 * sub's own reply link, for the admin to send.
 * Why it was not emailed is never said.
 */
export const RehearsalSubsToTellSheet: React.FC<RehearsalTell & { onClose: () => void }> = ({ what, bandId, bandName, gigTitle, whenLabel, movedTo, subs: toTell, onClose }) => {
  const t = useT();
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
            const link = deputyReplyUrl(sub.token);
            const news = {
              invite: {
                said: t('{name} was not emailed. Send them the rehearsal yourself.', { name: sub.name }),
                subject: t('{band}: rehearsal for {gig}', { band: bandName, gig: gigTitle }),
                text: t('We are rehearsing for {gig}: {date}. Can you make it? Answer here: {link}', { gig: gigTitle, date: whenLabel, link }),
              },
              skipped: {
                said: t('{name} was not emailed. Tell them the date is off.', { name: sub.name }),
                subject: t('{band}: no rehearsal on {date}', { band: bandName, date: whenLabel }),
                text: t('There is no rehearsal on {date}. The other dates stay the same: {link}', { date: whenLabel, link }),
              },
              moved: {
                said: t('{name} was not emailed. Tell them the date moved.', { name: sub.name }),
                subject: t('{band}: rehearsal on {date} moved', { band: bandName, date: whenLabel }),
                text: t('The rehearsal on {date} moved to {to}. Details here: {link}', { date: whenLabel, to: movedTo ?? '', link }),
              },
              restored: {
                said: t('{name} was not emailed. Tell them the date is on again.', { name: sub.name }),
                subject: t('{band}: rehearsal on {date} is back on', { band: bandName, date: whenLabel }),
                text: t('The rehearsal on {date} is back on. Details here: {link}', { date: whenLabel, link }),
              },
              poll: {
                said: t('{name} was not emailed. Ask them for their dates yourself.', { name: sub.name }),
                subject: t('{band}: when can you rehearse?', { band: bandName }),
                text: t('We are picking a rehearsal date for {gig}. Tell us when you can: {link}', { gig: gigTitle, link }),
              },
              poll_off: {
                said: t('{name} was asked about the poll. Tell them it is off.', { name: sub.name }),
                subject: t('{band}: the rehearsal poll is off', { band: bandName }),
                text: t('The poll for our rehearsal date is off, so there is nothing to answer.'),
              },
            }[what];
            return (
              <li key={sub.request_id} className="rounded-[16px] bg-sheet-foreground/[0.08] p-3 flex flex-col gap-3">
                <p className="bw-body-md text-sheet-foreground">
                  {news.said}
                </p>
                <TellSubButtons
                  name={sub.name}
                  phone={deputy?.phone}
                  email={deputy?.email}
                  subject={news.subject}
                  text={[
                    t("Hi {name}, it's {band}.", { name: sub.name.split(/\s+/)[0], band: bandName }),
                    news.text,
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
