import React from 'react';
import { AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronRight, Loader2, MoreHorizontal, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import { presets } from '@/styles/motion';
import { BwSheet, IconButton, type BwSheetProps, type IconButtonProps } from './Screen';
import { SheetTitle } from './SheetTitle';
import { useErrorInView } from './useErrorInView';
import { FormError, PillButton } from './Form';
import { useLockOk } from '@/lib/liveLockLayer';

/* ─────────────────────────────────────────────────────────────────────────
 * Part U (U1.7): one sheet family, all on BwSheet.
 *   ActionSheet   · a list of actions, the dangerous one last and red.
 *   OptionsSheet  · the screen's ONE "Options" (••• button): everything
 *                   secondary (edit, share, duplicate, export, delete).
 *   FormSheet     · a small form with its primary action pinned in a
 *                   sticky footer.
 *   ConfirmSheet  · "Are you sure?" for what can't be undone (and
 *                   `useConfirm()` in place of window.confirm).
 *   FullScreenSheet · a full-screen composer (X, title, body, footer).
 * ───────────────────────────────────────────────────────────────────────── */

export interface SheetAction {
  key: string;
  label: React.ReactNode;
  /** One line under the label ("You can undo for 10 seconds"). */
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  onSelect: () => void;
  /**
   * Instead of `onSelect`, for what takes a while: the sheet stays, the row shows it is working and nothing can be
   * tapped twice. Done (null), the sheet goes; the words it gives back say why it couldn't.
   */
  work?: () => Promise<string | null>;
  /** The hint while it works ("Making…"). */
  working?: React.ReactNode;
  /** Red, and kept at the end of the list behind a divider. */
  danger?: boolean;
  disabled?: boolean;
  /** The row opens something further (a chevron instead of nothing). */
  more?: boolean;
  /** A switch: on or off, turned where it is. The sheet stays, to see it turned. */
  on?: boolean;
}

/** One row of an action sheet: 56 px, icon, label, optional hint. */
const ActionRow: React.FC<{ action: SheetAction; onDone: () => void; /** The one working now. */ busy: string | null; onWork: (a: SheetAction) => void }> = ({ action, onDone, busy, onWork }) => (
  <button
    type="button"
    disabled={action.disabled || !!busy}
    aria-busy={busy === action.key || undefined}
    data-action={action.key}
    role={action.on === undefined ? undefined : 'switch'}
    aria-checked={action.on}
    onClick={() => {
      if (action.on !== undefined) return action.onSelect();
      if (action.work) return onWork(action);
      // The sheet goes first, so what the action opens is on top of the screen, not under the sheet.
      onDone();
      action.onSelect();
    }}
    className={cn(
      'w-full min-h-14 flex items-center gap-3 px-4 py-3 rounded-[16px] text-left bg-card',
      'transition-[transform,opacity] active:scale-[var(--press-scale,0.97)]',
      busy !== action.key && 'disabled:opacity-40',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current',
      action.danger && 'text-destructive',
    )}
  >
    {action.icon && (
      <span className="w-6 h-6 flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5" aria-hidden>
        {busy === action.key ? <Loader2 className="animate-spin" /> : action.icon}
      </span>
    )}
    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
      <span className="bw-body-lg font-medium">{action.label}</span>
      {action.hint && (
        <span className={cn('bw-body-sm', action.danger ? 'text-destructive' : 'text-muted-foreground')}>
          {(busy === action.key && action.working) || action.hint}
        </span>
      )}
    </span>
    {action.on !== undefined && (
      <span aria-hidden className={cn('inline-flex h-8 w-[52px] shrink-0 items-center rounded-full p-1 transition-colors', action.on ? 'bg-surface-inverse' : 'bg-foreground/15')}>
        <span className={cn('block size-6 rounded-full transition-transform', action.on ? 'translate-x-5 bg-surface-inverse-foreground' : 'bg-white')} />
      </span>
    )}
    {action.more && <ChevronRight className="w-5 h-5 shrink-0 opacity-70" aria-hidden />}
  </button>
);

export interface ActionSheetProps extends Pick<BwSheetProps, 'open' | 'onClose' | 'overline' | 'tone' | 'zIndex' | 'leading'> {
  title: React.ReactNode;
  actions: SheetAction[];
  /** Something to show above the actions (a summary of what they act on). */
  children?: React.ReactNode;
}

/** A list of actions in a bottom sheet (a centred card on tablets). */
export const ActionSheet: React.FC<ActionSheetProps> = ({ actions, children, onClose, ...sheet }) => {
  const safe = actions.filter((a) => !a.danger);
  const danger = actions.filter((a) => a.danger);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const working = React.useRef(false);
  React.useEffect(() => {
    if (sheet.open) setError(null);
  }, [sheet.open]);
  const onWork = async (a: SheetAction) => {
    if (working.current) return;
    working.current = true;
    setBusy(a.key);
    setError(null);
    const why = await a.work!();
    working.current = false;
    setBusy(null);
    if (why) setError(why);
    else onClose();
  };
  const row = { onDone: onClose, busy, onWork: (a: SheetAction) => void onWork(a) };
  return (
    <BwSheet {...sheet} closesAnywhere onClose={() => !working.current && onClose()}>
      {children}
      {error && <FormError className="mb-3">{error}</FormError>}
      <div className="flex flex-col gap-2" role="group">
        {safe.map((a) => (
          <ActionRow key={a.key} action={a} {...row} />
        ))}
      </div>
      {danger.length > 0 && (
        <div className={cn('flex flex-col gap-2', safe.length > 0 && 'mt-4 pt-4 border-t border-border')}>
          {danger.map((a) => (
            <ActionRow key={a.key} action={a} {...row} />
          ))}
        </div>
      )}
    </BwSheet>
  );
};

/** The screen's one Options sheet: title "Options", the thing's name above it. */
export const OptionsSheet: React.FC<Omit<ActionSheetProps, 'title'> & { title?: React.ReactNode }> = ({ title, ...rest }) => {
  const t = useT();
  return <ActionSheet title={title ?? t('Options')} {...rest} />;
};

/** The ••• button that opens a screen's Options (44 px). */
export const OptionsButton: React.FC<Omit<IconButtonProps, 'label' | 'icon'> & { label?: string }> = ({ label, ...rest }) => {
  const t = useT();
  return <IconButton label={label ?? t('Options')} icon={<MoreHorizontal />} aria-haspopup="dialog" {...rest} />;
};

export interface SheetPrimary {
  label: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
}

export interface FormSheetProps extends Omit<BwSheetProps, 'footer'> {
  /** The form's one primary action, pinned at the bottom (lime). */
  primary: SheetPrimary;
  /** A quiet second action beside it (e.g. "Delete draft"). */
  secondary?: SheetPrimary & { danger?: boolean };
}

/** A form in a sheet: fields scroll, the primary action stays in reach. */
export const FormSheet: React.FC<FormSheetProps> = ({ primary, secondary, children, ...sheet }) => (
  <BwSheet
    {...sheet}
    footer={
      <div className="flex flex-col gap-2">
        <PillButton onClick={primary.onClick} disabled={primary.disabled} loading={primary.loading} icon={primary.icon}>
          {primary.label}
        </PillButton>
        {secondary && (
          <PillButton
            variant={secondary.danger ? 'danger' : 'ghost'}
            onClick={secondary.onClick}
            disabled={secondary.disabled || primary.loading}
            loading={secondary.loading}
          >
            {secondary.label}
          </PillButton>
        )}
      </div>
    }
  >
    {children}
  </BwSheet>
);

export interface ConfirmSheetProps {
  open: boolean;
  title: React.ReactNode;
  body?: React.ReactNode;
  confirmLabel: React.ReactNode;
  cancelLabel?: React.ReactNode;
  /** Red confirm: deleting the band, the account, an event with a contract. */
  destructive?: boolean;
  busy?: boolean;
  /** Staying is the main answer (leaving Live, 243): Cancel is the lime button on top, the way out the outline one under it. */
  stayFirst?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  zIndex?: number;
}

/** "Are you sure?" as a sheet, in place of the browser's confirm(). */
export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  destructive = false,
  busy = false,
  stayFirst = false,
  onConfirm,
  onCancel,
  zIndex = 180,
}) => {
  const t = useT();
  const stay = (
    <PillButton variant={stayFirst ? 'primary' : 'outline'} onClick={onCancel} disabled={busy}>
      {cancelLabel ?? t('Cancel')}
    </PillButton>
  );
  return (
    <BwSheet
      open={open}
      onClose={onCancel}
      title={title}
      tone="light"
      zIndex={zIndex}
      // One "Stay", the lime one: the X is Close, for screen readers too.
      closeLabel={stayFirst ? t('Close') : typeof cancelLabel === 'string' ? cancelLabel : t('Cancel')}
      footer={
        <div className="flex flex-col gap-2">
          {stayFirst && stay}
          <PillButton
            variant={stayFirst ? 'outline' : 'primary'}
            onClick={onConfirm}
            loading={busy}
            className={destructive ? 'bg-destructive-solid text-white' : undefined}
          >
            {confirmLabel}
          </PillButton>
          {!stayFirst && stay}
        </div>
      }
    >
      {body && <div className="bw-body-md text-muted-foreground">{body}</div>}
    </BwSheet>
  );
};

