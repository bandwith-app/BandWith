type T = (source: string) => string;

/**
 * A setting that didn't save, in plain words (audit 12-15 C-16): offline says
 * so, anything else asks to try again. The raw error is for the log only, never
 * the screen ("TypeError: Failed to fetch" read as a crash).
 */
export function saveErrorText(online: boolean, t: T): string {
  return online ? t('Couldn’t save this setting. Try again.') : t('Couldn’t save: you’re offline. Try again when you’re back online.');
}
