import { clockTime, dateName, intlLocale, t } from '@/lib/i18n';

/** Midnights between a moment and now, on this device's calendar: last night is 1, whatever the hours. */
export const daysSince = (at: Date, now = new Date()): number =>
  Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()) / 86_400_000);

/** When a chat's last message came, in the list of chats: "12 min", today's "2:15 PM", "Yesterday", "Sat", "Nov 3". */
export function chatListTime(at: Date, now = new Date()): string {
  const mins = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (mins < 1) return t('now');
  if (mins < 60) return t('{count} min', { count: mins });
  const days = daysSince(at, now);
  if (days < 1) return clockTime(at);
  if (days === 1) return t('Yesterday');
  if (days < 7) return dateName(at, { weekday: 'short' });
  return at.toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric' });
}
