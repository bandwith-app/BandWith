import React from 'react';
import { PillButton } from '@/app/components/bw/Form';

/**
 * The ways to send a document to a client, on top of its send screen (12-20
 * #138 for quotes, #167 for contracts): the first one is the primary pill,
 * the others outline pills under it, two to a row where they fit. The
 * preview of what goes out sits below (the screen's own children).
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
  const [first, ...rest] = channels;
  if (!first) return null;
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <PillButton icon={first.icon} loading={first.loading} disabled={first.disabled} onClick={first.onClick}>
        {first.label}
      </PillButton>
      {rest.length > 0 && (
        // Two to a row where their words fit; with large text, one under the other.
        <div className="flex flex-wrap gap-2">
          {rest.map((c) => (
            <PillButton key={c.id} variant="outline" fullWidth={false} className="flex-[1_1_130px] min-w-fit" icon={c.icon} loading={c.loading} disabled={c.disabled} onClick={c.onClick}>
              {c.label}
            </PillButton>
          ))}
        </div>
      )}
    </div>
  );
};
