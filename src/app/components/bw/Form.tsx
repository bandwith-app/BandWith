import { FitText } from '@/app/components/bw/FitText';
import React from 'react';
import { AlertCircle, ArrowLeft, Check, Loader2 } from '@/app/components/icons';
import { HintField } from '@/app/components/bw/HintField';
import { cn } from '@/app/components/ui/utils';
import { useWordFit } from '@/app/components/bw/useWordFit';
import { useRailBack } from '@/lib/railActions';
import { t, useT } from '@/lib/i18n';
import { noteTrouble } from '@/lib/reviewMemory';

/* ─────────────────────────────────────────────────────────────────────────
 * Form building blocks from the Figma design system (Button, Input, Top Bar,
 * Kicker). Used by the auth, onboarding and joiner flows.
 * ───────────────────────────────────────────────────────────────────────── */

type PillVariant = 'primary' | 'dark' | 'outline' | 'white' | 'ghost' | 'danger';
type PillSize = 'main' | 'lg' | 'md' | 'sm';

// Outline, ghost and danger draw in the ink of the surface they sit on
// (--bw-pill-ink / --bw-pill-danger, src/styles/theme.css): on a dark sheet,
// black in both themes, "foreground" was black on black in light mode (12-14).
// The fallbacks are the raw tokens (--fg, --destructive), not --color-*: those
// resolve once on :root and would miss a local .dark scope (Codex on #588).
const VARIANT: Record<PillVariant, string> = {
  primary: 'bg-accent text-accent-foreground',
  dark: 'bg-surface-inverse text-surface-inverse-foreground',
  outline: 'border-[1.5px] border-[color:var(--bw-pill-ink,var(--fg))] text-[color:var(--bw-pill-ink,var(--fg))]',
  white: 'bg-white text-black',
  ghost: 'text-[color:var(--bw-pill-ink,var(--fg))]',
  danger: 'text-[color:var(--bw-pill-danger,var(--destructive))]',
};

const SIZE: Record<PillSize, string> = {
  /** The page's one main action (BottomAction): one or two large words, on two lines when they need it. */
  // min-w-0: beside another button it keeps its share of the row, and a long word ("ERSTELLEN" at 320 px) takes a smaller step.
  main: 'min-w-0 min-h-14 py-2 px-5 text-[18px] leading-[1.1] tracking-[-0.01em] whitespace-normal gap-2 [&_svg]:w-5 [&_svg]:h-5',
  lg: 'h-14 px-5 text-[14px] gap-2',
  md: 'h-11 px-4 text-[14px] gap-2',
  // 36 px to see, 44 px to tap (U1.6): the hit area reaches 4 px above and below, never over the row 8 px away (SM_AREA).
  sm: "h-9 px-3 text-[12px] tracking-[0.02em] gap-2 after:absolute after:inset-x-0 after:content-['']",
};

/** Smaller sizes for one word that is wider than the button (German on a small phone, large text). */
const MAIN_STEPS = [16, 14, 12] as const;

/** The hit area starts inside the border: an outlined button needs its 1.5 px more. */
const SM_AREA = (variant: PillVariant) => (variant === 'outline' ? 'after:-inset-y-[5.5px]' : 'after:-inset-y-1');

export interface PillButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: PillVariant;
  /** A lime button as wide as its page is that page's main one: `lg` is `main` there, large words. */
  size?: PillSize;
  /** Icon before the word, the two centred: the one shape of a button, on every page (2.0). */
  icon?: React.ReactNode;
  /** The whole sentence, for a screen reader, when the button shows less ("Send to Dana Wells" on "Send"). */
  spoken?: string;
  loading?: boolean;
  /** A Save with nothing changed yet: in its place, faded, said to a screen reader, and a tap does nothing. */
  idle?: boolean;
  fullWidth?: boolean;
}

/** The name has the words that are seen (WCAG 2.5.3), so saying them to the phone presses it. */
const nameOf = (seen: React.ReactNode, spoken?: string) =>
  !spoken || spoken === seen ? undefined : typeof seen !== 'string' || spoken.toLocaleLowerCase().includes(seen.toLocaleLowerCase()) ? spoken : `${seen}: ${spoken}`;

