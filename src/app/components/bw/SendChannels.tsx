import React from 'react';
import { PillButton } from '@/app/components/bw/Form';

/**
 * The other ways to send a document to a client, in its send screen's page:
 * outline pills, two to a row where they fit. The main way is the lime button
 * at the bottom (BottomAction), as in Final balance and the quote's screen.
 * Presentational only: each screen decides what a channel does.
 */
export interface SendChannel {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
}

export const SendChannels: React.FC<{
  channels: SendChannel[];
  label: string;
}> = ({ channels, label }) => {
  if (!channels.length) return null;
  return (
    // Two to a row where their words fit; with large text, one under the other.
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {channels.map((c) => (
        <PillButton key={c.id} variant="outline" fullWidth={false} className="flex-[1_1_130px] min-w-fit" icon={c.icon} loading={c.loading} disabled={c.disabled} onClick={c.onClick}>
          {c.label}
        </PillButton>
      ))}
    </div>
  );
};
