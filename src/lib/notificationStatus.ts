/**
 * One wording for the notification status, in the Account hub row and in
 * Settings → Notifications (UX audit 12-15, E-6: they disagreed).
 * `pushBlocked`: this phone has notifications off in its own settings.
 */
export function notificationStatusText(
  t: (key: string) => string,
  { push, email, pushBlocked = false }: { push: boolean; email: boolean; pushBlocked?: boolean },
): string {
  if (pushBlocked) return email ? t('Push off on this phone, email on') : t('Push and email off');
  if (push && email) return t('Push and email on');
  if (push) return t('Push on, email off');
  if (email) return t('Push off, email on');
  return t('Push and email off');
}
