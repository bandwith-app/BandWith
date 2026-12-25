/**
 * One wording for the notification status, in the Account hub row and in
 * Settings → Notifications (UX audit 12-15, E-6: they disagreed).
 * `pushBlocked`: this phone has notifications off in its own settings.
 * `web`: not the phone app (12-20 #230): push never arrives there, so the
 * status says only what works, email.
 */
export function notificationStatusText(
  t: (key: string) => string,
  { push, email, pushBlocked = false, web = false }: { push: boolean; email: boolean; pushBlocked?: boolean; web?: boolean },
): string {
  if (web) return email ? t('Email on') : t('Email off');
  if (pushBlocked) return email ? t('Push off on this device, email on') : t('Push and email off');
  if (push && email) return t('Push and email on');
  if (push) return t('Push on, email off');
  if (email) return t('Push off, email on');
  return t('Push and email off');
}