export const PillButton = React.forwardRef<HTMLButtonElement, PillButtonProps>(
  ({ variant = 'primary', size = 'lg', icon, loading, idle = false, fullWidth = true, spoken, className, children, disabled, type = 'button', onClick, ...rest }, ref) => {
    const main = size === 'main' || (size === 'lg' && variant === 'primary' && fullWidth);
    const words = React.useRef<HTMLSpanElement | null>(null);
    const fitted = useWordFit(words, main ? MAIN_STEPS : undefined);
    return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-disabled={idle || undefined}
      aria-label={nameOf(children, spoken)}
      // Prevented, so a submit button (and Enter in its form) saves nothing either.
      onClick={idle ? (e) => e.preventDefault() : onClick}
      data-variant={variant}
      className={cn(
        'relative inline-flex items-center justify-center rounded-full font-semibold uppercase leading-none whitespace-nowrap select-none',
        'transition-[transform,opacity] active:scale-[var(--press-scale,0.97)] disabled:opacity-40 disabled:active:scale-100',
        idle && 'opacity-40 active:scale-100 cursor-default',
        // The focus ring in the surface's ink too (black on a dark sheet in light mode, before).
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--bw-pill-ink,var(--fg))]',
        VARIANT[variant],
        SIZE[main ? 'main' : size],
        size === 'sm' && SM_AREA(variant),
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      <span className={cn('inline-flex items-center gap-2', main && 'min-w-0 max-w-full [&>svg]:shrink-0')}>
        {loading ? <Loader2 className="w-[18px] h-[18px] animate-spin" /> : icon}
        {main ? (
          // break-word, not anywhere: in a row with min-w-min the button then asks for its longest word whole, as when it is measured.
          <span ref={words} className="min-w-0 [overflow-wrap:break-word] text-center" style={fitted ? { fontSize: fitted } : undefined}>
            {children}
          </span>
        ) : (
          children
        )}
      </span>
    </button>
    );
  },
);
PillButton.displayName = 'PillButton';

/** Circular back button (Figma Top Bar → Back). 36pt visual, 44pt hit area. */
export const BackButton: React.FC<{ onClick: () => void; label?: string; className?: string; tone?: 'default' | 'inverse' }> = ({
  onClick,
  label = t('Back'),
  className,
  tone = 'default',
}) => {
  // iPhone Duo: Back lives in the side rail.
  if (useRailBack(onClick, label)) return null;
  return (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    className={cn('rounded-full active:scale-[var(--press-scale,0.97)] transition-transform', className)}
  >
    {/* As NavBackButton: one round button everywhere. */}
    <span
      className={cn(
        'flex items-center justify-center w-11 h-11 rounded-full border-[1.5px]',
        tone === 'inverse' ? 'border-current' : 'border-foreground text-foreground',
      )}
    >
      <ArrowLeft className="w-5 h-5" strokeWidth={2} />
    </span>
  </button>
  );
};

const TITLE_LOOK = { xl: 'leading-[0.88] tracking-[-0.03em]', lg: 'leading-[0.9] tracking-[-0.03em]', md: 'leading-[0.95] tracking-[-0.02em]' };
/** A long word ("ZURÜCKSETZEN" on a small phone, any with the phone's text enlarged) takes a smaller step, never cut. */
export const TITLE_STEPS = { xl: [56, 48, 40, 34, 28, 24, 20, 17, 14], lg: [44, 38, 32, 28, 24, 20, 17, 14], md: [28, 24, 20, 17, 14] } as const;

/** An entry page's title, on as many lines as it takes: whole words, a smaller step when one doesn't fit. */
export const WholeTitle: React.FC<{ title: React.ReactNode; size?: 'xl' | 'lg' | 'md'; as?: 'h1' | 'h2'; className?: string }> = ({ title, size = 'lg', as: Tag = 'h1', className }) => {
  const look = cn('font-[family-name:var(--font-display)] font-bold uppercase', TITLE_LOOK[size], className ?? 'text-foreground');
  return typeof title === 'string'
    ? <FitText as={Tag} text={title} sizes={TITLE_STEPS[size]} maxLines={99} wholeWords className={look} />
    : <Tag className={look} style={{ fontSize: TITLE_STEPS[size][0] }}>{title}</Tag>;
};

