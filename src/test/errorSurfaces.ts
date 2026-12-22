/**
 * Every opaque background the app draws, and whether an error can be written
 * on it. `text-destructive` / `border-destructive` take the red that reads on
 * the nearest one (--bw-pill-danger, src/styles/theme.css), at 4.5:1 or more in
 * both themes: e2e/specs/error-text-contrast.spec.ts measures each one, and
 * src/app/components/bw/__tests__/errorText.scan.test.ts fails on a background
 * that is in neither list.
 */
export const ERROR_SURFACES = [
  'bg-background', 'bg-card', 'bg-field', 'bg-popover', 'bg-muted', 'bg-secondary', 'bg-white',
  'bg-sheet', 'bg-black', 'bg-surface-inverse', 'bg-foreground', 'bg-sheet-foreground',
  'bg-accent', 'bg-accent-gig', 'bg-primary',
] as const;

/** Backgrounds that change in the dark theme only, on top of a light one. */
export const DARK_ONLY_SURFACES = ['dark:bg-card', 'dark:bg-background', 'dark:bg-sheet', 'dark:bg-white/[0.06]', 'dark:bg-white'] as const;

/** Tints laid over the page or a card. */
export const ERROR_TINTS = ['bg-destructive/15', 'bg-foreground/[0.06]', 'bg-foreground/[0.08]'] as const;

/** Colored fills, dots, lines and disabled tones: their text is the fill's own `-foreground`, never the error red. */
export const NOT_FOR_ERRORS = [
  'bg-accent-rehearsal', 'bg-accent-quote', 'bg-accent-personal', 'bg-accent-past', 'bg-success', 'bg-warning', 'bg-info',
  'bg-destructive', 'bg-destructive-solid', 'bg-border', 'bg-current', 'bg-transparent', 'bg-muted-foreground',
  'bg-accent-foreground', 'bg-surface-inverse-foreground', 'bg-dot-on', 'bg-dot-off', 'bg-dot-mid',
  'bg-input-background', 'bg-sidebar', 'bg-sidebar-border', 'bg-sidebar-accent',
] as const;
