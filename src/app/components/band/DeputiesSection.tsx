import { keptRead } from '@/lib/offline/keptCopy';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import React from 'react';
import { AlertCircle, InstrumentIcon, Link, Loader2, Mail, Pencil, Phone, Plus, Trash2, Users } from '@/app/components/icons';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { UserError, userMessage } from '@/lib/userError';
import { BwSheet, Card, IconButton, Tag } from '@/app/components/bw/Screen';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { PillButton, PillField } from '@/app/components/bw/Form';
import {
  deleteDeputy,
  emailedRequests,
  oldOffEmails,
  deputiesUnavailable,
  deputyWithdrawnText,
  getDeputy,
  listDeputies,
  listDeputyLiveGigs,
  revokeDeputyLinks,
  saveDeputy,
  unlinkDeputy,
  type Deputy,
  type DeputyLiveGig,
} from '@/lib/services/deputies';
import { subRehearsalsOfGigs } from '@/lib/services/rehearsalSubs';
import { dateName, useT } from '@/lib/i18n';
import { TellSubButtons } from './TellSubButtons';
import { deputyCoverage, type CoverageMember, instrumentText } from '@/lib/instruments';
import { amountField } from '@/lib/amount';
import { isRefusal } from '@/lib/saveAction';
import { must, useLoad } from '@/lib/loadState';
import { cn } from '@/app/components/ui/utils';
import { LIST_TITLE, PERSON_NAME } from '@/app/components/home/HomeLabel';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { BesidePane } from '@/app/components/bw/BesidePane';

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
  /** Told how many deputies the band has once they load (the tablet hub's tab counts), or null: they could not be read. */
  onCount?: (count: number | null) => void;
  /** Two columns, on their own tab: who covers what stands beside the list. `onCoverage`: whether there is any. */
  coverageBeside?: boolean;
  onCoverage?: (shown: boolean) => void;
}> = ({ bandId, bandName, members = [], onCount, coverageBeside = false, onCoverage }) => {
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
  // Refused for good (219: no longer an admin, or the sub is gone): the saved values, read-only.
  const [refused, setRefused] = React.useState(false);
  const [confirm, setConfirm] = React.useState<'delete' | 'unlink' | 'revoke' | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  // Case 193: before a sub is deleted, the gigs to come they are booked or asked
  // for (never an empty list when they can't be read); after it, a sub with no
  // account and only a phone is written to by the admin.
  // useLoad (#739): read while "Delete sub?" is open for this sub; an older
  // read coming late is dropped (L8, review of #736).
  const deletingId = confirm === 'delete' && editing && editing !== 'new' ? editing.id : null;
  const liveLoad = useLoad(async () => must(await listDeputyLiveGigs(String(deletingId))), [deletingId], { enabled: !!deletingId });
  const liveGigs: { state: 'loading' | 'ok' | 'failed'; gigs: DeputyLiveGig[] } =
    liveLoad.status === 'ready'
      ? { state: 'ok', gigs: liveLoad.data }
      : { state: liveLoad.status === 'error' ? 'failed' : 'loading', gigs: [] };
  const [tellAfter, setTellAfter] = React.useState<{ deputy: Deputy; text: string } | null>(null);

  /** The list is the copy kept on this device, from then (no signal); or it was never read: not "No subs yet". */
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  const [notRead, setNotRead] = React.useState(false);
  const freshFor = React.useRef<string | null>(null);
  const load = React.useCallback(async () => {
    const { data, error: e, savedAt: at } = await keptRead('subs', bandId, () => listDeputies(bandId), () => freshFor.current === bandId);
    setNotRead(!!e && !deputiesUnavailable(e));
    if (deputiesUnavailable(e)) setUnavailable(true);
    else if (!e) {
      if (!at) freshFor.current = bandId;
      setSavedAt(at ?? null);
      setDeputies(data);
      onCount?.(data.length);
      setError(null);
    }
    if (e) onCount?.(null);
    setLoading(false);
  }, [bandId, onCount]);
  useBackOnline(load, savedAt !== null || notRead);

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
    setTellAfter(null);
    setNotice(null);
    setError(null);
    setRefused(false);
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
  const dirty = !!editing && !refused && (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).some((k) => form[k] !== loaded[k]);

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
      if (isRefusal(e)) {
        setRefused(true);
        // A new sub has no saved values: what was typed stays readable.
        if (editing !== 'new') setForm(loaded);
        setError(userMessage(e, t('Not saved')));
      }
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

  const askDelete = () => {
    if (!editing || editing === 'new') return;
    setError(null);
    setConfirm('delete');
  };
  const gigDay = (day: string | null) => {
    if (!day) return t('Date to be confirmed');
    const [y, m, d] = day.slice(0, 10).split('-').map(Number);
    return dateName(new Date(y, m - 1, d), { weekday: 'short', month: 'short', day: 'numeric' });
  };
  const deleting = editing && editing !== 'new' ? editing : null;
  const deletingName = deleting?.name ?? t('This sub');
  const hasGigs = liveGigs.state === 'ok' && liveGigs.gigs.length > 0;
  const phoneOnly = !!deleting && !deleting.user_id && !deleting.email && !!deleting.phone;

  const remove = async () => {
    if (!editing || editing === 'new') return;
    setSaving(true);
    setError(null);
    const asks = hasGigs && !editing.user_id && editing.email ? liveGigs.gigs.map((g) => g.requestId) : [];
    const oldOff = await oldOffEmails(asks);
    // Read while their requests are open: a gig's rehearsals are part of its line.
    const rehearsals = hasGigs ? await subRehearsalsOfGigs(editing.id, liveGigs.gigs.map((g) => g.eventId)) : new Map<string, string>();
    const withRehearsals = new Set(rehearsals.values());
    const { error: e } = await deleteDeputy(editing.id, bandId);
    if (e) {
      setSaving(false);
      // 198: said inside the delete confirm, in words, with Try again.
      setError(userMessage(e, t('Not deleted')));
      return;
    }
    void load();
    // The server cancels their requests (270): one on BandWith hears it in the app.
    // One with an email who answered gets ours (292) unless the server holds it
    // back (M3): then, as with only a phone, the admin writes to them.
    let unsent = hasGigs && phoneOnly ? liveGigs.gigs : [];
    if (hasGigs && asks.length > 0) {
      // Asked gigs too (security review of #736, M3).
      const told = await emailedRequests(asks, oldOff);
      unsent = liveGigs.gigs.filter((g) => !told.has(g.requestId));
    }
    setSaving(false);
    unsent = unsent.filter((g) => !rehearsals.has(g.eventId));
    if (unsent.length > 0) {
      setTellAfter({
        deputy: editing,
        text: deputyWithdrawnText({ deputyName: editing.name, bandName: bandName || '', gigs: unsent.map((g) => ({ title: g.title, dateLabel: gigDay(g.date), rehearsals: withRehearsals.has(g.eventId) })) }),
      });
      setConfirm(null);
      return;
    }
    setEditing(null);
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

  const hasCoverage = !loading && !unavailable && !(notRead && deputies.length === 0) && coverage.rows.length > 0;
  React.useEffect(() => onCoverage?.(hasCoverage), [onCoverage, hasCoverage]);
  const gapsLine =
    gaps === 0
      ? t('Every instrument in the band has a sub.')
      : gaps === 1
        ? t('1 instrument has no sub yet.')
        : t('{count} instruments have no sub yet.', { count: gaps });
  const covered = hasCoverage && (
    <Card className="gap-3">
      {!coverageBeside && (
        <div className="flex flex-col gap-0.5">
          <h3 className="bw-label-md">{t('Who covers what')}</h3>
          <p className="bw-body-sm text-muted-foreground">{gapsLine}</p>
        </div>
      )}
      <ul className="flex flex-col divide-y divide-foreground/10" aria-label={t('Who covers what')}>
        {coverage.rows.map((row) => (
          <li key={row.key} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <span className="w-10 h-10 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0" aria-hidden>
              <InstrumentIcon instrumentId={row.key.split('+')[0]} className="w-5 h-5" />
            </span>
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="bw-label-sm uppercase truncate">{instrumentText(row.label)}</span>
              <span className="bw-body-sm text-muted-foreground truncate">{row.members.join(', ')}</span>
              {row.deputies.length > 0 ? (
                <span className="bw-body-sm truncate">{t('Subs: {names}', { names: row.deputies.map((d) => d.name).join(', ') })}</span>
              ) : (
                <span className="flex items-center gap-1.5 bw-label-sm">
                  <AlertCircle aria-hidden className="w-4 h-4 shrink-0" />
                  {t('No sub yet')}
                </span>
              )}
            </span>
            {row.deputies.length === 0 && (
              <IconButton
                label={t('Add a sub for {instrument}', { instrument: instrumentText(row.label) })}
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
  );

  return (
    <section aria-labelledby="deputies-title" className="@container flex flex-col gap-3 pt-2">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <h2 id="deputies-title" className="bw-h3">{t('Subs')}</h2>
          <p className="bw-body-sm text-muted-foreground">{t("Session players you call when a member can't make a gig. Only admins see this list.")}</p>
        </div>
        {!unavailable && <IconButton label={t('Add sub')} variant="outline" size="sm" icon={<Plus />} onClick={() => open('new')} />}
      </div>

      <SavedCopyLine savedAt={savedAt} />
      {coverageBeside ? covered && <BesidePane label={t('Who covers what')} head={<PaneHead title={t('Who covers what')} facts={gapsLine} />} testId="subs-coverage">{covered}</BesidePane> : covered}

      {loading ? (
        <SkeletonRows look="cards" lead="circle" count={2} />
      ) : unavailable ? (
        <Card className="gap-1">
          <p className="bw-label-md">{t('Coming with the next update')}</p>
          <p className="bw-body-sm text-muted-foreground">{t('The subs list will be available as soon as the server is updated.')}</p>
        </Card>
      ) : notRead && deputies.length === 0 ? (
        <LoadFailed message={t('Could not load the subs.')} onRetry={() => void load()} />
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
                data-hub-row
                onClick={() => open(d)}
                className="w-full h-full flex items-center gap-3 p-4 rounded-[24px] bg-card text-card-foreground text-left active:scale-[0.99] transition-transform"
              >
                <span className="w-11 h-11 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0 bw-label-md" aria-hidden>
                  {d.name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                </span>
                <span className="flex-1 min-w-0 flex flex-col gap-1">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className={PERSON_NAME}>{d.name}</span>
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
        tone="light"
        open={!!editing}
        onClose={close}
        // With a name a save is possible: Save / Keep editing / Discard; else Keep editing / Discard.
        leaveGuard={{ dirty: dirty && !tellAfter, busy: saving, onSave: formValid && !confirm ? saveFromQuestion : undefined, saveError: error }}
        overline={bandName}
        title={editing === 'new' ? t('New sub') : tellAfter ? t('{name} deleted', { name: tellAfter.deputy.name }) : confirm === 'delete' ? t('Delete sub?') : confirm === 'unlink' ? t('Unlink BandWith account?') : confirm === 'revoke' ? t('Revoke sent links?') : t('Edit sub')}
        zIndex={102}
        footer={
          tellAfter ? (
            <PillButton variant="outline" onClick={() => { setTellAfter(null); setEditing(null); }}>
              {t('Done')}
            </PillButton>
          ) : confirm === 'delete' && liveGigs.state !== 'ok' ? (
            <PillButton variant="outline" onClick={() => setConfirm(null)} disabled={saving}>
              {t('Keep')}
            </PillButton>
          ) : confirm ? (
            // A long "Delete and tell …" gets the whole width (phone), above Keep.
            <div className={confirm === 'delete' && hasGigs ? 'flex flex-col-reverse gap-2' : 'grid grid-cols-2 gap-2'}>
              <PillButton
                variant="outline"
                onClick={() => {
                  setConfirm(null);
                  setError(null);
                }}
                disabled={saving}
              >
                {confirm === 'delete' && hasGigs ? t('Keep') : t('Cancel')}
              </PillButton>
              {confirm === 'delete' ? (
                <PillButton variant="danger" loading={saving} icon={<Trash2 className="w-4 h-4" />} onClick={remove}>
                  {hasGigs ? t('Delete and tell {name}', { name: deletingName }) : t('Delete')}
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
          ) : refused ? (
            <PillButton variant="outline" onClick={close}>
              {t('Close')}
            </PillButton>
          ) : (
            <div className="flex flex-col gap-2">
              <PillButton disabled={!canSave} loading={saving} idle={editing !== 'new' && !dirty && !error} onClick={save}>
                {editing === 'new' ? t('Add sub') : t('Save')}
              </PillButton>
              {editing && editing !== 'new' && (
                <PillButton variant="danger" size="md" icon={<Trash2 className="w-4 h-4" />} onClick={askDelete}>
                  {t('Delete sub')}
                </PillButton>
              )}
            </div>
          )
        }
      >
        {tellAfter ? (
          <div className="flex flex-col gap-3 bw-body-md text-muted-foreground">
            <p>{t('{name} doesn’t know yet: send them a message. Their spots are open for another sub.', { name: tellAfter.deputy.name })}</p>
            <TellSubButtons
              name={tellAfter.deputy.name}
              phone={tellAfter.deputy.phone}
              bandId={tellAfter.deputy.band_id}
              email={tellAfter.deputy.email}
              subject={bandName || t('Gig')}
              text={tellAfter.text}
            />
          </div>
        ) : confirm === 'delete' ? (
          <div className="flex flex-col gap-3 bw-body-md text-muted-foreground">
            {liveGigs.state === 'loading' ? (
              <p role="status" className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                {t('Checking {name}’s gigs…', { name: deletingName })}
              </p>
            ) : liveGigs.state === 'failed' ? (
              <LoadFailed compact message={t('Couldn’t check {name}’s gigs.', { name: deletingName })} onRetry={liveLoad.retry} />
            ) : hasGigs ? (
              <>
                <p>{t('{name} is booked or asked for these gigs:', { name: deletingName })}</p>
                <ul className="flex flex-col gap-2" aria-label={t('Gigs {name} is booked or asked for', { name: deletingName })}>
                  {liveGigs.gigs.map((g) => (
                    <li key={g.requestId} className="flex items-center gap-3 rounded-[16px] bg-card px-3 py-2.5">
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className={cn(LIST_TITLE, 'text-foreground')}>{g.title}</span>
                        <span className="bw-body-sm text-muted-foreground">{gigDay(g.date)}</span>
                      </span>
                      <Tag variant={g.status === 'available' ? 'accent' : 'outline'} className="shrink-0">
                        {g.status === 'available' ? t('Booked') : g.status === 'maybe' ? t('Will confirm later') : t('Asked')}
                      </Tag>
                    </li>
                  ))}
                </ul>
                <p>
                  {deleting?.user_id
                    ? t('We tell {name} in the app. The spots open again.', { name: deletingName })
                    : deleting?.email
                      ? liveGigs.gigs.some((g) => g.status === 'available' || g.status === 'maybe')
                        ? t('{name} has no account: after deleting, you’ll see whether we emailed them. The spots open again.', { name: deletingName })
                        : // H1 (review of #736): our email goes only to a sub who answered.
                          t('{name} hasn’t answered yet: their reply link closes. The spots open again.', { name: deletingName })
                      : deleting?.phone
                        ? t('{name} has no account: after deleting, send them the message below. The spots open again.', { name: deletingName })
                        : t('{name} has no account and no phone or email: tell them yourself. The spots open again.', { name: deletingName })}
                </p>
              </>
            ) : (
              <p>{t("{name} is removed from the band's list. You can add them again later.", { name: deletingName })}</p>
            )}
            {error && <ActionError message={error} onRetry={() => void remove()} retrying={saving} />}
          </div>
        ) : confirm === 'unlink' ? (
          <div className="flex flex-col gap-3 bw-body-md text-muted-foreground">
            <p>
              {t("{name}'s account stops getting requests in the app and no longer sees this band's gigs.", { name: editing && editing !== 'new' ? editing.name : t('This sub') })}
            </p>
            <p>{t('Links already sent stop working. Send the next request by message: opening its new link from the app links the right account.')}</p>
            {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
          </div>
        ) : confirm === 'revoke' ? (
          <div className="flex flex-col gap-3 bw-body-md text-muted-foreground">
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
            {editing && editing !== 'new' && !refused && editing.user_id && (
              <div className="rounded-[20px] bg-card p-4 flex flex-col gap-1">
                <p className="bw-label-md flex items-center gap-2">
                  <Link className="w-4 h-4 shrink-0" aria-hidden />
                  {t('On BandWith')}
                </p>
                <p className="bw-body-sm text-muted-foreground">{t('{name} answers in the app: requests and changes reach them as notifications.', { name: editing.name })}</p>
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
            {editing && editing !== 'new' && !refused && !editing.user_id && (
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
              <p role="status" className="bw-body-sm rounded-[20px] bg-card p-4">
                {notice}
              </p>
            )}
            <fieldset disabled={refused} className="contents">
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
            </fieldset>
            {/* 198, 219: next to the fields, with the way forward (Try again, or Ask an admin). */}
            {error && <ActionError message={error} refused={refused} onRetry={() => void save()} retrying={saving} />}
            <button type="submit" hidden aria-hidden tabIndex={-1} />
          </form>
        )}
      </BwSheet>
    </section>
  );
};