/** Overline in micro caps + display title (Figma "Kicker"). */
export const Kicker: React.FC<{
  overline?: React.ReactNode;
  title: React.ReactNode;
  size?: 'xl' | 'lg' | 'md';
  className?: string;
  as?: 'h1' | 'h2';
}> = ({ overline, title, size = 'lg', className, as: Tag = 'h1' }) => (
  <div className={cn('flex flex-col gap-1', className)}>
    {overline && <p className="bw-label-sm text-muted-foreground">{overline}</p>}
    <WholeTitle as={Tag} size={size} title={title} />
  </div>
);

export interface PillFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** Leading 20px icon. */
  icon?: React.ReactNode;
  /** Trailing control (e.g. show-password toggle). Replaced by the error icon on error. */
  trailing?: React.ReactNode;
  error?: string | null;
  /** Helper shown under the field when there is no error. */
  hint?: React.ReactNode;
  /** Hide the visual label but keep it for screen readers. */
  hideLabel?: boolean;
  /** Classes for the input itself (`className` styles the whole field), e.g. a code's wide digits. */
  inputClassName?: string;
}

/** Text field: label in micro caps above a 52pt pill (Figma "Input"). */
export const PillField = React.forwardRef<HTMLInputElement, PillFieldProps>(
  ({ label, icon, trailing, error, hint, hideLabel, inputClassName, id, className, 'aria-describedby': describedBy, ...rest }, ref) => {
    const autoId = React.useId();
    const fieldId = id ?? autoId;
    const msgId = `${fieldId}-msg`;
    return (
      <div className={cn('flex flex-col gap-2 w-full', className)}>
        <label htmlFor={fieldId} className={cn('bw-label-sm text-muted-foreground', hideLabel && 'sr-only')}>
          {label}
        </label>
        <div
          // The whole pill is the target, not only the line of text in it.
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.querySelector('input')?.focus();
          }}
          className={cn(
            'flex items-center gap-3 h-[52px] px-4 rounded-full border cursor-text transition-[border-color,box-shadow] bg-field text-foreground',
            error ? 'border-2 border-destructive' : 'border-border focus-within:border-2 focus-within:border-foreground',
          )}
        >
          {icon && <span className="shrink-0 flex text-foreground">{icon}</span>}
          <HintField hint={rest.placeholder} className="flex-1">
          <input
            ref={ref}
            id={fieldId}
            aria-invalid={!!error || undefined}
            // The field's own message first, then what the caller ties to it.
            aria-describedby={[error || hint ? msgId : null, describedBy].filter(Boolean).join(' ') || undefined}
            className={cn(
              'flex-1 min-w-0 bg-transparent outline-none text-[18px] font-medium leading-[1.35] tracking-[-0.005em] placeholder:text-muted-foreground/60',
              inputClassName,
            )}
            {...rest}
          />
          </HintField>
          {error ? (
            <AlertCircle className="w-5 h-5 shrink-0 text-destructive" aria-hidden />
          ) : (
            trailing
          )}
        </div>
        {error ? (
          <p id={msgId} role="alert" className="text-destructive text-[14px] leading-[1.4]">
            {error}
          </p>
        ) : hint ? (
          <p id={msgId} className="text-[14px] leading-[1.4] text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    );
  },
);
PillField.displayName = 'PillField';

/** A few words of one's own, read whole: the pill grows with them. One line of text to whoever gets it, so Enter only closes the keyboard. */
export const PillWords: React.FC<{ label: string; value: string; onWords: (words: string) => void; maxLength?: number; placeholder?: string }> = ({ label, value, onWords, maxLength, placeholder }) => {
  const id = React.useId();
  const type = 'col-start-1 row-start-1 min-w-0 w-full text-[16px] font-medium leading-[1.35] tracking-[-0.005em] whitespace-pre-wrap [overflow-wrap:anywhere]';
  return (
    <div className="flex flex-col gap-2 w-full">
      <label htmlFor={id} className="bw-label-sm text-muted-foreground">{label}</label>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.querySelector('textarea')?.focus();
        }}
        className="grid items-center min-h-[52px] px-4 py-3 rounded-[26px] border border-border focus-within:border-2 focus-within:border-foreground bg-field text-foreground cursor-text transition-[border-color,box-shadow]"
      >
        {/* The same words behind the field give it its height. */}
        <span aria-hidden className={cn(type, 'invisible')}>{`${value || placeholder || ''}\u200b`}</span>
        <textarea
          id={id}
          rows={1}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          enterKeyHint="done"
          onChange={(e) => onWords(e.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            e.preventDefault();
            // A phone's keyboard goes down; with a real one the place in the form stays.
            if (window.matchMedia?.('(pointer: coarse)').matches) e.currentTarget.blur();
          }}
          className={cn(type, 'h-full p-0 m-0 bg-transparent outline-none resize-none overflow-hidden placeholder:text-muted-foreground/60')}
        />
      </div>
    </div>
  );
};

