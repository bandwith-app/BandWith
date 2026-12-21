/**
 * A toast from anywhere (a screen that may be gone or showing something
 * else): AuthenticatedApp shows it with its own toast. First use: a chat
 * message that could not be kept on this phone (Claude review #291 round 8).
 */
export const APP_TOAST_EVENT = 'bw:toast';

export interface AppToast {
  message: string;
  type: 'success' | 'error' | 'info';
  /** A button on the toast, e.g. "Undo" (12-20 #175, #176). */
  action?: { label: string; onClick: () => void | Promise<void> };
}

export function showAppToast(message: string, type: AppToast['type'] = 'info', action?: AppToast['action']): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<AppToast>(APP_TOAST_EVENT, { detail: action ? { message, type, action } : { message, type } }));
}

/** Close the toast showing this message (nothing else): e.g. an Undo toast whose action was taken elsewhere. */
export const APP_TOAST_DISMISS_EVENT = 'bw:toast-dismiss';
export function dismissAppToast(message: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<{ message: string }>(APP_TOAST_DISMISS_EVENT, { detail: { message } }));
}
