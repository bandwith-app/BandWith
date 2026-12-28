import { t } from '@/lib/i18n';

/**
 * The line over LIVE on the event's page: who follows whom (E6). With no internet the band's phones only meet over
 * Bluetooth, which links them once Live is open: "can", never "follows". The page doesn't hear who is in Live, so it
 * tells a member how Live works, never "in sync" (R1): that, or "Waiting for the leader", is for Live to say.
 */
export function liveLine({ leads, online, bluetooth, rehearsal }: { rehearsal?: boolean; leads: boolean; online: boolean; /** This device could link by Bluetooth (stageBleReady). */ bluetooth: boolean }): string {
  if (!online) {
    if (leads) return bluetooth ? t('Offline · the band can follow by Bluetooth') : t("Offline · the band can't follow you");
    return bluetooth ? t('Offline · you can follow by Bluetooth') : t("Offline · you can't follow the leader");
  }
  if (leads) return t('The band follows your screen');
  return rehearsal ? t('In the rehearsal you follow the leader') : t('In Live you follow the leader');
}