/** "— OR —" divider. */
export const OrDivider: React.FC<{ label?: string; className?: string }> = ({ label, className }) => {
  const tr = useT();
  return (
    <div className={cn('flex items-center gap-3 w-full', className)} role="separator">
      <span className="flex-1 h-px bg-border" />
      <span className="bw-label-sm text-muted-foreground">{label ?? tr('or')}</span>
      <span className="flex-1 h-px bg-border" />
    </div>
  );
};

/** Inline error banner for form-level errors (wrong password, network…). */
export const FormError: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div ref={(el) => { if (el) noteTrouble(); }} role="alert" className={cn('flex items-start gap-3 p-4 rounded-[20px] border-2 border-destructive text-destructive', className)}>
    <AlertCircle className="w-5 h-5 shrink-0 mt-px" />
    <p className="text-[14px] leading-[1.4] font-medium">{children}</p>
  </div>
);

/** `className` of an AuthScreen whose page may be longer than the screen: its button stays in reach at the foot. */
export const PINNED_FOOT = 'bw-auth-pin-cta [&>.shrink-0:last-child]:sticky [&>.shrink-0:last-child]:bottom-0 [&>.shrink-0:last-child]:z-[2] [&>.shrink-0:last-child]:bg-background';

/**
 * Full-height screen with safe areas. `footer` is pinned to the bottom
 * (Figma "CTA" block) and the body scrolls above it. `head` is the title's block: the same
 * page everywhere, but on the Duo in Laptop pose it holds the Display and the body starts
 * on the Deck (`.bw-fold-form`), so nothing to tap lies across the fold.
 */
export const AuthScreen: React.FC<{
  children: React.ReactNode;
  footer?: React.ReactNode;
  top?: React.ReactNode;
  head?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}> = ({ children, footer, top, head, className, bodyClassName }) => (
  <div
    className={cn('bw-auth-screen min-h-[100dvh] bg-background text-foreground flex flex-col', head && 'bw-fold-form', className)}
    style={head ? undefined : { paddingTop: 'var(--safe-top)' }}
  >
    {head ? (
      <div className="shrink-0" style={{ paddingTop: 'var(--safe-top)' }}>
        {top && <div className="h-14 shrink-0 flex items-center px-4 bw-status-clear">{top}</div>}
        <div className="px-4 pt-2 flex flex-col gap-2">{head}</div>
      </div>
    ) : (
      top && <div className="h-14 shrink-0 flex items-center px-4 bw-status-clear">{top}</div>
    )}
    <div className={cn('flex-1 flex flex-col px-4 pt-4 pb-6', bodyClassName)}>{children}</div>
    {footer && (
      <div className="shrink-0 px-4 pt-3 flex flex-col gap-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        {footer}
      </div>
    )}
  </div>
);

