import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { AlertCircle, ArrowUpRight, ChevronDown, Copy } from '@/app/components/icons';
import { PAYOUT_METHODS, PAYOUT_METHODS_207, PAYOUT_NOTE_MAX, asPayoutMethod, cleanPayoutNote, type PayoutDetails, type PayoutMethod } from '@/lib/payouts';
import { payAction, payAmount } from '@/lib/payLinks';
import { openExternal } from '@/lib/nativeFiles';
import type { PayoutPref } from '@/lib/services/payouts';
import { usePayoutWords } from './payoutWords';

const LAST_METHOD = 'bw-payout-method-v1';
const lastMethod = (): PayoutMethod | null => {
  try {
    return asPayoutMethod(localStorage.getItem(LAST_METHOD));
  } catch {
    return null;
  }
};

/**
 * "How and when" of a payout (plan F3, admins only): the method, the day the
 * money was sent (today unless changed, never later) and an optional note.
 * For one musician, for everyone still owed ("Mark all as paid"), or to
 * correct a payout already marked (`editing`). It records; it never pays.
 *
 * M1 (`pay`, one musician): on top, how the musician wants to be paid and
 * "Open and pay" (their own payment link with the amount and the note) or
 * "Copy and pay" (their details on the clipboard). The money moves in the
 * admin's own app; here it is only marked, and it closes when the musician
 * taps "Received" (`awaitsReceipt`).
 */
export interface PayoutSheetPay {
  /** The musician. */
  name: string;
  /** How they want to be paid; null: they have not said. */
  pref: PayoutPref | null;
  amount: number;
  /** ISO code of the band's currency. */
  currency?: string | null;
  /** "<event> · <date>" */
  note: string;
}

const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

