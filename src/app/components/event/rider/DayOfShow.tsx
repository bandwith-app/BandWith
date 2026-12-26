/**
 * Plan R3: the day of the show on the Rider & stage page. Who the venue
 * calls on the day (name, role, phone) and the times the gig itself doesn't
 * keep (doors, curfew). Admins fill them in; the whole band sees them; the
 * tech pack PDF and the venue's page print them.
 */
import React, { useState } from 'react';
import { Phone } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { SheetSaveFooter, useOnOpen, useSheetSave } from './SheetSave';
import { useT } from '@/lib/i18n';
import { asShowInfo, type ShowInfo } from '@/lib/stagePlot';
import { formatTime12 } from '../format';

/** "+1 (914) 555-0142" → "tel:+19145550142" */
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export const hasShowInfo = (info?: ShowInfo): boolean => !!info && Object.values(info).some(Boolean);

/** What the card shows; null for members when nothing is set. */
export const DayOfShowCard: React.FC<{ info?: ShowInfo; isAdmin: boolean }> = ({ info, isAdmin }) => {
  const t = useT();
  if (!hasShowInfo(info)) {
    return isAdmin ? (
      <p className="bg-card rounded-[24px] p-4 bw-body-sm text-muted-foreground">
        {t("Who the venue calls on the day, and the times the gig doesn't have.")}
      </p>
    ) : null;
  }
  const times: [string, string | undefined][] = [
    [t('Doors'), info?.doors],
    [t('Curfew'), info?.curfew],
  ];
  return (
    <div className="bg-card rounded-[24px] p-4 flex flex-col gap-4">
      {(info?.contactName || info?.contactPhone) && (
        <div className="flex items-center gap-3">
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            {info?.contactName && <span className="bw-h3 normal-case truncate">{info.contactName}</span>}
            {info?.contactRole && <span className="bw-label-xs text-muted-foreground truncate">{info.contactRole}</span>}
            {info?.contactPhone && <span className="bw-body-sm text-muted-foreground tabular-nums">{info.contactPhone}</span>}
          </span>
          {info?.contactPhone && (
            <a
              href={telHref(info.contactPhone)}
              aria-label={t('Call {name}', { name: info.contactName || info.contactPhone })}
              className="w-11 h-11 shrink-0 rounded-full bg-foreground text-background flex items-center justify-center"
            >
              <Phone className="w-5 h-5" />
            </a>
          )}
        </div>
      )}
      {times.some(([, v]) => v) && (
        <dl className="grid grid-cols-2 gap-3">
          {times.map(([label, value]) =>
            value ? (
              <div key={label} className="flex flex-col gap-0.5">
                <dt className="bw-label-xs text-muted-foreground">{label.toUpperCase()}</dt>
                <dd className="bw-h3 normal-case tabular-nums">{formatTime12(value)}</dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
    </div>
  );
};

/** Admins: contact and times, saved with the stage. */
export const DayOfShowSheet: React.FC<{
  open: boolean;
  info?: ShowInfo;
  onClose: () => void;
  onSave: (info: ShowInfo) => Promise<boolean>;
}> = ({ open, info, onClose, onSave }) => {
  const t = useT();
  const [form, setForm] = useState<Required<Record<keyof ShowInfo, string>>>({ contactName: '', contactRole: '', contactPhone: '', doors: '', curfew: '' });
  // What the sheet opened with: a change from it asks before it is lost (23).
  const [opened, setOpened] = useState(form);
  const sheet = useSheetSave(onSave);
  // Filled when the sheet opens, not when the rider refreshes underneath (23);
  // a failed save keeps what was typed (257).
  useOnOpen(open, () => {
    sheet.reset();
    const start = {
      contactName: info?.contactName ?? '',
      contactRole: info?.contactRole ?? '',
      contactPhone: info?.contactPhone ?? '',
      doors: info?.doors ?? '',
      curfew: info?.curfew ?? '',
    };
    setForm(start);
    setOpened(start);
  });
  const dirty = open && JSON.stringify(form) !== JSON.stringify(opened);
  const field = 'h-12 rounded-full bg-sheet-foreground/[0.08] text-sheet-foreground [color-scheme:dark] px-4 bw-body-md outline-none focus:ring-2 focus:ring-white/60 min-w-0';
  const input = (key: keyof ShowInfo, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-2 min-w-0">
      <span className="bw-label-sm text-sheet-foreground/70">{label}</span>
      <input
        aria-label={label}
        className={field}
        value={form[key]}
        onChange={(e) => {
          sheet.edited();
          setForm((f) => ({ ...f, [key]: e.target.value }));
        }}
        {...extra}
      />
    </label>
  );
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close')}
      zIndex={130}
      // Dec 20 feedback 23: something typed, a tap outside (X, Back) asks first.
      leaveGuard={{ dirty, busy: sheet.saving, onSave: () => sheet.save(asShowInfo(form)) }}
      overline={t('Rider & stage')}
      title={t('Day of show')}
      footer={
        // Same cleaning as what is read back (trimmed, times as HH:MM).
        <SheetSaveFooter saving={sheet.saving} failed={sheet.failed} idle={!dirty && !sheet.unsettled} onSave={() => void sheet.save(asShowInfo(form))} />
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-sm text-sheet-foreground/70">{t("Who the venue calls on the day, and the times the gig doesn't have.")}</p>
        {input('contactName', t('Contact name'), { maxLength: 40, autoComplete: 'name' })}
        {input('contactRole', t('Role (e.g. Band leader)'), { maxLength: 40 })}
        {input('contactPhone', t('Phone'), { maxLength: 30, type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
        <div className="grid grid-cols-2 gap-3">
          {input('doors', t('Doors'), { type: 'time' })}
          {input('curfew', t('Curfew'), { type: 'time' })}
        </div>
      </div>
    </BwSheet>
  );
};
