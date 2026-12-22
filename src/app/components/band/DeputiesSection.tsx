import React from 'react';
import { InstrumentIcon, Link, Loader2, Mail, Pencil, Phone, Plus, Trash2, Users } from '@/app/components/icons';
import { UserError, userMessage } from '@/lib/userError';
import { BwSheet, Card, IconButton, Tag } from '@/app/components/bw/Screen';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { PillButton, PillField } from '@/app/components/bw/Form';
import {
  deleteDeputy,
  deputiesUnavailable,
  getDeputy,
  listDeputies,
  revokeDeputyLinks,
  saveDeputy,
  unlinkDeputy,
  type Deputy,
} from '@/lib/services/deputies';
import { useT } from '@/lib/i18n';
import { deputyCoverage, type CoverageMember, instrumentText } from '@/lib/instruments';
import { amountField } from '@/lib/amount';

const EMPTY = { name: '', instrument: '', phone: '', email: '', fee: '', notes: '' };

/**
 * Band members → Deputies (admins only): the session musicians the band calls
 * when a member can't play. A gig's lineup offers them to replace a member
 * who declined ("Find a sub").
 */
export const DeputiesSection: React.FC<{
  bandId: string;
  bandName?: string;
  members?: CoverageMember[];
  /** Told how many deputies the band has once they load (the tablet hub's tab counts). */
  onCount?: (count: number) => void;
}> = ({ bandId, bandName, members = [], onCount }) => {
  const t = useT();
  const [deputies, setDeputies] = React.useState<Deputy[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [unavailable, setUnavailable] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Deputy | 'new' | null>(null);
  const [form, setForm] = React.useState(EMPTY);
  // What the sheet opened with: anything else is a change to ask about (215).
  const [loaded, setLoaded] = React.useState(EMPTY);
  const [saving, setSaving] = React.useState(false);
  const [confirm, setConfirm] = React.useState<'delete' | 'unlink' | 'revoke' | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const { data, error: e } = await listDeputies(bandId);
    if (deputiesUnavailable(e)) setUnavailable(true);
    else if (e) setError(t('Could not load the subs.'));
    else {
      setDeputies(data);
      onCount?.(data.length);
      setError(null);
    }
    setLoading(false);
  }, [bandId, t, onCount]);

  React.useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  // Who covers what: each instrument the band plays, with its deputies.
  const coverage = React.useMemo(() => deputyCoverage(members, deputies), [members, deputies]);
  const gaps = coverage.rows.reduce((n, r) => n + (r.deputies.length === 0 ? r.instruments : 0), 0);

  const open = (d: Deputy | 'new', instrument = '') => {
    setEditing(d);
    setConfirm(null);
    setNotice(null);
    setError(null);
    const initial =
      d === 'new'
        ? { ...EMPTY, instrument }
        : {
            name: d.name,
            instrument: d.instrument || '',
            phone: d.phone || '',
            email: d.email || '',
            fee: d.default_fee != null ? String(d.default_fee) : '',
            notes: d.notes || '',
          };
    setForm(initial);
    setLoaded(initial);
  };
  const close = () => !saving && setEditing(null);

  // The fee as the user writes it ("1.250,50" in German): src/lib/amount.ts.
  const feeField = amountField(form.fee);
  const fee = feeField.value;
  const feeInvalid = feeField.invalid;
  const emailInvalid = !!form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim());
  const formValid = !!form.name.trim() && !feeInvalid && !emailInvalid;
  const canSave = formValid && !saving;
  // Dec 20 feedback 215 / 23: something typed asks before X, a tap outside or Back lose it.
  const dirty = !!editing && (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).some((k) => form[k] !== loaded[k]);

  // The write itself: throws when not saved (0 rows = not an admin any more, 219);
  // never closes the sheet (the leave question closes it after Save).
  const write = async () => {
    if (!editing) return;
    const { error: e } = await saveDeputy(
      bandId,
      { name: form.name, instrument: form.instrument, phone: form.phone, email: form.email, notes: form.notes, default_fee: fee },
      editing === 'new' ? undefined : editing.id,
    );
    if (e) {
      if (deputiesUnavailable(e as { code?: string; message?: string })) throw new UserError(t('Subs need the latest app update on the server.'));
      throw e;
    }
    void load();
  };

  // Save from the leave question: the sheet's own buttons wait meanwhile; a failure throws to the question.
  const saveFromQuestion = async () => {
    setSaving(true);
    try {
      await write();
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    if (!canSave || !editing) return;
    setSaving(true);
    setError(null);
    try {
      await write();
      setEditing(null);
    } catch (e) {
      setError(userMessage(e, t('Not saved')));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editing || editing === 'new') return;
    setSaving(true);
    setError(null);
    const { error: e } = await deleteDeputy(editing.id);
    setSaving(false);
    if (e) {
      // 198: said inside the delete confirm, in words, with Try again.
      setError(userMessage(e, t('Not deleted')));
      return;
    }
    setEditing(null);
    void load();
  };

  // The deputy's BandWith account (086), cleared by an admin when the wrong
  // person opened the link or the deputy changed account (087).
  const unlink = async () => {
    if (!editing || editing === 'new') return;
    setSaving(true);
    const { error: e } = await unlinkDeputy(editing.id);
    setSaving(false);
    if (e) {
      setError(t('Could not unlink. Try again.'));
      return;
    }
    setEditing({ ...editing, user_id: null });
    setConfirm(null);
    setNotice(t('Unlinked. Send the next request by message: its new link lets them join again from the app.'));
    void load();
  };

  // A deputy without an account: new reply and calendar links for every
  // request (182), so a forwarded link stops working. Its own call, which
  // never unlinks anyone (Codex review #285 round 5).
  const revoke = async () => {
    if (!editing || editing === 'new') return;
    setSaving(true);
    const joined = async () => {
      // They joined from the app since the sheet opened: show their account
      // and let the admin choose again.
      const { data: now } = await getDeputy(editing.id);
      setSaving(false);
      setEditing(now ? { ...editing, ...now } : editing);
      setConfirm(null);
      setNotice(t('{name} just joined from the app. Their account is below: choose again.', { name: now?.name ?? editing.name }));
      void load();
    };
    // A first look, so the usual case asks again before any call.
    const { data: now, error: nowError } = await getDeputy(editing.id);
    if (nowError || !now) {
      setSaving(false);
      setError(t('Could not revoke the links. Try again.'));
      return;
    }
    if (now.user_id) return joined();
    // A join between the look and this call: the server answers 'linked'
    // and changes nothing.
    const { data, error: e } = await revokeDeputyLinks(editing.id);
    if (!e && data === 'linked') return joined();
    setSaving(false);
    if (e || data !== 'revoked') {
      setError(t('Could not revoke the links. Try again.'));
      return;
    }
    setConfirm(null);
    setNotice(t('Links revoked. The next request you send carries a new one.'));
  };

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <section aria-labelledby="deputies-title" className="@container flex flex-col gap-3 pt-2">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <h2 id="deputies-title" className="bw-h3">{t('Subs')}</h2>
          <p className="bw-body-sm text-muted-foreground">{t("Session players you call when a member can't make a gig. Only admins see this list.")}</p>
        </div>
        {!unavailable && <IconButton label={t('Add sub')} variant="outline" size="sm" icon={<Plus />} onClick={() => open('new')} />}
      </div>

      {!loading && !unavailable && coverage.rows.length > 0 && (
        <Card className="gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="bw-label-md">{t('Who covers what')}</h3>
            <p className="bw-body-sm text-muted-foreground">
              {gaps === 0
                ? t('Every instrument in the band has a sub.')
                : gaps === 1
                  ? t('1 instrument has no sub yet.')
                  : t('{count} instruments have no sub yet.', { count: gaps })}
            </p>
          </div>
          <ul className="flex flex-col divide-y divide-foreground/10" aria-label={t('Who covers what')}>
            {coverage.rows.map((row) => (
              <li key={row.key} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span className="w-10 h-10 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0" aria-hidden>
                  <InstrumentIcon instrumentId={row.key.split('+')[0]} className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="bw-label-sm uppercase truncate">{row.label}</span>
                  <span className="bw-body-sm text-muted-foreground truncate">{row.members.join(', ')}</span>
                  {row.deputies.length > 0 ? (
                    <span className="bw-body-sm truncate">{t('Subs: {names}', { names: row.deputies.map((d) => d.name).join(', ') })}</span>
                  ) : (
                    <span className="bw-body-sm text-destructive">{t('No sub yet')}</span>
                  )}
                </span>
                {row.deputies.length === 0 && (
                  <IconButton
                    label={t('Add a sub for {instrument}', { instrument: row.label })}
                    variant="outline"
                    size="sm"
                    icon={<Plus />}
                    onClick={() => open('new', row.label)}
                  />
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : unavailable ? (
        <Card className="gap-1">
          <p className="bw-label-md">{t('Coming with the next update')}</p>
          <p className="bw-body-sm text-muted-foreground">{t('The subs list will be available as soon as the server is updated.')}</p>
        </Card>
      ) : deputies.length === 0 ? (
        <Card className="items-center text-center py-6 gap-3">
          <Users className="w-8 h-8 text-muted-foreground" aria-hidden />
          <p className="bw-body-sm text-muted-foreground">{t('No subs yet. Add the players you trust for each instrument.')}</p>
          <PillButton size="md" variant="outline" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => open('new')}>
            {t('Add sub')}
          </PillButton>
        </Card>
      ) : (
        // Grid: one column on phones and the closed Duo, two when wide.
        <ul className="grid grid-cols-1 @min-[600px]:grid-cols-2 gap-3" aria-label={t('Subs')}>
          {deputies.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => open(d)}
                className="w-full h-full flex items-center gap-3 p-4 rounded-[24px] bg-card text-card-foreground text-left active:scale-[0.99] transition-transform"
              >
                <span className="w-11 h-11 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0 bw-label-md" aria-hidden>
                  {d.name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                </span>
                <span className="flex-1 min-w-0 flex flex-col gap-1">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="bw-label-md truncate">{d.name}</span>
                    {d.user_id && <Tag variant="accent">{t('On BandWith')}</Tag>}
                  </span>
                  <span className="flex items-center gap-1.5 min-w-0 bw-body-sm text-muted-foreground">
                    {d.instrument?.trim() && <InstrumentIcon instrumentId={d.instrument} className="w-3.5 h-3.5 shrink-0" aria-hidden />}
                    <span className="truncate">
                      {[instrumentText(d.instrument), d.phone || d.email].filter(Boolean).join(' · ') || (d.user_id ? t('Asked in the app') : t('No contact yet'))}
                    </span>
                  </span>
                </span>
                <Pencil className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && !editing && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}

      <BwSheet
        open={!!editing}
        onClose={close}
        // With a name a save is possible: Save / Keep editing / Discard; else Keep editing / Discard.
        leaveGuard={{ dirty, busy: saving, onSave: formValid && !confirm ? saveFromQuestion : undefined, saveError: error }}
        overline={bandName}
        title={editing === 'new' ? t('New sub') : confirm === 'delete' ? t('Delete sub?') : confirm === 'unlink' ? t('Unlink BandWith account?') : confirm === 'revoke' ? t('Revoke sent links?') : t('Edit sub')}
        zIndex={102}
        footer={
          confirm ? (
            <div className="grid grid-cols-2 gap-2">
              <PillButton
                variant="white"
                onClick={() => {
                  setConfirm(null);
                  setError(null);
                }}
                disabled={saving}
              >
                {t('Cancel')}
              </PillButton>
              {confirm === 'delete' ? (
                <PillButton variant="danger" loading={saving} icon={<Trash2 className="w-4 h-4" />} onClick={remove}>
                  {t('Delete')}
                </PillButton>
              ) : confirm === 'revoke' ? (
                <PillButton variant="danger" loading={saving} onClick={revoke}>
                  {t('Revoke')}
                </PillButton>
              ) : (
                <PillButton variant="danger" loading={saving} onClick={unlink}>
                  {t('Unlink')}
                </PillButton>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <PillButton disabled={!canSave} loading={saving} onClick={save}>
                {editing === 'new' ? t('Add sub') : t('Save')}
              </PillButton>
              {editing && editing !== 'new' && (
                <PillButton
                  variant="danger"
                  size="md"
                  icon={<Trash2 className="w-4 h-4" />}
                  onClick={() => {
                    setError(null);
                    setConfirm('delete');
                  }}
                >
                  {t('Delete sub')}
                </PillButton>
              )}
            </div>
          )
        }
      >
        {confirm === 'delete' ? (
          <div className="flex flex-col gap-3">
            <p className="bw-body-md text-sheet-foreground/80">
              {t("{name} is removed from the band's list. You can add them again later.", { name: editing && editing !== 'new' ? editing.name : t('This sub') })}
            </p>
            {error && <ActionError message={error} onRetry={() => void remove()} retrying={saving} />}
          </div>
        ) : confirm === 'unlink' ? (
          <div className="flex flex-col gap-3 bw-body-md text-sheet-foreground/80">
            <p>
              {t("{name}'s account stops getting requests in the app and no longer sees this band's gigs.", { name: editing && editing !== 'new' ? editing.name : t('This sub') })}
            </p>
            <p>{t('Links already sent stop working. Send the next request by message: opening its new link from the app links the right account.')}</p>
            {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
          </div>
        ) : confirm === 'revoke' ? (
          <div className="flex flex-col gap-3 bw-body-md text-sheet-foreground/80">
            <p>
              {t('Reply and calendar links already sent to {name} stop working. The next request you send carries a new one.', { name: editing && editing !== 'new' ? editing.name : t('This sub') })}
            </p>
            {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
          </div>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {editing && editing !== 'new' && editing.user_id && (
              <div className="rounded-[20px] bg-sheet-foreground/[0.08] p-4 flex flex-col gap-1">
                <p className="bw-label-md flex items-center gap-2">
                  <Link className="w-4 h-4 shrink-0" aria-hidden />
                  {t('On BandWith')}
                </p>
                <p className="bw-body-sm text-sheet-foreground/70">{t('{name} answers in the app: requests and changes reach them as notifications.', { name: editing.name })}</p>
                <button
                  type="button"
                  className="bw-label-sm underline underline-offset-2 min-h-[44px] self-start"
                  onClick={() => {
                    setError(null);
                    setConfirm('unlink');
                  }}
                >
                  {t('Unlink account')}
                </button>
              </div>
            )}
            {editing && editing !== 'new' && !editing.user_id && (
              <button
                type="button"
                className="bw-label-sm underline underline-offset-2 min-h-[44px] self-start"
                onClick={() => {
                  setError(null);
                  setConfirm('revoke');
                }}
              >
                {t('Revoke sent links')}
              </button>
            )}
            {notice && (
              <p role="status" className="bw-body-sm rounded-[20px] bg-sheet-foreground/[0.08] p-4">
                {notice}
              </p>
            )}
            <PillField tone="sheet" label={t('Name')} value={form.name} onChange={set('name')} maxLength={120} autoComplete="off" required />
            <PillField tone="sheet" label={t('Instrument')} value={form.instrument} onChange={set('instrument')} maxLength={60} placeholder={t('Bass, drums…')} />
            <PillField
              tone="sheet"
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
              tone="sheet"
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
              tone="sheet"
              label={t('Usual fee')}
              value={form.fee}
              onChange={set('fee')}
              inputMode="decimal"
              placeholder={t('Optional')}
              error={feeInvalid ? t('Use a number, like 150.') : null}
            />
            <PillField tone="sheet" label={t('Notes')} value={form.notes} onChange={set('notes')} maxLength={1000} placeholder={t('Reads charts, has own gear…')} />
            {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
            <button type="submit" hidden aria-hidden tabIndex={-1} />
          </form>
        )}
      </BwSheet>
    </section>
  );
};
