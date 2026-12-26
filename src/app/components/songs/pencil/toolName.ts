import { useT } from '@/lib/i18n';
import type { Kind } from '@/lib/songPage/pencil';

export const useToolName = () => {
  const t = useT();
  return (k: Kind): string =>
    ({
      marker: t('Marker', { context: 'pencil' }),
      breath: t('Breath', { context: 'pencil' }),
      stop: t('Stop', { context: 'pencil' }),
      circle: t('Circle', { context: 'pencil' }),
      hold: t('Hold', { context: 'pencil' }),
      louder: t('Louder', { context: 'pencil' }),
      softer: t('Softer', { context: 'pencil' }),
      text: t('Text', { context: 'pencil' }),
      draw: t('Draw', { context: 'pencil' }),
    })[k];
};