/**
 * Selector pill (Figma "Selector"): SM 28pt for inline choices, MD 36pt for
 * filter tabs. Without onClick it renders as a static label.
 */
export const Selector: React.FC<{
  children: React.ReactNode;
  selected?: boolean;
  size?: 'sm' | 'md';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  count?: number | string;
  className?: string;
  /** Accessible name when the visible text is an abbreviation (e.g. "IT" → "Italiano"). */
  ariaLabel?: string;
  /** A leading icon. Never as a child: inside the truncating label an svg (display:block)
   * breaks onto its own line (the Contract / Rider chips, 12-14). */
  icon?: React.ReactElement<{ className?: string }>;
  /** Does something once (adds, opens) instead of being on or off: not said as a toggle. */
  action?: boolean;
  /** Words after the label that are never cut (a gig's date): the label is what gives way. */
  end?: string | null;
  /** The label is never lost: two lines when it must, and `end` under it where it has no room beside. */
  whole?: boolean;
}> = ({ children, selected = true, size = 'sm', onClick, count, className, ariaLabel: said, icon, action, end, whole }) => {
  const ariaLabel = said ?? (end && typeof children === 'string' ? `${children} · ${end}` : undefined);
  const cls = cn(
    // max-w-full + min-w-0: a label wider than the row (a long medley title) truncates instead of pushing the sheet sideways.
    'inline-flex items-center gap-1.5 rounded-full bw-label-sm whitespace-nowrap shrink-0 max-w-full min-w-0 transition-colors',
    size === 'sm' ? 'h-7 px-3' : 'h-9 px-4',
    selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/25 text-foreground',
    onClick && 'active:scale-[var(--press-scale,0.97)] transition-transform',
    // A 44 px tap on a 28/36 px chip (U1.6): the hit area grows 8/4 px above and below (from inside its border),
    // so rows that wrap need 16 px between small chips and 8 px between the others (tapRows.scan.test.ts).
    onClick && "relative after:absolute after:inset-x-0 after:content-['']",
    whole && (size === 'sm' ? 'h-auto min-h-7 py-1 rounded-[18px]' : 'h-auto min-h-9 py-1.5 rounded-[18px]'),
    onClick && (size === 'sm' ? (selected ? 'after:-inset-y-2' : 'after:-inset-y-[9px]') : selected ? 'after:-inset-y-1' : 'after:-inset-y-[5px]'),
    className,
  );
  // The full text on hover when a long label is cut (the accessible name already has it).
  const tooltip = ariaLabel ?? (typeof children === 'string' ? children : undefined);
  const body = (
    <>
      {/* Part U (U1.4): selected = inverse surface + a check, never lime. */}
      {onClick && selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />}
      {icon && React.cloneElement(icon, { className: cn(icon.props.className, 'shrink-0') })}
      {whole ? (
        <span className="min-w-0 overflow-hidden text-left">
          {/* The dot stands before the date only beside the name: first on its line, it is out of the box. */}
          <span className="flex flex-wrap -ml-5">
            <span data-chip-name className="min-w-0 max-w-full pl-5 line-clamp-2 whitespace-normal [overflow-wrap:anywhere]">{children}</span>
            {/* Read as two words, as its spoken name says them (no width: the row is a flex one). */}
            {end && ' '}
            {end && <span className="relative shrink-0 pl-5 before:content-['·'] before:absolute before:left-0 before:w-5 before:text-center">{end}</span>}
          </span>
        </span>
      ) : (
        <>
          <span className="truncate min-w-0">{children}</span>
          {end && <span className="shrink-0">· {end}</span>}
        </>
      )}
      {count != null && <span className="opacity-60 shrink-0">{count}</span>}
    </>
  );
  return onClick ? (
    <button type="button" data-chip aria-pressed={action ? undefined : selected} aria-label={ariaLabel} title={tooltip} onClick={onClick} className={cls}>
      {body}
    </button>
  ) : (
    <span data-chip className={cls} title={tooltip}>{body}</span>
  );
};
