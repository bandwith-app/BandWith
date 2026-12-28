import React from 'react';
import { Mail, Phone } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { deputiesUnavailable, saveDeputy } from '@/lib/services/deputies';
import { amountField } from '@/lib/amount';
import { UserError, userMessage } from '@/lib/userError';
import { useT } from '@/lib/i18n';

export const EMPTY_SUB = { name: '', instrument: '', phone: '', email: '', fee: '', notes: '' };
export type SubForm = typeof EMPTY_SUB;

/** What a sub's form says once typed. The fee as the person writes it ("1.250,50" in German): src/lib/amount.ts. */
export function readSubForm(form: SubForm) {
  const fee = amountField(form.fee);
  const emailInvalid = !!form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim());
  return { fee: fee.value, feeInvalid: fee.invalid, emailInvalid, valid: !!form.name.trim() && !fee.invalid && !emailInvalid };
}

/** A sub's fields: in Members, and in "Find a sub". */
export const SubFields: React.FC<{ form: SubForm; onChange: (key: keyof SubForm, value: string) => void }> = ({ form, onChange }) => {
  const t = useT();
  const { feeInvalid, emailInvalid } = readSubForm(form);
  const set = (key: keyof SubForm) => (e: React.ChangeEvent<HTMLInputElement>) => onChange(key, e.target.value);
  return (
    <>
      <PillField label={t('Name')} value={form.name} onChange={set('name')} maxLength={120} autoComplete="off" required />
      <PillField label={t('Instrument')} value={form.instrument} onChange={set('instrument')} maxLength={60} placeholder={t('Bass, drums…')} />
      <PillField
        label={t('Phone (WhatsApp)')}
        icon={<Phone className="w-5 h-5" />}
        value={form.phone}
        onChange={set('phone')}
        maxLength={40}
        type="tel"
        inputMode="tel"
        placeholder={t('(201) 555-0142')}
      />
      <PillField
        label={t('Email')}
        icon={<Mail className="w-5 h-5" />}
        value={form.email}
        onChange={set('email')}
        maxLength={200}
        type="email"
        inputMode="email"
        autoCapitalize="none"
        error={emailInvalid ? t('Check the email address.') : null}
      />
      <PillField
        label={t('Usual fee')}
        value={form.fee}
        onChange={set('fee')}
        inputMode="decimal"
        placeholder={t('Optional')}
        error={feeInvalid ? t('Use a number, like 150.') : null}
      />
      <PillField label={t('Notes')} value={form.notes} onChange={set('notes')} maxLength={1000} placeholder={t('Reads charts, has own gear…')} />
    </>
  );
};

/** A sub added where one is needed (B6), over "Find a sub": back there with them in the list. */
export const NewSubSheet: React.FC<{
  open: boolean;
  bandId: string;
  bandName?: string;
  /** The part to cover, as the band wrote it. */
  instrument?: string | null;
  onClose: () => void;
  onAdded: () => void;
  zIndex?: number;
}> = ({ open, bandId, bandName, instrument, onClose, onAdded, zIndex = 125 }) => {
  const t = useT();
  const start = React.useMemo(() => ({ ...EMPTY_SUB, instrument: instrument ?? '' }), [instrument]);
  const [form, setForm] = React.useState<SubForm>(start);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setForm(start);
    setError(null);
  }, [open, start]);
  const { valid, fee } = readSubForm(form);
  const dirty = open && (Object.keys(start) as (keyof SubForm)[]).some((k) => form[k] !== start[k]);
  const write = async () => {
    setSaving(true);
    setError(null);
    try {
      const { error: e } = await saveDeputy(bandId, { ...form, default_fee: fee });
      if (e) throw deputiesUnavailable(e as { code?: string; message?: string }) ? new UserError(t('Subs need the latest app update on the server.')) : e;
      onAdded();
    } catch (e) {
      setError(userMessage(e, t('Not saved')));
      throw e;
    } finally {
      setSaving(false);
    }
  };
  const add = () => {
    if (valid && !saving) void write().then(onClose, () => {});
  };
  return (
    <BwSheet
      tone="light"
      open={open}
      onClose={() => !saving && onClose()}
      leaveGuard={{ dirty, busy: saving, onSave: valid ? write : undefined, saveError: error }}
      overline={bandName}
      title={t('New sub')}
      zIndex={zIndex}
      footer={
        <PillButton disabled={!valid} loading={saving} onClick={add}>
          {t('Add sub')}
        </PillButton>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <SubFields form={form} onChange={(key, value) => setForm((f) => ({ ...f, [key]: value }))} />
        {error && <ActionError message={error} onRetry={add} retrying={saving} />}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </BwSheet>
  );
};
