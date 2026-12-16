import { t } from '@/lib/i18n';
import { WifiOff } from '@/app/components/icons';

/**
 * The user's answer to this event was given with no signal and waits on the
 * phone (C-14, audit 12-15): say so, so a yes never looks sent while the
 * admins have not received it.
 */
export function RsvpWaitingLine({ status }: { status: 'confirmed' | 'declined' | null | undefined }) {
  if (!status) return null;
  return (
    <p role="status" data-testid="rsvp-waiting" className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm text-muted-foreground">
      <WifiOff className="size-4 shrink-0" aria-hidden />
      <span>
        {status === 'confirmed'
          ? t("Your yes will be sent when you're back online.")
          : t("Your answer will be sent when you're back online.")}
      </span>
    </p>
  );
}
