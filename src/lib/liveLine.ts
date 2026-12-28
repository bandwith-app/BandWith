import { followsNow } from '@/lib/followsNow';
import { t } from '@/lib/i18n';

/**
 * The line over LIVE on the event's page: who follows whom, as it is now (E6). With no internet the band's phones
 * only meet over Bluetooth, which links them once Live is open: "can", never "follows". With it, what Live will say
 * when it opens: another admin who leads already is followed too.
 */
export function liveLine({ leads, online, bluetooth, leaderHere = false, leaderName }: { leads: boolean; online: boolean; /** This device could link by Bluetooth (stageBleReady). */ bluetooth: boolean; /** Somebody leads in Live now (useLeaderHere). */ leaderHere?: boolean; leaderName?: string | null }): string {
  switch (followsNow({ leads: leads && !(online && leaderHere), cut: !online, leaderHere })) {
    case 'leading':
      if (online) return t('The band follows your screen');
      return bluetooth ? t('Offline · the band can follow by Bluetooth') : t("Offline · the band can't follow you");
    case 'cut':
      return bluetooth ? t('Offline · you can follow by Bluetooth') : t("Offline · you can't follow the leader");
    case 'waiting':
      return t('Waiting for the leader');
    default:
      return leaderName ? t('In sync with {name}', { name: leaderName }) : t('In sync with the leader');
  }
}
