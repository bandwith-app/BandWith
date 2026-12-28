/**
 * Walk H6: a new-something form says which band it is for, over its title, for
 * whoever plays in two or more.
 */
import React from 'react';
import { useBand } from '@/lib/BandContext';
import { cn } from '@/app/components/ui/utils';

export function useFormBandName(): string | undefined {
  const { bands, selectedBand } = useBand();
  return (bands?.length ?? 0) > 1 ? selectedBand?.name : undefined;
}

export const FormTitle: React.FC<{ title: string; className?: string }> = ({ title, className }) => {
  const band = useFormBandName();
  return (
    <div className={cn('flex-1 min-w-0 flex flex-col', className)}>
      {band && <span className="bw-label-sm text-muted-foreground truncate" data-testid="form-band">{band}</span>}
      <h2 className="bw-h2 truncate">{title}</h2>
    </div>
  );
};
