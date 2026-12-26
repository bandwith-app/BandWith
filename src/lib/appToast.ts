/**
 * A toast from anywhere (a screen that may be gone or showing something
 * else): AuthenticatedApp shows it with its own toast. First use: a chat
 * message that could not be kept on this phone (Claude review #291 round 8).
 */
export const APP_TOAST_EVENT = 'bw:toast';

export interface AppToast {
  /** Set by showAppToast: what dismissAppToast closes. */
  id?: string;
  message: string;
  type: 'success' | 'error' | 'info';
  /** One button on the toast: "Open", "Undo" (Dec 20 feedback 113, 158). */
  action?: { label: string; onClick: () => void | Promise<void> };
  /** Live's own answer to what was done in it: shown over Live (every other toast waits for its end, useSaveToast). */
  inLive?: boolean;
}

let toastSeq = 0;
let last: { id: string; message: string } | null = null;

/** Shows the toast and returns its id (for dismissAppToast; '' when there is no window). */
export function showAppToast(message: string, type: AppToast['type'] = 'info', action?: AppToast['action'], { inLive = false }: { inLive?: boolean } = {}): string {
  if (typeof window === 'undefined') return '';
  const id = `t${++toastSeq}`;
  last = { id, message };
  window.dispatchEvent(new CustomEvent<AppToast>(APP_TOAST_EVENT, { detail: { id, message, type, ...(action ? { action } : {}), ...(inLive ? { inLive } : {}) } }));
  return id;
}

/** Close this toast (nothing else), by the id showAppToast returned: e.g. an Undo toast whose action was taken elsewhere. */
export const APP_TOAST_DISMISS_EVENT = 'bw:toast-dismiss';
export function dismissAppToast(id: string | undefined): void {
  if (typeof window === 'undefined' || !id) return;
  window.dispatchEvent(new CustomEvent<{ id: string }>(APP_TOAST_DISMISS_EVENT, { detail: { id } }));
}

/** What the last toast says is said by the sheet that opens over it: one thing, one notice. */
export const dismissAppToastSaying = (message: string): void => {
  if (last?.message === message) dismissAppToast(last.id);
};
