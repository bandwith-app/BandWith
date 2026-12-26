import { useT } from '@/lib/i18n';
import type { Kind } from '@/lib/songPage/pencil';

export const useToolName = () => {
  const tr = useT();
  return (k: Kind): string =>
    ({
      marker: tr('Marker', { context: 'pencil' }),
      breath: tr('Breath', { context: 'pencil' }),
      stop: tr('Stop', { context: 'pencil' }),
      circle: tr('Circle', { context: 'pencil' }),
      hold: tr('Hold', { context: 'pencil' }),
      louder: tr('Louder', { context: 'pencil' }),
      softer: tr('Softer', { context: 'pencil' }),
      text: tr('Text', { context: 'pencil' }),
      draw: tr('Draw', { context: 'pencil' }),
    })[k];
};