type ConfirmOptions = Omit<ConfirmSheetProps, 'open' | 'onConfirm' | 'onCancel' | 'busy'>;

/**
 * `const [confirmSheet, confirm] = useConfirm()` then
 * `if (!(await confirm({ title, confirmLabel, destructive: true }))) return;`
 * and render `{confirmSheet}`. Replaces the browser confirm dialog (blocked in some
 * WebViews, unstyled, untranslated buttons).
 */
export function useConfirm(): [React.ReactNode, (opts: ConfirmOptions) => Promise<boolean>] {
  const [state, setState] = React.useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = React.useCallback(
    (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...opts, resolve })),
    [],
  );
  const settle = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };
  const node = (
    <ConfirmSheet
      open={!!state}
      title={state?.title ?? ''}
      body={state?.body}
      confirmLabel={state?.confirmLabel ?? ''}
      cancelLabel={state?.cancelLabel}
      destructive={state?.destructive}
      zIndex={state?.zIndex}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );
  return [node, confirm];
}

export interface FullScreenSheetProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  overline?: React.ReactNode;
  closeLabel?: string;
  /** Buttons beside the close (e.g. Options). */
  headerAction?: React.ReactNode;
  /** Stays under the title while the body scrolls. In laptop pose the title and this are the upper half, the body the lower one: for a body that is touched all over. */
  top?: React.ReactNode;
  /** Pinned bottom area: the composer's primary action. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
  zIndex?: number;
  className?: string;
}

/**
 * A full-screen composer (new message, edit lyrics…): rises like a sheet,
 * X top-right, the title wraps instead of being cut, footer pinned.
 * Android Back / Escape close it; focus stays inside while it is open.
 */