export const PayoutSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** "Marta C." or "4 musicians". */
  who: string;
  /** What they are paid, formatted. */
  amount: string;
  /** The admin's local day, YYYY-MM-DD: the default date and the latest allowed. */
  today: string;
  /** A payout already marked: start from it and offer "Save". */
  editing?: boolean;
  initial?: PayoutDetails | null;
  onConfirm: (details: PayoutDetails) => void;
  /** The lineup could not be read again: nothing is paid or undone until it is. */
  old?: boolean;
  saving?: boolean;
  error?: string | null;
  /** One musician about to be paid (221): their method and the pay button. */
  pay?: PayoutSheetPay | null;
  /** The payout closes when the musician confirms (221). */
  awaitsReceipt?: boolean;
  /** "Mark all": everyone at once, so no one method is recorded for all (UX audit 12-15 D-5). */
  bulk?: boolean;
  /** Payout details: take the payout back, asked first by the caller (D-6). */
  onUndo?: () => void;
  /**
   * 12-20 #175 (Analytics "Mark all as sent"): who gets what, in place of
   * the who / amount line; the first one, then the rest together until tapped.
   */
  lines?: { name: string; amount: number }[];
  /** Formats `lines`' amounts. */
  formatAmount?: (n: number) => string;
  /** The sheet's title and its button, when the caller asks it as a question. */
  title?: string;
  /** Confirming tells the musicians: said over the button. */
  tells?: boolean;
}> = ({ open, onClose, who, amount, today, editing, initial, onConfirm, old, saving, error, pay, awaitsReceipt, bulk, onUndo, lines, formatAmount, title, tells = false }) => {
  const t = useT();
  const { methods, old: oldLine } = usePayoutWords();
  const [method, setMethod] = useState<PayoutMethod | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState('');
  const [allMethods, setAllMethods] = useState(false);
  const [allLines, setAllLines] = useState(false);
  // Review 12-21: after "{count} more", focus goes to the next musician (the button is gone).
  const nextLineRef = useRef<HTMLLIElement>(null);
  const [focusNext, setFocusNext] = useState(false);
  const expandLines = () => {
    setAllLines(true);
    setFocusNext(true);
  };
  useEffect(() => {
    if (!focusNext) return;
    nextLineRef.current?.focus();
    setFocusNext(false);
  }, [focusNext]);
  // What was copied last ("recipient" | "amount" | "note"), or that the clipboard said no.
  const [copied, setCopied] = useState<'recipient' | 'amount' | 'note' | 'failed' | null>(null);

  const prefMethod = pay?.pref?.method ?? null;
  // The method the sheet opened with. Confirming remembers the chosen method for next
  // time before the save: after a failed save, a method-only change still counts as a
  // change (review L7: it compared with that stored value and read as clean).
  const openedMethod = useRef<PayoutMethod | null>(null);
  useEffect(() => {
    if (!open) return;
    // The musician's own method first; else the one used last.
    openedMethod.current = initial ? initial.method : prefMethod ?? lastMethod();
    setMethod(openedMethod.current);
    setPaidOn(initial?.paidOn || today);
    setNote(initial?.note || '');
    setAllMethods(false);
    setAllLines(false);
    setCopied(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // The preference can arrive after the sheet opened.
  useEffect(() => {
    if (open && !initial && prefMethod) {
      // Arrived late: it is what the sheet starts from, as if it had opened with it.
      openedMethod.current = prefMethod;
      setMethod(prefMethod);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefMethod]);

  const action = useMemo(
    () => (pay?.pref ? payAction({ method: pay.pref.method, handle: pay.pref.handle, amount: pay.amount, currency: pay.currency, note: pay.note }) : null),
    [pay],
  );
  const copy = async (what: 'recipient' | 'amount' | 'note', text: string) => setCopied((await copyText(text)) ? what : 'failed');
  const openAndPay = () => {
    if (!action?.url || !pay) return;
    if (prefMethod) setMethod(prefMethod);
    // Revolut and Wise links take no amount: it goes on the clipboard instead.
    if (action.copyAmount) void copy('amount', payAmount(pay.amount));
    // Straight from the tap: a link opened after a wait is blocked as a pop-up.
    void openExternal(action.url);
  };
  const copyAndPay = () => {
    if (!action?.recipient) return;
    if (prefMethod) setMethod(prefMethod);
    void copy('recipient', action.recipient);
  };
  // The six everyone knows, the musician's own and the chosen one; the rest behind "More methods".
  const shownMethods = allMethods
    ? PAYOUT_METHODS
    : PAYOUT_METHODS.filter((m) => PAYOUT_METHODS_207.includes(m) || m === prefMethod || m === method);

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(paidOn) && paidOn <= today;
  const confirm = () => {
    if (!dateOk || saving || old) return;
    try {
      if (method) localStorage.setItem(LAST_METHOD, method);
    } catch {
      /* private mode: nothing to remember */
    }
    onConfirm({ method: bulk ? null : method, paidOn, note: cleanPayoutNote(note) });
  };

  // What the sheet opened with (the effect above): anything else is a change to keep or lose, and a
  // tap outside asks first (Dec 20 feedback 23). No Save there: saving here marks the money as paid or sent.
  const dirty =
    open &&
    (method !== openedMethod.current ||
      paidOn !== (initial?.paidOn || today) ||
      note.trim() !== (initial?.note || '').trim());

  // D-5: with receipts on, marking it only sends it; "Paid" comes with the musician's "Received".
  // The same words in the list and here, for an admin's own payout too: no money moves in the app.
  const markLabel = t('Mark as sent');

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      // Above the Fee & payouts sheet (110) it opens from.
      zIndex={130}
      // 12-20 #118: while the payout saves, the X, a tap outside and Back wait (busy); edits ask first.
      leaveGuard={{ dirty, busy: !!saving }}
      overline={t('Admin only')}
      title={editing ? t('Payout details') : title ?? markLabel}
      footer={
        <BottomAction
          tells
          words={editing ? t('Save') : tells ? t('Confirm') : markLabel}
          about={!editing && tells ? t('Each musician gets a notification') : null}
          spoken={editing ? undefined : tells ? t('Confirm and tell them') : undefined}
          onClick={confirm}
          idle={editing && !dirty && !error}
          disabled={!dateOk || old}
          loading={saving}
        />
      }
    >
      <div className="flex flex-col gap-4">
        {old && (
          <p role="status" className="flex items-start gap-2 bw-body-sm text-foreground">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
            <span className="min-w-0">{oldLine}</span>
          </p>
        )}
        {lines && lines.length > 0 ? (
          <ul className="flex flex-col rounded-[20px] bg-card px-4 py-1" aria-label={t('Who gets it')}>
            {(allLines || lines.length <= 2 ? lines : lines.slice(0, 1)).map((l, i) => (
              <li
                key={i}
                ref={i === 1 ? nextLineRef : undefined}
                tabIndex={i === 1 && allLines ? -1 : undefined}
                className={`outline-none focus:ring-2 focus:ring-inset focus:ring-ring rounded-sm flex items-center justify-between gap-3 min-h-11 py-2 min-w-0${i > 0 ? ' border-t border-foreground/10' : ''}`}>
                <span className={`${PERSON_NAME} min-w-0`}>{l.name}</span>
                <span className="bw-label-md tabular-nums shrink-0">{(formatAmount ?? String)(l.amount)}</span>
              </li>
            ))}
            {!allLines && lines.length > 2 && (
              <li className="border-t border-foreground/10">
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={expandLines}
                  className="w-full flex items-center justify-between gap-3 min-h-11 py-2 min-w-0 cursor-pointer text-left"
                >
                  <span className="bw-label-sm min-w-0">{t('{count} more', { count: lines.length - 1 })}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="bw-label-md tabular-nums">
                      {(formatAmount ?? String)(Math.round(lines.slice(1).reduce((n, l) => n + l.amount, 0) * 100) / 100)}
                    </span>
                    <ChevronDown className="w-4 h-4" aria-hidden />
                  </span>
                </button>
              </li>
            )}
          </ul>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-[20px] bg-card px-4 py-3">
            <span className="bw-label-sm break-words min-w-0">{who}</span>
            <span className="bw-label-md tabular-nums shrink-0">{amount}</span>
          </div>
        )}

        {pay && !editing && (
          <div className="flex flex-col gap-3 rounded-[20px] border-[1.5px] border-foreground/25 px-4 py-4" data-testid="pay-block">
            <span className="bw-label-xs text-muted-foreground">{t('HOW {name} GETS PAID', { name: pay.name.toUpperCase() })}</span>
            {!pay.pref ? (
              <p className="bw-body-sm text-muted-foreground">
                {t('{name} has not said how they want to be paid yet. Pay them as you agreed, then mark it here.', { name: pay.name })}
              </p>
            ) : (
              <>
                <span className="bw-label-md break-all">{action?.recipient ? `${methods[pay.pref.method]} · ${action.recipient}` : methods[pay.pref.method]}</span>
                {action?.way === 'open' && (
                  <PillButton variant="dark" onClick={openAndPay} disabled={old} trailingIcon={<ArrowUpRight className="w-4 h-4" />}>
                    {t('Open and pay')}
                  </PillButton>
                )}
                {action?.onlyIn && (
                  // Simulator gate 12-18 #1: Venmo and Cash App pay only in USD, UPI only in INR.
                  <p className="bw-body-sm text-muted-foreground" data-testid="pay-only-in">
                    {t('{method} pays only in {only} and this payout is in {currency}. Agree with {name} how to send it.', {
                      method: methods[pay.pref.method],
                      only: action.onlyIn,
                      currency: String(pay.currency || '').toUpperCase(),
                      name: pay.name,
                    })}
                  </p>
                )}
                {action?.way === 'copy' && (
                  <PillButton variant="dark" onClick={copyAndPay} disabled={old} icon={<Copy className="w-4 h-4" />}>
                    {t('Copy and pay')}
                  </PillButton>
                )}
                {action && action.way !== 'manual' && (
                  <div className="flex flex-col gap-1">
                    {(
                      [
                        ['amount', t('Amount'), payAmount(pay.amount), amount, t('Copy the amount')],
                        ['note', t('Note'), pay.note, pay.note, t('Copy the note')],
                      ] as const
                    )
                      .filter((row) => !!row[2])
                      .map(([key, label, value, shown, aria]) => (
                        <div key={key} className="flex items-center justify-between gap-3 min-h-11">
                          <span className="min-w-0 flex flex-col">
                            <span className="bw-label-xs text-muted-foreground">{label.toUpperCase()}</span>
                            <span className="bw-body-sm truncate">{shown}</span>
                          </span>
                          <PillButton variant="outline" size="sm" fullWidth={false} className="shrink-0" aria-label={aria} onClick={() => void copy(key, value)}>
                            {copied === key ? t('Copied') : t('Copy')}
                          </PillButton>
                        </div>
                      ))}
                  </div>
                )}
                <p className="bw-body-sm text-muted-foreground" role="status">
                  {copied === 'failed'
                    ? t('Could not copy. Select the text and copy it by hand.')
                    : copied === 'recipient'
                      ? t('Copied: {text}. Pay in your bank or payment app, then mark it here.', { text: action?.recipient ?? '' })
                      : action?.copyAmount && copied === 'amount'
                        ? t('The amount is copied: paste it in {method}.', { method: methods[pay.pref.method] })
                        : action?.way === 'manual'
                          ? t('Hand it over, then mark it here.')
                          : t('You pay in your own app, then mark it here.')}
                </p>
              </>
            )}
          </div>
        )}

        {bulk ? (
          <p className="bw-body-sm text-muted-foreground">{t('Each musician’s payout is recorded without a method: edit one to add how you sent it.')}</p>
        ) : (
        <div className="flex flex-col gap-2">
          <span className="bw-label-sm text-muted-foreground" id="payout-method-label">
            {t('How it was sent')}
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="payout-method-label">
            {shownMethods.map((m) => (
              <Selector key={m} size="md" selected={method === m} onClick={() => setMethod(method === m ? null : m)}>
                {methods[m]}
              </Selector>
            ))}
            {!allMethods && shownMethods.length < PAYOUT_METHODS.length && (
              <Selector size="md" selected={false} onClick={() => setAllMethods(true)}>
                {t('More methods')}
              </Selector>
            )}
          </div>
        </div>
        )}

        <PillField
          label={t('Sent on')}
          type="date"
          value={paidOn}
          max={today}
          onChange={(e) => setPaidOn(e.target.value)}
          error={paidOn && !dateOk ? t('Pick today or an earlier day.') : null}
        />

        <PillField
          label={t('Note (optional)')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={PAYOUT_NOTE_MAX}
          placeholder={t('Check number, who handed it over…')}
          hint={t('The musician sees this on their statement.')}
        />

        <p className="bw-body-sm text-muted-foreground">
          {t('BandWith keeps the record; it does not send money.')}
          {awaitsReceipt && !editing ? ` ${t('It closes when they tap “Received”.')}` : ''}
        </p>
        {editing && onUndo && (
          <PillButton variant="outline" size="sm" fullWidth={false} className="self-start" onClick={onUndo} disabled={saving || old}>
            {t('Undo this payout')}
          </PillButton>
        )}
        {error && <FormError>{error}</FormError>}
      </div>
    </BwSheet>
  );
};
