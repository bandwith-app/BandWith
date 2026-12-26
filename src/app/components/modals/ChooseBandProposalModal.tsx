import React from 'react';
import { bandInitials } from '@/app/data/bands';
import { BwSheet } from '@/app/components/bw/Screen';
import { BandRow } from '@/app/components/layout/BandRow';
import { useT } from '@/lib/i18n';

export interface BandOption {
  id: string;
  name: string;
  member_count?: number;
  user_role?: string;
  logo_url?: string | null;
  plan?: string;
}

interface ChooseBandProposalModalProps {
  isOpen: boolean;
  onClose: () => void;
  bands: BandOption[];
  onSelectBand: (band: BandOption) => void;
}

/** Which band a rehearsal is proposed to: the same dark sheet and rows as "Your bands" (it was a light box in the middle). */
export const ChooseBandProposalModal: React.FC<ChooseBandProposalModalProps> = ({ isOpen, onClose, bands, onSelectBand }) => {
  const t = useT();
  return (
    <BwSheet open={isOpen} onClose={onClose} zIndex={180} portal overline={t('Propose rehearsal')} title={t('Choose band')}>
      <div className="flex flex-col gap-4 pb-2">
        <p className="bw-body-md text-sheet-foreground/80">{t('Pick the band this rehearsal proposal is for.')}</p>
        <ul className="flex flex-col gap-3 max-h-[50vh] overflow-y-auto">
          {bands.map((band) => (
            <li key={band.id}>
              <BandRow
                name={band.name}
                logoUrl={band.logo_url}
                initials={bandInitials(band.name)}
                isAdmin={band.user_role === 'admin'}
                members={band.member_count}
                onClick={() => onSelectBand(band)}
              />
            </li>
          ))}
        </ul>
      </div>
    </BwSheet>
  );
};