export const FullScreenSheet: React.FC<FullScreenSheetProps> = ({
  open,
  onClose,
  title,
  overline,
  closeLabel,
  headerAction,
  top,
  footer,
  children,
  zIndex = 120,
  className,
}) => {
  const lockOk = useLockOk();
  const t = useT();
  const titleId = React.useId();
  const ref = React.useRef<HTMLDivElement | null>(null);
  useLeavesWithList(open, onClose, { typed: true });
  useSystemBack(open, () => {
    onClose();
    return true;
  });
  useFocusTrap(ref, open);
  const errorInView = useErrorInView();
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div {...lockOk}
          key="bw-fullscreen"
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={presets.sheet.transition}
          className={cn('bw-pane-detail fixed inset-0 flex flex-col bg-background text-foreground outline-none', className)}
          style={{ zIndex }}
        >
          <AboveButtonHome>
          <div className="bw-sheet-head shrink-0">
            <header className="shrink-0 px-4 pb-3 flex items-start gap-3" style={{ paddingTop: 'calc(var(--safe-top) + 12px)' }}>
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                {overline && <p className="bw-label-sm text-muted-foreground">{overline}</p>}
                <SheetTitle id={titleId}>{title}</SheetTitle>
              </div>
              {headerAction}
              <IconButton label={closeLabel ?? t('Close')} icon={<X />} onClick={onClose} />
            </header>
            {top}
          </div>
          <div ref={errorInView} className="flex-1 min-h-0 overflow-y-auto scroll-pb-4 px-4 pb-4" tabIndex={0}>
            {children}
            <AboveButtonSlot />
          </div>
          {footer && (
            <div className="shrink-0 px-4 pt-2 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              {footer}
            </div>
          )}
          </AboveButtonHome>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
