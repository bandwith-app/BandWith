import React from 'react';
import { PillButton } from '@/app/components/bw';
import { BwSheet } from '@/app/components/bw/Screen';
import { useT } from '@/lib/i18n';

/**
 * A song list sitting in a chat or a note, pasted as it is: one song a line
 * (walk D5). It goes to the same preview as a list file; what was typed stays
 * here until the songs are in.
 */
export const PasteListSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  text: string;
  onText: (text: string) => void;
  /** Why the list gave nothing to add; null: the preview is opening. */
  onRead: (text: string) => string | null;
}> = ({ open, onClose, text, onText, onRead }) => {
  const t = useT();
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) setError(null);
  }, [open]);
  return (
    <BwSheet
      tone="light"
      open={open}
      onClose={onClose}
      zIndex={110}
      title={t('Paste a list')}
      footer={
        <PillButton aria-disabled={!text.trim() || undefined} className="aria-disabled:opacity-40" onClick={() => text.trim() && setError(onRead(text))}>
          {t('See the songs')}
        </PillButton>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground">
          <span className="bw-label-sm text-muted-foreground">{t('One song a line: title - artist')}</span>
          <textarea
            value={text}
            onChange={(e) => {
              onText(e.target.value);
              setError(null);
            }}
            rows={8}
            className="w-full bg-transparent outline-none text-foreground text-[16px] leading-snug resize-none"
          />
        </label>
        {error && (
          <p role="alert" className="bw-body-md text-destructive">
            {error}
          </p>
        )}
      </div>
    </BwSheet>
  );
};
