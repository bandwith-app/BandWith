import { t } from '@/lib/i18n';

/**
 * The line over LIVE on the event's page: who follows whom, as it is now (E6). With no internet the band's phones
 * only meet over Bluetooth, which links them once Live is open: "can", never "follows".
 */
export function liveLine({ leads, online, bluetooth, leaderName }: { leads: boolean; online: boolean; /** This device could link by Bluetooth (stageBleReady). */ bluetooth: boolean; leaderName?: string | null }): string {
  if (!online) {
    if (leads) return bluetooth ? t('Offline · the band can follow by Bluetooth') : t("Offline · the band can't follow you");
    return bluetooth ? t('Offline · you can follow by Bluetooth') : t("Offline · you can't follow the leader");
  }
  if (leads) return t('The band follows your screen');
  return leaderName ? t('In sync with {name}', { name: leaderName }) : t('In sync with the leader');
}
