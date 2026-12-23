import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from '@/app/components/icons';
import { FormSheet } from '@/app/components/bw/Sheets';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { onUnsentText, unsentTextSeen, type UnsentText } from '@/lib/unsentText';

/** Playing or reading from the screen (Live, lyrics, a song): this waits. */
const busy = () => document.documentElement.dataset.bwKeepAwake === '1';

/**
 * Messages typed for a chat that was gone before they could be sent, with the
 * reason and Copy, whatever screen is open (src/lib/unsentText.ts). Done takes
 * them off the phone; closed any other way, they are shown again the next time
 * the app opens.
 */
export const UnsentTextSheet: React.FC<{ userId?: string | null }> = ({ userId }) => {
  const t = useT();
  const [items, setItems] = useState<UnsentText[]>([]);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const [failed, setFailed] = useState('');
  const closed = useRef(new Set<string>());

  useEffect(() => {
    closed.current = new Set();
    setItems([]);
    setOpen(false);
    if (!userId) return;
    let waiting: UnsentText[] | null = null;
    const show = () => {
      if (!waiting || busy()) return;
      setItems(waiting);
      setOpen(true);
      waiting = null;
    };
    const off = onUnsentText((told) => {
      if (told.userId !== userId) return;
      const left = told.items.filter((x) => !closed.current.has(x.clientId));
      if (!left.length) return;
      waiting = left;
      show();
    });
    const free = new MutationObserver(show);
    free.observe(document.documentElement, { attributes: true, attributeFilter: ['data-bw-keep-awake'] });
    return () => {
      off();
      free.disconnect();
    };
  }, [userId]);

  if (!userId) return null;
  const close = () => {
    items.forEach((x) => closed.current.add(x.clientId));
    setOpen(false);
  };
  const copy = async (x: UnsentText) => {
    setCopied('');
    setFailed('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(x.body);
      setCopied(x.clientId);
    } catch {
      setFailed(x.clientId);
    }
  };
  const done = t('Done');
  return (
    <FormSheet
      open={open}
      onClose={close}
      title={t('Message not sent')}
      tone="light"
      zIndex={185}
      primary={{
        label: done,
        icon: <Check className="w-[18px] h-[18px]" />,
        onClick: () => {
          void unsentTextSeen(userId, items);
          close();
        },
      }}
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md text-muted-foreground">{t('Copy the text if you need it. “{done}” removes it from this device.', { done })}</p>
        <ul className="flex flex-col gap-3">
          {items.map((x) => (
            <li key={x.clientId} className="flex flex-col gap-3 p-4 rounded-[20px] bg-card text-card-foreground min-w-0">
              <p className="bw-label-md">
                {x.why === 'deleted'
                  ? t('Not sent: this event was deleted, and its chat with it.')
                  : x.why === 'event'
                    ? t('Not sent: this event was deleted or you can’t see it anymore, and its chat went with it.')
                    : t('Not sent: this chat is no longer available.')}
              </p>
              <p className="bw-body-lg whitespace-pre-wrap [overflow-wrap:anywhere] select-text">{x.body}</p>
              <PillButton variant="outline" icon={copied === x.clientId ? <Check className="w-[18px] h-[18px]" /> : <Copy className="w-[18px] h-[18px]" />} aria-label={copied === x.clientId ? undefined : t('Copy the message: {text}', { text: x.body.length > 60 ? `${x.body.slice(0, 59)}…` : x.body })} onClick={() => void copy(x)}>
                {copied === x.clientId ? t('Copied') : t('Copy')}
              </PillButton>
              <span className="bw-body-sm text-destructive" aria-live="polite">
                {failed === x.clientId ? t('Couldn’t copy. Select the text and copy it yourself.') : null}
              </span>
            </li>
          ))}
        </ul>
        <span className="sr-only" aria-live="polite">{copied ? t('Copied') : ''}</span>
      </div>
    </FormSheet>
  );
};
